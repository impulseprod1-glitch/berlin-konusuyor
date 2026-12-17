import { config } from '../config.ts';
import { silentMp3 } from './audio.ts';
import type { Speech, Voice } from './types.ts';

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** How long a voice would take, at the configured speaking rate. */
export const estimateSeconds = (text: string) => wordCount(text) / config.tts.wordsPerSecond;

/** Silence as long as the text would take to read: local previews without keys. No timings, like Gemini. */
export function fakeVoice(): Voice {
  return {
    name: 'fake',
    available: () => true,
    async synthesize(text: string): Promise<Speech> {
      const seconds = estimateSeconds(text);
      return { mp3: await silentMp3(seconds), seconds, words: null, provider: 'fake', voice: 'sessiz' };
    },
  };
}
