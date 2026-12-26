import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { captionProblems } from '../events/caption.ts';
import { jpegSize } from '../karusel/takvim.ts';

/*
 * Reels finished by hand, one folder per day: reels-hazir/2026-12-29/ with
 * reel.json (title, time, caption), reel.mp4 and kapak.jpg. They go out exactly
 * as they are, in place of an automatic Reel of that day, and only after a yes.
 */

export const READY_DIR = fileURLToPath(new URL('../../reels-hazir/', import.meta.url));

/** Telegram bots cannot send larger files, so the editor would never see it. */
const MAX_BYTES = 50 * 1024 * 1024;

const Meta = z.strictObject({
  baslik: z.string().min(1),
  /** Berlin time; the date is the folder's name. */
  saat: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'saat SS:DD olmalı'),
  aciklama: z.string().min(1),
  /** What to look at again before saying yes, shown in the preview. */
  kontrol: z.string().min(1).optional(),
});

export interface ReadyReel {
  isoDate: string;
  title: string;
  hour: number;
  minute: number;
  caption: string;
  check: string;
  videoPath: string;
  coverPath: string;
}

function readReady(dir: string, isoDate: string): ReadyReel {
  if (!z.iso.date().safeParse(isoDate).success) throw new Error('klasör adı 2026-12-29 biçiminde olmalı');
  const root = `${dir}${isoDate}/`;
  const parsed = Meta.safeParse(JSON.parse(readFileSync(`${root}reel.json`, 'utf8')));
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.') || 'reel.json'}: ${i.message}`).join('; '));
  const [videoPath, coverPath] = [`${root}reel.mp4`, `${root}kapak.jpg`];
  if (!existsSync(videoPath)) throw new Error('reel.mp4 yok');
  if (statSync(videoPath).size > MAX_BYTES) throw new Error('reel.mp4 50 MB’den büyük, Telegram’a gitmez');
  const size = existsSync(coverPath) ? jpegSize(readFileSync(coverPath)) : null;
  if (size?.width !== 1080 || size.height !== 1920) throw new Error('kapak.jpg 1080×1920 JPEG değil');
  const problems = captionProblems(parsed.data.aciklama);
  if (problems.length > 0) throw new Error(problems.join('; '));
  const [hour, minute] = parsed.data.saat.split(':').map(Number) as [number, number];
  return { isoDate, title: parsed.data.baslik, hour, minute, caption: parsed.data.aciklama, check: parsed.data.kontrol ?? 'video ve açıklama doğru mu?', videoPath, coverPath };
}

/** All valid ones by date; a broken folder is reported and never stops the others. */
export function loadReady(dir: string = READY_DIR): { reels: Map<string, ReadyReel>; problems: string[] } {
  const reels = new Map<string, ReadyReel>();
  const problems: string[] = [];
  const folders = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];
  for (const folder of folders) {
    try {
      reels.set(folder, readReady(dir, folder));
    } catch (err) {
      problems.push(`${folder}: ${(err as Error).message}`);
    }
  }
  return { reels, problems };
}

let cached: Map<string, ReadyReel> | undefined;

export function readyReel(isoDate: string): ReadyReel | null {
  if (!cached) {
    const { reels, problems } = loadReady();
    problems.forEach((p) => console.warn(`Ready Reel left out: ${p}`));
    cached = reels;
  }
  return cached.get(isoDate) ?? null;
}
