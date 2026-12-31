import { describe, expect, it } from 'vitest';
import type { Visual } from '../src/animasyon.ts';
import { config } from '../src/config.ts';
import { flightStops, type VideoLook } from '../src/gorunum.ts';
import { loadPool } from '../src/images.ts';
import { accentLine, bubbles, bulletinPage, signs, stressed, wordRows } from '../src/render/bulten.ts';
import { launchBrowser } from '../src/render/render.ts';
import { BASE, paint, PALETTES, type Palette } from '../src/render/renk.ts';
import type { Line, Scene } from '../src/render/sesli.ts';
import { glassPage } from '../src/render/cam.ts';
import { horizonPage } from '../src/render/ufuk.ts';

const line = (text: string, start = 0): Line => {
  const ws = text.split(' ').map((t, i) => ({ text: t, start: start + i * 0.3, end: start + i * 0.3 + 0.28 }));
  return { start, end: ws.at(-1)!.end, words: ws };
};

const page = (look: VideoLook, input: Omit<Parameters<typeof bulletinPage>[0], 'look'>) =>
  look === 'cam' ? glassPage({ ...input, neon: PALETTES.buz.neon }) : look === 'ufuk' ? horizonPage({ ...input, sky: PALETTES.safak.sky }) : bulletinPage({ ...input, look: look as 'kelime' });

describe('looks by edition', () => {
  it('tells morning, evening and Sunday apart by look or colours', () => {
    const keys = Object.keys(config.sabah.looks) as (keyof typeof config.sabah.looks)[];
    expect(new Set(keys.map((k) => `${config.sabah.looks[k]} ${config.sabah.colors[k]}`)).size).toBe(3);
  });
  it('gives the horizon a sky in its edition’s colours', () => {
    for (const k of ['sabah', 'aksam', 'hafta'] as const) if (config.sabah.looks[k] === 'ufuk') expect((PALETTES[config.sabah.colors[k]] as Palette).sky).toBeDefined();
  });
  it('gives the glass a neon line in its edition’s colours', () => {
    for (const k of ['sabah', 'aksam', 'hafta'] as const) if (config.sabah.looks[k] === 'cam') expect((PALETTES[config.sabah.colors[k]] as Palette).neon).toHaveLength(4);
  });
});

describe('flightStops', () => {
  it('sends a story to the place of its topic', () => {
    expect(flightStops([{ topic: 'ulasim' }, { topic: 'konut-kira' }])).toEqual(['ring', 'konut']);
  });
  it('never repeats a stop while others are free, and keeps a later story’s own place for it', () => {
    const s = flightStops([{ topic: 'ulasim' }, { topic: 'ulasim' }, { topic: 'berlin-genel' }, {}]);
    expect(s[0]).toBe('ring');
    expect(s[2]).toBe('kule');
    expect(new Set(s).size).toBe(4);
  });
  it('avoids the neighbours when every place is taken', () => {
    const s = flightStops(Array.from({ length: 8 }, () => ({ topic: 'spor' as const })));
    s.forEach((p, i) => i && expect(p).not.toBe(s[i - 1]));
  });
});

describe('bubbles', () => {
  it('joins subtitle lines into sentences', () => {
    const b = bubbles([line('Ring hattında'), line('çalışma var.', 2), line('Yerine otobüs geliyor.', 4)]);
    expect(b.map((ws) => ws.map((w) => w.text).join(' '))).toEqual(['Ring hattında çalışma var.', 'Yerine otobüs geliyor.']);
  });
  it('splits a very long sentence where a line ends', () => {
    expect(bubbles([line('a b c d e f g'), line('h i j k l m n', 3), line('o p q.', 6)]).map((b) => b.length)).toEqual([14, 3]);
  });
});

describe('accentLine', () => {
  it('waits for the number, else for the last sentence', () => {
    expect(accentLine([line('Bilet'), line('66,80 euro oluyor.'), line('Dikkat.')])).toBe(1);
    expect(accentLine([line('Süre uzuyor.'), line('Belgeleri eksiksiz'), line('vermek gerek.')])).toBe(1);
    expect(accentLine([line('Tek cümle.')])).toBe(0);
  });
});

describe('stressed', () => {
  const of = (text: string) => stressed(line(text).words)?.text;
  it('marks the number, else a name inside the sentence, else nothing', () => {
    expect(of('Bilet Berlin’de 66,80 euro')).toBe('66,80');
    expect(of('çıkmadan önce BVG uygulamasına')).toBe('BVG');
    expect(of('gözler Avrupa Birliği’nde')).toBeUndefined();
    expect(of('uzuyor. Karar bahara kalıyor')).toBeUndefined();
    expect(of('Kiracılar için önemli')).toBeUndefined();
  });
});

describe('wordRows', () => {
  it('fills rows evenly and leaves no tiny last row', () => {
    const rows = wordRows(line('hattın bir bölümünde çalışmayacak ve').words).map((r) => r.map((w) => w.text).join(' '));
    expect(rows).toEqual(['hattın bir', 'bölümünde', 'çalışmayacak ve']);
  });
});

