import { describe, expect, it } from 'vitest';
import { config } from '../src/config.ts';
import { NarrationText } from '../src/editor.ts';
import {
  captions,
  chunkWords,
  fitSpeech,
  fitStories,
  closingLine,
  editionScript,
  scriptWords,
  sentenceTimes,
  timeline,
  voiceBudget,
  weatherLine,
  type Section,
} from '../src/sabah.ts';
import { SAMPLE_STORIES, SAMPLE_WEATHER } from '../src/sample.ts';
import { synthesize, type Speech, type Voice } from '../src/tts/index.ts';
import { wordsFromAlignment } from '../src/tts/elevenlabs.ts';
import type { Story } from '../src/editor.ts';

const words = (n: number) => Array.from({ length: n }, (_, i) => `kelime${i}`).join(' ');
const story = (narration: string): Story => ({ ...SAMPLE_STORIES[0]!, narration });

describe('narration length', () => {
  it('accepts 2–3 short sentences and rejects too short or too long texts', () => {
    expect(NarrationText.safeParse('Ring hattında bakım var. Cumartesi ve pazar trenler kısmen çalışmayacak, otobüs seferleri planlanıyor.').success).toBe(true);
    expect(NarrationText.safeParse('Bilet pahalanıyor.').success).toBe(false);
    expect(NarrationText.safeParse(words(config.sabah.storyWords.max + 1)).success).toBe(false);
  });

  it('builds greeting, weather, stories and closing, and stays within the word limit', () => {
    const sections = editionScript({ stories: SAMPLE_STORIES.slice(0, 3), isoDate: '2026-12-17', weather: SAMPLE_WEATHER });
    expect(sections.map((s) => s.kind)).toEqual(['greeting', 'weather', 'story', 'story', 'story', 'closing']);
    expect(sections[0]!.text).toBe('Günaydın Berlin!');
    expect(sections.at(-1)!.text).toBe(closingLine('sabah', '2026-12-17'));
    expect(scriptWords(sections)).toBeLessThanOrEqual(config.sabah.maxWords);
  });

  it('drops the last stories when the script is over the word limit, never below the minimum', () => {
    const long = [story(words(35)), story(words(35)), story(words(35)), story(words(35))];
    const build = (s: Story[]) => editionScript({ stories: s, isoDate: '2026-12-17', weather: SAMPLE_WEATHER });
    const fitted = fitStories(long, build);
    expect(fitted.stories.length).toBe(3);
    expect(scriptWords(fitted.sections)).toBeLessThanOrEqual(config.sabah.maxWords);
    const huge = [story(words(200)), story(words(200)), story(words(200))];
    expect(fitStories(huge, build).stories.length).toBe(config.minStoryCount);
  });
});

describe('evening script', () => {
  const evening = { ...SAMPLE_WEATHER, when: 'yarın' as const };

  it('greets for the evening, tells tomorrow’s weather and closes for the night', () => {
    const texts = editionScript({ stories: SAMPLE_STORIES.slice(0, 2), isoDate: '2026-12-22', look: 'aksam', weather: evening }).map((s) => s.text);
    expect(texts[0]).toBe('İyi akşamlar Berlin!');
    expect(texts[1]).toBe('Yarın en yüksek sıcaklık 6 derece, öğleden sonra yağmur bekleniyor, şemsiyenizi unutmayın.');
    expect(texts.at(-1)).toMatch(/sabah/);
    expect(weatherLine({ ...evening, condition: 'Kapalı', hours: evening.hours.map((h) => ({ ...h, icon: 'cloudy' as const })) })).toBe('Yarın hava gün boyu kapalı, en yüksek sıcaklık 6 derece.');
  });

  it('picks the closing by date, then weekday, then by turns', () => {
    expect(closingLine('aksam', '2026-12-31')).toMatch(/Mutlu yıllar/);
    expect(closingLine('aksam', '2026-12-25')).toMatch(/hafta sonları/); // Friday
    expect(closingLine('sabah', '2026-12-28')).toMatch(/güzel bir hafta/); // Monday
    expect(new Set(['2026-12-22', '2026-12-23', '2026-12-24'].map((d) => closingLine('sabah', d))).size).toBe(3);
    expect(closingLine('hafta', '2026-12-27')).toMatch(/^Haftanın özeti/);
  });
});

describe('weather line', () => {
  it('names the afternoon rain and the umbrella, from the numbers only', () => {
    expect(weatherLine(SAMPLE_WEATHER)).toBe('Bugün hava 3 derece, öğleden sonra yağmur bekleniyor, şemsiyenizi unutmayın.');
  });

  it('says minus degrees in words and warns about slippery roads', () => {
    const cold = { ...SAMPLE_WEATHER, lead: -4, low: -6, high: 1, hours: SAMPLE_WEATHER.hours.map((h) => ({ ...h, icon: 'cloudy' as const })), condition: 'Kapalı' };
    expect(weatherLine(cold)).toBe('Bugün hava eksi 4 derece, gün boyu kapalı, en yüksek 1 derece, yollar kaygan olabilir, dikkatli olun.');
  });
});

const fakeSpeech = (provider: Speech['provider']): Speech => ({ mp3: Buffer.from('x'), seconds: 10, words: null, provider, voice: provider });
const voice = (name: Voice['name'], o: { available?: boolean; fails?: boolean }): Voice & { calls: number } => {
  const v = {
    name,
    calls: 0,
    available: () => o.available ?? true,
    synthesize: async () => {
      v.calls++;
      if (o.fails) throw new Error(`${name} down`);
      return fakeSpeech(name);
    },
  };
  return v;
};

