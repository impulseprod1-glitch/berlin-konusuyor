import { describe, expect, it } from 'vitest';
import { figureInSources, narrationChecks, resolveDraft } from '../src/editor.ts';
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
          { sourceIds: ['n1', 'n2', 'n1'], category: 'ALMANYA', topic: 'konut-kira', kicker: ' Kira ', headline: 'Başlık.', summary: ' Özet  metni ', figure: null, narration: "" },
          { sourceIds: ['n99'], category: 'DÜNYA', topic: 'dunya', kicker: 'x', headline: 'Uydurma', summary: '', figure: null, narration: "" },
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
    const draft = { stories: Array.from({ length: 7 }, () => ({ sourceIds: ['n1'], category: 'DÜNYA' as const, topic: 'dunya' as const, kicker: 'k', headline: 'h', summary: 's', figure: null, narration: "" })) };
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
    const draft = (value: string) => ({ stories: [{ sourceIds: ['n1'], category: 'BERLİN' as const, topic: 'ulasim' as const, kicker: 'k', headline: 'h', summary: 's', figure: { value, label: ' aylık bilet ' }, narration: '' }] });
    expect(resolveDraft(draft('63 €'), [src], 3)[0]!.figure).toEqual({ value: '63 €', label: 'aylık bilet' });
    expect(resolveDraft(draft('99 €'), [src], 3)[0]!.figure).toBeUndefined();
  });
});

describe('narrationChecks', () => {
  const src = { ...item('n1', 'rbb24'), title: 'Deutschlandticket kostet ab Januar 63 Euro', summary: 'Rund 1.200 Beschäftigte streiken 48 Stunden.' };

  it('keeps a spoken text whose numbers come from the sources', () => {
    expect(narrationChecks('Deutschlandticket ocaktan itibaren 63 euro oluyor; 1200 çalışan 48 saat grevde.', [src])).toBe(true);
  });

  it('drops invented numbers and texts that are too short or too long', () => {
    expect(narrationChecks('Deutschlandticket ocaktan itibaren 65 euro oluyor, zam büyük.', [src])).toBe(false);
    expect(narrationChecks('Bilet pahalanıyor.', [src])).toBe(false);
    expect(narrationChecks(Array.from({ length: 50 }, () => 'kelime').join(' '), [src])).toBe(false);
  });

  it('falls back to no narration when the check fails', () => {
    const draft = (narration: string) => ({ stories: [{ sourceIds: ['n1'], category: 'BERLİN' as const, topic: 'ulasim' as const, kicker: 'k', headline: 'h', summary: 's', figure: null, narration }] });
    expect(resolveDraft(draft('Deutschlandticket ocaktan itibaren 63 euro oluyor. Bu zam her gün trene binen herkesi etkiliyor.'), [src], 3)[0]!.narration).toBeDefined();
    expect(resolveDraft(draft('Deutschlandticket ocaktan itibaren 99 euro oluyor. Bu zam her gün trene binen herkesi etkiliyor.'), [src], 3)[0]!.narration).toBeUndefined();
  });
});
