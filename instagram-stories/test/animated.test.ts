import { describe, expect, it } from 'vitest';
import { guideFor, loadGuides, nextGuide, parseGuides } from '../src/amt.ts';
import type { NewsItem } from '../src/feeds.ts';
import { animationArgs } from '../src/music.ts';
import { resolveBubbles, shorten, toBubbles } from '../src/ogle.ts';
import { amtScenes } from '../src/render/amt-rehberi.ts';
import { launchBrowser } from '../src/render/render.ts';
import { fitSize, motionPage, progressBars, windows } from '../src/render/motion.ts';
import type { Story } from '../src/editor.ts';
import { OGLE_SECONDS, ogleScene } from '../src/render/ogle-arasi.ts';
import { sponsorFor, type Sponsor } from '../src/sponsor.ts';

const item = (id: string, source = 'rbb24'): NewsItem =>
  ({ id, source, region: 'BERLIN', title: 't', summary: 's', link: `https://x/${id}`, publishedAt: '2026-12-10T08:00:00Z' }) as NewsItem;

describe('Öğle arası Berlin notes', () => {
  it('keeps only notes with real sources, at most three', () => {
    const stories = resolveBubbles(
      {
        items: [
          { sourceIds: ['n1'], district: 'Neukölln', place: 'Neukölln', text: 'Sonnenallee’de yeni pazar alanı açılıyor.' },
          { sourceIds: ['n9'], district: 'Mitte', place: 'Mitte', text: 'Uydurma' },
          { sourceIds: ['n2', 'n3'], district: 'Mitte', place: 'Wedding', text: 'U6 hattında gece çalışması' },
          { sourceIds: ['n3'], district: 'Berlin', place: 'Berlin', text: 'Üç' },
          { sourceIds: ['n1'], district: 'Pankow', place: 'Pankow', text: 'Dört' },
        ],
      },
      [item('n1'), item('n2'), item('n3', 'tagesschau')],
    );
    expect(stories.map((s) => s.kicker)).toEqual(['Neukölln', 'Wedding', 'Berlin']);
    expect(stories[0]!.headline).toBe('Sonnenallee’de yeni pazar alanı açılıyor');
    expect(stories[1]).toMatchObject({ summary: 'Mitte', sources: ['rbb24', 'tagesschau'], category: 'BERLİN' });
    expect(toBubbles(stories)[1]).toEqual({ district: 'Wedding', text: 'U6 hattında gece çalışması' });
  });

  it('shortens over-long notes at a word boundary', () => {
    const s = shorten('Bu cümle balonun taşıyabileceğinden çok daha uzun olduğu için kısaltılmalı', 40);
    expect(s.length).toBeLessThanOrEqual(40);
    expect(s.endsWith('…')).toBe(true);
    expect(shorten('kısa', 40)).toBe('kısa');
  });

  it('builds one window per note, the first one on screen from frame 0, each with its own photo', () => {
    const scene = ogleScene([{ district: 'Neukölln', text: 'A <b> & B' }, { district: 'Mitte', text: 'x', photo: 'konut-kira/altbau-cephe.jpg' }]);
    expect(scene.seconds).toBe(OGLE_SECONDS);
    expect(scene.html.match(/data-box=/g)).toHaveLength(2);
    expect(scene.html.match(/data-group="not"/g)).toHaveLength(2);
    expect(scene.html).toContain('data-w="0.00,6.00"');
    expect(scene.html).toContain('data-w="6.00,12.00"');
    expect(scene.html.match(/data-ph=/g)).toHaveLength(2);
    expect(scene.html.match(/data-bar=/g)).toHaveLength(2);
    expect(scene.html).toContain('Neukölln');
    expect(scene.html).toContain('&lt;b&gt;');
    expect(scene.html).toContain('window.render');
  });

  it('carries the story photo into the note', () => {
    const story = { category: 'BERLİN', kicker: 'Mitte', headline: 'h', summary: '', sources: [], links: [], image: 'ulasim/x.jpg' } as Story;
    expect(toBubbles([story])[0]).toEqual({ district: 'Mitte', text: 'h', photo: 'ulasim/x.jpg' });
  });
});

