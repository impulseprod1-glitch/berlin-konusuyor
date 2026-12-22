import { describe, expect, it } from 'vitest';
import { loadedTerms } from '../src/wording.ts';
// @ts-expect-error plain JavaScript module of the site, without types
import { hasLoadedTerm, selectNews, withoutLoadedTerms } from '../../scripts/haber-suzgeci.mjs';

interface Item { title: string; lang?: string; title_tr?: string; description?: string; importance?: number; relevant?: boolean; incident?: boolean; scope?: string }
const item = (title: string, o: Partial<Item> = {}): Item => ({ title, importance: 6, relevant: true, incident: false, scope: 'berlin', ...o });
const titles = (list: Item[]) => list.map((a) => a.title);

describe('site news selection', () => {
  it('never shows an individual incident, not even on a thin day', () => {
    expect(titles(selectNews([item('kaza', { incident: true, importance: 9 }), item('grev')]))).toEqual(['grev']);
  });

  it('fills a thin day with less important news, but not with irrelevant news', () => {
    expect(titles(selectNews([item('grev'), item('küçük', { importance: 1 }), item('ilgisiz', { relevant: false })]))).toEqual(['grev', 'küçük']);
  });

  it('keeps important world news, four at most, and drops the rest', () => {
    const local = Array.from({ length: 6 }, (_, i) => item(`b${i}`));
    const world = Array.from({ length: 6 }, (_, i) => item(`d${i}`, { scope: 'dunya', importance: 4 + i }));
    expect(titles(selectNews([...world, ...local])).filter((t) => t.startsWith('d'))).toEqual(['d2', 'd3', 'd4', 'd5']);
    expect(titles(selectNews([...world.slice(0, 2), ...local]))).toEqual(titles(local));
  });

  it('keeps the given order and at most twenty items', () => {
    const many = Array.from({ length: 30 }, (_, i) => item(`h${i}`, { importance: i < 15 ? 5 : 8 }));
    const out = titles(selectNews(many));
    expect(out).toHaveLength(20);
    expect(out).toEqual([...out].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))));
    expect(out).toContain('h29');
  });

  it('lets items through that no editor has judged', () => {
    expect(selectNews([{ title: 'a' }, { title: 'b' }])).toHaveLength(2);
  });
});

describe('site wording', () => {
  it('drops an untranslated German item that carries a loaded word', () => {
    const list = [{ title: 'Islamisten in Berlin', lang: 'de', description: '' }, { title: 'Islamisten', title_tr: 'Şüpheliler yakalandı', lang: 'de', description: '' }];
    expect(withoutLoadedTerms(list)).toEqual([list[1]]);
  });

  it.each(['İslamcı', 'İslami terör', 'cihatçı', 'İslam Devleti', 'Erdoğan rejimi', 'Türk rejimi', 'Müslüman toplum', 'Türkiye hükümeti'])('agrees with the stories on "%s"', (text) => {
    expect(hasLoadedTerm(text)).toBe(loadedTerms(text).length > 0);
  });
});
