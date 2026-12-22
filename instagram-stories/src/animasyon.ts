import { z } from 'zod';
import type { NewsItem } from './feeds.ts';

/*
 * Animated scenes of the morning video. The editor model proposes one per
 * story (`visual`); this module decides whether it may be shown: every number
 * must appear in the cited sources with the same value, lengths must fit, and
 * map places come from a fixed list with known coordinates. A visual that
 * fails is dropped and the story runs as a plain photo scene.
 */

/** Places the map can show: [longitude, latitude, country as named in assets/harita/avrupa.json]. */
export const PLACES: Record<string, readonly [number, number, string]> = {
  Berlin: [13.4, 52.52, 'Almanya'], Potsdam: [13.06, 52.4, 'Almanya'], Hamburg: [9.99, 53.55, 'Almanya'], Bremen: [8.8, 53.08, 'Almanya'],
  Hannover: [9.73, 52.37, 'Almanya'], Köln: [6.96, 50.94, 'Almanya'], Düsseldorf: [6.78, 51.23, 'Almanya'], Dortmund: [7.47, 51.51, 'Almanya'],
  Essen: [7.01, 51.46, 'Almanya'], Frankfurt: [8.68, 50.11, 'Almanya'], Stuttgart: [9.18, 48.78, 'Almanya'], Münih: [11.58, 48.14, 'Almanya'],
  Nürnberg: [11.08, 49.45, 'Almanya'], Leipzig: [12.37, 51.34, 'Almanya'], Dresden: [13.74, 51.05, 'Almanya'], Magdeburg: [11.63, 52.13, 'Almanya'],
  Rostock: [12.1, 54.09, 'Almanya'], Kiel: [10.14, 54.32, 'Almanya'], Mannheim: [8.47, 49.49, 'Almanya'],
  İstanbul: [28.98, 41.01, 'Türkiye'], Ankara: [32.86, 39.93, 'Türkiye'], İzmir: [27.14, 38.42, 'Türkiye'], Antalya: [30.71, 36.9, 'Türkiye'],
  Trabzon: [39.72, 41.0, 'Türkiye'], Gaziantep: [37.38, 37.06, 'Türkiye'], Diyarbakır: [40.22, 37.91, 'Türkiye'],
  Paris: [2.35, 48.86, 'Fransa'], Strazburg: [7.75, 48.57, 'Fransa'], Brüksel: [4.35, 50.85, 'Belçika'], Amsterdam: [4.9, 52.37, 'Hollanda'],
  Lahey: [4.3, 52.08, 'Hollanda'], Londra: [-0.13, 51.51, 'Birleşik Krallık'], Viyana: [16.37, 48.21, 'Avusturya'], Zürih: [8.54, 47.37, 'İsviçre'],
  Cenevre: [6.14, 46.2, 'İsviçre'], Varşova: [21.01, 52.23, 'Polonya'], Prag: [14.42, 50.09, 'Çekya'], Kopenhag: [12.57, 55.68, 'Danimarka'],
  Stockholm: [18.07, 59.33, 'İsveç'], Oslo: [10.75, 59.91, 'Norveç'], Helsinki: [24.94, 60.17, 'Finlandiya'], Roma: [12.5, 41.9, 'İtalya'],
  Milano: [9.19, 45.46, 'İtalya'], Madrid: [-3.7, 40.42, 'İspanya'], Barselona: [2.17, 41.39, 'İspanya'], Lizbon: [-9.14, 38.72, 'Portekiz'],
  Atina: [23.73, 37.98, 'Yunanistan'], Sofya: [23.32, 42.7, 'Bulgaristan'], Bükreş: [26.1, 44.43, 'Romanya'], Budapeşte: [19.04, 47.5, 'Macaristan'],
  Dublin: [-6.26, 53.35, 'İrlanda'], Zagreb: [15.98, 45.81, 'Hırvatistan'], Lüksemburg: [6.13, 49.61, 'Lüksemburg'], Tiflis: [44.79, 41.72, 'Gürcistan'],
};
const PLACE_NAMES = Object.keys(PLACES) as [string, ...string[]];

