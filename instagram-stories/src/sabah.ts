import { config } from './config.ts';
import type { Story } from './editor.ts';
import { spokenStory, type Look } from './narration.ts';
import type { Sponsor } from './sponsor.ts';
import { turkishDate } from './time.ts';
import { speedUp } from './tts/audio.ts';
import { estimateSeconds, wordCount, type Synthesized, type WordTiming } from './tts/index.ts';
import { spokenDegrees, type Icon, type Weather } from './weather.ts';

/*
 * Sesli bülten, morning and evening. The whole script (greeting with the weather, four
 * stories, closing) is read in one take; the slides change with the part
 * being read (cover, weather, each story, sponsor or cover again) and the
 * sentence being read runs along the bottom as a subtitle, for the many who
 * watch stories muted. Word timings come from ElevenLabs; without them
 * (Gemini, the fake voice) each sentence gets time in proportion to its length.
 *
 * Facts: the stories' narration is Claude's, checked against the sources in
 * editor.ts; the weather sentence is built from DWD numbers here, never
 * written by a model.
 */

export type SectionKind = 'hook' | 'greeting' | 'weather' | 'story' | 'closing';

export interface Section {
  kind: SectionKind;
  text: string;
  /** Index into the rendered slides (cover 0, weather 1 if present, stories, sponsor). */
  slide: number;
}

/* ---------- script ---------- */

const WET: Partial<Record<Icon, string>> = {
  rain: 'yağmur',
  sleet: 'karla karışık yağmur',
  snow: 'kar',
  hail: 'dolu',
  thunderstorm: 'sağanak',
};

const dayPart = (hour: number) => (hour < 12 ? 'sabah saatlerinde' : hour < 18 ? 'öğleden sonra' : 'akşam');

/**
 * "Bugün hava 3 derece, öğleden sonra yağmur bekleniyor, şemsiyenizi unutmayın."
 * In the evening it is about tomorrow. From numbers only.
 */
export function weatherLine(w: Weather): string {
  const wetHour = w.hours.find((h) => WET[h.icon]);
  const tomorrow = w.when === 'yarın';
  const dry = `gün boyu ${w.condition.toLocaleLowerCase('tr-TR')}`;
  const parts = tomorrow
    ? [`Yarın ${wetHour ? '' : `hava ${dry}, `}en yüksek sıcaklık ${spokenDegrees(w.high)} derece`]
    : [`Bugün hava ${spokenDegrees(w.lead)} derece`];
  if (wetHour) parts.push(`${dayPart(wetHour.hour)} ${WET[wetHour.icon]} bekleniyor`);
  else if (!tomorrow) parts.push(`${dry}, en yüksek ${spokenDegrees(w.high)} derece`);
  const icon = wetHour?.icon;
  if (icon === 'rain' || icon === 'sleet' || icon === 'thunderstorm' || icon === 'hail') parts.push('şemsiyenizi unutmayın');
  else if (icon === 'snow' || w.low <= 0) parts.push('yollar kaygan olabilir, dikkatli olun');
  else if (w.high <= 3) parts.push('sıkı giyinin');
  let text = `${parts.join(', ')}.`;
  const alert = w.alerts[0];
  if (alert && alert.level >= 2) text += ` Meteoroloji ${alert.title.toLocaleLowerCase('tr-TR').replace(/ uyarısı$/, '')} uyarısı yaptı.`;
  return text;
}

const HELLO: Record<Look, { withWeather: string; without: (weekday: string) => string }> = {
  sabah: { withWeather: 'Günaydın Berlin!', without: (d) => `Günaydın Berlin! ${d} sabahı, işte gündem.` },
  aksam: { withWeather: 'İyi akşamlar Berlin!', without: (d) => `İyi akşamlar Berlin! ${d} akşamı, işte günün özeti.` },
  hafta: { withWeather: 'İyi akşamlar Berlin, işte haftanın özeti!', without: () => 'İyi akşamlar Berlin, işte haftanın özeti!' },
};

const dayNumber = (isoDate: string) => Math.floor(Date.parse(`${isoDate}T12:00:00Z`) / 86_400_000);
/** The day's entry of a list that takes turns. */
export const ofTheDay = <T>(list: T[], isoDate: string): T | undefined => list[dayNumber(isoDate) % list.length];

/** The last sentences: the date's own, else the weekday's, else the next of the usual ones. */
export function closingLine(look: Look, isoDate: string): string {
  const c = config.sabah.closings[look];
  return c.tarihler[isoDate.slice(5)] ?? c.gunler[new Date(`${isoDate}T12:00:00Z`).getUTCDay()] ?? ofTheDay(c.her, isoDate)!;
}

