import { describe, expect, it } from 'vitest';
import { formatReport, groupEditions, type StoryStats } from '../src/insights.ts';

const story = (id: string, timestamp: string, reach: number | null, exit: number | null): StoryStats => ({
  id, timestamp, reach, views: null, shares: null, follows: null, profileVisits: null,
  forward: null, back: 1, exit, nextAccount: null,
});

describe('story insights', () => {
  const stories = [
    story('c', '2026-12-13T18:30:05Z', 80, 10),
    story('a', '2026-12-13T06:30:00Z', 200, 40),
    story('b', '2026-12-13T06:30:40Z', 120, 6),
  ];

  it('groups stories into editions by publishing time', () => {
    expect(groupEditions(stories).map((g) => g.map((s) => s.id))).toEqual([['a', 'b'], ['c']]);
  });

  it('reports retention and the card people leave most, in Berlin time', () => {
    const report = formatReport(stories);
    expect(report).toContain('<b>07:30</b> · 2 kart · ilk kart 200 kişi, sona kalan %60');
    expect(report).toContain('1. erişim 200 · çıkış 40 (%20)');
    expect(report).toContain('En çok çıkış: 1. kart');
    expect(report).toContain('<b>19:30</b>');
  });

  it('shows a dash when Instagram withholds small numbers', () => {
    expect(formatReport([story('x', '2026-12-13T06:30:00Z', null, null)])).toContain('erişim – · çıkış – (–)');
  });
});
