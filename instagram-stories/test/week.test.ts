import { describe, expect, it } from 'vitest';
import { isWeeklyRecap, storiesAsItems } from '../src/week.ts';

describe('weekly recap', () => {
  it('runs only in the Sunday evening edition', () => {
    expect(isWeeklyRecap({ isoDate: '2026-12-20', slot: 'aksam' })).toBe(true); // Sunday
    expect(isWeeklyRecap({ isoDate: '2026-12-20', slot: 'sabah' })).toBe(false);
    expect(isWeeklyRecap({ isoDate: '2026-12-19', slot: 'aksam' })).toBe(false); // Saturday
  });

  it('turns published stories into citable editor input, keeping outlets and links', () => {
    const [item] = storiesAsItems([
      { category: 'BERLİN', kicker: 'Ulaşım', headline: 'BVG grevi', summary: 'İki gün sürdü.', sources: ['rbb24', 'Tagesspiegel'], links: ['https://rbb24.de/x'] },
    ]);
    expect(item).toEqual({ id: 'h1', source: 'rbb24, Tagesspiegel', region: 'BERLIN', title: 'BVG grevi', summary: 'İki gün sürdü.', link: 'https://rbb24.de/x', publishedAt: '' });
  });
});