describe('motion helpers', () => {
  it('lays windows back to back, the first from 0', () => {
    expect(windows(3, 0, 4)).toEqual([[0, 4], [4, 8], [8, 12]]);
    expect(windows(2, 1.8, 3)).toEqual([[0, 4.8], [4.8, 7.8]]);
  });

  it('shrinks long text step by step', () => {
    const steps: [number, number][] = [[34, 96], [48, 84]];
    expect(fitSize('kısa', steps, 74)).toBe(96);
    expect(fitSize('x'.repeat(40), steps, 74)).toBe(84);
    expect(fitSize('x'.repeat(60), steps, 74)).toBe(74);
  });

  it('draws one bar per window and an OLED black page', () => {
    expect(progressBars(windows(4, 0, 3)).match(/data-bar=/g)).toHaveLength(4);
    expect(motionPage('<p>x</p>')).toContain('background:#000');
  });
});

describe('Amt Rehberi', () => {
  const guide = (yayin: string, konu = 'Anmeldung') =>
    JSON.stringify({
      no: 1,
      yayin,
      konu,
      giris: 'Adres kaydını **14 gün** içinde yap.',
      adimlar: [
        { baslik: 'A', aciklama: 'a' },
        { baslik: 'B', aciklama: 'b' },
      ],
      hatirlatma: { baslik: 'Anmeldung', vurgu: 'ücretsiz.' },
      ipucu: 'İpucu',
      kaynak: 'service.berlin.de',
    });

  it('finds the guide for a date and the next one for the teaser', () => {
    const { guides, problems } = parseGuides([
      { name: 'b.json', text: guide('2026-12-21', 'Kindergeld') },
      { name: 'a.json', text: guide('2026-12-14') },
    ]);
    expect(problems).toEqual([]);
    expect(guideFor('2026-12-14', guides)?.konu).toBe('Anmeldung');
    expect(guideFor('2026-12-15', guides)).toBeUndefined();
    expect(nextGuide('2026-12-14', guides)?.konu).toBe('Kindergeld');
    expect(nextGuide('2026-12-21', guides)).toBeUndefined();
  });

  it('reports broken files and double bookings instead of throwing', () => {
    const { guides, problems } = parseGuides([
      { name: 'bad.json', text: '{' },
      { name: 'short.json', text: JSON.stringify({ no: 2 }) },
      { name: 'x.json', text: guide('2026-12-28') },
      { name: 'y.json', text: guide('2026-12-28') },
    ]);
    expect(guides).toEqual([]);
    expect(problems).toHaveLength(3);
  });

  it('ships valid guides', () => {
    const { guides, problems } = loadGuides();
    expect(problems).toEqual([]);
    expect(guides.length).toBeGreaterThan(0);
  });

  it('renders three scenes; the steps scene grows with the number of steps', () => {
    const { guides } = parseGuides([{ name: 'a.json', text: guide('2026-12-14') }]);
    const scenes = amtScenes(guides[0]!);
    expect(scenes.map((s) => s.name)).toEqual(['00-amt-kapak', '01-amt-adimlar', '02-amt-hatirlatma']);
    expect(scenes[1]!.seconds).toBeCloseTo(1.8 + 3 * 2 + 1.5);
    expect(scenes[0]!.html).toContain('<b>14 gün</b>');
    expect(scenes[1]!.html.match(/data-bar=/g)).toHaveLength(2);
    // The first step is there on frame 0, the last one stays to the end.
    expect(scenes[1]!.html).toContain('data-w="0.00,4.80"');
    expect(scenes[1]!.html).toContain('data-w="4.80,9.30"');
    expect(scenes[2]!.html).not.toContain('Gelecek hafta');
    expect(amtScenes(guides[0]!, { ...guides[0]!, konu: 'Kindergeld' })[2]!.html).toContain('Kindergeld');
    // Without a "foto" field the Bürgeramt photo is used.
    expect(guides[0]!.foto).toBe('goc-oturum/burgeramt-giris.jpg');
  });
});

