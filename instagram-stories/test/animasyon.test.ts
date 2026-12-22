import { describe, expect, it } from 'vitest';
import { cues, numbersOf, parseNumber, PLACES, sceneVisual, splitValue, visualProblem, type Visual } from '../src/animasyon.ts';
import { countable, project, stationPage } from '../src/render/durak.ts';
import { launchBrowser } from '../src/render/render.ts';
import type { Line, Scene } from '../src/render/sesli.ts';

const src = [{ title: 'Deutschlandticket kostet ab Januar 66,80 Euro', summary: 'Bisher 63 Euro. Rund 14.000 Betroffene, 157 Filialen schließen bis 24.12.' }];
const sayi = (eski: string | null, yeni: string): Visual => ({ tur: 'sayi', eski, yeni, etiket: 'aylık bilet' });

describe('numbers', () => {
  it('reads Turkish and German separators', () => {
    expect([parseNumber('1.200'), parseNumber('3,2'), parseNumber('3.2'), parseNumber('1.234,50'), parseNumber('0,125')]).toEqual([1200, 3.2, 3.2, 1234.5, 0.125]);
    expect(numbersOf('66,80 € ve %12')).toEqual([66.8, 12]);
  });
  it('splits a value for the count-up', () => {
    expect(splitValue('%3,2')).toEqual({ pre: '%', n: 3.2, digits: 1, post: '' });
    expect(splitValue('14.000 kişi')).toEqual({ pre: '', n: 14000, digits: 0, post: ' kişi' });
    expect(splitValue('2 ile 3')).toBeNull();
  });
});

describe('visualProblem', () => {
  it('accepts numbers that the sources carry', () => {
    expect(visualProblem(sayi('63 €', '66,80 €'), src, '')).toBeNull();
  });
  it('rejects invented numbers, and 6,3 is not 63', () => {
    expect(visualProblem(sayi(null, '49 €'), src, '')).toMatch(/49/);
    expect(visualProblem(sayi(null, '6,3 €'), src, '')).toMatch(/6.3/);
    expect(visualProblem({ tur: 'liste', maddeler: ['7 gün önce başvur', 'Belgeleri hazırla'] }, src, '')).toMatch(/7/);
  });
  it('rejects mixed units, long texts and quotes', () => {
    expect(visualProblem(sayi('63 kişi', '66,80 €'), src, '')).not.toBeNull();
    expect(visualProblem({ tur: 'liste', maddeler: ['a'.repeat(39), 'b'] }, src, '')).not.toBeNull();
    expect(visualProblem({ tur: 'soz', kim: 'Senato', soz: '“Karar kesin”' }, src, '')).not.toBeNull();
  });
  it('needs two places for a route', () => {
    expect(visualProblem({ tur: 'harita', yerler: ['Berlin'], rota: true }, src, '')).not.toBeNull();
    expect(visualProblem({ tur: 'harita', yerler: ['Berlin', 'Prag'], rota: true }, src, 'Berlin’den Prag’a yeni tren')).toBeNull();
    expect(visualProblem({ tur: 'harita', yerler: ['Berlin', 'Viyana'], rota: true }, src, 'Berlin’den Prag’a yeni tren')).toMatch(/Viyana/);
  });
});

describe('sceneVisual', () => {
  it('falls back to the checked key figure, else to the photo', () => {
    expect(sceneVisual({ figure: { value: '14 ay', label: 'bekleme' } })).toMatchObject({ tur: 'sayi', yeni: '14 ay' });
    expect(sceneVisual({ figure: { value: '24 Aralık 2026', label: 'son gün' } })).toBeUndefined();
    expect(sceneVisual({})).toBeUndefined();
  });
});

describe('cues', () => {
  const words = [['Bilet', 10.2], ['63', 12], ['eurodan', 12.4], ['66,80', 14], ['euroya', 14.5]].map(([text, start]) => ({ text: text as string, start: start as number }));
  it('waits for the number being read', () => {
    expect(cues(sayi('63 €', '66,80 €'), words, 10, 18)).toEqual([11.9, 13.9]);
  });
  it('stays in order inside the scene when nothing matches', () => {
    const c = cues({ tur: 'liste', maddeler: ['Bir', 'İki', 'Üç', 'Dört'] }, [], 10, 18);
    expect(c).toHaveLength(4);
    c.forEach((x, i) => expect(x).toBeGreaterThan(i ? c[i - 1]! : 10));
    expect(c.at(-1)!).toBeLessThanOrEqual(16.4);
  });
  it('matches inflected city names', () => {
    const w = [{ text: 'Berlin’den', start: 11.5 }, { text: 'Prag’a', start: 13 }];
    expect(cues({ tur: 'harita', yerler: ['Berlin', 'Prag'], rota: true }, w, 10, 18)).toEqual([11.4, 12.9]);
  });
});

