import { config } from './config.ts';
import { env } from './env.ts';
import type { Delivery } from './tts/delivery.ts';

/*
 * Text-to-speech for the narrated edition, one request per clip, WAV back.
 * ElevenLabs (default): raw 24 kHz PCM plus per-character timings, which a
 * lip-synced presenter can follow later. Gemini (kept as an alternative):
 * unary requests return WAV; older models answered with headerless 16-bit PCM
 * ("audio/L16;rate=24000"), which gets a header here. Both are plain REST.
 */

export type Provider = 'elevenlabs' | 'gemini';

/** When each character of the clip is spoken, in seconds from its start. */
export interface Alignment {
  characters: string[];
  starts: number[];
  ends: number[];
}

export interface Speech {
  wav: Buffer;
  alignment?: Alignment;
}

export interface SpeakOptions {
  provider?: Provider;
  voice?: string;
  model?: string;
  /** Gemini only: how to read. */
  style?: string;
  /** ElevenLabs only: the clips around this one, so it is intoned as part of the edition. */
  previousText?: string;
  nextText?: string;
  /** ElevenLabs only: audio tag and voice settings; `null` = plain text with the settings stored with the voice. */
  delivery?: Pick<Delivery, 'tag' | 'settings'> | null;
  fetchImpl?: typeof fetch;
}

export const providerKey = (p: Provider): 'ELEVENLABS_API_KEY' | 'GEMINI_API_KEY' => (p === 'elevenlabs' ? 'ELEVENLABS_API_KEY' : 'GEMINI_API_KEY');

/** "Ömer · eleven_v4", for logs and the Telegram preview. */
export function voiceLabel(p: Provider = config.narration.provider): string {
  const n = config.narration;
  return p === 'elevenlabs' ? `${n.elevenlabs.label} · ${n.elevenlabs.model}` : `${n.gemini.voice} · ${n.gemini.model}`;
}

export function speak(text: string, opts: SpeakOptions = {}): Promise<Speech> {
  return (opts.provider ?? config.narration.provider) === 'elevenlabs' ? speakElevenLabs(text, opts) : speakGemini(text, opts);
}

/** Up to three tries; only overload and rate limits are worth another. */
async function withRetry(name: string, attemptOnce: () => Promise<{ status: number; ok: boolean; result?: Speech; error?: string }>): Promise<Speech> {
  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await attemptOnce();
    if (r.result) return r.result;
    lastError = new Error(`${name}: ${r.error ?? (r.ok ? 'no audio in response' : `HTTP ${r.status}`)}`);
    if (r.ok || (r.status !== 429 && r.status < 500)) break;
    await new Promise((res) => setTimeout(res, attempt * 2000));
  }
  throw lastError ?? new Error(`${name} failed`);
}

/** Timings without a leading "[tag]": it is an instruction, not a word of the script. */
export function withoutTag(a: Alignment): Alignment {
  const lead = a.characters.join('').match(/^\s*\[[^\]]*\]\s*/)?.[0];
  // Entries are single characters; count by them, not by UTF-16 units.
  if (!lead) return a;
  let n = 0;
  for (let used = 0; used < lead.length; n++) used += a.characters[n]!.length;
  return { characters: a.characters.slice(n), starts: a.starts.slice(n), ends: a.ends.slice(n) };
}

const ELEVENLABS = 'https://api.elevenlabs.io/v1/text-to-speech';

async function speakElevenLabs(text: string, opts: SpeakOptions): Promise<Speech> {
  const n = config.narration.elevenlabs;
  const doFetch = opts.fetchImpl ?? fetch;
  const d = opts.delivery === undefined ? n.delivery : opts.delivery;
  const body = {
    text: d?.tag ? `${d.tag} ${text}` : text,
    model_id: opts.model ?? n.model,
    language_code: 'tr',
    ...(d?.settings ? { voice_settings: d.settings } : {}),
    ...(opts.previousText ? { previous_text: opts.previousText } : {}),
    ...(opts.nextText ? { next_text: opts.nextText } : {}),
  };
  return withRetry('ElevenLabs TTS', async () => {
    const res = await doFetch(`${ELEVENLABS}/${opts.voice ?? n.voice}/with-timestamps?output_format=pcm_24000`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'xi-api-key': env('ELEVENLABS_API_KEY') },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as ElevenLabsResponse;
    const a = json.alignment;
    if (res.ok && json.audio_base64) {
      return {
        status: res.status,
        ok: true,
        result: {
          wav: toWav(Buffer.from(json.audio_base64, 'base64'), 'audio/L16;rate=24000'),
          ...(a ? { alignment: withoutTag({ characters: a.characters, starts: a.character_start_times_seconds, ends: a.character_end_times_seconds }) } : {}),
        },
      };
    }
    const d = json.detail;
    // 422 validation errors list their reasons; everything else has one message.
    const detail = typeof d === 'string' ? d : Array.isArray(d) ? d.map((x) => x.msg).filter(Boolean).join('; ') : d?.message;
    return { status: res.status, ok: res.ok, ...(detail ? { error: detail } : {}) };
  });
}

interface ElevenLabsResponse {
  audio_base64?: string;
  alignment?: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] };
  detail?: string | { message?: string; status?: string } | { msg?: string }[];
}

const GEMINI = 'https://generativelanguage.googleapis.com/v1beta/models';

async function speakGemini(text: string, opts: SpeakOptions): Promise<Speech> {
  const n = config.narration.gemini;
  const doFetch = opts.fetchImpl ?? fetch;
  const body = {
    contents: [{ role: 'user', parts: [{ text, speech_metadata: { style: opts.style ?? n.style } }] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { voice: opts.voice ?? n.voice } },
    },
  };
  return withRetry('Gemini TTS', async () => {
    const res = await doFetch(`${GEMINI}/${opts.model ?? n.model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as GeminiResponse;
    const part = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
    if (res.ok && part?.inlineData) return { status: res.status, ok: true, result: { wav: toWav(Buffer.from(part.inlineData.data, 'base64'), part.inlineData.mimeType) } };
    return { status: res.status, ok: res.ok, ...(json.error?.message ? { error: json.error.message } : {}) };
  });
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