describe('animated video encoding', () => {
  it('reads frames from stdin and mixes in the track from the offset', () => {
    const args = animationArgs({ fps: 60, duration: 13, track: 'm.mp3', offset: 21, out: 'o.mp4' });
    expect(args.join(' ')).toContain('-f image2pipe -framerate 60 -c:v mjpeg -i -');
    expect(args.join(' ')).toContain('-ss 21 -i m.mp3');
    expect(args.join(' ')).toContain('afade=t=out:st=12.4');
    expect(args.at(-1)).toBe('o.mp4');
  });

  it('stays silent without a track', () => {
    expect(animationArgs({ fps: 30, duration: 8, track: null, offset: 0, out: 'o.mp4' })).not.toContain('-map');
  });
});

describe('sponsor on the lunch edition', () => {
  it('never shows an ad in the animated edition', () => {
    const s = { marka: 'X', baslangic: '2026-12-01', bitis: '2026-12-31', bulten: 'ikisi' } as Sponsor;
    expect(sponsorFor({ isoDate: '2026-12-10', slot: 'sabah' }, [s])).toBe(s);
    expect(sponsorFor({ isoDate: '2026-12-10', slot: 'ogle' }, [s])).toBeUndefined();
  });
});

/* Layout in Chrome (preinstalled on GitHub's runners; locally CHROME_PATH or an installed Chrome). */
const chrome = await launchBrowser()
  .then(async (b) => (await b.close(), true))
  .catch(() => false);

describe.skipIf(!chrome)('animated scenes in Chrome', () => {
  it('fits the longest notes and guide texts inside the safe area', { timeout: 60_000 }, async () => {
    const long = (n: number) => 'Kira tavanı davasında yeni karar çıktı ve herkes bekliyor uzun uzun'.slice(0, n);
    const note = { district: 'Charlottenburg-Wilmersdorf', text: long(60) };
    const { guides } = parseGuides([
      {
        name: 'max.json',
        text: JSON.stringify({
          no: 12,
          yayin: '2026-12-14',
          konu: 'Wohngeld başvurusu ya',
          giris: 'Berlin’e taşındın mı? Adres kaydını **14 gün** içinde yapman gerekiyor. '.repeat(2).slice(0, 140),
          adimlar: Array.from({ length: 4 }, () => ({ baslik: 'Belgeleri eksiksiz topla', aciklama: 'açıklama '.repeat(10).slice(0, 90) })),
          hatirlatma: { baslik: 'Başvuru ücretsiz', vurgu: 'ama süreli!!', alt: 'Son tarihi kaçırırsan para geri gelmiyor' },
          ipucu: 'ipucu '.repeat(22).slice(0, 130),
          kaynak: 'service.berlin.de/dienstleistung/120686',
        }),
      },
    ]);
    expect(guides).toHaveLength(1);
    const scenes = [ogleScene([note, note, note]), ...amtScenes(guides[0]!, guides[0]!)];
    const browser = await launchBrowser();
    try {
      const overflow: [string, string[]][] = [];
      for (const s of scenes) {
        const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
        await page.setContent(s.html, { waitUntil: 'load' });
        await page.evaluate('document.fonts.ready');
        await page.evaluate(`window.render(0, ${s.seconds})`);
        overflow.push([s.name, (await page.evaluate('window.__overflow()')) as string[]]);
        await page.close();
      }
      expect(overflow).toEqual(scenes.map((s) => [s.name, []]));
    } finally {
      await browser.close();
    }
  });
});
