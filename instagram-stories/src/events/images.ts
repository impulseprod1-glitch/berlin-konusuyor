import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config } from '../config.ts';
import { fold, loadPool, type PoolImage, type Topic } from '../images.ts';
import type { EventCategory, EventPick } from './types.ts';

/*
 * Every event slide's photo has to fit the event. In this order:
 *
 * 1. Venue: a pool photo whose @tags name the venue ("@philharmonie",
 *    "@kino-international") is taken – decided in code, by comparing the
 *    folded venue name with the tags.
 * 2. Topic: otherwise Claude picks from the files of the folders that suit the
 *    category (a concert never gets a stadium, a film never a sports photo)
 *    and gives a short reason. The schema only allows existing file names
 *    or "YOK".
 * 3. Atmosphere: no fitting photo means a Berlin street photo from
 *    berlin-genel (marked "GÖRSEL TEMSİLİ" like every photo), so every
 *    carousel slide carries an image. It never stands for the event itself.
 * 4. None: only if that folder is empty too, the slide falls back to the
 *    typographic design (big date, category icon) and the preview says so.
 *
 * No photo is used twice in one series.
 */

/** Folders whose photos can stand for an event of this category. */
export const FOLDERS: Record<EventCategory, Topic[]> = {
  MÜZİK: ['kultur-yasam'],
  SAHNE: ['kultur-yasam'],
  FİLM: ['kultur-yasam'],
  TOPLULUK: ['kultur-yasam', 'ekonomi-fiyatlar', 'berlin-genel'],
  ÇOCUK: ['kultur-yasam', 'egitim'],
  'PAZAR/FESTİVAL': ['ekonomi-fiyatlar', 'kultur-yasam', 'berlin-genel'],
};

/** Offline fallback (no API key, or the call failed): file names that plainly show the category. */
const KEYWORDS: Record<EventCategory, RegExp> = {
  MÜZİK: /concert|konzert|philharmon|konser/i,
  SAHNE: /theat|volksbühne|opera|stage|sahne/i,
  FİLM: /cinema|sinema|kino/i,
  TOPLULUK: /festival/i,
  ÇOCUK: /park-festival/i,
  'PAZAR/FESTİVAL': /pazar|market|markt|bazaar/i,
};

export const NO_IMAGE = 'YOK';

/**
 * Events that only their own kind of photo can show: a Christmas market is
 * not any market, a mosque event not any café. When the event names one of
 * these, only files whose name shows it are candidates (often: none).
 */
export const SPECIFIC: { event: RegExp; file: RegExp; topic: string }[] = [
  { event: /weihnacht|noel|christmas|advent|yılbaşı pazar/i, file: /weihnacht|noel|christmas|advent/i, topic: 'Noel pazarı' },
  { event: /\bcami|moschee|mosque|ditib|igmg|mescit/i, file: /cami|moschee|mosque/i, topic: 'cami / topluluk' },
];

/**
 * Photos of one setting only: street musicians are no concert in a hall.
 * Such a file is a candidate only when the event names that setting.
 */
export const SETTING_ONLY: { file: RegExp; event: RegExp }[] = [
  { file: /sokak|street|busk/i, event: /sokak|street|açık hava|open.?air|busk|straßenmusik/i },
];

/** The photo of this very venue, if the pool has one: every tag of the file is in the venue name. */
export function venueImage(p: EventPick, pool: PoolImage[], taken: Set<string>): PoolImage | undefined {
  const venue = fold(`${p.event.venue} ${p.event.district ?? ''}`);
  return pool.find((img) => img.tags.length > 0 && !taken.has(img.path) && img.tags.every((tag) => venue.includes(tag)));
}

/**
 * Files the model may choose for an event: the category's folders, untagged
 * photos, or tagged ones whose tags the event itself names (title or venue).
 */
