import { config } from '../config.ts';
import { speakGemini, wavSeconds } from '../tts.ts';
import { wavToMp3 } from './audio.ts';
import type { Speech, Voice } from './types.ts';

/** Gemini TTS: WAV back, no word timings (subtitles are placed by estimate). */
export function geminiVoice(fetchImpl: typeof fetch = fetch): Voice {
  return {
    name: 'gemini',
    available: () => Boolean(process.env.GEMINI_API_KEY),
    async synthesize(text: string): Promise<Speech> {
      const wav = await speakGemini(text, { fetchImpl });
      return { mp3: await wavToMp3(wav), seconds: wavSeconds(wav), words: null, provider: 'gemini', voice: config.narration.voice };
    },
  };
}
