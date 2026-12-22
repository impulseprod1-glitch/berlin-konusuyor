import { describe, expect, it, vi } from 'vitest';
import { speak, toWav, wavSeconds, withoutTag } from '../src/tts.ts';
import { deliver, pauses, tempoFor, tightenPauses } from '../src/tts/delivery.ts';

const RATE = 24000;
const tone = (seconds: number) => {
  const b = Buffer.alloc(Math.round(seconds * RATE) * 2);
  for (let i = 0; i < b.length / 2; i++) b.writeInt16LE(Math.round(9000 * Math.sin(i / 8)), i * 2);
  return b;
};
const hush = (seconds: number) => Buffer.alloc(Math.round(seconds * RATE) * 2);
/** 1 s speech, 1 s pause, 1 s speech, 0.2 s pause, 1 s speech. */
const wav = () => toWav(Buffer.concat([tone(1), hush(1), tone(1), hush(0.2), tone(1)]));

describe('delivery', () => {
  it('finds the pauses', () => {
    const found = pauses(wav());
    expect(found).toHaveLength(2);
    expect(found[0]![0]).toBeCloseTo(1, 1);
    expect(found[0]![1]).toBeCloseTo(2, 1);
  });

  it('shortens long pauses only, and moves the timings along', () => {
    const { wav: out, map } = tightenPauses(wav(), 0.28);
    // 1 s becomes 0.28 + a quarter of the remaining 0.72 s.
    expect(wavSeconds(out)).toBeCloseTo(4.2 - 0.54, 1);
    expect(map(0.5)).toBeCloseTo(0.5);
    expect(map(2)).toBeCloseTo(1.46, 1);
    expect(map(4.2)).toBeCloseTo(wavSeconds(out), 2);
    expect(pauses(out)).toHaveLength(2);
  });

  it('brings a slow read up to the pace, within the limit, and never slows one down', () => {
    expect(tempoFor(150, 10, { pace: 16, maxTempo: 1.2 })).toBeCloseTo(1.067, 2);
    expect(tempoFor(100, 10, { pace: 16, maxTempo: 1.2 })).toBe(1.2);
    expect(tempoFor(200, 10, { pace: 16, maxTempo: 1.2 })).toBe(1);
  });

  it('changes pace and tone together with the timings', async () => {
    const alignment = { characters: ['a', 'b'], starts: [0, 2], ends: [1, 3] };
    const out = await deliver({ wav: wav(), alignment }, 'x'.repeat(20), { maxPause: 0.28, pace: 16, maxTempo: 1.2, tone: 'highpass=f=75' });
    expect(out.tempo).toBe(1.2);
    expect(wavSeconds(out.wav)).toBeCloseTo(3.66 / 1.2, 1);
    expect(out.alignment!.starts[1]).toBeCloseTo(1.46 / 1.2, 1);
  });

  it('keeps the audio tag out of the word timings', () => {
    const chars = [...'[firm] Merhaba'];
    const a = withoutTag({ characters: chars, starts: chars.map((_, i) => i), ends: chars.map((_, i) => i + 1) });
    expect(a.characters.join('')).toBe('Merhaba');
    expect(a.starts[0]).toBe(7);
    const plain = { characters: [...'Merhaba'], starts: [], ends: [] };
    expect(withoutTag(plain)).toBe(plain);
  });

  it('sends tag and settings, and neither for a plain read', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', 'k');
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ audio_base64: tone(0.5).toString('base64') }), { status: 200 }));
    await speak('Merhaba', { provider: 'elevenlabs', fetchImpl, delivery: { tag: '[firm]', settings: { stability: 0.4 } } });
    await speak('Merhaba', { provider: 'elevenlabs', fetchImpl, delivery: null });
    const bodies = fetchImpl.mock.calls.map((c) => JSON.parse(String((c as unknown as [string, RequestInit])[1].body)));
    expect(bodies[0]).toMatchObject({ text: '[firm] Merhaba', voice_settings: { stability: 0.4 } });
    expect(bodies[1].text).toBe('Merhaba');
    expect(bodies[1].voice_settings).toBeUndefined();
    vi.unstubAllEnvs();
  });
});