export function editionScript(o: { stories: Story[]; isoDate: string; look?: Look; weather?: Weather; sponsor?: Sponsor; hasWeatherSlide?: boolean }): Section[] {
  const { weekday } = turkishDate(o.isoDate);
  const look = o.look ?? 'sabah';
  const weatherSlide = Boolean(o.weather && o.hasWeatherSlide !== false);
  const first = weatherSlide ? 2 : 1;
  const sections: Section[] = [];
  if (o.weather) {
    sections.push({ kind: 'greeting', text: HELLO[look].withWeather, slide: 0 });
    sections.push({ kind: 'weather', text: weatherLine(o.weather), slide: weatherSlide ? 1 : 0 });
  } else {
    sections.push({ kind: 'greeting', text: HELLO[look].without(weekday), slide: 0 });
  }
  o.stories.forEach((s, i) => sections.push({ kind: 'story', text: spokenStory(s), slide: first + i }));
  const thanks = o.sponsor ? `Bu bülten ${o.sponsor.marka} katkılarıyla hazırlandı. ` : '';
  sections.push({ kind: 'closing', text: `${thanks}${closingLine(look, o.isoDate)}`, slide: o.sponsor ? first + o.stories.length : 0 });
  return sections;
}

export const scriptText = (sections: Section[]) => sections.map((s) => s.text).join(' ');
export const scriptWords = (sections: Section[]) => wordCount(scriptText(sections));

/** Seconds of audio the video can hold. */
export const voiceBudget = (o = config.sabah) => o.maxSeconds - o.leadSeconds - o.tailSeconds;

/**
 * As many stories as fit the word limit and (at the assumed speaking rate,
 * with the allowed speed-up) the time limit; never fewer than `minStories`.
 */
export function fitStories(stories: Story[], build: (s: Story[]) => Section[], minStories = config.minStoryCount): { stories: Story[]; sections: Section[] } {
  for (let n = stories.length; n >= 1; n--) {
    const kept = stories.slice(0, n);
    const sections = build(kept);
    const fits = scriptWords(sections) <= config.sabah.maxWords && estimateSeconds(scriptText(sections)) <= voiceBudget() * config.sabah.maxSpeedUp;
    if (fits || n <= Math.min(minStories, stories.length)) return { stories: kept, sections };
  }
  return { stories: [], sections: build([]) };
}

/* ---------- timing ---------- */

export interface Sentence {
  section: number;
  text: string;
  start: number;
  end: number;
  /** Word timings inside the sentence, when the voice gave them. */
  words?: WordTiming[];
}

export const splitSentences = (text: string) => text.split(/(?<=[.!?…])\s+/).map((t) => t.trim()).filter(Boolean);

/**
 * Every sentence with its start and end in the audio. With word timings the
 * words are matched in order; when the count does not match the script (or
 * there are none), each sentence gets time in proportion to its length plus
 * a pause, scaled to the real audio length.
 */
export function sentenceTimes(sections: Section[], seconds: number, words: WordTiming[] | null): Sentence[] {
  const sentences = sections.flatMap((s, section) => splitSentences(s.text).map((text) => ({ section, text })));
  const counts = sentences.map((s) => wordCount(s.text));
  if (words && words.length === counts.reduce((a, b) => a + b, 0)) {
    let at = 0;
    return sentences.map((s, i) => {
      const own = words.slice(at, at + counts[i]!);
      at += counts[i]!;
      return { ...s, start: own[0]!.start, end: own.at(-1)!.end, words: own };
    });
  }
  const PAUSE = 10; // a sentence break is worth about ten characters of speech
  const weights = sentences.map((s) => s.text.length + PAUSE);
  const total = weights.reduce((a, b) => a + b, 0);
  let acc = 0;
  return sentences.map((s, i) => {
    const start = (acc / total) * seconds;
    acc += weights[i]!;
    const end = ((acc - PAUSE) / total) * seconds;
    return { ...s, start, end };
  });
}

/**
 * Lines of at most `maxWords` words, broken after a comma or semicolon when
 * one is near, so a line reads as a phrase. Pairs of [first word index, words].
 */
export function chunkWords(tokens: string[], maxWords: number): [number, string[]][] {
  const out: [number, string[]][] = [];
  let from = 0;
  while (from < tokens.length) {
    const left = tokens.length - from;
    // Balanced length: 10 words become 5 + 5, not 7 + 3.
    const target = left <= maxWords ? left : Math.ceil(left / Math.ceil(left / maxWords));
    let end = from + target;
    for (let k = left <= maxWords ? -1 : from + Math.min(target, maxWords) - 1; k >= from + 2; k--) {
      if (/[,;:]$/.test(tokens[k]!) && tokens.length - (k + 1) >= 2) {
        end = k + 1;
        break;
      }
    }
    out.push([from, tokens.slice(from, end)]);
    from = end;
  }
  return out;
}