describe('voice fallback', () => {
  it('uses the primary voice when it works', async () => {
    const a = voice('elevenlabs', {});
    const b = voice('gemini', {});
    const out = await synthesize('metin', [a, b]);
    expect(out.provider).toBe('elevenlabs');
    expect(b.calls).toBe(0);
    expect(out.failed).toEqual([]);
  });

  it('falls back to the other voice and says why', async () => {
    const out = await synthesize('metin', [voice('elevenlabs', { fails: true }), voice('gemini', {})]);
    expect(out.provider).toBe('gemini');
    expect(out.failed).toEqual([{ provider: 'elevenlabs', error: 'elevenlabs down' }]);
  });

  it('skips a voice without a key, and fails clearly when nothing can read', async () => {
    const out = await synthesize('metin', [voice('elevenlabs', { available: false }), voice('gemini', {})]);
    expect(out.provider).toBe('gemini');
    expect(out.failed).toEqual([]);
    await expect(synthesize('metin', [voice('elevenlabs', { fails: true }), voice('gemini', { fails: true })])).rejects.toThrow(/elevenlabs down.*gemini down/);
    await expect(synthesize('metin', [voice('elevenlabs', { available: false })])).rejects.toThrow(/Ses servisi yok/);
  });
});

describe('subtitle timing', () => {
  const sections: Section[] = [
    { kind: 'greeting', text: 'Günaydın Berlin!', slide: 0 },
    { kind: 'story', text: 'Bir iki üç dört. Beş altı yedi sekiz dokuz on.', slide: 1 },
    { kind: 'closing', text: 'İyi günler.', slide: 0 },
  ];

  it('places sentences by word timings when the voice gives them', () => {
    const tokens = sections.flatMap((s) => s.text.split(' '));
    const timed = tokens.map((word, i) => ({ word, start: i * 0.5, end: i * 0.5 + 0.4 }));
    const sentences = sentenceTimes(sections, 9, timed);
    expect(sentences.map((s) => [s.start, s.end])).toEqual([
      [0, 0.9],
      [1, 2.9],
      [3, 5.9],
      [6, 6.9],
    ]);
    const lines = captions(sentences, 4);
    // "Beş altı yedi sekiz dokuz on." splits 3 + 3, each from its own words.
    expect(lines.filter((l) => l.section === 1).map((l) => [l.text, l.start])).toEqual([
      ['Bir iki üç dört.', 1],
      ['Beş altı yedi', 3],
      ['sekiz dokuz on.', 4.5],
    ]);
  });

  it('estimates by sentence length when there are no timings, filling the audio', () => {
    const sentences = sentenceTimes(sections, 12, null);
    expect(sentences[0]!.start).toBe(0);
    for (let i = 1; i < sentences.length; i++) expect(sentences[i]!.start).toBeGreaterThan(sentences[i - 1]!.end - 1e-9);
    // The longest sentence gets the most time.
    const len = sentences.map((s) => s.end - s.start);
    expect(Math.max(...len)).toBe(len[2]);
    expect(sentences.at(-1)!.end).toBeLessThanOrEqual(12);
  });

  it('keeps every line on screen, never overlapping, no flicker between close lines', () => {
    const lines = captions(sentenceTimes(sections, 12, null));
    for (let i = 0; i < lines.length - 1; i++) {
      const gap = lines[i + 1]!.start - lines[i]!.end;
      expect(gap).toBeGreaterThanOrEqual(-1e-9);
      // A blank shorter than half a second would flicker.
      expect(gap < 1e-9 || gap >= 0.45).toBe(true);
    }
    expect(lines.every((l) => l.end - l.start >= 0.5)).toBe(true);
  });

  it('breaks lines at a comma when one is near', () => {
    const tokens = 'Bugün hava 3 derece, öğleden sonra yağmur bekleniyor, şemsiyenizi unutmayın.'.split(' ');
    expect(chunkWords(tokens, 7).map(([, c]) => c.join(' '))).toEqual(['Bugün hava 3 derece,', 'öğleden sonra yağmur bekleniyor, şemsiyenizi unutmayın.']);
  });

  it('turns ElevenLabs character timings into words', () => {
    const chars = [...'Merhaba Berlin'];
    const out = wordsFromAlignment({
      characters: chars,
      starts: chars.map((_, i) => i * 0.1),
      ends: chars.map((_, i) => i * 0.1 + 0.1),
    });
    expect(out.map((w) => w.word)).toEqual(['Merhaba', 'Berlin']);
    expect(out[1]!.start).toBeCloseTo(0.8);
    expect(out[1]!.end).toBeCloseTo(1.4);
  });
});

describe('60-second limit', () => {
  const sections = editionScript({ stories: SAMPLE_STORIES.slice(0, 3), isoDate: '2026-12-17', weather: SAMPLE_WEATHER });

  it('cuts slides on the parts and ends inside the limit', () => {
    const seconds = voiceBudget();
    const t = timeline(sections, sentenceTimes(sections, seconds, null), seconds);
    expect(t.shots).toEqual([0, 1, 2, 3, 4, 0]);
    expect(t.total).toBeLessThanOrEqual(config.sabah.maxSeconds);
    expect(t.total).toBeLessThan(60);
    // Each slide ends after the next has faded in, and the last ends with the video.
    t.starts.forEach((s, i) => expect(s + t.durations[i]!).toBeGreaterThan(t.starts[i + 1] ?? 0));
    expect(t.starts.at(-1)! + t.durations.at(-1)!).toBeCloseTo(t.total);
  });

  it('leaves speech under the budget as it is and refuses what a small speed-up cannot fit', async () => {
    const speech = { ...fakeSpeech('gemini'), seconds: voiceBudget() - 1, failed: [] };
    expect(await fitSpeech(speech)).toBe(speech);
    expect(await fitSpeech({ ...speech, seconds: voiceBudget() * (config.sabah.maxSpeedUp + 0.05) })).toBeNull();
  });
});