describe('paint', () => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  it.each(Object.entries(PALETTES))('%s leaves nothing of the base colours and stays readable', (_, p) => {
    const story: Scene = { kind: 'story', start: 0, end: 6, title: 'Başlık', label: 'Berlin', index: 0, total: 1, sources: ['rbb24'], place: 'ring' };
    const ring = { fps: 5, bands: [Array<number>(24).fill(0.4)], rms: [0.5], lead: 0, seconds: 1 };
    for (const look of ['kelime', 'balon', 'maket', 'ufuk', 'cam'] as const) {
      const html = paint(page(look, { scenes: [story], lines: [line('Merhaba Berlin.')], karaoke: true, ring }), p).toLowerCase();
      for (const old of [BASE.accent, BASE.dark, ...Object.values(BASE.model)]) expect(html).not.toContain(old.toLowerCase());
      expect(html).not.toMatch(/240,\s*120,\s*56|28,\s*32,\s*36/);
    }
    expect((light(p.accent) + 0.05) / (light(p.dark) + 0.05)).toBeGreaterThan(4.5);
  });
});

describe('in the browser', () => {
  const visuals: (Visual | undefined)[] = [
    { tur: 'sayi', eski: '63 €', yeni: '66,80 €', etiket: 'aylık bilet' },
    { tur: 'karsilastir', kalemler: [{ ad: '2027', deger: '14,60 €' }, { ad: '2026', deger: '13,90 €' }] },
    { tur: 'harita', yerler: ['Berlin', 'Dresden', 'Prag'], rota: true },
    { tur: 'takvim', satirlar: [1, 2, 3, 4].map((n) => ({ zaman: `${n} Ocak 2027`, olay: 'Ödemeler başlıyor' })) },
    { tur: 'liste', maddeler: ['Pasaport', 'Kira sözleşmesi'] },
    { tur: 'soz', kim: 'Senato', soz: 'Karar bahara kadar çıkacak' },
    undefined,
  ];
  const n = visuals.length;
  const scenes: Scene[] = [
    { kind: 'open', start: 0, end: 6, title: 'İyi akşamlar Berlin', pill: 'Akşam bülteni', isoDate: '2026-12-24', weather: { lead: -3, icon: 'snow', condition: 'Karlı' } },
    ...visuals.map((visual, i): Scene => ({ kind: 'story', start: 6 + i * 6, end: 12 + i * 6, title: '</script><b>Başlık', label: 'Berlin', index: i, total: n, sources: ['rbb24'], place: flightStops([...visuals].map(() => ({})))[i]!, ...(visual ? { visual } : {}) })),
    { kind: 'close', start: 6 + n * 6, end: 12 + n * 6, title: 'Yarın görüşürüz', pill: 'Yarın 07.30’da' },
  ];
  const total = scenes.at(-1)!.end;
  const lines = scenes.flatMap((s) => [line('Bilet ocaktan itibaren 66,80 euro oluyor.', s.start + 0.3), line('Vatandaşlık başvurusunda gerekenler değişiyor.', s.start + 3)]);
  const ring = { fps: 5, bands: Array.from({ length: total * 5 }, () => Array<number>(24).fill(0.4)), rms: Array<number>(total * 5).fill(0.5), lead: 0.3, seconds: total - 1 };

  it.each(['kelime', 'balon'] as const)('%s: a story without a photo stands on its general view', (look) => {
    const view = loadPool()[0]!.path;
    const own = scenes.map((s) => (s.kind === 'story' ? { ...s, backdrop: view } : s));
    const count = (h: string) => h.split('class="f"').length;
    expect(count(page(look, { scenes: own, lines, karaoke: true }))).toBe(count(page(look, { scenes, lines, karaoke: true })) + scenes.filter((s) => s.kind === 'story' && !s.image).length);
  });
  it.each<[string, VideoLook, boolean]>([['kelime', 'kelime', false], ['kelime with photos', 'kelime', true], ['balon', 'balon', false], ['maket', 'maket', false], ['ufuk', 'ufuk', false], ['ufuk with photos', 'ufuk', true], ['cam', 'cam', false], ['cam with photos', 'cam', true]])('%s: every scene shows its text inside the safe area, never two texts at once', async (_, look, withPhotos) => {
    // With photos the horizon stands higher and the words move below it.
    const photos = loadPool().slice(0, 3).map((p) => p.path);
    const own = withPhotos ? scenes.map((s, i) => (s.kind === 'story' && i !== 4 ? { ...s, image: photos[i % 3]!, ...(i === 1 ? { hook: true } : {}) } : s)) : scenes;
    const html = page(look, { scenes: own, lines, karaoke: true, ring });
    expect(html).not.toContain('<b>Başlık');
    const browser = await launchBrowser();
    try {
      const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
      const errors: string[] = [];
      tab.on('pageerror', (e) => errors.push(e.message));
      await tab.setContent(html, { waitUntil: 'load' });
      const seen = (await tab.evaluate(`(()=>{
        const gor=e=>{let o=1;for(let x=e;x&&x!==document.body;x=x.parentElement){const c=getComputedStyle(x);if(c.visibility==='hidden')return 0;o*=+c.opacity;}return o;};
        const kutu='.bn,.gb,.sb span,.pl,.ac,.t,.cap p';const out=[];
        for(let i=0;i<${scenes.length};i++){
          window.render(i*6+4.9);
          const p=document.querySelectorAll('.pa')[i],E=[...p.querySelectorAll(kutu)].filter(e=>gor(e)>.5);
          const R=E.map(e=>e.getBoundingClientRect());
          // Middle of the change: how much text of either scene can still be read.
          window.render(i*6+5.85);
          const yari=[...document.querySelectorAll(kutu)].filter(e=>gor(e)>.5).map(e=>e.closest('.pa'));
          out.push({n:E.length,sol:Math.min(...R.map(r=>r.left)),sag:Math.max(...R.map(r=>r.right)),ust:Math.min(...R.map(r=>r.top)),alt:Math.max(...R.map(r=>r.bottom)),sahne:new Set(yari).size,pill:document.querySelector('.ust span').textContent,kay:document.querySelector('.kay').textContent});
        }return out;})()`)) as { n: number; sol: number; sag: number; ust: number; alt: number; sahne: number; pill: string; kay: string }[];
      expect(errors).toEqual([]);
      for (const s of seen) {
        expect(s.n).toBeGreaterThan(0);
        expect(s.sol).toBeGreaterThanOrEqual(60);
        expect(s.sag).toBeLessThanOrEqual(1020);
        expect(s.ust).toBeGreaterThanOrEqual(250);
        expect(s.alt).toBeLessThanOrEqual(1580);
        expect(s.sahne).toBeLessThanOrEqual(1);
      }
    } finally {
      await browser.close();
    }
  }, 90_000);

  it.each(['ufuk', 'cam'] as const)('%s: the sponsor’s slide covers the scene at the end, and only there', async (look) => {
    const jpeg = Buffer.from('sponsor');
    const html = page(look, { scenes: [scenes[0]!, { kind: 'close', start: 6, end: 12, title: '', pill: '', jpeg }], lines: lines.slice(0, 4), karaoke: true, ring });
    const browser = await launchBrowser();
    try {
      const tab = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
      await tab.setContent(html, { waitUntil: 'load' });
      const at = (t: number) => tab.evaluate(`(()=>{window.render(${t});const c=getComputedStyle(document.querySelector('.rk'));return c.visibility==='hidden'?0:+c.opacity;})()`);
      expect(await at(4)).toBe(0);
      expect(await at(8)).toBe(1);
    } finally {
      await browser.close();
    }
  }, 30_000);

  it('kelime: a line stays readable until the line after it has been read', async () => {
    const own = [line('Yerine otobüs seferleri', 0.4), line('çıkmadan önce BVG uygulamasına', 1.6), line('bakmakta fayda var.', 2.9)];
    const story = (a: number, i: number): Scene => ({ kind: 'story', start: a, end: a + 4.2, title: 'Başlık', label: 'Berlin', index: i, total: 2, sources: ['rbb24'] });
    const html = bulletinPage({ look: 'kelime', scenes: [story(0, 0), story(4.2, 1)], lines: [...own, line('Sonraki haber.', 4.25)], karaoke: true });
    const browser = await launchBrowser();
    try {
      const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
      await page.setContent(html, { waitUntil: 'load' });
      const seen = (t: number) =>
        page.evaluate(`(()=>{window.render(${t});const gor=e=>{let o=1;for(let x=e;x&&x!==document.body;x=x.parentElement){const c=getComputedStyle(x);if(c.visibility==='hidden')return 0;o*=+c.opacity;}return o;};
          const R=[...document.querySelectorAll('.sb')].filter(e=>gor(e.querySelector('i:last-child'))>.5&&gor(e)>.5).map(e=>({y:e.textContent,r:e.getBoundingClientRect()}));
          return {metin:R.map(x=>x.y),ustuste:R.some((a,i)=>R.some((b,j)=>j>i&&a.r.top<b.r.bottom&&b.r.top<a.r.bottom))};})()`) as Promise<{ metin: string[]; ustuste: boolean }>;
      const settled = await seen(own[2]!.start - 0.4);
      expect(settled.metin).toHaveLength(2);
      expect((await seen(own[2]!.end)).metin).toHaveLength(2);
      for (let t = 0.4; t < 5; t += 0.1) expect((await seen(t)).ustuste, `overlap at ${t.toFixed(1)} s`).toBe(false);
    } finally {
      await browser.close();
    }
  }, 60_000);

  it('signs carry the graphic’s own values', () => {
    expect(signs(visuals[0]).map((s) => s.text)).toEqual(['63 €', '66,80 €']);
    expect(signs(visuals[5])).toEqual([]);
  });
});
