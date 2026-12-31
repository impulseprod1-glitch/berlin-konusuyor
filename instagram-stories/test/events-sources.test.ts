import { describe, expect, it } from 'vitest';
import { ablative, priceLabel, resolveEventDraft, supportedBadges } from '../src/events/editor.ts';
import { dueEventsPrepare, dueEventsPublish, eventsKey, kindOn, latestEventsEdition } from '../src/events/schedule.ts';
import { parseManual } from '../src/events/sources/manual.ts';
import { isoFromGerman, parseOpenData } from '../src/events/sources/opendata.ts';
import { artistQueries, dateInQuote, loadArtists, noFetchDomains, sameUrl, verifySuggestions, type Suggestion } from '../src/events/sources/websearch.ts';
import { mergeLog } from '../src/commands.ts';
import type { RawEvent } from '../src/events/types.ts';
import { config } from '../src/config.ts';

const weekly = config.events as { enabled: boolean };

describe('open data', () => {
  it('reads both SimpleSearch lists', () => {
    const events = parseOpenData(
      {
        index: [
          { id: 1, bezirk: 'Mitte', name: 'WeihnachtsZauber', strasse: 'Gendarmenmarkt', von: '24.11.2026', bis: '31.12.2026', oeffnungszeiten: '12-22 Uhr', w3: 'www.example.org' },
          { id: 2, bezeichnung: 'Straßenfest', strasse: 'Bergmannstr.', von: '2026-12-19', bis: '2026-12-19', www: 'https://fest.example' },
          { id: 3, name: 'Ohne Datum' },
        ],
      },
      'Weihnachtsmärkte',
    );
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ title: 'WeihnachtsZauber', date: '2026-11-24', endDate: '2026-12-31', district: 'Mitte', url: 'https://www.example.org', source: 'açık veri' });
    expect(events[0]!.credit).toContain('CC BY');
    expect(events[1]).not.toHaveProperty('endDate');
    expect(isoFromGerman('1.2.2027')).toBe('2027-02-01');
  });

  it('rejects a challenge page instead of JSON', () => {
    expect(() => parseOpenData({ html: '<!doctype html>' }, 'x')).toThrow('unexpected format');
  });
});

describe('manual list', () => {
  it('reads valid entries and reports broken ones', () => {
    const { events, problems } = parseManual({
      etkinlikler: [
        { baslik: 'Kermes', tarih: '2026-12-20', saat: '11:00', mekan: 'Şehitlik Camii', link: 'https://example.org/k', fiyat: 0 },
        { baslik: 'Kein Datum', mekan: 'X', link: 'https://example.org' },
      ],
    });
    expect(events).toEqual([expect.objectContaining({ id: 'el0', title: 'Kermes', time: '11:00', price: 0, source: 'elle' })]);
    expect(problems).toEqual([expect.stringContaining('#2')]);
  });
});

describe('artist concert queries', () => {
  it('groups the artists so the whole list costs a few searches', () => {
    const artists = loadArtists();
    expect(artists.length).toBeGreaterThan(30);
    const queries = artistQueries(artists, 9, '2026');
    expect(queries.length).toBe(Math.ceil(new Set(artists).size / 9));
    expect(queries.length).toBeLessThanOrEqual(6);
    expect(queries[0]).toMatch(/^"Tarkan" OR "Sezen Aksu" OR .* Berlin Konzert 2026$/);
  });

  it('dedupes names and strips quotes', () => {
    expect(artistQueries(['A "B"', 'A "B"', ' C '], 5, '2026')).toEqual(['"A B" OR "C" Berlin Konzert 2026']);
  });

  it('never opens ticket and venue sites, only finds them', () => {
    expect(noFetchDomains()).toEqual(expect.arrayContaining(['berlin.de', 'eventim.de', 'tempodrom.de']));
  });
});

describe('web search verification', () => {
  it('finds the date in German, Turkish and English quotes', () => {
    expect(dateInQuote('2026-12-19', 'Samstag, 19.12.2026, 18 Uhr')).toBe(true);
    expect(dateInQuote('2026-12-19', 'am 19. Dezember im Saal')).toBe(true);
    expect(dateInQuote('2026-12-19', '19 Aralık Cumartesi')).toBe(true);
    expect(dateInQuote('2026-12-19', 'Saturday, December 19')).toBe(true);
    expect(dateInQuote('2026-12-19', 'Datum: 2026-12-19')).toBe(true);
    expect(dateInQuote('2026-12-19', '9. Dezember')).toBe(false);
    expect(dateInQuote('2026-12-19', '19.11.2026')).toBe(false);
  });

  const s = (o: Partial<Suggestion>): Suggestion => ({
    title: 'Kermes',
    date: '2026-12-20',
    endDate: null,
    time: null,
    venue: 'Moschee',
    district: null,
    url: 'https://igmg.example/kermes',
    price: null,
    dateQuote: 'Sonntag, 20.12.',
    description: 'Basar',
    ...o,
  });

  it('keeps only suggestions with a seen URL and a verifiable date in the window', () => {
    const seen = ['http://www.igmg.example/kermes/'];
    const { events, dropped } = verifySuggestions(
      [
        s({}),
        s({ title: 'Uydurma', url: 'https://nowhere.example/x' }),
        s({ title: 'Yanlış tarih', dateQuote: 'Sonntag, 27.12.' }),
        s({ title: 'Geç', date: '2027-01-30', dateQuote: '30.01.' }),
        s({ title: 'Yasak', url: 'https://www.berlin.de/events/1' }),
        s({ title: 'Linksiz', url: '' }),
      ],
      [...seen, 'https://www.berlin.de/events/1'],
      '2026-12-17',
      '2026-12-27',
    );
    expect(events.map((e) => e.title)).toEqual(['Kermes']);
    expect(events[0]).toMatchObject({ source: 'web', date: '2026-12-20' });
    expect(dropped).toHaveLength(5);
    expect(sameUrl('https://a.example/x?utm=1', 'http://www.a.example/x/')).toBe(true);
  });

  it('accepts a concert found on a ticket site as long as the search showed it and the snippet has the date', () => {
    const url = 'https://www.eventim.de/event/mabel-matiz-tempodrom-123/';
    const concert = s({ title: 'Mabel Matiz', date: '2026-12-19', url, dateQuote: 'Sa, 19.12.2026 · Tempodrom' });
    expect(verifySuggestions([concert], [url], '2026-12-17', '2026-12-27').events).toHaveLength(1);
    expect(verifySuggestions([concert], [], '2026-12-17', '2026-12-27').dropped).toEqual(['Mabel Matiz (URL aramada görülmedi)']);
  });
});

