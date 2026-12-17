import { config } from './config.ts';
import { env } from './env.ts';

/*
 * Gemini text-to-speech over plain REST (no SDK): one request per clip, WAV
 * back. Unary requests return WAV by default; older models answered with
 * headerless 16-bit PCM ("audio/L16;rate=24000"), which gets a header here.
 */

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface SpeakOptions {
  voice?: string;
  style?: string;
  model?: string;
  fetchImpl?: typeof fetch;
}

export async function speak(text: string, opts: SpeakOptions = {}): Promise<Buffer> {
  const n = config.narration;
  const doFetch = opts.fetchImpl ?? fetch;
  const body = {
    contents: [{ role: 'user', parts: [{ text, speech_metadata: { style: opts.style ?? n.style } }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { voice: opts.voice ?? n.voice } },
    },
  };
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await doFetch(`${ENDPOINT}/${opts.model ?? n.model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as GeminiResponse;
    const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (res.ok && part?.inlineData) return toWav(Buffer.from(part.inlineData.data, 'base64'), part.inlineData.mimeType);
    lastError = new Error(`Gemini TTS: ${json.error?.message ?? (res.ok ? 'no audio in response' : `HTTP ${res.status}`)}`);
    // Only overload and rate limits are worth a retry.
    if (res.ok || (res.status !== 429 && res.status < 500)) break;
    await new Promise((r) => setTimeout(r, attempt * 2000));
  }
  throw lastError ?? new Error('Gemini TTS failed');
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { inlineData?: { data: string; mimeType?: string } }[] } }[];
  error?: { message?: string };
}

/** WAV as is; raw 16-bit PCM gets a mono WAV header at the rate the MIME type names. */
export function toWav(audio: Buffer, mimeType = ''): Buffer {
  if (audio.subarray(0, 4).toString('ascii') === 'RIFF') return audio;
  const rate = Number(/rate=(\d+)/.exec(mimeType)?.[1] ?? 24000);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + audio.length, 4);
  header.write('WAVEfmt ', 8, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(audio.length, 40);
  return Buffer.concat([header, audio]);
}

/** Length of a PCM WAV, read from its fmt and data chunks. */
export function wavSeconds(wav: Buffer): number {
  let byteRate = 0;
  for (let at = 12; at + 8 <= wav.length; ) {
    const id = wav.subarray(at, at + 4).toString('ascii');
    const size = wav.readUInt32LE(at + 4);
    if (id === 'fmt ') byteRate = wav.readUInt32LE(at + 16);
    // Streaming writers leave the data size at 0 or 0xFFFFFFFF: take the rest of the file.
    if (id === 'data') return byteRate > 0 ? Math.min(size || Infinity, wav.length - at - 8) / byteRate : 0;
    at += 8 + size + (size % 2);
  }
  throw new Error('Not a WAV file (no data chunk)');
}