const Sayi = z.object({
  tur: z.literal('sayi'),
  eski: z.string().nullable().describe('Önceki değer, kaynakta varsa: "63 €"'),
  yeni: z.string().describe('Haberin sayısı: "66,80 €"'),
  etiket: z.string().describe('Sayının ne olduğu, 2–5 kelime'),
});
const Karsilastir = z.object({
  tur: z.literal('karsilastir'),
  kalemler: z.array(z.object({ ad: z.string(), deger: z.string() })).describe('Aynı birimde 2–3 değer; ilki haberin konusu'),
});
const Harita = z.object({
  tur: z.literal('harita'),
  yerler: z.array(z.enum(PLACE_NAMES)).describe('1–3 şehir'),
  rota: z.boolean().describe('Bir yolculuk ya da hat ise true; ilk şehir başlangıç, son şehir varış'),
});
const Takvim = z.object({
  tur: z.literal('takvim'),
  satirlar: z.array(z.object({ zaman: z.string(), olay: z.string() })).describe('2–4 tarih, zaman sırasıyla'),
});
const Liste = z.object({ tur: z.literal('liste'), maddeler: z.array(z.string()).describe('2–4 kısa madde') });
const Soz = z.object({ tur: z.literal('soz'), kim: z.string(), soz: z.string().describe('Söylediğinin kısa özeti') });

/** What the model may return. Lengths are checked afterwards; structured output cannot carry them. */
export const VisualSchema = z.discriminatedUnion('tur', [Sayi, Karsilastir, Harita, Takvim, Liste, Soz]);
export type Visual = z.infer<typeof VisualSchema>;

/** Editor instructions for the field, part of the system prompt. */
export const VISUAL_RULE = `- visual: haber videosunda fotoğrafın üstünde canlanacak grafik. Yalnız haberi gerçekten daha anlaşılır kılıyorsa ver, yoksa null. Zorlama. Bütün bilgi kaynakta açıkça yazmalı; sayıları rakamla ve aynen al, hesaplama ve yuvarlama yapma. Ölüm, şiddet ve felaket haberlerinde null ver. Grafikteki bilgiler narration içinde de aynı sırayla geçsin, çünkü grafik okunan kelimeyle birlikte canlanıyor. Türler:
  - sayi: haber tek bir sayıya dayanıyorsa. Kaynakta önceki değer de varsa eski'ye yaz, birimi aynı olsun. Değer en fazla 12 karakter.
  - karsilastir: aynı birimde ve aynı şeyi ölçen 2–3 sayı ("26,27 €" ve "29,12 €"). ad en fazla 14 karakter.
  - harita: haber bir yolculuk, hat ya da iki şehir arasındaki bir gelişmeyse. Yalnız Berlin'de geçen haberde kullanma.
  - takvim: 2–4 tarih ya da son gün. zaman en fazla 16 karakter ("24 Aralık"), olay en fazla 24 karakter.
  - liste: okurun yapacağı ya da bileceği 2–4 şey. Madde en fazla 38 karakter.
  - soz: haber bir kişinin ya da kurumun açıklamasıysa. kim en fazla 30, soz en fazla 90 karakter; üçüncü kişi ağzından kendi cümlenle özetle, alıntı gibi yazma, tırnak kullanma.`;

/* ---------- checks ---------- */

/** "1.200" → 1200, "3,2" and "3.2" → 3.2, "14.00" → 14: a separator before exactly three digits groups thousands. */
export function parseNumber(raw: string): number {
  const parts = raw.split(/[.,]/);
  if (parts.length === 1) return Number(raw);
  const last = parts.at(-1)!;
  if (last.length === 3 && parts[0] !== '0') return Number(parts.join(''));
  return Number(`${parts.slice(0, -1).join('')}.${last}`);
}
export const numbersOf = (text: string): number[] => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map(parseNumber);

/** A shown value split for the count-up: "%3,2" → { pre: "%", n: 3.2, digits: 1, post: "" }. */
export function splitValue(value: string): { pre: string; n: number; digits: number; post: string } | null {
  const m = value.match(/^(\D*)(\d+(?:[.,]\d+)*)(\D*)$/);
  if (!m) return null;
  const n = parseNumber(m[2]!);
  const decimals = m[2]!.match(/[.,](\d+)$/)?.[1] ?? '';
  return { pre: m[1]!, n, digits: decimals.length === 3 ? 0 : decimals.length, post: m[3]! };
}

const between = (t: string, max: number) => t.trim().length > 0 && t.trim().length <= max;

