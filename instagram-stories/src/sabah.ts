import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from './config.ts';
import type { Story } from './editor.ts';
import { composeArgs, ffmpeg, narrationTrack, spokenStory } from './narration.ts';
import { fontFaceCss } from './render/fonts.ts';
import { launchBrowser, type RenderedSlide } from './render/render.ts';
import type { Sponsor } from './sponsor.ts';
import { turkishDate } from './time.ts';
import { speedUp } from './tts/audio.ts';
import { estimateSeconds, synthesize, wordCount, type Synthesized, type Voice, type WordTiming } from './tts/index.ts';
import { spokenDegrees, type Icon, type Weather } from './weather.ts';

/*
 * Sesli sabah bülteni. The whole script (greeting with the weather, three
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

export type SectionKind = 'greeting' | 'weather' | 'story' | 'closing';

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

/** "Bugün hava 3 derece, öğleden sonra yağmur bekleniyor, şemsiyenizi unutmayın." From numbers only. */
export function weatherLine(w: Weather): string {
  const wetHour = w.hours.find((h) => WET[h.icon]);
  const parts = [`Bugün hava ${spokenDegrees(w.lead)} derece`];
  if (wetHour) parts.push(`${dayPart(wetHour.hour)} ${WET[wetHour.icon]} bekleniyor`);
  else parts.push(`gün boyu ${w.condition.toLocaleLowerCase('tr-TR')}, en yüksek ${spokenDegrees(w.high)} derece`);
  const icon = wetHour?.icon;
  if (icon === 'rain' || icon === 'sleet' || icon === 'thunderstorm' || icon === 'hail') parts.push('şemsiyenizi unutmayın');
  else if (icon === 'snow' || w.low <= 0) parts.push('yollar kaygan olabilir, dikkatli olun');
  else if (w.high <= 3) parts.push('sıkı giyinin');
  let text = `${parts.join(', ')}.`;
  const alert = w.alerts[0];
  if (alert && alert.level >= 2) text += ` Meteoroloji ${alert.title.toLocaleLowerCase('tr-TR').replace(/ uyarısı$/, '')} uyarısı yaptı.`;
  return text;
}

export function morningScript(o: { stories: Story[]; isoDate: string; weather?: Weather; sponsor?: Sponsor; hasWeatherSlide?: boolean }): Section[] {
  const { weekday } = turkishDate(o.isoDate);
  const weatherSlide = Boolean(o.weather && o.hasWeatherSlide !== false);
  const first = weatherSlide ? 2 : 1;
  const sections: Section[] = [];
  if (o.weather) {
    sections.push({ kind: 'greeting', text: 'Günaydın Berlin!', slide: 0 });
    sections.push({ kind: 'weather', text: weatherLine(o.weather), slide: weatherSlide ? 1 : 0 });
  } else {
    sections.push({ kind: 'greeting', text: `Günaydın Berlin! ${weekday} sabahı, işte gündem.`, slide: 0 });
  }
  o.stories.forEach((s, i) => sections.push({ kind: 'story', text: spokenStory(s), slide: first + i }));
  const thanks = o.sponsor ? `Bu bülten ${o.sponsor.marka} katkılarıyla hazırlandı. ` : '';
  sections.push({ kind: 'closing', text: `${thanks}${config.sabah.closing}`, slide: o.sponsor ? first + o.stories.length : 0 });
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
export function timeline(sections: Section[], sentences: Sentence[], seconds: number, o = config.sabah, crossfade = config.narration.crossfadeSeconds): Timeline {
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

const CAPTION_H = 300;

/**
 * Top of the subtitle strip per slide. In the video the story slides carry
 * only their headline (the voice reads the rest): the summary's place above
 * the source line stays free for the subtitle. The weather slide drops its
 * five-day list for it, the cover keeps the gap between title and contents.
 */
export function captionY(section: Section): number {
  if (section.slide === 0) return 690;
  if (section.kind === 'story') return 1255;
  if (section.kind === 'weather') return 1300;
  return 1330;
}

/** Story slides: no summary, its place kept as the subtitle slot; a larger headline. */
export const VIDEO_STORY_CSS =
  '.story .summary,.photo-slide .summary{visibility:hidden;height:230px;margin:0;overflow:hidden;flex:none}';

/** Weather slide: the day at a glance, larger; the five-day list makes room for the subtitle. */
export const VIDEO_WEATHER_CSS =
  '.hava .days{display:none}.hava .lead .temp{font-size:360px}.hava .condition{font-size:84px;margin-top:28px}.hava .hours{margin-top:46px}.hava .footline{margin-top:auto}';

const larger = (html: string) =>
  html.replace(/data-fit="headline" data-max="(\d+)" data-min="(\d+)"/, (_, max: string, min: string) => `data-fit="headline" data-max="${Math.round(+max * 1.3)}" data-min="${Math.round(+min * 1.2)}"`);

/** The edition's slide sources, adapted for the narrated morning video. */
export function forVideo<T extends { name: string; html: string }>(sources: T[]): T[] {
  return sources.map((s) => {
    if (s.name.endsWith('-story')) return { ...s, html: larger(s.html).replace('</style>', `${VIDEO_STORY_CSS}</style>`) };
    if (s.name === '00-hava') return { ...s, html: s.html.replace('</style>', `${VIDEO_WEATHER_CSS}</style>`) };
    return s;
  });
}

/** Subtitle lines as transparent 1080×300 PNGs, in the brand's type. */
export async function renderCaptions(lines: string[]): Promise<Buffer[]> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: CAPTION_H }, deviceScaleFactor: 1 });
    const out: Buffer[] = [];
    for (const line of lines) {
      const safe = line.replace(/&/g, '&amp;').replace(/</g, '&lt;');
      await page.setContent(
        `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}
html,body{margin:0;width:1080px;height:${CAPTION_H}px;background:transparent;display:flex;align-items:center;justify-content:center}
.c{max-width:900px;padding:22px 34px;border-radius:22px;background:rgba(20,20,19,.86);color:#F3EFE6;font:700 50px/1.22 Inter,sans-serif;text-align:center;letter-spacing:-.005em;box-shadow:0 8px 30px rgba(0,0,0,.25)}
</style></head><body><div class="c">${safe}</div></body></html>`,
        { waitUntil: 'load' },
      );
      await page.evaluate('document.fonts.ready');
      out.push(await page.screenshot({ type: 'png', omitBackground: true }));
    }
    return out;
  } finally {
    await browser.close();
  }
}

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

