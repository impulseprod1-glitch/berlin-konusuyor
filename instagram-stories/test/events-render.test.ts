import { describe, expect, it } from 'vitest';
import { sampleEventPicks } from '../src/events/sample.ts';
import { dateChip, dateRange, eventHtml, eventsSlides, weekListHtml } from '../src/render/etkinlik.ts';
import { launchBrowser, renderSlides } from '../src/render/render.ts';

const from = '2026-12-17';

describe('events slides', () => {
  it('builds cover, one slide per event and the closing slide', () => {
    const slides = eventsSlides(sampleEventPicks(from), from);
    expect(slides.map((s) => s.name)).toEqual(['00-etkinlik-kapak', '01-etkinlik', '02-etkinlik', '03-etkinlik', '04-etkinlik', '05-etkinlik', '06-etkinlik-kapanis']);
    expect(slides[2]!.html).toContain('02 / 05');
    expect(slides.at(-1)!.html).toContain('berlinkonusuyor.com/#etkinlikler');
    for (const s of slides) expect(s.html).toContain('METİN: YAPAY ZEKÂ DESTEKLİ');
  });

  it('labels dates in Turkish', () => {
    expect(dateChip('2026-12-18')).toEqual({ weekday: 'CUM', day: '18', month: 'ARA' });
    expect(dateRange('2026-12-18', '2026-12-21')).toBe('18–21 Ara');
    expect(dateRange('2026-12-30', '2027-01-03')).toBe('30 Ara – 3 Oca');
  });

  it('shows a running market under the first day, with its end date, and the open-data credit', () => {
    const [market] = sampleEventPicks(from);
    const html = eventHtml(market!, 0, 5, from);
    expect(html).toContain('<span class="d">17</span>');
    expect(html).toContain('1 Ocak&#39;a kadar');
    expect(html).toContain('Senatsverwaltung WEB');
  });

  it('never lets event text inject markup', () => {
    const [p] = sampleEventPicks(from);
    const html = eventHtml({ ...p!, title: '<img src=x onerror=alert(1)>' }, 0, 1, from);
    expect(html).not.toContain('<img src=x');
    expect(weekListHtml([{ ...p!, title: '<b>x</b>' }], from)).not.toContain('<b>x</b>');
  });
});

/* Rendering needs Chrome (preinstalled on GitHub's runners; locally CHROME_PATH or an installed Chrome). */
const chrome = await launchBrowser()
  .then(async (b) => (await b.close(), true))
  .catch(() => false);

describe.skipIf(!chrome)('events slides in Chrome', () => {
  it('fits a long title and the whole Monday list without overflow', { timeout: 60_000 }, async () => {
    const picks = sampleEventPicks(from);
    const long = { ...picks[2]!, title: 'Ballhaus Naunynstraße’de Türkçe–Almanca yeni oyun: göç, aile ve üç kuşağın uzun hikâyesi sahnede' };
    const rendered = await renderSlides([
      ...eventsSlides([...picks.slice(0, 2), long, ...picks.slice(3)], from),
      { name: 'week', html: weekListHtml(picks, from) },
    ]);
    expect(rendered.map((r) => [r.name, r.overflow])).toEqual(rendered.map((r) => [r.name, []]));
  });
});
