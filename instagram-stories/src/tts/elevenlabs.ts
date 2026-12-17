import { config } from '../config.ts';
import { env } from '../env.ts';
import { elevenVoice } from '../tts.ts';
import { audioSeconds } from './audio.ts';
import type { Speech, Voice, WordTiming } from './types.ts';

/*
 * ElevenLabs "with-timestamps": the MP3 comes back base64 together with a
 * start and end time for every character of the text, which become word
 * timings for the subtitles. Same price as the plain endpoint.
 */

const URL_BASE = 'https://api.elevenlabs.io/v1/text-to-speech';

export interface Alignment {
  characters: string[];
  character_start_times_seconds: number[];
  character_end_times_seconds: number[];
}

/** Character timings → one timing per whitespace-separated word. */
export function wordsFromAlignment(a: Alignment): WordTiming[] {
  const words: WordTiming[] = [];
  let current: WordTiming | null = null;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) {
      current = null;
      return;
    }
    const start = a.character_start_times_seconds[i] ?? 0;
    const end = a.character_end_times_seconds[i] ?? start;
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
    available: () => Boolean(process.env.ELEVENLABS_API_KEY && elevenVoice()),
    async synthesize(text: string): Promise<Speech> {
      const e = config.narration.elevenlabs;
      const voice = elevenVoice();
      const body = { text, model_id: e.model, language_code: 'tr', voice_settings: e.voiceSettings };
      let lastError: Error | null = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        const res = await fetchImpl(`${URL_BASE}/${encodeURIComponent(voice)}/with-timestamps?output_format=${config.tts.elevenlabsFormat}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'xi-api-key': env('ELEVENLABS_API_KEY') },
          body: JSON.stringify(body),
        });
        const json = (await res.json().catch(() => ({}))) as { audio_base64?: string; alignment?: Alignment | null; detail?: { message?: string } | string };
        if (res.ok && json.audio_base64) {
          const mp3 = Buffer.from(json.audio_base64, 'base64');
          const words = json.alignment ? wordsFromAlignment(json.alignment) : null;
          const seconds = await audioSeconds(mp3).catch(() => words?.at(-1)?.end ?? 0);
          return { mp3, seconds, words: words && words.length > 0 ? words : null, provider: 'elevenlabs', voice };
        }
        const msg = typeof json.detail === 'string' ? json.detail : json.detail?.message;
        lastError = new Error(`ElevenLabs: ${msg ?? (res.ok ? 'no audio in response' : `HTTP ${res.status}`)}`);
        if (res.ok || (res.status !== 429 && res.status < 500)) break;
        await new Promise((r) => setTimeout(r, attempt * 2500));
      }
      throw lastError ?? new Error('ElevenLabs failed');
    },
  };
}