describe('selection rules', () => {
  const events: RawEvent[] = [
    { id: 'tm1', title: 'Konzert A', date: '2026-12-18', venue: 'A', url: 'https://a', source: 'web', price: 25 },
    { id: 'tm2', title: 'Konzert B', date: '2026-12-19', venue: 'B', url: 'https://b', source: 'web', price: 30 },
    { id: 'tm3', title: 'Konzert C', date: '2026-12-20', venue: 'C', url: 'https://c', source: 'web' },
    { id: 'el1', title: 'Kermes', date: '2026-12-20', venue: 'Şehitlik Camii', url: 'https://k', source: 'elle', price: 0, text: 'Für Familien und Kinder' },
  ];
  const pick = (id: string, category: 'MÜZİK' | 'TOPLULUK', badges: ('Ücretsiz' | 'Çocuklarla' | 'Türkçe')[] = []) => ({ id, category, title: `${id} başlık.`, why: 'Neden', badges });

  it('caps concerts at two, drops made-up picks and orders by date', () => {
    const { picks, warnings } = resolveEventDraft(
      { picks: [pick('tm2', 'MÜZİK'), pick('tm1', 'MÜZİK'), pick('tm3', 'MÜZİK'), pick('xx9', 'TOPLULUK'), pick('el1', 'TOPLULUK', ['Ücretsiz', 'Çocuklarla'])] },
      events,
      5,
    );
    expect(picks.map((p) => p.event.id)).toEqual(['tm1', 'tm2', 'el1']);
    expect(picks[0]!.title).toBe('tm1 başlık');
    expect(picks[2]!.badges).toEqual(['Ücretsiz', 'Çocuklarla']);
    expect(warnings).toEqual([expect.stringContaining('Konser sınırı'), expect.stringContaining('Kaynağı olmayan')]);
  });

  it('warns when nothing is free or for families', () => {
    const { warnings } = resolveEventDraft({ picks: [pick('tm1', 'MÜZİK')] }, events, 5);
    expect(warnings).toContain('Aileye uygun ya da ücretsiz etkinlik yok');
  });

  it('keeps only badges the source supports', () => {
    expect(supportedBadges(['Ücretsiz', 'Türkçe', 'Çocuklarla'], events[0]!)).toEqual([]);
    expect(supportedBadges(['Türkçe'], events[3]!)).toEqual(['Türkçe']);
  });

  it('writes prices with the right Turkish suffix', () => {
    expect(priceLabel({ ...events[0]!, price: 0 })).toBe('Ücretsiz');
    expect(priceLabel(events[0]!)).toBe("€25'ten");
    expect(priceLabel(events[1]!)).toBe("€30'dan");
    expect(priceLabel({ ...events[0]!, price: 39.9 })).toBe("€39,90'dan");
    expect(priceLabel(events[2]!)).toBeUndefined();
    expect(['1', '6', '9', '10', '20', '40', '100'].map(ablative)).toEqual(['den', 'dan', 'dan', 'dan', 'den', 'tan', 'den']);
  });
});

describe('events schedule', () => {
  it('knows the Thursday series and the Monday list', () => {
    expect(kindOn('2026-12-17')).toBe('seri');
    expect(kindOn('2026-12-21')).toBe('pazartesi');
    expect(kindOn('2026-12-18')).toBeNull();
    expect(eventsKey({ isoDate: '2026-12-21', kind: 'pazartesi' })).toBe('etkinlik-2026-12-21-pazartesi');
    expect(latestEventsEdition('2026-12-19')).toEqual({ isoDate: '2026-12-17', kind: 'seri' });
  });

  it('is due for prepare at 17:00 and for publish from 19:20 on Thursday (CET)', () => {
    weekly.enabled = false;
    expect(dueEventsPrepare(new Date('2026-12-17T16:00:00Z'))).toBeNull();
    weekly.enabled = true;
    expect(dueEventsPrepare(new Date('2026-12-17T16:00:00Z'))).toEqual({ isoDate: '2026-12-17', kind: 'seri' });
    expect(dueEventsPrepare(new Date('2026-12-17T12:00:00Z'))).toBeNull();
    expect(dueEventsPublish(new Date('2026-12-17T18:40:00Z'))).toEqual({ isoDate: '2026-12-17', kind: 'seri' });
    expect(dueEventsPublish(new Date('2026-12-18T18:40:00Z'))).toBeNull();
  });
});

describe('command log', () => {
  it('keeps ten days, oldest first', () => {
    const now = Date.parse('2026-12-17T12:00:00Z');
    const old = { at: now - 11 * 86_400_000, command: { type: 'cancel' as const } };
    const a = { at: now - 86_400_000, command: { type: 'add' as const, url: 'https://x' } };
    const b = { at: now - 1000, command: { type: 'reset' as const } };
    expect(mergeLog([old, b], [a], now)).toEqual([a, b]);
  });
});
