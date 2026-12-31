import { describe, expect, it, vi } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { config } from '../src/config.ts';
import type { Story } from '../src/editor.ts';
import type { PoolImage } from '../src/images.ts';
import { videoPage } from '../src/render/sesli.ts';
import { loadPool } from '../src/images.ts';
import { scriptText } from '../src/sabah.ts';
import { SAMPLE_STORIES, SAMPLE_WEATHER } from '../src/sample.ts';
import { backdrops, cardTexts, coverPhoto, motionScenes, motionSections, screenTitle } from '../src/sesli.ts';
import { chooseStoryImages, storyCandidates, tagImage } from '../src/storyImages.ts';
import { estimateSeconds, estimateWords } from '../src/tts/fake.ts';

const isoDate = '2026-12-17';
const stories: Story[] = SAMPLE_STORIES.slice(0, 3);
const weather = { ...SAMPLE_WEATHER, isoDate };

function scenesFor(o: { sponsorJpeg?: Buffer; words?: boolean } = {}) {
  const sections = motionSections({ stories, isoDate, weather });
  const text = scriptText(sections);
  const seconds = estimateSeconds(text);
  return motionScenes({ sections, speech: { seconds, words: o.words === false ? null : estimateWords(text, seconds) }, stories, isoDate, weather, ...o });
}

describe('motion video', () => {
  it('opens on the lead story’s line, then the weather card, one scene per story and the brand card', () => {
    const { scenes, total } = scenesFor();
    expect(scenes.map((s) => s.kind)).toEqual(['story', 'open', 'story', 'story', 'story', 'close']);
    expect(scenes[0]).toMatchObject({ hook: true, start: 0, title: screenTitle(stories[0]!) });
    expect(scenes.filter((s) => s.kind === 'story' && s.hook)).toHaveLength(1);
    expect(total).toBeLessThanOrEqual(config.sabah.maxSeconds);
    scenes.slice(1).forEach((s, i) => expect(s.start).toBeGreaterThan(scenes[i]!.start));
  });

  it('greets first in the evening and when the lead story has no opening line', () => {
    expect(motionSections({ stories, isoDate, weather, look: 'aksam' })[0]!.kind).toBe('greeting');
    expect(motionSections({ stories: [{ ...stories[0]!, hook: undefined }, ...stories.slice(1)], isoDate, weather })[0]!.kind).toBe('greeting');
  });

  it('keeps a longer opening line in one piece', () => {
    const led = [{ ...stories[0]!, hook: 'Ocaktan itibaren kiracılar bu masrafı artık ev sahibine ödetecek.' }, ...stories.slice(1)];
    const sections = motionSections({ stories: led, isoDate, weather });
    const { scenes, lines } = motionScenes({ sections, speech: { seconds: 45, words: null }, stories: led, isoDate, weather });
    expect(lines.filter((l) => l.start < scenes[1]!.start)).toHaveLength(1);
    expect(lines[0]!.words).toHaveLength(9);
  });

  it('puts the short title on screen and never the summary', () => {
    const { scenes, lines } = scenesFor();
    const html = videoPage({ scenes, lines, karaoke: true });
    expect(html).toContain(screenTitle(stories[0]!));
    for (const s of stories) expect(html).not.toContain(s.summary);
    expect(screenTitle({ ...stories[0]!, title: undefined })).toBe(stories[0]!.headline);
  });

  it('gives every subtitle word a time inside its line (karaoke) and keeps lines short', () => {
    const { lines } = scenesFor();
    for (const l of lines) {
      expect(l.words.length).toBeLessThanOrEqual(config.sabah.captionWords);
      for (const w of l.words) expect(w.start).toBeGreaterThanOrEqual(l.start - 0.01);
    }
    const html = videoPage({ ...scenesFor(), karaoke: true });
    expect(html.match(/class="w"/g)!.length).toBe(lines.reduce((a, l) => a + l.words.length, 0));
  });

  it('closes on the sponsor slide when there is one', () => {
    const { scenes } = scenesFor({ sponsorJpeg: Buffer.from('jpeg') });
    expect(scenes.at(-1)).toMatchObject({ kind: 'close', jpeg: Buffer.from('jpeg') });
  });
});

