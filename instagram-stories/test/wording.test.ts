import { describe, expect, it } from 'vitest';
import { resolveDraft } from '../src/editor.ts';
import type { NewsItem } from '../src/feeds.ts';
import { resolveBubbles } from '../src/ogle.ts';
import { loadedTerms } from '../src/wording.ts';

describe('loadedTerms', () => {
  it.each(['İslamcı saldırgan', 'İSLAMİ TERÖR', 'Cihatçılar', 'İslam Devleti', 'siyasal İslam', 'radikal islam', 'İslamist grup', 'Erdoğan rejimi', 'Türk rejimi', 'Ankara’daki rejimi'])('catches "%s"', (text) => {
    expect(loadedTerms(text)).not.toEqual([]);
  });

  it.each(['İslam bayramı', 'Müslüman toplum', 'Berlin camisi', 'DEAŞ üyesi tutuklandı', 'aşırılıkçı saldırgan', 'Türkiye hükümeti', 'Cumhurbaşkanı Erdoğan', 'Türk mutfağında beslenme rejimi'])('leaves "%s" alone', (text) => {
    expect(loadedTerms(text)).toEqual([]);
  });
});

const item: NewsItem = { id: 'n1', source: 'tagesschau', region: 'DE', title: 't', summary: '', link: 'https://example.com/n1', publishedAt: '2026-12-20T05:00:00Z' };

describe('forbidden terms in drafts', () => {
  it('drops a bulletin story that still carries one, in any field', () => {
    const story = { sourceIds: ['n1'], category: 'ALMANYA' as const, topic: 'polis-guvenlik' as const, kicker: 'Güvenlik', headline: 'Saldırgan tutuklandı', summary: 'Polis açıklama yaptı', figure: null, narration: '', title: '', visual: null };
    const stories = resolveDraft(
      { stories: [story, { ...story, summary: 'Polis İslamcı bir grubu araştırıyor' }, { ...story, narration: 'Cihatçı şüpheli yakalandı.' }] },
      [item],
      5,
    );
    expect(stories.map((s) => s.summary)).toEqual(['Polis açıklama yaptı']);
  });

  it('drops a noon note that carries one', () => {
    const note = { sourceIds: ['n1'], district: 'Mitte' as const, place: 'Mitte', text: 'Yeni bisiklet yolu açıldı' };
    const stories = resolveBubbles({ items: [note, { ...note, text: 'İslamcı gösteri yapıldı' }] }, [item]);
    expect(stories.map((s) => s.headline)).toEqual(['Yeni bisiklet yolu açıldı']);
  });
});
