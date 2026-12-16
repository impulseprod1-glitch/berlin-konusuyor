import { describe, expect, it } from 'vitest';
import { assemble, clipStarts, composeArgs, fit, introText, outroText, spokenStory, timing, type Clip, type Parts } from '../src/narration.ts';
import { wantsNarration } from '../src/edition.ts';
import type { Story } from '../src/editor.ts';

const clip = (seconds: number, text = 't'): Clip => ({ text, wav: Buffer.alloc(0), seconds });
const slide = (s: number) => ({ jpeg: Buffer.alloc(0), clips: [clip(s)] });
const o = { tailSeconds: 0.6, crossfadeSeconds: 0.5 } as never;

describe('timing', () => {
  it('holds each slide for its voice plus tail, overlapping by the cross-fade', () => {
    const t = timing([slide(3), slide(10), slide(8)], o);
    expect(t.durations).toEqual([3.9, 11.1, 9.1]);
    expect(t.starts).toEqual([0, 3.4, 14]);
    expect(t.total).toBeCloseTo(23.1, 5);
  });

  it('starts every clip after its slide has faded in, clips on one slide back to back', () => {
    const slides = [slide(3), { jpeg: Buffer.alloc(0), clips: [clip(10), clip(2)] }];
    const t = timing(slides, o);
    expect(clipStarts(slides, t, o)).toEqual([0.3, 3.9, 14.15]);
  });
});

describe('assemble and fit', () => {
  const parts = (n: number, sponsor = false): Parts => ({
    cover: slide(4),
    stories: Array.from({ length: n }, () => slide(14)),
    ...(sponsor ? { sponsor: Buffer.alloc(1) } : {}),
    outro: clip(3, 'outro'),
  });

  it('reads the outro over the sponsor slide, else over the last story', () => {
    expect(assemble(parts(3), 3).at(-1)!.clips.map((c) => c.text)).toEqual(['t', 'outro']);
    const withSponsor = assemble(parts(3, true), 3);
    expect(withSponsor).toHaveLength(5);
    expect(withSponsor.at(-1)!.clips.map((c) => c.text)).toEqual(['outro']);
  });

  it('leaves stories out from the end until the video fits, but not below the minimum', () => {
    expect(fit(parts(3), 2, 58).dropped).toBe(0);
    expect(fit(parts(4), 2, 58)).toMatchObject({ dropped: 1 });
    expect(() => fit(parts(4), 4, 40)).toThrow(/over 40 s/);
  });

  it('does not mutate the parts while trying', () => {
    const p = parts(4);
    fit(p, 2, 58);
    expect(p.stories.every((s) => s.clips.length === 1)).toBe(true);
  });
});

describe('script', () => {
  it('greets by edition and names the weekday', () => {
    expect(introText('sabah', '2026-12-15')).toBe('Günaydın Berlin. Salı sabahı, bir dakikada gündem.');
    expect(introText('aksam', '2026-12-15')).toMatch(/^İyi akşamlar Berlin/);
    expect(introText('hafta', '2026-12-13')).toMatch(/haftanın özeti/);
  });

  it('thanks a sponsor in the outro', () => {
    expect(outroText({ marka: 'eSIMurg' } as never)).toMatch(/^Bu bülten eSIMurg katkılarıyla/);
    expect(outroText()).toMatch(/^Ayrıntılar/);
  });

  it('reads headline and summary when no checked narration exists', () => {
    const story: Story = { category: 'BERLİN', kicker: 'k', headline: 'Başlık', summary: 'Özet.', sources: [], links: [] };
    expect(spokenStory(story)).toBe('Başlık. Özet.');
    expect(spokenStory({ ...story, narration: 'Sesli metin.' })).toBe('Sesli metin.');
  });
});

describe('composeArgs', () => {
  const args = (track: string | null) =>
    composeArgs({ images: ['a.jpg', 'b.jpg', 'c.jpg'], clips: [{ file: '1.wav', start: 0.3 }, { file: '2.wav', start: 4.2 }], durations: [4, 10, 8], starts: [0, 3.5, 13], total: 21, track, out: 'o.mp4', fps: 30 });

  it('cross-fades every slide into the next at its start and places clips by delay', () => {
    const graph = args(null)[args(null).indexOf('-filter_complex') + 1]!;
    expect(graph).toContain('xfade=transition=smoothleft:duration=0.5:offset=3.500');
    expect(graph).toContain('offset=13.000[vx]');
    expect(graph).toContain('adelay=4200|4200');
    expect(graph).toContain('loudnorm=I=-16');
    expect(graph).not.toContain('sidechaincompress');
  });

  it('ducks the music under the voice when there is a track', () => {
    const a = args('m.mp3');
    expect(a).toEqual(expect.arrayContaining(['-stream_loop', '-1', '-i', 'm.mp3']));
    expect(a[a.indexOf('-filter_complex') + 1]).toContain('[music][vkey]sidechaincompress');
    expect(a[a.indexOf('-t') + 1]).toBe('21.000');
  });
});

describe('wantsNarration', () => {
  it('narrates with an ElevenLabs key and voice, and not with a key alone', () => {
    expect(wantsNarration({ isoDate: '2026-12-15', slot: 'sabah' }, { ELEVENLABS_API_KEY: 'k', ELEVENLABS_VOICE_ID: 'v' })).toBe(true);
    expect(wantsNarration({ isoDate: '2026-12-15', slot: 'sabah' }, { ELEVENLABS_API_KEY: 'k' })).toBe(false);
  });

  it('narrates morning and evening when a Gemini key is set', () => {
    expect(wantsNarration({ isoDate: '2026-12-15', slot: 'sabah' }, { GEMINI_API_KEY: 'k' })).toBe(true);
    expect(wantsNarration({ isoDate: '2026-12-15', slot: 'aksam' }, { GEMINI_API_KEY: 'k' })).toBe(true);
    expect(wantsNarration({ isoDate: '2026-12-15', slot: 'ogle' }, { GEMINI_API_KEY: 'k' })).toBe(false);
    expect(wantsNarration({ isoDate: '2026-12-15', slot: 'sabah' }, {})).toBe(false);
  });
});