export interface CaptionWord {
  text: string;
  start: number;
  end: number;
}

export interface Caption {
  /** Section it belongs to, which decides where on the slide it sits. */
  section: number;
  text: string;
  /** Word by word, for the karaoke highlight; estimated when the voice gave no timings. */
  words: CaptionWord[];
  /** True when `words` come from the voice, not from an estimate. */
  timed: boolean;
  start: number;
  end: number;
}

/** Sentences cut into lines of at most `maxWords` words, each on screen while it is read. */
export function captions(sentences: Sentence[], maxWords: number = config.sabah.captionWords): Caption[] {
  const out: Caption[] = [];
  for (const s of sentences) {
    const tokens = s.text.split(/\s+/).filter(Boolean);
    const chars = s.text.length || 1;
    let charAt = 0;
    for (const [from, chunk] of chunkWords(tokens, maxWords)) {
      const text = chunk.join(' ');
      let start: number;
      let end: number;
      let words: CaptionWord[];
      if (s.words && s.words.length === tokens.length) {
        start = s.words[from]!.start;
        end = s.words[from + chunk.length - 1]!.end;
        words = chunk.map((w, k) => ({ text: w, start: s.words![from + k]!.start, end: s.words![from + k]!.end }));
      } else {
        start = s.start + ((s.end - s.start) * charAt) / chars;
        const lineFrom = charAt;
        charAt += text.length + 1;
        end = s.start + ((s.end - s.start) * Math.min(charAt, chars)) / chars;
        // Estimated word times inside the line, by length.
        let at = lineFrom;
        words = chunk.map((w) => {
          const ws = s.start + ((s.end - s.start) * at) / chars;
          at += w.length + 1;
          return { text: w, start: ws, end: s.start + ((s.end - s.start) * Math.min(at, chars)) / chars };
        });
      }
      out.push({ section: s.section, text, start, end, words, timed: Boolean(s.words) });
    }
  }
  // No flicker between lines: a line stays until the next one starts if the gap is short.
  return out.map((c, i) => {
    const next = out[i + 1];
    const end = next && next.start - c.end < 0.8 ? next.start : c.end + 0.3;
    return { ...c, end: Math.max(end, c.start + 0.5) };
  });
}

export interface Timeline {
  /** Rendered-slide index per shot, in order. */
  shots: number[];
  starts: number[];
  durations: number[];
  total: number;
}

/**
 * Shots follow the sections: a new slide fades in just before its section
 * is read. Times are in the video (the voice starts after `leadSeconds`).
 */
export function timeline(sections: Section[], sentences: Sentence[], seconds: number, o = config.sabah, crossfade = config.sabah.crossfadeSeconds): Timeline {
  const total = o.leadSeconds + seconds + o.tailSeconds;
  const shots: number[] = [];
  const starts: number[] = [];
  sections.forEach((s, i) => {
    if (shots.at(-1) === s.slide) return;
    const first = sentences.find((x) => x.section === i);
    const at = i === 0 ? 0 : Math.max((starts.at(-1) ?? 0) + crossfade + 0.5, o.leadSeconds + (first?.start ?? 0) - crossfade * 0.6);
    shots.push(s.slide);
    starts.push(at);
  });
  const durations = starts.map((st, i) => (i < starts.length - 1 ? starts[i + 1]! + crossfade - st : total - st));
  return { shots, starts, durations, total };
}

/* ---------- video ---------- */

export interface MorningVideo {
  mp4: Buffer;
  seconds: number;
  provider: Synthesized['provider'];
  voice: string;
  /** Read text per part, for the Telegram preview. */
  script: string[];
  /** Stories left out to stay under the limits. */
  dropped: number;
  /** Voices that failed before the one that read. */
  failed: Synthesized['failed'];
  captions: Caption[];
  words: number;
}

/** Fits the speech under the limit: a slight speed-up, or null when it would need more. */
export async function fitSpeech(speech: Synthesized, o = config.sabah): Promise<Synthesized | null> {
  if (speech.seconds <= voiceBudget(o)) return speech;
  const factor = speech.seconds / voiceBudget(o);
  if (factor > o.maxSpeedUp) return null;
  const scale = (w: WordTiming) => ({ ...w, start: w.start / factor, end: w.end / factor });
  return { ...speech, mp3: await speedUp(speech.mp3, factor), seconds: speech.seconds / factor, words: speech.words?.map(scale) ?? null };
}
