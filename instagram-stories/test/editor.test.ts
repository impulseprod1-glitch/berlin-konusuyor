import { describe, expect, it } from 'vitest';
import { figureInSources, resolveDraft } from '../src/editor.ts';
import type { NewsItem } from '../src/feeds.ts';

const item = (id: string, source: string): NewsItem => ({
  id,
  source,
  region: 'DE',
  title: 't',
  summary: '',
  link: `https://example.com/${id}`,
  publishedAt: '2026-10-05T05:00:00Z',
});

describe('resolveDraft', () => {
  it('attributes stories from cited items and drops stories that cite nothing real', () => {
    const stories = resolveDraft(
      {
        stories: [
          { sourceIds: ['n1', 'n2', 'n1'], category: 'ALMANYA', topic: 'konut-kira', kicker: ' Kira ', headline: 'Başlık.', summary: ' Özet  metni ', figure: null },
          { sourceIds: ['n99'], category: 'DÜNYA', topic: 'dunya', kicker: 'x', headline: 'Uydurma', summary: '', figure: null },
        ],
      },
      [item('n1', 'tagesschau'), item('n2', 'DW Türkçe')],
      5,
    );
    expect(stories).toEqual([
      {
        category: 'ALMANYA',
        topic: 'konut-kira',
        kicker: 'Kira',
        headline: 'Başlık',
        summary: 'Özet metni',
        sources: ['tagesschau', 'DW Türkçe'],
        links: ['https://example.com/n1', 'https://example.com/n2'],
      },
    ]);
  });

  it('caps the number of stories', () => {
    const draft = { stories: Array.from({ length: 7 }, () => ({ sourceIds: ['n1'], category: 'DÜNYA' as const, topic: 'dunya' as const, kicker: 'k', headline: 'h', summary: 's', figure: null })) };
    expect(resolveDraft(draft, [item('n1', 'BBC News')], 5)).toHaveLength(5);
  });
});

describe('figure', () => {
  const src = { ...item('n1', 'rbb24'), title: 'Deutschlandticket kostet ab Januar 63 Euro', summary: 'Rund 1.200 Beschäftigte streiken 48 Stunden, Inflation bei 3,2 Prozent.' };

  it('keeps a number that the source wrote, in either notation', () => {
    expect(figureInSources('63 €', [src])).toBe(true);
    expect(figureInSources('1200 kişi', [src])).toBe(true);
    expect(figureInSources('%3,2', [src])).toBe(true);
    expect(figureInSources('48 saat', [src])).toBe(true);
  });

  it('drops invented, computed or wordy figures', () => {
    expect(figureInSources('65 €', [src])).toBe(false);
    expect(figureInSources('iki kat', [src])).toBe(false);
    expect(figureInSources('63 € ve 1.200 kişi birlikte', [src])).toBe(false);
  });

  it('attaches only checked figures to the story', () => {
    const draft = (value: string) => ({ stories: [{ sourceIds: ['n1'], category: 'BERLİN' as const, topic: 'ulasim' as const, kicker: 'k', headline: 'h', summary: 's', figure: { value, label: ' aylık bilet ' } }] });
    expect(resolveDraft(draft('63 €'), [src], 3)[0]!.figure).toEqual({ value: '63 €', label: 'aylık bilet' });
    expect(resolveDraft(draft('99 €'), [src], 3)[0]!.figure).toBeUndefined();
  });
});