export function candidatesFor(p: EventPick, pool: PoolImage[], taken: Set<string>): string[] {
  const text = fold(`${p.title} ${p.event.title} ${p.event.venue}`);
  const raw = `${p.title} ${p.event.title} ${p.event.venue}`;
  const specific = SPECIFIC.filter((s) => s.event.test(raw));
  return pool
    .filter((img) => FOLDERS[p.category].includes(img.topic) && !taken.has(img.path) && img.tags.every((tag) => text.includes(tag)))
    .filter((img) => specific.every((s) => s.file.test(img.path)))
    .filter((img) => SETTING_ONLY.every((s) => !s.file.test(img.path) || s.event.test(raw)))
    .map((img) => img.path);
}

export interface ImageDraft {
  choices: { id: number; image: string; reason: string }[];
}

/**
 * Applies the model's choices: a file must be one of that event's candidates
 * and not taken already; anything else leaves the event without a photo.
 */
export function resolveImageDraft(draft: ImageDraft, pending: { index: number; candidates: string[] }[], taken: Set<string>): Map<number, { image?: string; note: string }> {
  const out = new Map<number, { image?: string; note: string }>();
  for (const { index, candidates } of pending) {
    const choice = draft.choices.find((c) => c.id === index + 1);
    if (!choice || choice.image === NO_IMAGE) {
      out.set(index, { note: `uygun görsel yok${choice?.reason ? ` (${choice.reason})` : ''}` });
    } else if (!candidates.includes(choice.image) || taken.has(choice.image)) {
      out.set(index, { note: 'uygun görsel yok (model geçersiz ya da kullanılmış dosya seçti)' });
    } else {
      taken.add(choice.image);
      out.set(index, { image: choice.image, note: choice.reason });
    }
  }
  return out;
}

const SYSTEM = `Haftalık etkinlik karelerinin arka plan fotoğraflarını seçiyorsun. Her etkinlik için verilen aday dosya adlarından (dosya adı fotoğrafta ne olduğunu anlatır) etkinliğin türüne ve metnine en uygun olanı seç ve kısa bir Türkçe gerekçe yaz.

- Fotoğraf etkinliği temsil etmeli: konser → sahne, müzisyen ya da konser salonu; film → sinema; tiyatro → tiyatro binası ya da sahne; kermes, pazar → pazar, çarşı; çocuk etkinliği → park, festival; cami etkinliği → cami ya da topluluk buluşması.
- Yalnızca bir konuyu andıran ama yanlış bir şey gösteren fotoğrafı seçme (ör. Noel pazarına kahve fincanı, cami etkinliğine kafe). Uygun aday yoksa "YOK" yaz; yanlış fotoğraf hiç fotoğraf olmamasından kötüdür.
- Aynı dosyayı iki etkinliğe verme.
- "(yakında kullanıldı)" işaretli adayları eşit uygunlukta başkası varsa seçme.`;

