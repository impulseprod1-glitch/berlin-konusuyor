import { describe, expect, it } from 'vitest';
import { config } from '../src/config.ts';
import { storyCountOf } from '../src/edition.ts';
import { figureInSources, hookChecks, narrationChecks, offLimits, resolveDraft, titleChecks } from '../src/editor.ts';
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
          { sourceIds: ['n1', 'n2', 'n1'], category: 'ALMANYA', topic: 'konut-kira', kicker: ' Kira ', headline: 'Başlık.', summary: ' Özet  metni ', figure: null, narration: "", title: "", visual: null },
          { sourceIds: ['n99'], category: 'DÜNYA', topic: 'dunya', kicker: 'x', headline: 'Uydurma', summary: '', figure: null, narration: "", title: "", visual: null },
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
    const draft = { stories: Array.from({ length: 7 }, () => ({ sourceIds: ['n1'], category: 'DÜNYA' as const, topic: 'dunya' as const, kicker: 'k', headline: 'h', summary: 's', figure: null, narration: "", title: "", visual: null })) };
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
    const draft = (value: string) => ({ stories: [{ sourceIds: ['n1'], category: 'BERLİN' as const, topic: 'ulasim' as const, kicker: 'k', headline: 'h', summary: 's', figure: { value, label: ' aylık bilet ' }, narration: '', title: '', visual: null }] });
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
    const draft = (narration: string) => ({ stories: [{ sourceIds: ['n1'], category: 'BERLİN' as const, topic: 'ulasim' as const, kicker: 'k', headline: 'h', summary: 's', figure: null, narration, title: "", visual: null }] });
    expect(resolveDraft(draft('Deutschlandticket ocaktan itibaren 63 euro oluyor. Bu zam her gün trene binen herkesi etkiliyor.'), [src], 3)[0]!.narration).toBeDefined();
    expect(resolveDraft(draft('Deutschlandticket ocaktan itibaren 99 euro oluyor. Bu zam her gün trene binen herkesi etkiliyor.'), [src], 3)[0]!.narration).toBeUndefined();
  });
});

describe('titleChecks', () => {
  const src = { id: 'n1', source: 'rbb24', title: 'Deutschlandticket kostet ab Januar 63 Euro', summary: '', link: 'https://x', published: '' } as unknown as Parameters<typeof titleChecks>[1][number];

  it('keeps a short title and drops a long one or one with a made-up number', () => {
    expect(titleChecks('Deutschlandticket 63 euro oluyor', [src])).toBe(true);
    expect(titleChecks('Bu başlık ekranda okunamayacak kadar uzun ve fazla kelime içeriyor', [src])).toBe(false);
    expect(titleChecks('Bilet 70 euro oluyor', [src])).toBe(false);
    expect(titleChecks('Zam', [src])).toBe(false);
  });

  it('shows the headline when the title fails', () => {
    const draft = (title: string) => ({ stories: [{ sourceIds: ['n1'], category: 'BERLİN' as const, topic: 'ulasim' as const, kicker: 'k', headline: 'h', summary: 's', figure: null, narration: '', title, visual: null }] });
    expect(resolveDraft(draft('Bilet pahalanıyor'), [src], 3)[0]!.title).toBe('Bilet pahalanıyor');
    expect(resolveDraft(draft('Bu başlık ekranda okunamayacak kadar uzun ve fazla kelime içeriyor'), [src], 3)[0]!.title).toBeUndefined();
  });
});

describe('offLimits', () => {
  it.each(['Akşam bir bira içip dinlenin', 'Glühwein keyfi başlıyor', 'Şarap festivali', 'Sarhoş sürücü', 'Cinsel içerikli şaka'])('flags "%s"', (t) => {
    expect(offLimits(t)).toBe(true);
  });
  it.each(['Biraz yağmur bekleniyor', 'Rakip takım kazandı', 'Yaban domuzları Grunewald’da', 'Bahis konusu yasa', 'Dışişleri Bakanı Berlin’de'])('leaves "%s" alone', (t) => {
    expect(offLimits(t)).toBe(false);
  });
});

describe('visual', () => {
  const src = { id: 'n1', source: 'rbb24', region: 'BERLIN' as const, title: 'BVG: Ticket kostet 66,80 Euro', summary: 'Bisher 63 Euro', link: 'https://example.com', publishedAt: '2026-12-20T05:00:00Z' };
  const draft = (yeni: string) => ({ stories: [{ sourceIds: ['n1'], category: 'BERLİN' as const, topic: 'ulasim' as const, kicker: 'k', headline: 'h', summary: 's', figure: null, narration: '', title: '', visual: { tur: 'sayi' as const, eski: '63 €', yeni, etiket: 'aylık bilet' } }] });
  it('keeps the story but drops a graphic with an invented number', () => {
    expect(resolveDraft(draft('66,80 €'), [src], 3)[0]!.visual).toMatchObject({ yeni: '66,80 €' });
    const [story] = resolveDraft(draft('67 €'), [src], 3);
    expect(story).toBeDefined();
    expect(story!.visual).toBeUndefined();
  });
});

describe('opening line', () => {
  const src = { ...item('n1', 'rbb24'), title: 'Deutschlandticket kostet ab Januar 63 Euro', summary: '' };

  it('takes one short statement whose numbers the sources wrote', () => {
    expect(hookChecks('Deutschlandticket ocaktan itibaren 63 euro.', [src])).toBe(true);
    expect(hookChecks('Deutschlandticket ocaktan itibaren 65 euro.', [src])).toBe(false);
  });

  it('refuses questions, exclamations, two sentences and long lines', () => {
    for (const t of ['Bilet fiyatları ne oldu?', 'Bilet fiyatı uçtu gitti!', 'Bilet pahalandı. Herkes şaşkın.', 'Bilet zamlandı.', 'Bu bilet ocaktan itibaren bütün yolcular için çok daha pahalı olacak.'])
      expect(hookChecks(t, [src]), t).toBe(false);
  });
});

describe('stories per edition', () => {
  it('gives the morning three, the evening the usual number', () => {
    expect(storyCountOf('sabah')).toBe(3);
    expect(storyCountOf('aksam')).toBe(config.storyCount);
  });
});
