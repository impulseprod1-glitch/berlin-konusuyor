import { config } from '../config.ts';
import { silentMp3 } from './audio.ts';
import type { Speech, Voice, WordTiming } from './types.ts';

export const wordCount = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** How long a voice would take, at the configured speaking rate. */
export const estimateSeconds = (text: string) => wordCount(text) / config.tts.wordsPerSecond;

/** Word timings spread by length over `seconds`, with a pause after each sentence (fake voice with --timed). */
export function estimateWords(text: string, seconds: number): WordTiming[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  const weight = (w: string) => w.length + 1 + (/[.!?…]$/.test(w) ? 8 : /[,;:]$/.test(w) ? 3 : 0);
  const total = tokens.reduce((a, w) => a + weight(w), 0);
  let acc = 0;
  return tokens.map((word) => {
    const start = (acc / total) * seconds;
    acc += weight(word);
    return { word, start, end: start + ((word.length + 1) / total) * seconds };
  });
}

/** Silence as long as the text would take to read: local previews without keys. No timings, like Gemini. */
export function fakeVoice(o: { timed?: boolean } = {}): Voice {
  return {
    name: 'fake',
    available: () => true,
    async synthesize(text: string): Promise<Speech> {
      const seconds = estimateSeconds(text);
      return { mp3: await silentMp3(seconds), seconds, words: o.timed ? estimateWords(text, seconds) : null, provider: 'fake', voice: 'sessiz' };
    },
  };
}
