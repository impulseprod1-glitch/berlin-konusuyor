import { describe, expect, it } from 'vitest';
import { guideFor, loadGuides, nextGuide, parseGuides } from '../src/amt.ts';
import type { NewsItem } from '../src/feeds.ts';
import { animationArgs } from '../src/music.ts';
import { resolveBubbles, shorten, toBubbles } from '../src/ogle.ts';
import { amtScenes } from '../src/render/amt-rehberi.ts';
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

  it('builds a scene with one box per note, escaped text and nothing hidden on the first frame', () => {
    const scene = ogleScene([{ district: 'Neukölln', text: 'A <b> & B' }, { district: 'Mitte', text: 'x' }], '2026-12-10');
    expect(scene.seconds).toBe(OGLE_SECONDS);
    expect(scene.html.match(/data-box=/g)).toHaveLength(2);
    expect(scene.html).toContain('Neukölln');
    // The notes must be readable from frame 0: no entrance animation on them.
    expect(scene.html).not.toMatch(/class="note"[^>]*data-in=/);
    expect(scene.html).toContain('&lt;b&gt;');
    expect(scene.html).toContain('window.render');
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
    expect(scenes[2]!.html).not.toContain('Gelecek hafta');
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
