import { afterEach, describe, expect, it } from 'vitest';
import { config } from '../src/config.ts';
import { sampleEventPicks } from '../src/events/sample.ts';
import { carouselSlides, dateChip, dateRange, eventHtml, eventsSlides, FEED_HEIGHT, weekListHtml } from '../src/render/etkinlik.ts';
import { launchBrowser, renderSlides } from '../src/render/render.ts';

/** Slide HTML without the numeral spans, for text assertions. */
const plain = (html: string) => html.replace(/<span class="n">(.*?)<\/span>/g, '$1');

const from = '2026-12-17';

const events = config.events as { siteUrl: string };
const SITE = 'berlinkonusuyor.com/#etkinlikler';
afterEach(() => {
  events.siteUrl = '';
});

describe('feed carousel slides', () => {
  it('builds a 4:5 cover and one slide per event, at most ten items', () => {
    const picks = sampleEventPicks(from);
    const slides = carouselSlides(picks, from);
    expect(slides.map((s) => s.name)).toEqual(['k00-karusel-kapak', 'k01-karusel', 'k02-karusel', 'k03-karusel', 'k04-karusel', 'k05-karusel']);
    expect(slides.every((s) => s.height === FEED_HEIGHT && s.html.includes(`height:${FEED_HEIGHT}px`))).toBe(true);
    expect(carouselSlides([...picks, ...picks, ...picks], from)).toHaveLength(10);
  });
});

describe('events slides', () => {
  it('builds cover, one slide per event and the closing slide', () => {
    const slides = eventsSlides(sampleEventPicks(from), from);
    expect(slides.map((s) => s.name)).toEqual(['00-etkinlik-kapak', '01-etkinlik', '02-etkinlik', '03-etkinlik', '04-etkinlik', '05-etkinlik', '06-etkinlik-kapanis']);
    expect(plain(slides[2]!.html)).toContain('02 / 05');
    expect(plain(slides.at(-1)!.html)).toContain('Bilet ve detaylar için etkinlik adını arat · Kaydet, arkadaşına gönder');
    expect(slides.at(-1)!.html).toContain('Etkinliğini bize yaz.');
    for (const s of slides) expect(s.html).toContain('METİN: YAPAY ZEKÂ DESTEKLİ');
  });

  it('shows no address in any frame while siteUrl is empty', () => {
    expect(events.siteUrl).toBe('');
    const picks = sampleEventPicks(from);
    const frames = [...eventsSlides(picks, from), ...carouselSlides(picks, from), { name: 'hafta', html: weekListHtml(picks, from) }];
    for (const s of frames) {
      const text = s.html.replace(/<style[\s\S]*?<\/style>/g, '');
      expect(text, s.name).not.toMatch(/https?:|\.com|berlinkonusuyor/i);
    }
  });

  it('brings the old closing text and the address back once siteUrl is set', () => {
    events.siteUrl = SITE;
    const slides = eventsSlides(sampleEventPicks(from), from);
    const closing = slides.at(-1)!.html;
    expect(closing).toContain(SITE);
    expect(closing).toContain('Tüm liste ve bilet linkleri sitemizde');
    expect(closing).not.toContain('etkinlik adını arat');
    expect(weekListHtml(sampleEventPicks(from), from)).toContain(SITE);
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
    expect(plain(html)).toContain('1 Ocak&#39;a kadar');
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

  it('fits the 4:5 carousel, long title included, without overflow', { timeout: 60_000 }, async () => {
    const picks = sampleEventPicks(from);
    const long = { ...picks[2]!, title: 'Ballhaus Naunynstraße’de Türkçe–Almanca yeni oyun: göç, aile ve üç kuşağın uzun hikâyesi sahnede' };
    const rendered = await renderSlides(carouselSlides([...picks.slice(0, 2), long, ...picks.slice(3)], from));
    expect(rendered).toHaveLength(6);
    expect(rendered.map((r) => [r.name, r.overflow])).toEqual(rendered.map((r) => [r.name, []]));
  });
});