/** Chooses a fitting photo per pick (or none); returns warnings for the preview. */
export async function chooseImages(
  picks: EventPick[],
  opts: { recent?: string[]; pool?: PoolImage[]; client?: Anthropic; model?: boolean } = {},
): Promise<{ picks: EventPick[]; warnings: string[] }> {
  const pool = opts.pool ?? loadPool();
  const recent = opts.recent ?? [];
  const taken = new Set<string>();
  const chosen = new Map<number, { image?: string; note: string }>();

  picks.forEach((p, i) => {
    const venue = venueImage(p, pool, taken);
    if (venue) {
      taken.add(venue.path);
      chosen.set(i, { image: venue.path, note: `mekânın fotoğrafı (@${venue.tags.join(' @')})` });
    }
  });

  const pending = picks.map((p, i) => ({ index: i, candidates: chosen.has(i) ? [] : candidatesFor(p, pool, taken) })).filter((x) => !chosen.has(x.index));
  const warnings: string[] = [];
  if (pending.length > 0) {
    let resolved: Map<number, { image?: string; note: string }> | null = null;
    const all = [...new Set(pending.flatMap((x) => x.candidates))];
    if (opts.model !== false && all.length > 0) {
      try {
        resolved = await askModel(picks, pending, all, recent, taken, opts.client);
      } catch (err) {
        warnings.push(`Görsel seçimi Claude'suz yapıldı: ${(err as Error).message}`);
      }
    }
    resolved ??= keywordChoice(picks, pending, recent, taken);
    resolved.forEach((v, k) => chosen.set(k, v));
  }

  const atmosphere = pool
    .filter((img) => img.topic === 'berlin-genel' && img.tags.length === 0)
    .sort((a, b) => Number(recent.includes(a.path)) - Number(recent.includes(b.path)));
  picks.forEach((_, i) => {
    if (chosen.get(i)?.image) return;
    const img = atmosphere.find((a) => !taken.has(a.path));
    if (!img) return;
    taken.add(img.path);
    chosen.set(i, { image: img.path, note: 'konuya uygun görsel yok, Berlin atmosfer fotoğrafı' });
  });

  const out: EventPick[] = picks.map((p, i) => {
    const { image, note } = chosen.get(i) ?? { note: 'uygun görsel yok' };
    const { image: _old, imageNote: _oldNote, ...rest } = p;
    return image ? { ...rest, image, imageNote: note } : { ...rest, imageNote: note };
  });
  out.forEach((p, i) => {
    if (p.image?.startsWith('berlin-genel/') && p.imageNote?.includes('atmosfer')) warnings.push(`${i + 1}. ${p.title}: konuya uygun görsel yok, Berlin atmosfer fotoğrafı kullanılıyor (${p.image})`);
    if (!p.image) warnings.push(`${i + 1}. ${p.title}: uygun görsel yok, tipografik kare kullanılıyor`);
  });
  return { picks: out, warnings };
}

async function askModel(
  picks: EventPick[],
  pending: { index: number; candidates: string[] }[],
  all: string[],
  recent: string[],
  taken: Set<string>,
  client = new Anthropic(),
): Promise<Map<number, { image?: string; note: string }>> {
  const Draft = z.object({
    choices: z.array(
      z.object({
        id: z.number().int().describe('Etkinlik numarası'),
        image: z.enum([NO_IMAGE, ...all] as [string, ...string[]]),
        reason: z.string().describe('En fazla 12 kelime'),
      }),
    ),
  });
  const user = pending
    .map(({ index, candidates }) => {
      const p = picks[index]!;
      const lines = candidates.map((c) => `   - ${c}${recent.includes(c) ? ' (yakında kullanıldı)' : ''}`);
      return [`${index + 1}. [${p.category}] ${p.title} – ${p.event.venue}. ${p.why} ${p.event.text ? `Kaynak: ${p.event.text.slice(0, 200)}` : ''}`, '   Adaylar:', ...(lines.length > 0 ? lines : ['   (aday yok → YOK)'])].join('\n');
    })
    .join('\n\n');
  const response = await client.beta.messages.parse({
    model: config.model,
    max_tokens: 3000,
    system: SYSTEM,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'low', format: betaZodOutputFormat(Draft) },
  });
  if (!response.parsed_output) throw new Error(`stop_reason ${response.stop_reason}`);
  return resolveImageDraft(response.parsed_output, pending, taken);
}

/** Without the model: only a file whose name plainly shows the category, else none. */
export function keywordChoice(picks: EventPick[], pending: { index: number; candidates: string[] }[], recent: string[], taken: Set<string>): Map<number, { image?: string; note: string }> {
  const out = new Map<number, { image?: string; note: string }>();
  for (const { index, candidates } of pending) {
    const fitting = candidates.filter((c) => KEYWORDS[picks[index]!.category].test(c) && !taken.has(c));
    const image = fitting.find((c) => !recent.includes(c)) ?? fitting[0];
    if (image) {
      taken.add(image);
      out.set(index, { image, note: 'dosya adına göre' });
    } else out.set(index, { note: 'uygun görsel yok' });
  }
  return out;
}
