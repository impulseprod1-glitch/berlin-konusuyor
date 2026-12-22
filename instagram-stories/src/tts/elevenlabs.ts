import { config } from '../config.ts';
import { deliver } from './delivery.ts';
import { speak, voiceLabel, wavSeconds, type Alignment } from '../tts.ts';
import { wavToMp3 } from './audio.ts';
import type { Speech, Voice, WordTiming } from './types.ts';

/*
 * ElevenLabs through the edition's own call (src/tts.ts: with-timestamps,
 * voice and model from config.narration.elevenlabs). The per-character
 * timings become word timings for the subtitles.
 */

/** Character timings → one timing per whitespace-separated word. */
export function wordsFromAlignment(a: Alignment): WordTiming[] {
  const words: WordTiming[] = [];
  let current: WordTiming | null = null;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      current = null;
      return;
    }
    const start = a.starts[i] ?? 0;
    const end = a.ends[i] ?? start;
    if (!current) {
      current = { word: ch, start, end };
      words.push(current);
    } else {
      current.word += ch;
      current.end = end;
    }
  });
  return words;
}

export function elevenlabsVoice(fetchImpl: typeof fetch = fetch): Voice {
  return {
    name: 'elevenlabs',
    available: () => Boolean(process.env.ELEVENLABS_API_KEY),
    async synthesize(text: string): Promise<Speech> {
      const { wav, alignment } = await deliver(await speak(text, { provider: 'elevenlabs', fetchImpl }), text, config.narration.elevenlabs.delivery);
      const words = alignment ? wordsFromAlignment(alignment) : null;
      return { mp3: await wavToMp3(wav), seconds: wavSeconds(wav), words: words && words.length > 0 ? words : null, provider: 'elevenlabs', voice: voiceLabel('elevenlabs') };
    },
  };
}