function shapeOk(v: Visual): boolean {
  switch (v.tur) {
    case 'sayi': {
      const now = splitValue(v.yeni);
      if (!now || !between(v.yeni, 12) || !between(v.etiket, 44)) return false;
      if (v.eski === null) return true;
      const old = splitValue(v.eski);
      return Boolean(old) && between(v.eski, 12) && old!.pre.trim() === now.pre.trim() && old!.post.trim() === now.post.trim() && old!.n !== now.n;
    }
    case 'karsilastir': {
      const s = v.kalemler.map((k) => splitValue(k.deger));
      if (s.length < 2 || s.length > 3 || s.some((x) => !x || x.n <= 0)) return false;
      const same = s.every((x) => x!.pre.trim() === s[0]!.pre.trim() && x!.post.trim() === s[0]!.post.trim());
      return same && v.kalemler.every((k) => between(k.ad, 14) && between(k.deger, 11));
    }
    case 'harita':
      return v.yerler.length >= (v.rota ? 2 : 1) && v.yerler.length <= 3 && new Set(v.yerler).size === v.yerler.length && v.yerler.every((y) => y in PLACES);
    case 'takvim':
      return v.satirlar.length >= 2 && v.satirlar.length <= 4 && v.satirlar.every((r) => between(r.zaman, 16) && between(r.olay, 24));
    case 'liste':
      return v.maddeler.length >= 2 && v.maddeler.length <= 4 && v.maddeler.every((m) => between(m, 38));
    case 'soz':
      return between(v.kim, 30) && between(v.soz, 90) && !/["“”„«»]/.test(v.soz);
  }
}

/** All text a visual puts on screen, for the number and wording checks. */
export function visualText(v: Visual): string {
  switch (v.tur) {
    case 'sayi': return [v.eski ?? '', v.yeni, v.etiket].join(' | ');
    case 'karsilastir': return v.kalemler.map((k) => `${k.ad} | ${k.deger}`).join(' | ');
    case 'harita': return v.yerler.join(' | ');
    case 'takvim': return v.satirlar.map((r) => `${r.zaman} | ${r.olay}`).join(' | ');
    case 'liste': return v.maddeler.join(' | ');
    case 'soz': return `${v.kim} | ${v.soz}`;
  }
}

/**
 * Why a visual may not be shown, or null when it may. `storyText` is the
 * story's own text: a map may only show cities the story names.
 */
export function visualProblem(v: Visual, cited: Pick<NewsItem, 'title' | 'summary'>[], storyText: string): string | null {
  if (!shapeOk(v)) return 'biçim ya da uzunluk';
  if (v.tur === 'harita') {
    const text = storyText.toLocaleLowerCase('tr-TR');
    const unnamed = v.yerler.filter((y) => !text.includes(y.toLocaleLowerCase('tr-TR')));
    if (unnamed.length > 0) return `haberde geçmeyen yer: ${unnamed.join(', ')}`;
  }
  const found = new Set(cited.flatMap((c) => numbersOf(`${c.title} ${c.summary}`)));
  const missing = numbersOf(visualText(v)).filter((n) => !found.has(n));
  return missing.length > 0 ? `kaynakta olmayan sayı: ${missing.join(', ')}` : null;
}

/** The scene a story gets: its own visual, else its checked key figure, else none. */
export function sceneVisual(s: { visual?: Visual; figure?: { value: string; label: string } }): Visual | undefined {
  if (s.visual) return s.visual;
  if (!s.figure) return undefined;
  const v: Visual = { tur: 'sayi', eski: null, yeni: s.figure.value, etiket: s.figure.label };
  return shapeOk(v) ? v : undefined;
}

/* ---------- timing ---------- */

const plain = (t: string) => t.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]/gu, '');

/** What each part of a visual waits for: numbers or word beginnings in the narration. */
function targets(v: Visual): string[] {
  switch (v.tur) {
    case 'sayi': return v.eski === null ? [v.yeni] : [v.eski, v.yeni];
    case 'karsilastir': return v.kalemler.map((k) => k.deger);
    case 'harita': return v.yerler;
    case 'takvim': return v.satirlar.map((r) => r.zaman);
    case 'liste': return v.maddeler;
    case 'soz': return [v.kim];
  }
}

/**
 * Second at which each part appears: when its number or name is read, else
 * spread over the scene. Always in order and with time left to look at it.
 */
export function cues(v: Visual, words: { text: string; start: number }[], start: number, end: number): number[] {
  const parts = targets(v);
  const first = start + 0.9;
  const last = Math.max(first, end - 1.6);
  let prev = first - 0.45;
  return parts.map((part, i) => {
    const nums = numbersOf(part);
    const stems = part.split(/\s+/).map(plain).filter((w) => w.length >= 4).map((w) => w.slice(0, 5));
    const hit = words.find((w) => w.start > prev - 0.2 && (nums.length > 0 ? numbersOf(w.text).includes(nums[0]!) : stems.some((st) => plain(w.text).startsWith(st))));
    const spread = first + ((last - first) * i) / Math.max(1, parts.length);
    const at = Math.min(last, Math.max(prev + 0.45, first, hit ? hit.start - 0.1 : spread));
    prev = at;
    return Math.round(at * 1000) / 1000;
  });
}