/**
 * Rendered morning slides (cover, optional weather, stories, optional
 * sponsor) → narrated MP4 with subtitles. Throws on any failure; the caller
 * keeps the card edition.
 */
export async function narrateMorning(o: {
  rendered: RenderedSlide[];
  stories: Story[];
  isoDate: string;
  slot: string;
  sponsor?: Sponsor;
  weather?: Weather;
  voices?: Voice[];
}): Promise<MorningVideo> {
  const build = (stories: Story[]) => morningScript({ stories, isoDate: o.isoDate, ...(o.weather ? { weather: o.weather } : {}), ...(o.sponsor ? { sponsor: o.sponsor } : {}) });
  let { stories, sections } = fitStories(o.stories, build);
  let speech: Synthesized | null = null;
  // A read that is still too long after the speed-up costs one story and one more call.
  for (;;) {
    const raw = await synthesize(scriptText(sections), o.voices);
    speech = await fitSpeech(raw);
    if (speech || stories.length <= Math.min(config.minStoryCount, o.stories.length)) break;
    stories = stories.slice(0, -1);
    sections = build(stories);
  }
  if (!speech) throw new Error(`Sesli sabah bülteni ${config.sabah.maxSeconds} saniyeyi aşıyor`);

  // Slides of the dropped stories are left out; the sponsor slide keeps its place after the kept ones.
  const storyBase = o.weather ? 2 : 1;
  const sponsorSlide = o.sponsor ? o.rendered[storyBase + o.stories.length] : undefined;
  const slides = [...o.rendered.slice(0, storyBase + stories.length), ...(sponsorSlide ? [sponsorSlide] : [])];

  const sentences = sentenceTimes(sections, speech.seconds, speech.words);
  const lines = captions(sentences);
  const t = timeline(sections, sentences, speech.seconds);
  if (t.total > config.sabah.maxSeconds + 0.01) throw new Error(`Video ${t.total.toFixed(1)} s, sınır ${config.sabah.maxSeconds} s`);
  const pngs = await renderCaptions(lines.map((l) => l.text));
  const track = await narrationTrack(o.slot);

  const dir = await mkdtemp(join(tmpdir(), 'story-sabah-'));
  try {
    const images: string[] = [];
    for (const [i, shot] of t.shots.entries()) {
      const slide = slides[shot];
      if (!slide) throw new Error(`Kare ${shot} yok`);
      const file = join(dir, `s${i}.jpg`);
      await writeFile(file, slide.jpeg);
      images.push(file);
    }
    const overlays = await Promise.all(
      lines.map(async (l, k) => {
        const file = join(dir, `t${k}.png`);
        await writeFile(file, pngs[k]!);
        return { file, start: config.sabah.leadSeconds + l.start, end: config.sabah.leadSeconds + l.end, y: captionY(sections[l.section]!) };
      }),
    );
    const voiceFile = join(dir, 'ses.mp3');
    await writeFile(voiceFile, speech.mp3);
    const out = join(dir, 'sabah.mp4');
    await ffmpeg(composeArgs({ images, clips: [{ file: voiceFile, start: config.sabah.leadSeconds }], durations: t.durations, starts: t.starts, total: t.total, track, out, overlays }));
    return {
      mp4: await readFile(out),
      seconds: t.total,
      provider: speech.provider,
      voice: speech.voice,
      script: sections.map((s) => s.text),
      dropped: o.stories.length - stories.length,
      failed: speech.failed,
      captions: lines,
      words: scriptWords(sections),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
