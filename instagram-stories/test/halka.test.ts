import { describe, expect, it } from 'vitest';
import type { Story } from '../src/editor.ts';
import { FRAMES, RING_GAP, RING_MIN_SCALE, RING_RADIUS, SAFE_TOP, ringFit, ringParts, voiceBands, type RingData } from '../src/render/halka.ts';
import { launchBrowser } from '../src/render/render.ts';
import { videoPage } from '../src/render/sesli.ts';
import { scriptText } from '../src/sabah.ts';
import { SAMPLE_STORIES, SAMPLE_WEATHER } from '../src/sample.ts';
import { motionScenes, motionSections } from '../src/sesli.ts';
import { estimateSeconds, estimateWords } from '../src/tts/fake.ts';

const SR = 16000;
const FPS = 30;
const tone = (hz: number, seconds: number, amp = 0.5) => Float32Array.from({ length: Math.round(SR * seconds) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));
const bandOf = (hz: number) => Math.floor((24 * Math.log(hz / 90)) / Math.log(6000 / 90));

describe('voice bands', () => {
  it('gives one frame per video frame, all values between 0 and 1', () => {
    const v = voiceBands(tone(440, 2.5), SR, FPS);
    expect(v.bands).toHaveLength(Math.ceil(2.5 * FPS));
    expect(v.rms).toHaveLength(v.bands.length);
    expect(v.bands.every((b) => b.length === 24 && b.every((x) => x >= 0 && x <= 1))).toBe(true);
    expect(v.rms.every((x) => x >= 0 && x <= 1)).toBe(true);
  });

  it('stays still in silence', () => {
    const v = voiceBands(new Float32Array(SR), SR, FPS);
    expect(v.bands.flat().every((x) => x === 0)).toBe(true);
    expect(v.rms.every((x) => x === 0)).toBe(true);
  });

  it('puts a tone in its own band, loudest relative to quiet bands', () => {
    const v = voiceBands(tone(1000, 1), SR, FPS);
    const mid = v.bands[15]!;
    const k = bandOf(1000);
    expect(mid[k]!).toBeGreaterThan(0.95);
    expect(mid[2]!).toBeLessThan(0.6);
  });

  it('follows loudness over time', () => {
    const pcm = new Float32Array(SR * 2);
    pcm.set(tone(300, 1, 0.6), SR); // silent first second, loud second
    const v = voiceBands(pcm, SR, FPS);
    expect(v.rms[10]).toBe(0);
    expect(v.rms[45]!).toBeGreaterThan(0.8);
  });
});

describe('ring placement', () => {
  it('sits between the top safe area and the text block with room on both sides', () => {
    for (const top of [700, 900, 1100]) {
      const { cy, scale } = ringFit(top, 1);
      const r = RING_RADIUS * scale;
      expect(cy - r).toBeGreaterThanOrEqual(SAFE_TOP + RING_GAP - 1);
      if (scale > RING_MIN_SCALE) expect(cy + r).toBeLessThanOrEqual(top - RING_GAP + 1);
      expect(scale).toBeLessThanOrEqual(1);
    }
  });

  it('works on a 4:5 feed frame with no covered strips', () => {
    const { cy, scale } = ringFit(900, 1, FRAMES.feed);
    expect(cy).toBe(450);
    expect(cy - RING_RADIUS * scale).toBeGreaterThanOrEqual(RING_GAP - 1);
    expect(cy + RING_RADIUS * scale).toBeLessThanOrEqual(900 - RING_GAP + 1);
  });

  it('shrinks, but not below the minimum, when the block is tall', () => {
    expect(ringFit(1100, 1).scale).toBe(1);
    expect(ringFit(620, 1).scale).toBeLessThan(1);
    expect(ringFit(300, 1).scale).toBe(RING_MIN_SCALE);
  });
});

const isoDate = '2026-12-17';
const stories: Story[] = SAMPLE_STORIES.slice(0, 3);
const weather = { ...SAMPLE_WEATHER, isoDate };