describe('stationPage', () => {
  it('counts dots only for small whole numbers', () => {
    expect([countable(157, 7), countable(63, 66.8), countable(5000, 10)]).toEqual([true, false, false]);
  });
  it('knows the country of every place and keeps it on the map', () => {
    for (const [lon, lat] of Object.values(PLACES)) {
      const [x, y] = project(lon, lat);
      expect(x > 0 && x < 2400 && y > 0).toBe(true);
    }
  });
  it('escapes model text in markup and script', () => {
    const story: Scene = { kind: 'story', start: 0, end: 8, title: '</script><b>x', label: 'Berlin', index: 0, total: 1, sources: ['</script>'], visual: { tur: 'liste', maddeler: ['<img src=x>', 'iki'] } };
    const html = stationPage({ scenes: [story], lines: [], karaoke: false });
    expect(html).not.toContain('<img src=x>');
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });
});

describe('in the browser', () => {
  const visuals: (Visual | undefined)[] = [
    sayi('63 €', '66,80 €'),
    { tur: 'sayi', eski: '157 şube', yeni: '7 şube', etiket: 'kalan şube' },
    { tur: 'karsilastir', kalemler: [{ ad: '2027', deger: '14,60 €' }, { ad: '2026', deger: '13,90 €' }] },
    { tur: 'harita', yerler: ['Berlin', 'Dresden', 'Prag'], rota: true },
    { tur: 'harita', yerler: ['Ankara'], rota: false },
    { tur: 'takvim', satirlar: [{ zaman: '24 Aralık', olay: 'Son gün' }, { zaman: '10 Ocak 2027', olay: 'Ödemeler başlıyor' }] },
    { tur: 'liste', maddeler: ['Pasaport', 'Kira sözleşmesi'] },
    { tur: 'soz', kim: 'Senato', soz: 'Karar bahara kadar çıkacak' },
    undefined,
  ];
  it('plays every scene with the ring, and ends on the exact figure', async () => {
    const scenes: Scene[] = [
      { kind: 'open', start: 0, end: 6, title: 'Günaydın Berlin', pill: 'Sabah bülteni', isoDate: '2026-12-22', weather: { lead: -3, icon: 'snow', condition: 'Karlı' } },
      ...visuals.map((visual, i): Scene => ({ kind: 'story', start: 6 + i * 6, end: 12 + i * 6, title: 'Kısa bir haber başlığı', label: 'Berlin', index: i, total: visuals.length, sources: ['rbb24'], ...(visual ? { visual } : {}) })),
      { kind: 'close', start: 60, end: 66, title: 'İyi günler Berlin', pill: 'Akşam 19.30’da' },
    ];
    const lines: Line[] = scenes.map((s) => ({ start: s.start + 0.4, end: s.end, words: [{ text: 'Merhaba', start: s.start + 0.4, end: s.start + 1 }] }));
    const frames = 66 * 5;
    const ring = { fps: 5, bands: Array.from({ length: frames }, () => Array<number>(24).fill(0.4)), rms: Array<number>(frames).fill(0.5), lead: 0.4, seconds: 65 };
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
      await page.setContent(stationPage({ scenes, lines, karaoke: true, ring }), { waitUntil: 'load' });
      const seen = (await page.evaluate(`(()=>{const out=[];for(let t=0;t<66;t+=.5)window.render(t);
        for(let i=0;i<${scenes.length};i++){window.render(i*6+5.5);const p=document.querySelectorAll('.pa')[i];const cap=[...p.querySelectorAll('.cap p')].filter(e=>getComputedStyle(e).visibility==='visible').length;
        out.push({text:p.innerText,cap,kay:document.querySelector('.kay').textContent});}return out;})()`)) as { text: string; cap: number; kay: string }[];
      expect(seen[0]!.text).toContain('−3°');
      expect(seen[1]!.text).toContain('66,80 €');
      expect(seen[2]!.text).toContain('7 şube');
      expect(seen[3]!.text).toContain('14,60 €');
      expect(seen.every((x) => x.cap === 1)).toBe(true);
      expect(seen[4]!.kay).toBe('Kaynak: rbb24');
    } finally {
      await browser.close();
    }
  }, 60_000);
});
