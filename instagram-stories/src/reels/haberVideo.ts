import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from '../config.ts';
import { ffmpeg, narrationTrack } from '../narration.ts';
import { newsReelHtml, type TimedScene } from '../render/haberReel.ts';
import { mixArgs, readFile, renderPage, tmpDir } from '../render/sesli.ts';
import { captions, sentenceTimes, type Section } from '../sabah.ts';
import { fakeVoice, synthesize, type Speech, type Voice } from '../tts/index.ts';
import type { NewsReel } from './haber.ts';
import { showsGerman } from './plan.ts';

/* Reads the script, draws the scenes on the voice's own timing and mixes the bulletin music under it. */

const LEAD = 0.4;
const TAIL = 2.2;

/** Scene and word times in the video, from the speech. */
export function timedScenes(reel: NewsReel, speech: Pick<Speech, 'seconds' | 'words'>): { scenes: TimedScene[]; total: number } {
  const sections: Section[] = reel.scenes.map((s, i) => ({ kind: 'story', text: s.line, slide: i }));
  const spoken = captions(sentenceTimes(sections, speech.seconds, speech.words), 99);
  const total = LEAD + speech.seconds + TAIL;
  const words = reel.scenes.map((_, i) => spoken.filter((c) => c.section === i).flatMap((c) => c.words.map((w) => ({ text: w.text, at: LEAD + w.start }))));
  // A scene opens a breath before its first word.
  const starts = words.map((w, i) => (i === 0 ? 0 : Math.max(0, w[0]!.at - 0.35)));
  return { scenes: reel.scenes.map((s, i) => ({ ...s, words: words[i]!, start: starts[i]!, end: starts[i + 1] ?? total })), total };
}

export async function newsVideo(reel: NewsReel, isoDate: string, voices?: Voice[]): Promise<{ mp4: Buffer; cover: Buffer; seconds: number; warnings: string[] }> {
  const script = reel.scenes.map((s) => s.line).join(' ');
  const warnings: string[] = [];
  let silentRead = false;
  // The sentences stand on the screen, so the Reel also works with music alone.
  const speech: Speech = await synthesize(script, voices).catch((err: Error) => {
    warnings.push(`Ses üretilemedi, yalnızca müzik ve yazı var: ${err.message}`);
    silentRead = true;
    return fakeVoice({ timed: true }).synthesize(script);
  });
  const { scenes, total } = timedScenes(reel, speech);
  if (total > config.reels.maxSeconds) throw new Error(`Haber Reels'i ${total.toFixed(0)} saniye, sınır ${config.reels.maxSeconds}`);
  const track = await narrationTrack('aksam');
  return tmpDir(async (dir) => {
    const [video, voice, out, cover] = ['v.mp4', 'ses.mp3', 'haber.mp4', 'kapak.jpg'].map((f) => join(dir, f)) as [string, string, string, string];
    await writeFile(voice, speech.mp3);
    await renderPage(newsReelHtml({ scenes, total, isoDate, german: showsGerman(isoDate), sources: reel.sources }), total, video, 30);
    await ffmpeg(mixArgs({ video, voice, lead: LEAD, track, total, out, ...(silentRead ? { musicVolume: 0.8 } : {}) }));
    await ffmpeg(['-y', '-loglevel', 'error', '-i', video, '-frames:v', '1', '-q:v', '2', cover]);
    return { mp4: await readFile(out), cover: await readFile(cover), seconds: total, warnings };
  });
}