function page(o: { ring: boolean; words: boolean }) {
  const sections = motionSections({ stories, isoDate, weather });
  const text = scriptText(sections);
  const seconds = estimateSeconds(text);
  const m = motionScenes({ sections, speech: { seconds, words: o.words ? estimateWords(text, seconds) : null }, stories, isoDate, weather });
  const ring: RingData = { ...voiceBands(tone(220, seconds, 0.4), SR, FPS), lead: 0.4, seconds };
  return { ...m, html: videoPage({ scenes: m.scenes, lines: m.lines, karaoke: o.words, ...(o.ring ? { ring } : {}) }) };
}

describe('ring parts', () => {
  const data: RingData = { ...voiceBands(tone(220, 2), SR, FPS), lead: 0, seconds: 2 };

  it('can be placed freely on any page, also twice with different ids', async () => {
    const a = ringParts(data), b = ringParts(data, { id: 'ikinci', maxScale: 0.8 });
    expect(a.fn).not.toBe(b.fn);
    const html = `<!doctype html><html><head><style>html,body{margin:0;width:1080px;height:1350px}${a.css}${b.css}</style></head><body>${a.html}${b.html}<script>${a.script}${b.script}</script></body></html>`;
    const browser = await launchBrowser();
    try {
      const p = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
      await p.setContent(html, { waitUntil: 'load' });
      const r = (await p.evaluate(`(() => {
        window.${a.fn}(1, { cx: 300, cy: 400, scale: 1 });
        window.${b.fn}(1, { cx: 800, cy: 1000, scale: 0.7, alpha: 0.5 });
        const box = (id) => { const e = document.getElementById(id).getBoundingClientRect(); return [Math.round((e.left + e.right) / 2), Math.round((e.top + e.bottom) / 2), Math.round(e.width)]; };
        return { a: box('halka-cam'), b: box('ikinci-cam'), op: document.getElementById('ikinci').style.opacity };
      })()`)) as { a: number[]; b: number[]; op: string };
      expect(r.a).toEqual([300, 400, 2 * RING_RADIUS]);
      expect(r.b.slice(0, 2)).toEqual([800, 1000]);
      expect(r.b[2]).toBe(Math.round(2 * RING_RADIUS * 0.7));
      expect(r.op).toBe('0.5');
    } finally {
      await browser.close();
    }
  }, 60_000);
});

describe('ring in the video page', () => {
  it('is in the page only when asked for', () => {
    expect(page({ ring: true, words: true }).html).toContain('id="halka"');
    expect(page({ ring: false, words: true }).html).not.toContain('id="halka"');
  });

  it('also comes with the Gemini fallback, which gives no word timings', () => {
    const { html } = page({ ring: true, words: false });
    expect(html).toContain('id="halka"');
    expect(html).toContain('plainlines');
  });

  it(
    'stays out of the safe areas, the subtitles and every scene text, and fades on the closing card',
    async () => {
      const { html, scenes } = page({ ring: true, words: false });
      const browser = await launchBrowser();
      try {
        const p = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
        await p.setContent(html, { waitUntil: 'load' });
        await p.evaluate('document.fonts.ready');
        for (const [i, s] of scenes.entries()) {
          const t = Math.min(s.end - 0.05, s.start + 1.5);
          const r = (await p.evaluate(`(() => {
            window.render(${t});
            const cam = document.getElementById('halka-cam').getBoundingClientRect();
            const scene = document.querySelectorAll('.scene')[${i}];
            const block = scene.querySelector('.block');
            return { top: cam.top, bottom: cam.bottom, left: cam.left, right: cam.right,
              opacity: +document.getElementById('halka').style.opacity,
              block: block ? block.offsetTop : null,
              cap: scene.querySelector('.cap').offsetTop };
          })()`)) as { top: number; bottom: number; left: number; right: number; opacity: number; block: number | null; cap: number };
          if (s.kind === 'close') {
            expect(r.opacity).toBeLessThan(0.05);
            continue;
          }
          expect(r.opacity).toBeGreaterThan(0.95);
          expect(r.top).toBeGreaterThanOrEqual(SAFE_TOP);
          expect(r.bottom).toBeLessThanOrEqual(1920 - 340);
          expect(r.bottom).toBeLessThan(r.cap);
          if (r.block !== null) expect(r.bottom).toBeLessThanOrEqual(r.block);
          expect(Math.round((r.left + r.right) / 2)).toBe(540);
        }
      } finally {
        await browser.close();
      }
    },
    60_000,
  );
});
