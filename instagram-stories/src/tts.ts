import { config } from './config.ts';
import { env } from './env.ts';

/*
 * Text-to-speech over plain REST (no SDK): one request per clip, WAV back.
 *
 * ElevenLabs reads when ELEVENLABS_API_KEY and a voice id (ELEVENLABS_VOICE_ID
 * or config.narration.elevenlabs.voice) are set; otherwise Gemini does.
 * ElevenLabs gets the neighbouring clips' text so the read flows as one take.
 *
 * Gemini: unary requests return WAV by default; older models answered with
 * headerless 16-bit PCM ("audio/L16;rate=24000"), which gets a header here.
 */

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
const ELEVEN = 'https://api.elevenlabs.io/v1/text-to-speech';

export interface SpeakOptions {
  voice?: string;
  style?: string;
  model?: string;
  /** What is read just before and after this clip (ElevenLabs only). */
  previousText?: string;
  nextText?: string;
  fetchImpl?: typeof fetch;
}

export type TtsProvider = 'elevenlabs' | 'gemini';

/** Voice id for ElevenLabs: the repository variable wins over config. */
export function elevenVoice(): string {
  return process.env.ELEVENLABS_VOICE_ID?.trim() || config.narration.elevenlabs.voice;
}

/** Who reads the narrated edition, or null when no key is set. */
export function ttsProvider(): TtsProvider | null {
  if (process.env.ELEVENLABS_API_KEY && elevenVoice()) return 'elevenlabs';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  return null;
}

export async function speak(text: string, opts: SpeakOptions = {}): Promise<Buffer> {
  return ttsProvider() === 'elevenlabs' ? speakEleven(text, opts) : speakGemini(text, opts);
}

/** ElevenLabs: WAV straight from the API, retried on rate limits and overload. */
export async function speakEleven(text: string, opts: SpeakOptions = {}): Promise<Buffer> {
  const e = config.narration.elevenlabs;
  const doFetch = opts.fetchImpl ?? fetch;
  const voice = opts.voice ?? elevenVoice();
  const body = {
    text,
    model_id: opts.model ?? e.model,
    language_code: 'tr',
    voice_settings: e.voiceSettings,
    ...(opts.previousText ? { previous_text: opts.previousText } : {}),
    ...(opts.nextText ? { next_text: opts.nextText } : {}),
  };
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    const res = await doFetch(`${ELEVEN}/${encodeURIComponent(voice)}?output_format=${e.outputFormat}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'xi-api-key': env('ELEVENLABS_API_KEY') },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      const audio = Buffer.from(await res.arrayBuffer());
      return toWav(audio, `audio/L16;rate=${/_(\d+)$/.exec(e.outputFormat)?.[1] ?? 24000}`);
    }
    const detail = (await res.json().catch(() => ({}))) as { detail?: { message?: string } | string };
    const msg = typeof detail.detail === 'string' ? detail.detail : detail.detail?.message;
    lastError = new Error(`ElevenLabs TTS: ${msg ?? `HTTP ${res.status}`}`);
    if (res.status !== 429 && res.status < 500) break;
    await new Promise((r) => setTimeout(r, attempt * 2500));
  }
  throw lastError ?? new Error('ElevenLabs TTS failed');
}

export async function speakGemini(text: string, opts: SpeakOptions = {}): Promise<Buffer> {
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

/** Voices in the ElevenLabs account ("My Voices" and premade), for the samples command. */
export async function elevenVoices(fetchImpl: typeof fetch = fetch): Promise<{ id: string; name: string }[]> {
  const res = await fetchImpl('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': env('ELEVENLABS_API_KEY') } });
  if (!res.ok) throw new Error(`ElevenLabs voices: HTTP ${res.status}`);
  const json = (await res.json()) as { voices?: { voice_id: string; name: string; category?: string }[] };
  // The account's own and library voices first: premade ones are English-first.
  return (json.voices ?? [])
    .sort((a, b) => Number(a.category === 'premade') - Number(b.category === 'premade'))
    .map((v) => ({ id: v.voice_id, name: v.name }));
}
