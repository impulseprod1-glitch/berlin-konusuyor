import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { config } from '../config.ts';

/*
 * Music for a feed carousel. The API cannot attach a song to a carousel, but
 * every card may be a video: each card becomes a short MP4 of its image with
 * its own piece of one track. Instagram starts a card's video from the top
 * when it is swiped to and repeats it, so the cuts lie on bar lines: the next
 * card picks up where this one ended, and a repeat stays in time.
 */

const run = promisify(execFile);

/** Carousel-only tracks first; the stories' tracks may be used as well. */
const TRACK_DIRS = ['../../assets/karusel-muzik/', '../../assets/muzik/'].map((d) => fileURLToPath(new URL(d, import.meta.url)));

export interface CarouselMusic {
  /** "aksam-baglamasi" */
  track: string;
  path: string;
  /** Seconds in the track: card i plays from cuts[i] to cuts[i + 1]. */
  cuts: number[];
}

export function trackPath(name: string): string | null {
  return TRACK_DIRS.map((d) => `${d}${name}.mp3`).find((p) => existsSync(p)) ?? null;
}

/** H.264 + AAC at the image's own 1080×1350; the still is encoded finely because the cards are mostly text. */
export function cardArgs(o: { image: string; track: string; from: number; to: number; last: boolean; out: string }): string[] {
  const duration = Math.round((o.to - o.from) * 1000) / 1000;
  // Short enough not to be heard as a gap; the last card may fade like an ending.
  const fadeOut = o.last ? 1.2 : 0.2;
  return [
    '-y', '-loglevel', 'error',
    '-loop', '1', '-framerate', '30', '-i', o.image,
    '-ss', String(o.from), '-i', o.track,
    '-t', String(duration),
    '-map', '0:v', '-map', '1:a',
    // JPEG is full range; without the conversion players show the colours washed out or too dark.
    '-vf', 'scale=1080:1350:out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '15', '-tune', 'stillimage', '-r', '30',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2',
    '-af', `volume=${config.music.volume},afade=t=in:st=0:d=0.03,afade=t=out:st=${Math.round((duration - fadeOut) * 1000) / 1000}:d=${fadeOut}`,
    '-movflags', '+faststart',
    o.out,
  ];
}

/** One MP4 per image, in order. */
export async function cardVideos(images: string[], music: CarouselMusic): Promise<Buffer[]> {
  const dir = await mkdtemp(join(tmpdir(), 'karusel-video-'));
  try {
    const videos: Buffer[] = [];
    for (const [i, image] of images.entries()) {
      const out = join(dir, `${i}.mp4`);
      await run('ffmpeg', cardArgs({ image, track: music.path, from: music.cuts[i]!, to: music.cuts[i + 1]!, last: i === images.length - 1, out }), { maxBuffer: 16 * 1024 * 1024 });
      videos.push(await readFile(out));
    }
    return videos;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
