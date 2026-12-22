import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { captionProblems } from '../events/caption.ts';
import { localParts, turkishDate, zonedTime } from '../time.ts';
import { trackPath, type CarouselMusic } from './muzik.ts';

/*
 * The calendar of finished feed posts. Each post is a folder under
 * karuseller/: karusel.json (date, time, caption) and its slides 01.jpg …
 * 10.jpg. Nothing is generated here; the folder is exactly what goes out.
 */

export const CAROUSEL_DIR = fileURLToPath(new URL('../../karuseller/', import.meta.url));

/** Instagram takes at most ten images per carousel; one image is a plain photo post. */
const MAX_SLIDES = 10;
const SIZE = { width: 1080, height: 1350 };
/** "K05-etkinlik-duellosu": the code before the dash is what the Telegram commands use. */
const FOLDER = /^(K\d{2,3})-[a-z0-9-]+$/;

const Meta = z.strictObject({
  baslik: z.string().min(1),
  /** Berlin date and time. Without them the post is only started by hand (evergreen or weather-bound posts). */
  tarih: z.iso.date().optional(),
  saat: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'saat SS:DD olmalı').optional(),
  aciklama: z.string().min(1),
  /** Comment the editor pins by hand after publishing. */
  yorum: z.string().optional(),
  /** What must be checked again before approving, shown in the preview. */
  kontrol: z.string().optional(),
  /** Track (file name without .mp3) and where it is cut: one more cut than cards, in seconds. */
  muzik: z.strictObject({ parca: z.string().regex(/^[a-z0-9-]+$/), kesimler: z.array(z.number().min(0)) }).optional(),
}).refine((m) => !m.tarih === !m.saat, 'tarih ve saat birlikte verilmeli');

export interface CarouselPost {
  /** "K05" */
  code: string;
  title: string;
  isoDate?: string;
  publishAt?: Date;
  caption: string;
  comment?: string;
  check?: string;
  /** With music every card goes out as a video. */
  music?: CarouselMusic;
  slides: { name: string; path: string }[];
  /** Changes with every edit, so an approval only counts for what was shown. */
  hash: string;
}

/** Pixel size from the JPEG's frame header; null when it is not a JPEG. */
export function jpegSize(b: Buffer): { width: number; height: number } | null {
  if (b.length < 4 || b.readUInt16BE(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}

/** Instagram takes carousel videos of 3 to 60 seconds. */
function readMusic(m: { parca: string; kesimler: number[] }, slides: number): CarouselMusic {
  const path = trackPath(m.parca);
  if (!path) throw new Error(`müzik bulunamadı: ${m.parca}.mp3`);
  if (slides < 2) throw new Error('müzik en az iki kare ister');
  if (m.kesimler.length !== slides + 1) throw new Error(`${slides} kare için ${slides + 1} müzik kesimi gerekir, ${m.kesimler.length} var`);
  if (m.kesimler.slice(1).some((to, i) => to - m.kesimler[i]! < 3 || to - m.kesimler[i]! > 60)) throw new Error('her kartın müziği 3–60 saniye olmalı');
  return { track: m.parca, path, cuts: m.kesimler };
}

function readPost(dir: string, folder: string): CarouselPost {
  const code = folder.match(FOLDER)?.[1];
  if (!code) throw new Error('klasör adı K05-kisa-ad biçiminde olmalı');
  const root = `${dir}${folder}/`;
  const raw = readFileSync(`${root}karusel.json`, 'utf8');
  const parsed = Meta.safeParse(JSON.parse(raw));
  if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.') || 'karusel.json'}: ${i.message}`).join('; '));
  const meta = parsed.data;

  const files = readdirSync(root).filter((f) => f.endsWith('.jpg')).sort();
  if (files.length === 0 || files.length > MAX_SLIDES) throw new Error(`${files.length} kare var (1–${MAX_SLIDES} olmalı)`);
  const hash = createHash('sha256').update(raw);
  files.forEach((f, i) => {
    if (f !== `${String(i + 1).padStart(2, '0')}.jpg`) throw new Error(`kareler 01.jpg, 02.jpg … olmalı, bulunan: ${f}`);
    const data = readFileSync(root + f);
    const size = jpegSize(data);
    if (size?.width !== SIZE.width || size.height !== SIZE.height) throw new Error(`${f} ${SIZE.width}×${SIZE.height} JPEG değil`);
    hash.update(data);
  });
  const problems = captionProblems(meta.aciklama);
  if (problems.length > 0) throw new Error(problems.join('; '));

  const music = meta.muzik && readMusic(meta.muzik, files.length);
  if (music) hash.update(readFileSync(music.path));

  const [hour, minute] = (meta.saat ?? '').split(':').map(Number);
  return {
    code,
    title: meta.baslik,
    ...(meta.tarih ? { isoDate: meta.tarih, publishAt: zonedTime(meta.tarih, hour!, minute!) } : {}),
    caption: meta.aciklama,
    ...(meta.yorum ? { comment: meta.yorum } : {}),
    ...(meta.kontrol ? { check: meta.kontrol } : {}),
    ...(music ? { music } : {}),
    slides: files.map((f) => ({ name: f.replace('.jpg', ''), path: root + f })),
    hash: hash.digest('hex').slice(0, 16),
  };
}

/** All valid posts, soonest first; a broken folder is reported and never stops the others. */
export function loadCarousels(dir: string = CAROUSEL_DIR): { posts: CarouselPost[]; problems: string[] } {
  const posts: CarouselPost[] = [];
  const problems: string[] = [];
  const folders = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];
  for (const folder of folders) {
    try {
      const post = readPost(dir, folder);
      if (posts.some((p) => p.code === post.code)) throw new Error(`${post.code} iki kez kullanılmış`);
      posts.push(post);
    } catch (err) {
      problems.push(`${folder}: ${(err as Error).message}`);
    }
  }
  return { posts: posts.sort((a, b) => (a.publishAt?.getTime() ?? Infinity) - (b.publishAt?.getTime() ?? Infinity) || a.code.localeCompare(b.code)), problems };
}

/** "26 Aralık 2026 Cumartesi 11:00", or null for a post without a date. */
export function timeLabel(post: CarouselPost): string | null {
  if (!post.isoDate || !post.publishAt) return null;
  const { date, weekday } = turkishDate(post.isoDate);
  return `${date} ${weekday} ${clock(post.publishAt)}`;
}

export function clock(d: Date): string {
  const p = localParts(d);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}
