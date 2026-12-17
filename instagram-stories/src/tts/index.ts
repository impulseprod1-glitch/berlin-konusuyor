import { config } from '../config.ts';
import { elevenlabsVoice } from './elevenlabs.ts';
import { geminiVoice } from './gemini.ts';
import type { Speech, Voice, VoiceName } from './types.ts';

export type { Speech, Voice, VoiceName, WordTiming } from './types.ts';
export { fakeVoice, estimateSeconds, wordCount } from './fake.ts';

export interface Synthesized extends Speech {
  /** Voices tried before the one that read, with why they failed. */
  failed: { provider: VoiceName; error: string }[];
}

/** The primary voice first, the other one as fallback. */
export function voices(primary: 'elevenlabs' | 'gemini' = config.tts.primary): Voice[] {
  const all = [elevenlabsVoice(), geminiVoice()];
  return all.sort((a, b) => Number(b.name === primary) - Number(a.name === primary));
}

export const ttsAvailable = (list: Voice[] = voices()) => list.some((v) => v.available());

/**
 * Reads `text` with the first voice that has its key and succeeds. Throws
 * only when every voice failed (or none has a key), naming each reason.
 */
export async function synthesize(text: string, list: Voice[] = voices()): Promise<Synthesized> {
  const failed: Synthesized['failed'] = [];
  for (const voice of list) {
    if (!voice.available()) continue;
    try {
      return { ...(await voice.synthesize(text)), failed };
    } catch (err) {
      const error = (err as Error).message.slice(0, 160);
      console.warn(`TTS ${voice.name} failed: ${error}`);
      failed.push({ provider: voice.name, error });
    }
  }
  if (failed.length === 0) throw new Error('Ses servisi yok: ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID ya da GEMINI_API_KEY gerekli');
  throw new Error(`Hiçbir ses servisi okuyamadı: ${failed.map((f) => `${f.provider}: ${f.error}`).join(' · ')}`);
}
