import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { config } from '../config.ts';
import { trackPath } from '../karusel/muzik.ts';
import { renderPage } from '../render/sesli.ts';
import { takvimReelHtml } from '../render/takvimReel.ts';
import type { ReelEvent } from './icerik.ts';

/* Draws the calendar Reel and puts the week's track under it. */

const run = promisify(execFile);

/** The tracks take turns by calendar week. */
export function trackFor(isoDate: string): { parca: string; ilkVurus: number } {
  const tracks = config.reels.tracks;
  return tracks[Math.floor(Date.parse(`${isoDate}T12:00:00Z`) / (7 * 86_400_000)) % tracks.length]!;
}

export async function reelVideo(events: ReelEvent[], isoDate: string, checkedOn: string): Promise<{ mp4: Buffer; cover: Buffer }> {
  const { html, seconds, coverAt } = takvimReelHtml(events, isoDate, checkedOn);
  const track = trackFor(isoDate);
  const music = trackPath(track.parca);
  if (!music) throw new Error(`müzik bulunamadı: ${track.parca}.mp3`);
  const dir = await mkdtemp(join(tmpdir(), 'takvim-reels-'));
  try {
    const [silent, out, cover] = ['sessiz.mp4', 'takvim.mp4', 'kapak.jpg'].map((f) => join(dir, f)) as [string, string, string];
    await renderPage(html, seconds, silent, 30);
    await run('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-i', silent,
      '-ss', String(track.ilkVurus), '-t', String(seconds), '-i', music,
      '-filter_complex', `[1:a]afade=t=in:st=0:d=0.05,afade=t=out:st=${(seconds - 1.3).toFixed(2)}:d=1.3,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=44100[a]`,
      '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out,
    ]);
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String(coverAt), '-i', silent, '-frames:v', '1', '-q:v', '2', cover]);
    const [mp4, jpeg] = await Promise.all([readFile(out), readFile(cover)]);
    return { mp4, cover: jpeg };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
