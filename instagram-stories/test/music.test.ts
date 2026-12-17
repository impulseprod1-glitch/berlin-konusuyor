import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { config } from '../src/config.ts';
import { audioOffsets, ffmpegAvailable, ffmpegArgs, pickNarrationTrack, pickTrack, slideDurations, toVideos } from '../src/music.ts';

const run = promisify(execFile);

describe('pickTrack', () => {
  it('prefers the track named after the edition', () => {
    expect(pickTrack(['imza.mp3', 'aksam.m4a', 'sabah.mp3'], 'aksam')).toBe('aksam.m4a');
  });
  it('falls back to the first audio file and ignores everything else', () => {
    expect(pickTrack(['README.md', 'z.wav', 'b.mp3', '.gitkeep'], 'sabah')).toBe('b.mp3');
  });
  it('returns null without audio', () => {
    expect(pickTrack(['.gitkeep', 'notes.txt'], 'sabah')).toBeNull();
  });
});

describe('timing', () => {
  it('shows the cover shorter than the news slides', () => {
    expect(slideDurations(3)).toEqual([config.music.coverSeconds, config.music.slideSeconds, config.music.slideSeconds]);
  });
  it('continues the track across slides and loops at its end', () => {
    expect(audioOffsets([5, 7, 7, 7], 20)).toEqual([0, 5, 12, 19]);
    expect(audioOffsets([5, 7, 7, 7, 7], 20)).toEqual([0, 5, 12, 19, 6]);
  });
  it('keeps every slide within Instagram story limits', () => {
    for (const d of slideDurations(6)) expect(d).toBeGreaterThanOrEqual(3);
    for (const d of slideDurations(6)) expect(d).toBeLessThanOrEqual(60);
  });
});

describe('ffmpegArgs', () => {
  it('builds an H.264/AAC story clip of the given length from the given offset', () => {
    const args = ffmpegArgs({ image: 'a.jpg', track: 'm.mp3', offset: 12, duration: 7, out: 'o.mp4' });
    expect(args).toEqual(expect.arrayContaining(['-ss', '12', '-t', '7', 'libx264', 'aac', 'yuv420p', '+faststart']));
    expect(args.at(-1)).toBe('o.mp4');
    expect(args.join(' ')).toContain(`afade=t=out:st=${7 - config.music.fadeSeconds}`);
  });
});

describe('toVideos', async () => {
  const hasFfmpeg = await ffmpegAvailable();
  it.skipIf(!hasFfmpeg)('encodes one playable 1080x1920 clip with sound per slide', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'music-test-'));
    try {
      const track = join(dir, 'tone.mp3');
      const image = join(dir, 'slide.jpg');
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=9', track]);
      await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=navy:s=1080x1920', '-frames:v', '1', image]);
      const jpeg = await readFile(image);
      const videos = await toVideos(
        [
          { name: '00-kapak', jpeg, overflow: [] },
          { name: '01-haber', jpeg, overflow: [] },
        ],
        track,
      );
      expect(videos.map((v) => v.name)).toEqual(['00-kapak', '01-haber']);

      const out = join(dir, 'check.mp4');
      await writeFile(out, videos[1]!.mp4);
      const { stdout } = await run('ffprobe', [
        '-v', 'error', '-show_entries', 'stream=codec_name,width,height:format=duration', '-of', 'json', out,
      ]);
      const probe = JSON.parse(stdout) as { streams: { codec_name: string; width?: number; height?: number }[]; format: { duration: string } };
      expect(probe.streams.map((s) => s.codec_name).sort()).toEqual(['aac', 'h264']);
      expect(probe.streams.find((s) => s.codec_name === 'h264')).toMatchObject({ width: 1080, height: 1920 });
      expect(Number(probe.format.duration)).toBeCloseTo(config.music.slideSeconds, 0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('narration track', () => {
  it('uses anlatim.* under the narrated edition, the edition track otherwise', () => {
    expect(pickNarrationTrack(['anlatim.mp3', 'marka.mp3', 'sabah.mp3'], 'sabah')).toBe('anlatim.mp3');
    expect(pickNarrationTrack(['marka.mp3', 'sabah.mp3'], 'sabah')).toBe('sabah.mp3');
  });

  it('never picks anlatim.* as the fallback for card or animated editions', () => {
    expect(pickTrack(['anlatim.mp3', 'marka.mp3'], 'ogle')).toBe('marka.mp3');
    expect(pickTrack(['anlatim.mp3'], 'aksam')).toBeNull();
  });
});
