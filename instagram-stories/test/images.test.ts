import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadPool, pickImages, type PoolImage } from '../src/images.ts';

const img = (path: string, tags: string[] = []): PoolImage => ({ path, topic: path.split('/')[0] as PoolImage['topic'], tags });
const story = (topic: PoolImage['topic'] | undefined, text = 'haber', category: 'BERLİN' | 'ALMANYA' | 'DÜNYA' = 'BERLİN') => ({
  category,
  topic,
  kicker: 'k',
  headline: text,
  summary: '',
});

describe('loadPool', () => {
  it('reads one folder per topic, skips non-images and parses @tags', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pool-'));
    mkdirSync(join(dir, 'saglik'));
    writeFileSync(join(dir, 'saglik', 'giris@vivantes.jpg'), '');
    writeFileSync(join(dir, 'saglik', 'notlar.txt'), '');
    mkdirSync(join(dir, 'bilinmeyen'));
    writeFileSync(join(dir, 'bilinmeyen', 'x.jpg'), '');
    expect(loadPool(dir + '/')).toEqual([{ path: 'saglik/giris@vivantes.jpg', topic: 'saglik', tags: ['vivantes'] }]);
  });
});

describe('pickImages', () => {
  const pool = [img('ulasim/a.jpg'), img('ulasim/b.jpg'), img('berlin-genel/c.jpg'), img('saglik/h@vivantes.jpg', ['vivantes']), img('saglik/i.jpg')];

  it('takes a photo from the story topic and never repeats one within an edition', () => {
    const picks = pickImages([story('ulasim'), story('ulasim')], pool, [], '2026-12-06');
    expect(picks.every((p) => p?.startsWith('ulasim/'))).toBe(true);
    expect(new Set(picks).size).toBe(2);
  });

  it('avoids recently used photos while there are fresh ones', () => {
    expect(pickImages([story('ulasim')], pool, ['ulasim/a.jpg'], 'x')).toEqual(['ulasim/b.jpg']);
    // All used lately: the one used longest ago comes back first.
    expect(pickImages([story('ulasim')], pool, ['ulasim/b.jpg', 'ulasim/a.jpg'], 'x')).toEqual(['ulasim/b.jpg']);
  });

  it('falls back to the category folder, then to no photo', () => {
    expect(pickImages([story('spor')], pool, [], 'x')).toEqual(['berlin-genel/c.jpg']);
    expect(pickImages([story('spor', 'h', 'DÜNYA')], pool, [], 'x')).toEqual([undefined]);
    expect(pickImages([story('spor', 'h', 'ALMANYA')], pool, [], 'x')).toEqual(['berlin-genel/c.jpg']);
  });

  it('uses a tagged photo only when the story names the institution', () => {
    for (let seed = 0; seed < 20; seed++) {
      expect(pickImages([story('saglik', 'Hastanelerde grev')], pool, [], String(seed))).toEqual(['saglik/i.jpg']);
    }
    const tagged = pickImages([story('saglik', 'Vivantes kliniğinde grev')], pool, ['saglik/i.jpg'], 'x');
    expect(tagged).toEqual(['saglik/h@vivantes.jpg']);
    const accented = [img('saglik/c@charite.jpg', ['charite'])];
    expect(pickImages([story('saglik', 'Charité hastanesinde grev')], accented, [], 'x')).toEqual(['saglik/c@charite.jpg']);
  });

  it('is deterministic for a seed', () => {
    const a = pickImages([story('ulasim')], pool, [], 's1');
    expect(pickImages([story('ulasim')], pool, [], 's1')).toEqual(a);
  });
});
