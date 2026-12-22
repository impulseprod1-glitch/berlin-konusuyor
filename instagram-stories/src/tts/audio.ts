import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/* ffmpeg helpers for the voices: WAV → MP3, silence, duration, tempo. */

export function run(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d: Buffer) => (out += d.toString()));
    p.stderr.on('data', (d: Buffer) => (err += d.toString()));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} exited ${code}: ${err.slice(-300)}`))));
  });
}

/** Runs ffmpeg with `input` written to a temp file; returns the file it wrote. */
async function transform(input: Buffer | null, ext: string, args: (inFile: string, outFile: string) => string[]): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'story-tts-'));
  try {
    const inFile = join(dir, `in.${ext}`);
    if (input) await writeFile(inFile, input);
    const outFile = join(dir, 'out.mp3');
    await run('ffmpeg', ['-y', '-loglevel', 'error', ...args(inFile, outFile)]);
    return await readFile(outFile);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export const wavToMp3 = (wav: Buffer) => transform(wav, 'wav', (i, o) => ['-i', i, '-c:a', 'libmp3lame', '-b:a', '128k', '-ar', '44100', o]);

export const silentMp3 = (seconds: number) =>
  transform(null, 'none', (_, o) => ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono', '-t', seconds.toFixed(3), '-c:a', 'libmp3lame', '-b:a', '64k', o]);

/** Plays the audio `factor` times faster, pitch kept (atempo). */
export const speedUp = (mp3: Buffer, factor: number) => transform(mp3, 'mp3', (i, o) => ['-i', i, '-filter:a', `atempo=${factor.toFixed(4)}`, '-c:a', 'libmp3lame', '-b:a', '128k', o]);

export async function audioSeconds(audio: Buffer, ext = 'mp3'): Promise<number> {
  const dir = await mkdtemp(join(tmpdir(), 'story-probe-'));
  try {
    const file = join(dir, `a.${ext}`);
    await writeFile(file, audio);
    const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]);
    const s = Number(out.trim());
    if (!Number.isFinite(s) || s <= 0) throw new Error('ffprobe: no duration');
    return s;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
