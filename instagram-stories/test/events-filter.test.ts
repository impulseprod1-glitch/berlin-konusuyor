import { describe, expect, it } from 'vitest';
import { blacklistReason, eventKey, filterEvents, inWindow, loadBlacklist } from '../src/events/filter.ts';
import type { RawEvent } from '../src/events/types.ts';

const ev = (o: Partial<RawEvent> & { title: string }): RawEvent => ({ id: 'x', date: '2026-12-18', venue: 'Berlin', url: 'https://example.org', source: 'Ticketmaster', ...o });
const blacklist = loadBlacklist();

describe('nightlife blacklist', () => {
  it('drops parties, techno and afterwork', () => {
    expect(blacklistReason(ev({ title: 'Techno Night @ X' }), blacklist)).not.toBeNull();
    expect(blacklistReason(ev({ title: 'Afterwork Party' }), blacklist)).not.toBeNull();
    expect(blacklistReason(ev({ title: 'Ü30-Party' }), blacklist)).not.toBeNull();
    expect(blacklistReason(ev({ title: 'Silvester mit DJ Ali' }), blacklist)).not.toBeNull();
    expect(blacklistReason(ev({ title: 'Türk Gecesi', text: 'Disco bis 5 Uhr' }), blacklist)).not.toBeNull();
    expect(blacklistReason(ev({ title: 'Rave in the Bunker' }), blacklist)).not.toBeNull();
  });

  it('drops events at known clubs', () => {
    expect(blacklistReason(ev({ title: 'Klubnacht', venue: 'Berghain' }), blacklist)).toContain('Berghain');
    expect(blacklistReason(ev({ title: 'Live Set', venue: 'Sisyphos Berlin' }), blacklist)).toContain('Sisyphos');
  });

  it('keeps concerts, mosque events and words that only look alike', () => {
    expect(blacklistReason(ev({ title: 'Sezen Aksu Konseri', venue: 'Uber Arena' }), blacklist)).toBeNull();
    expect(blacklistReason(ev({ title: 'DİTİB Kermes', venue: 'Şehitlik Camii' }), blacklist)).toBeNull();
    expect(blacklistReason(ev({ title: 'Barenboim dirigiert Beethoven', venue: 'Pierre Boulez Saal' }), blacklist)).toBeNull();
    expect(blacklistReason(ev({ title: 'Ravensburger Spieletag für Familien' }), blacklist)).toBeNull();
    expect(blacklistReason(ev({ title: 'Discount-Flohmarkt' }), blacklist)).toBeNull();
  });
});

describe('date window and repeats', () => {
  const from = '2026-12-17';
  const until = '2026-12-27';

  it('keeps events inside the window, and markets that are still running', () => {
    expect(inWindow(ev({ title: 'a', date: '2026-12-17' }), from, until)).toBe(true);
    expect(inWindow(ev({ title: 'a', date: '2026-12-27' }), from, until)).toBe(true);
    expect(inWindow(ev({ title: 'a', date: '2026-12-16' }), from, until)).toBe(false);
    expect(inWindow(ev({ title: 'a', date: '2026-12-28' }), from, until)).toBe(false);
    expect(inWindow(ev({ title: 'Markt', date: '2026-11-24', endDate: '2026-12-31' }), from, until)).toBe(true);
    expect(inWindow(ev({ title: 'Markt', date: '2026-11-24', endDate: '2026-12-10' }), from, until)).toBe(false);
  });

  it('merges the same event from two sources, preferring the hand-entered one', () => {
    const { events } = filterEvents(
      [
        ev({ id: 'tm1', title: 'Sezen Aksu – Konser', date: '2026-12-19', price: 59, image: 'https://img/1.jpg' }),
        ev({ id: 'el1', title: 'Sezen Aksu Konser', date: '2026-12-19', source: 'elle', venue: 'Uber Arena' }),
        ev({ id: 'tm2', title: 'Sezen Aksu Konser', date: '2026-12-20' }),
      ],
      { from, until, blacklist },
    );
    expect(events).toHaveLength(2);
    expect(events[0]!.id).toBe('el1');
    expect(events[0]!.venue).toBe('Uber Arena');
    expect(events[0]!.image).toBe('https://img/1.jpg');
  });

  it('drops events published in the last weeks and reports why', () => {
    const repeat = ev({ title: 'Kermes', date: '2026-12-20' });
    const { events, dropped } = filterEvents([repeat, ev({ title: 'Afterwork Party' }), ev({ title: 'Old', date: '2026-12-01' })], {
      from,
      until,
      published: [eventKey(repeat)],
      blacklist,
    });
    expect(events).toEqual([]);
    expect(dropped).toEqual(['Kermes: son haftalarda paylaşıldı', expect.stringContaining('Afterwork Party: gece hayatı')]);
  });

  it('sorts by date and time', () => {
    const { events } = filterEvents(
      [ev({ title: 'b', date: '2026-12-19', time: '20:00' }), ev({ title: 'c', date: '2026-12-19', time: '11:00' }), ev({ title: 'a', date: '2026-12-18' })],
      { from, until, blacklist },
    );
    expect(events.map((e) => e.title)).toEqual(['a', 'c', 'b']);
  });
});
