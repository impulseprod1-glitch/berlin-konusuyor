import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { config } from './config.ts';
import type { RenderedSlide } from './render/render.ts';

/*
 * Optional background music. The Instagram API cannot attach a track from
 * the in-app music library, so the audio is burned into each story: every
 * rendered slide becomes a short MP4 whose sound continues where the previous
 * slide's stopped. Without a track in assets/muzik/ (or without ffmpeg) the
 * edition is published as plain images, exactly as before.
 */

const run = promisify(execFile);

export const MUSIC_DIR = fileURLToPath(new URL('../assets/muzik/', import.meta.url));
const AUDIO = /\.(mp3|m4a|aac|wav|ogg|flac)$/i;

/**
 * `<slot>.*` (e.g. sabah.mp3) wins; otherwise any track in the folder,
 * alphabetically first, so the choice is stable between prepare and publish.
 */
export function pickTrack(files: string[], slot: string): string | null {
  const audio = files.filter((f) => AUDIO.test(f)).sort();
  const own = audio.find((f) => f.toLowerCase().startsWith(`${slot.toLowerCase()}.`));
  // anlatim.* is the bed under the narrated edition, never a fallback for the others.
  return own ?? audio.find((f) => !f.toLowerCase().startsWith(`${NARRATION_TRACK}.`)) ?? null;
}

/** File name (without extension) of the optional track under the narrated edition. */
export const NARRATION_TRACK = 'anlatim';

/** `anlatim.*` if there is one, else the edition's own track. */
export function pickNarrationTrack(files: string[], slot: string): string | null {
  const audio = files.filter((f) => AUDIO.test(f)).sort();
  return audio.find((f) => f.toLowerCase().startsWith(`${NARRATION_TRACK}.`)) ?? pickTrack(files, slot);
}

export async function findTrack(slot: string, dir = MUSIC_DIR, pick = pickTrack): Promise<string | null> {
  const files = await readdir(dir).catch(() => [] as string[]);
  const file = pick(files, slot);
  return file ? join(dir, file) : null;
}

/** Seconds each slide is shown: the cover shorter, the news slides long enough to read. */
export function slideDurations(count: number): number[] {
  return Array.from({ length: count }, (_, i) => (i === 0 ? config.music.coverSeconds : config.music.slideSeconds));
}

/** Where in the track each slide starts, so the music runs on across slides and loops at its end. */
export function audioOffsets(durations: number[], trackSeconds: number): number[] {
  let at = 0;
  return durations.map((d) => {
    const start = trackSeconds > 0 ? at % trackSeconds : 0;
    at += d;
    return Math.round(start * 1000) / 1000;
  });
}

/** H.264 + AAC in an MP4 at 1080x1920/30 fps: the format Instagram accepts for stories. */
export function ffmpegArgs(o: { image: string; track: string; offset: number; duration: number; out: string }): string[] {
  const fade = config.music.fadeSeconds;
  const vol = config.music.volume;
  return [
    '-y', '-loglevel', 'error',
    '-loop', '1', '-framerate', '30', '-i', o.image,
    '-stream_loop', '-1', '-ss', String(o.offset), '-i', o.track,
    '-t', String(o.duration),
    '-map', '0:v', '-map', '1:a',
    '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-r', '30',
    '-vf', 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2',
    '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
    '-af', `volume=${vol},afade=t=in:st=0:d=${fade},afade=t=out:st=${Math.max(0, o.duration - fade)}:d=${fade}`,
    '-movflags', '+faststart',
    o.out,
  ];
}

/**
 * Animated stories: JPEG frames arrive on stdin (image2pipe), the track is
 * mixed in from `offset`. Without a track the video is silent.
 */
export function animationArgs(o: { fps: number; duration: number; track: string | null; offset: number; out: string }): string[] {
  const fade = 0.6;
  const vol = config.music.volume;
  const audio = o.track
    ? [
        '-stream_loop', '-1', '-ss', String(o.offset), '-i', o.track,
        '-map', '0:v', '-map', '1:a',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2',
        '-af', `volume=${vol},afade=t=in:st=0:d=0.3,afade=t=out:st=${Math.max(0, o.duration - fade)}:d=${fade}`,
      ]
    : [];
  return [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(o.fps), '-c:v', 'mjpeg', '-i', '-',
    ...audio,
    '-t', String(o.duration),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(o.fps),
    '-movflags', '+faststart',
    o.out,
  ];
}

export async function ffmpegAvailable(): Promise<boolean> {
  try {
    await run('ffmpeg', ['-version']);
    return true;
  } catch {
    return false;
  }
}

export async function trackSeconds(track: string): Promise<number> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', track]);
  const seconds = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`Could not read the length of ${track}`);
  return seconds;
}

export interface StoryVideo {
  name: string;
  mp4: Buffer;
}

/** Turns the rendered slides into one MP4 each, the music running on from slide to slide. */
export async function toVideos(rendered: RenderedSlide[], track: string): Promise<StoryVideo[]> {
  const length = await trackSeconds(track);
  const durations = slideDurations(rendered.length);
  const offsets = audioOffsets(durations, length);
  const dir = await mkdtemp(join(tmpdir(), 'story-video-'));
  try {
    const videos: StoryVideo[] = [];
    for (const [i, slide] of rendered.entries()) {
      const offset = offsets[i] ?? 0;
      const duration = durations[i] ?? config.music.slideSeconds;
      const image = join(dir, `${i}.jpg`);
      const out = join(dir, `${i}.mp4`);
      await writeFile(image, slide.jpeg);
      await run('ffmpeg', ffmpegArgs({ image, track, offset, duration, out }), {
        maxBuffer: 16 * 1024 * 1024,
      });
      videos.push({ name: slide.name, mp4: await readFile(out) });
    }
    return videos;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Music is an extra: a missing track, a missing ffmpeg or a failed encode
 * leaves the edition as images and says why, but never stops it.
 */
export async function videosIfMusic(
  rendered: RenderedSlide[],
  slot: string,
): Promise<{ videos: StoryVideo[]; track: string } | { videos: null; reason: string | null }> {
  const track = await findTrack(slot);
  if (!track) return { videos: null, reason: null };
  if (!(await ffmpegAvailable())) return { videos: null, reason: 'ffmpeg bulunamadı' };
  try {
    return { videos: await toVideos(rendered, track), track };
  } catch (err) {
    console.warn(`Music skipped: ${(err as Error).message}`);
    return { videos: null, reason: (err as Error).message.slice(0, 200) };
  }
}
