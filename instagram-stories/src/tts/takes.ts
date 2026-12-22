import { config } from '../config.ts';
import { speak, wavSeconds, type Speech } from '../tts.ts';
import { wavToMp3 } from './audio.ts';
import { deliver, pauses, type Delivery } from './delivery.ts';

/* The same text read in several ways, to pick `narration.elevenlabs.delivery` by ear. */

interface Take {
  name: string;
  delivery: Delivery;
  /** Read without tag and settings: only pauses, pace and tone differ from the voice as it is. */
  plain?: boolean;
}

export function takes(base: Delivery = config.narration.elevenlabs.delivery): Take[] {
  return [
    { name: '1 Bugünkü okuma, hızlandırılmış', delivery: base, plain: true },
    { name: '2 Net haberci', delivery: { ...base, tag: '[confident, crisp news anchor]', settings: { stability: 0.5, clone_strength: 0 } } },
    { name: '3 Sert haberci', delivery: { ...base, tag: '[firm, assertive, energetic news anchor]', settings: { stability: 0.35, clone_strength: 0 } } },
  ];
}

export async function sendTakes(text: string, send: (audio: Buffer, name: string, caption: string) => Promise<unknown>): Promise<void> {
  const words = text.trim().split(/\s+/).length;
  for (const t of takes()) {
    const raw: Speech = await speak(text, { provider: 'elevenlabs', delivery: t.plain ? null : t.delivery });
    const out = await deliver(raw, text, t.delivery);
    const seconds = wavSeconds(out.wav);
    const long = pauses(raw.wav).filter(([a, b]) => b - a > 0.28).map(([a, b]) => (b - a).toFixed(2));
    const heard = raw.alignment?.characters.join('').trim().split(/\s+/).length;
    console.log(`${t.name}: raw ${wavSeconds(raw.wav).toFixed(1)} s (${(text.length / wavSeconds(raw.wav)).toFixed(1)} chars/s), pauses ${long.join(' ')}; out ${seconds.toFixed(1)} s, tempo ${out.tempo.toFixed(3)}, ${(words / seconds).toFixed(2)} words/s; words ${words}, timed ${heard}`);
    await send(await wavToMp3(out.wav), `${t.name.slice(0, 1)}.mp3`, `${t.name} · ${seconds.toFixed(0)} sn`);
  }
}
