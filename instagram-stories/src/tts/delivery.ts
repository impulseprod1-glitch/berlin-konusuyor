import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from './audio.ts';
import { wavSeconds, type Alignment, type Speech } from '../tts.ts';

/*
 * How the edition is read, on top of what the voice service returns. Eleven v4
 * has no speed setting, so the pace is made here: long pauses are shortened
 * first (nothing spoken changes), then the read is brought up to a target pace
 * with the pitch kept. A light EQ takes the boom out and brings consonants forward.
 */

export interface Delivery {
  /** Audio tag put before the text (Eleven v3/v4), e.g. "[confident]". Never spoken, never in the subtitles. */
  tag?: string;
  /** Sent as voice_settings; unset ones stay as stored with the voice. */
  settings?: { stability?: number; similarity_boost?: number; clone_strength?: number };
  /** Pauses longer than this (seconds) are shortened; a quarter of the rest stays, so a full stop still sounds longer than a comma. */
  maxPause: number;
  /** Characters per second (spaces included) the read is brought up to; a faster read is left alone. */
  pace: number;
  /** Never faster than this, or it starts to sound like a machine. */
  maxTempo: number;
  /** ffmpeg filters for the tone; empty = untouched. */
  tone: string;
}

const FRAME = 0.01;

/** Where the samples of a 16-bit mono WAV begin, and their rate. */
function pcmOf(wav: Buffer): { samples: Buffer; rate: number; head: Buffer } {
  const at = wav.indexOf('data', 12, 'ascii') + 8;
  const end = at + Math.min(wav.readUInt32LE(at - 4) || Infinity, wav.length - at);
  return { samples: wav.subarray(at, end - ((end - at) % 2)), rate: wav.readUInt32LE(24), head: wav.subarray(0, at) };
}

/** Silent stretches as [from, to] in seconds: quieter than 38 dB below the loudest frame. */
export function pauses(wav: Buffer): [number, number][] {
  const { samples, rate } = pcmOf(wav);
  const size = Math.round(rate * FRAME);
  const levels: number[] = [];
  for (let i = 0; i + size * 2 <= samples.length; i += size * 2) {
    let sum = 0;
    for (let k = 0; k < size; k++) sum += samples.readInt16LE(i + k * 2) ** 2;
    levels.push(Math.sqrt(sum / size));
  }
  const limit = levels.reduce((a, b) => Math.max(a, b), 0) * 10 ** (-38 / 20);
  const out: [number, number][] = [];
  let from = -1;
  levels.forEach((l, i) => {
    if (l <= limit && from < 0) from = i;
    if (l > limit && from >= 0) {
      if (from > 0) out.push([from * FRAME, i * FRAME]);
      from = -1;
    }
  });
  return out;
}

/** Takes the middle out of long pauses; `map` moves a time from the old audio to the new one. */
export function tightenPauses(wav: Buffer, maxPause: number): { wav: Buffer; map: (t: number) => number } {
  const { samples, rate, head } = pcmOf(wav);
  const cuts = pauses(wav)
    .filter(([a, b]) => b - a > maxPause)
    .map(([a, b]): [number, number] => {
      const keep = maxPause + (b - a - maxPause) * 0.25;
      return [a + keep / 2, b - keep / 2];
    });
  const parts: Buffer[] = [];
  let at = 0;
  for (const [a, b] of cuts) {
    parts.push(samples.subarray(at, Math.round(a * rate) * 2));
    at = Math.round(b * rate) * 2;
  }
  parts.push(samples.subarray(at));
  const body = Buffer.concat(parts);
  const newHead = Buffer.from(head);
  newHead.writeUInt32LE(head.length - 8 + body.length, 4);
  newHead.writeUInt32LE(body.length, head.length - 4);
  const map = (t: number) => t - cuts.reduce((gone, [a, b]) => gone + Math.max(0, Math.min(t, b) - a), 0);
  return { wav: Buffer.concat([newHead, body]), map };
}

/** How much faster a read of `characters` has to run to reach the pace. */
export function tempoFor(characters: number, seconds: number, d: Pick<Delivery, 'pace' | 'maxTempo'>): number {
  return Math.min(d.maxTempo, Math.max(1, d.pace / (characters / seconds)));
}

async function filtered(wav: Buffer, filters: string[]): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'story-delivery-'));
  try {
    await writeFile(join(dir, 'in.wav'), wav);
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(dir, 'in.wav'), '-filter:a', filters.join(','), '-ac', '1', '-c:a', 'pcm_s16le', '-ar', String(wav.readUInt32LE(24)), join(dir, 'out.wav')]);
    return await readFile(join(dir, 'out.wav'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Pauses, pace and tone; the character timings move along, so the subtitles still fit. */
export async function deliver(speech: Speech, text: string, d: Delivery): Promise<Speech & { tempo: number }> {
  const tight = tightenPauses(speech.wav, d.maxPause);
  const tempo = tempoFor(text.length, wavSeconds(tight.wav), d);
  const filters = [...(tempo > 1.005 ? [`atempo=${tempo.toFixed(4)}`] : []), ...(d.tone ? [d.tone] : [])];
  const wav = filters.length > 0 ? await filtered(tight.wav, filters) : tight.wav;
  const move = (t: number) => tight.map(t) / tempo;
  const a = speech.alignment;
  const alignment: Alignment | undefined = a && { characters: a.characters, starts: a.starts.map(move), ends: a.ends.map(move) };
  return { wav, tempo, ...(alignment ? { alignment } : {}) };
}