describe('story photos', () => {
  const pool: PoolImage[] = [
    { path: 'ulasim/s-bahn-peron.jpg', topic: 'ulasim', tags: [] },
    { path: 'ulasim/bvg-otobus@bvg.jpg', topic: 'ulasim', tags: ['bvg'] },
    { path: 'saglik/hastane@charite.jpg', topic: 'saglik', tags: ['charite'] },
    { path: 'berlin-genel/brandenburg-kapisi.jpg', topic: 'berlin-genel', tags: [] },
  ];
  const s = (headline: string, topic: Story['topic'] = 'ulasim'): Story => ({ ...stories[0]!, headline, summary: '', kicker: '', topic });

  it('takes a tagged photo the story names, else offers the topic folders', () => {
    expect(tagImage(s('Charité acil servisinde bekleme uzuyor', 'saglik'), pool, new Set())?.path).toBe('saglik/hastane@charite.jpg');
    expect(tagImage(s('Ring hattında bakım'), pool, new Set())).toBeUndefined();
    expect(storyCandidates(s('Ring hattında bakım'), pool, new Set())).toEqual(['ulasim/s-bahn-peron.jpg', 'berlin-genel/brandenburg-kapisi.jpg']);
  });

  it('lets Claude choose or refuse, and falls back to a typographic scene', async () => {
    const parse = vi.fn(async () => ({ parsed_output: { choices: [{ id: 1, image: 'ulasim/s-bahn-peron.jpg', reason: 'peron' }, { id: 2, image: 'YOK', reason: 'yok' }] } }));
    const client = { beta: { messages: { parse } } } as unknown as Anthropic;
    vi.stubEnv('ANTHROPIC_API_KEY', 'k');
    const out = await chooseStoryImages([s('Ring hattında bakım'), s('Kira freni', 'konut-kira')], { pool, recent: [], seed: 'x', client });
    vi.unstubAllEnvs();
    expect(out.choices.map((c) => c.image)).toEqual(['ulasim/s-bahn-peron.jpg', undefined]);
    expect(out.warnings.join(' ')).toContain('tipografik');
  });

  it('picks by rule without the model', async () => {
    const out = await chooseStoryImages([s('Ring hattında bakım')], { pool, recent: [], seed: 'x', model: false });
    expect(out.choices[0]!.image).toMatch(/^ulasim\//);
  });
});

describe('video font', () => {
  it('uses the configured pair and embeds its face', async () => {
    const { FONTS } = await import('../src/render/sesli.ts');
    expect(FONTS[config.sabah.font]).toBeDefined();
    const { scenes, lines } = scenesFor();
    const html = videoPage({ scenes, lines, karaoke: true });
    expect(html).toContain(`--head:'${FONTS[config.sabah.font]!.head}'`);
    expect(html).toContain(`font-family:'${FONTS[config.sabah.font]!.head}'`);
  });
});

describe('opening and closing cards', () => {
  it('show in the evening the temperature that is read: tomorrow’s high', () => {
    const weather = { ...SAMPLE_WEATHER, when: 'yarın' as const };
    const own = SAMPLE_STORIES.slice(0, 2);
    const sections = motionSections({ stories: own, isoDate: '2026-12-22', look: 'aksam', weather });
    const { scenes } = motionScenes({ sections, speech: { seconds: 40, words: null }, stories: own, isoDate: '2026-12-22', look: 'aksam', weather });
    expect(scenes[0]).toMatchObject({ title: 'İyi akşamlar Berlin', weather: { lead: weather.high, condition: 'Yarın yağmurlu' } });
  });

  it('name the edition and when the next one comes', () => {
    expect(cardTexts('sabah', '2026-12-22')).toEqual({ open: { title: 'Günaydın Berlin', pill: 'Sabah bülteni' }, close: { title: 'İyi günler Berlin', pill: 'Akşam 19.30’da' } });
    expect(cardTexts('aksam', '2026-12-22').close.pill).toBe('Yarın 07.30’da');
    // Friday evening: the weekend edition comes later.
    expect(cardTexts('aksam', '2026-12-25').close.pill).toBe('Yarın 09.30’da');
    expect(cardTexts('hafta', '2026-12-27').open).toEqual({ title: 'İyi akşamlar Berlin', pill: 'Haftanın özeti' });
  });

  it('take a photo of the right time of day that no story shows', () => {
    expect(coverPhoto('sabah', '2026-12-22')).toMatch(/sabah/);
    const evening = coverPhoto('aksam', '2026-12-22')!;
    expect(config.sabah.eveningCovers).toContain(evening);
    expect(coverPhoto('aksam', '2026-12-22', [evening])).not.toBe(evening);
    const days = ['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25'].map((d) => coverPhoto('aksam', d));
    expect(new Set(days).size).toBe(config.sabah.eveningCovers.length);
  });

  it('put a calm view of the story’s category behind every story without a photo', () => {
    const list = [{ category: 'BERLİN' as const, image: 'ulasim/x.jpg' }, { category: 'BERLİN' as const }, { category: 'BERLİN' as const }, { category: 'DÜNYA' as const }];
    for (const [look, time] of [['sabah', 'sabah'], ['aksam', 'aksam']] as const) {
      const cover = coverPhoto(look, '2026-12-22')!;
      const views = backdrops(look, '2026-12-22', list, [cover]);
      expect(views[0]).toBeUndefined();
      expect(config.sabah.backdrops.BERLİN[time]).toContain(views[1]);
      expect(config.sabah.backdrops.DÜNYA[time]).toContain(views[3]);
      expect(new Set([cover, ...views.slice(1)]).size).toBe(4);
    }
  });

  it('every view on the list is in the pool', () => {
    const pool = loadPool().map((p) => p.path);
    for (const times of Object.values(config.sabah.backdrops)) for (const p of [...times.sabah, ...times.aksam]) expect(pool).toContain(p);
  });
});
