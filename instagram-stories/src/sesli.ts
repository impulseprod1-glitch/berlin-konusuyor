import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.ts';
import type { Story } from './editor.ts';
import { narrationTrack } from './narration.ts';
import { loadPool } from './images.ts';
import { mixArgs, readFile, renderPage, tmpDir, videoPage, type Line, type Scene, type Variant } from './render/sesli.ts';
import { ffmpeg } from './narration.ts';
import { captions, morningScript, sentenceTimes, timeline, type Section } from './sabah.ts';
import type { Speech } from './tts/index.ts';
import type { Weather } from './weather.ts';

/*
 * The motion version of the morning video (src/render/sesli.ts): opening
 * card with the weather, one full-screen photo and headline per story, a
 * brand card at the end, the read sentence as karaoke subtitle.
 */

const CATEGORY_NAME = { BERLİN: 'Berlin', ALMANYA: 'Almanya', DÜNYA: 'Dünya' } as const;

/** On-screen headline: the short title when the editor gave one, else the headline. */
export const screenTitle = (s: Story) => s.title ?? s.headline;

/** A morning photo for the opening card, stable for the day. */
export function morningPhoto(isoDate: string, pool = loadPool()): string | undefined {
  const morning = pool.filter((p) => /sabah/i.test(p.path)).map((p) => p.path).sort();
  if (morning.length === 0) return undefined;
  const day = Math.floor(Date.parse(`${isoDate}T12:00:00Z`) / 86_400_000);
  return morning[day % morning.length];
}

/** Sections with their own shot each: opening (greeting + weather), every story, closing card. */
export function motionSections(o: { stories: Story[]; isoDate: string; weather?: Weather }): Section[] {
  return morningScript({ ...o, hasWeatherSlide: false }).map((s) => (s.kind === 'closing' ? { ...s, slide: o.stories.length + 1 } : s));
}

export function motionScenes(o: { sections: Section[]; speech: Pick<Speech, 'seconds' | 'words'>; stories: Story[]; isoDate: string; weather?: Weather; coverImage?: string }): {
  scenes: Scene[];
  lines: Line[];
  total: number;
} {
  const lead = config.sabah.leadSeconds;
  const sentences = sentenceTimes(o.sections, o.speech.seconds, o.speech.words);
  const t = timeline(o.sections, sentences, o.speech.seconds);
  const scenes: Scene[] = t.shots.map((shot, i) => {
    const start = t.starts[i]!;
    const end = t.starts[i + 1] ?? t.total;
    if (shot === 0)
      return { kind: 'open', start, end, isoDate: o.isoDate, ...(o.coverImage ? { image: o.coverImage } : {}), ...(o.weather ? { weather: { lead: o.weather.lead, icon: o.weather.icon, condition: o.weather.condition } } : {}) };
    const story = o.stories[shot - 1];
    if (!story) return { kind: 'close', start, end };
    return {
      kind: 'story',
      start,
      end,
      ...(story.image ? { image: story.image } : {}),
      title: screenTitle(story),
      label: story.kicker ? `${CATEGORY_NAME[story.category]} · ${story.kicker}` : CATEGORY_NAME[story.category],
      index: shot - 1,
      total: o.stories.length,
      sources: story.sources,
    };
  });
  const lines = captions(sentences).map((c) => ({
    start: lead + c.start,
    end: lead + c.end,
    words: c.words.map((w) => ({ text: w.text, start: lead + w.start, end: lead + w.end })),
  }));
  return { scenes, lines, total: t.total };
}

/** Speech + script → finished MP4 in one variant. */
export async function renderMotion(o: {
  variant: Variant;
  sections: Section[];
  speech: Speech;
  stories: Story[];
  isoDate: string;
  weather?: Weather;
  slot?: string;
}): Promise<{ mp4: Buffer; seconds: number }> {
  const coverImage = morningPhoto(o.isoDate);
  const { scenes, lines, total } = motionScenes({ ...o, ...(coverImage ? { coverImage } : {}) });
  const html = videoPage({ variant: o.variant, scenes, lines, karaoke: Boolean(o.speech.words) });
  const track = await narrationTrack(o.slot ?? 'sabah');
  return tmpDir(async (dir) => {
    const silent = join(dir, 'v.mp4');
    const voice = join(dir, 'ses.mp3');
    const out = join(dir, 'sabah.mp4');
    await writeFile(voice, o.speech.mp3);
    await renderPage(html, total, silent);
    await ffmpeg(mixArgs({ video: silent, voice, lead: config.sabah.leadSeconds, track, total, out }));
    return { mp4: await readFile(out), seconds: total };
  });
}
