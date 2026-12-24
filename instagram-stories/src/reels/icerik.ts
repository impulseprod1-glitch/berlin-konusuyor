import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config } from '../config.ts';
import type { EventsManifest } from '../events/edition.ts';
import { gatherEvents } from '../events/edition.ts';
import { selectEvents } from '../events/editor.ts';
import { eventKey, filterEvents, loadBlacklist } from '../events/filter.ts';
import { chooseImages } from '../events/images.ts';
import { eventsKey } from '../events/schedule.ts';
import type { EventCategory, EventPick, RawEvent } from '../events/types.ts';
import { POOL_DIR } from '../images.ts';
import * as storage from '../storage.ts';
import { addDays } from '../time.ts';
import { CAPTION_STYLE, soundsGeneric } from './aciklama.ts';
import { reelKey, type ReelEdition } from './plan.ts';

/*
 * What the Monday calendar Reel shows: three events. They come from Thursday's
 * selection as far as it reaches into the new week; missing ones are searched
 * for. A file assets/etkinlik/reels/<date>.json replaces all of that for one
 * Monday. Facts come from the source records; Claude only shortens the title
 * and writes one plain line in Turkish and German.
 */

export interface ReelEvent {
  /** First and last day shown (YYYY-MM-DD), inside the calendar. */
  from: string;
  until: string;
  title: string;
  /** What it is, in one short factual sentence; the German one is the subtitle. */
  line: string;
  de: string;
  /** One or two sentences for the caption only. */
  detail?: string;
  /** "Uber Arena, 19.30" */
  place: string;
  /** Photo under assets/arkaplan/. */
  image: string;
  /** CSS background-position of the photo. */
  focus?: string;
  url?: string;
}

export interface ReelContent {
  events: ReelEvent[];
  warnings: string[];
  /** What must be checked by hand first; the Reel then waits for a yes. */
  hold?: string;
  /** eventKey of each shown event, so later Reels do not repeat them. */
  keys: string[];
  /** Day the dates were read from their sources; shown in the closing scene. */
  checkedOn: string;
}

const CURATED_DIR = fileURLToPath(new URL('../../assets/etkinlik/reels/', import.meta.url));

const Curated = z.strictObject({
  etkinlikler: z
    .array(
      z.strictObject({
        baslangic: z.iso.date(),
        bitis: z.iso.date(),
        baslik: z.string().min(1),
        cumle: z.string().min(1),
        almanca: z.string().min(1),
        /** Caption only. */
        aciklama: z.string().min(1).refine((t) => !soundsGeneric(t), 'kalıp cümle').optional(),
        yer: z.string().min(1),
        gorsel: z.string().min(1),
        odak: z.string().optional(),
        link: z.url().optional(),
      }),
    )
    .min(config.reels.minEvents)
    .max(config.reels.count),
  /** Day the dates were checked against the organisers' pages. */
  tarihKontrolu: z.iso.date(),
  /** What is still open; while it is set the Reel waits for a yes. */
  kontrol: z.string().optional(),
});

/** The hand-written content of one Monday, or null when there is none. */
export function loadCurated(isoDate: string, dir = CURATED_DIR): ReelContent | null {
  const file = `${dir}${isoDate}.json`;
  if (!existsSync(file)) return null;
  const parsed = Curated.safeParse(JSON.parse(readFileSync(file, 'utf8')));
  if (!parsed.success) throw new Error(`${isoDate}.json: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  const events = parsed.data.etkinlikler.map((e) => {
    if (e.bitis < e.baslangic) throw new Error(`${isoDate}.json: ${e.baslik} başlamadan bitiyor`);
    if (!existsSync(POOL_DIR + e.gorsel)) throw new Error(`${isoDate}.json: görsel yok: ${e.gorsel}`);
    return { from: e.baslangic, until: e.bitis, title: e.baslik, line: e.cumle, de: e.almanca, place: e.yer, image: e.gorsel, ...(e.aciklama ? { detail: e.aciklama } : {}), ...(e.odak ? { focus: e.odak } : {}), ...(e.link ? { url: e.link } : {}) };
  });
  return { events, warnings: [], ...(parsed.data.kontrol ? { hold: parsed.data.kontrol } : {}), keys: events.map((e) => eventKey({ title: e.title, date: e.from })), checkedOn: parsed.data.tarihKontrolu };
}

/** Up to `count` picks, one per category first, then in date order. */
export function varied(picks: EventPick[], count: number): EventPick[] {
  const seen = new Set<EventCategory>();
  const first = picks.filter((p) => !seen.has(p.category) && seen.add(p.category));
  const rest = picks.filter((p) => !first.includes(p));
  return [...first, ...rest].slice(0, count).sort((a, b) => a.event.date.localeCompare(b.event.date) || (a.event.time ?? '').localeCompare(b.event.time ?? ''));
}

/** Short enough to be a date in the calendar, counted from the Monday for running events. */
function fits(e: RawEvent, isoDate: string): boolean {
  const from = e.date < isoDate ? isoDate : e.date;
  return !e.endDate || e.endDate < addDays(from, config.reels.maxDays);
}

/** Thursday's picks that are still ahead; none if the series was cancelled or never made. */
async function leftFromThursday(isoDate: string): Promise<EventPick[]> {
  const key = eventsKey({ isoDate: addDays(isoDate, -4), kind: 'seri' });
  const [series, done] = await Promise.all([storage.loadJson<EventsManifest>(key, 'manifest'), storage.loadJson<{ status: string }>(key, 'state-done')]);
  if (!series || done?.status === 'cancelled') return [];
  return series.picks.filter((p) => (p.event.endDate ?? p.event.date) >= isoDate && fits(p.event, isoDate));
}

async function shownBefore(isoDate: string): Promise<string[]> {
  const found = await Promise.all([1, 2].map((w) => storage.loadJson<{ keys?: string[] }>(reelKey({ isoDate: addDays(isoDate, -7 * w) }), 'manifest').catch(() => null)));
  return found.flatMap((m) => m?.keys ?? []);
}

const Draft = z.object({
  events: z.array(
    z.object({
      id: z.number().int().describe('Number of the event'),
      title: z.string().describe('Short Turkish title, at most 26 characters'),
      line: z.string().describe('One factual Turkish sentence, at most 42 characters'),
      de: z.string().describe('The same sentence in German, at most 46 characters'),
      detail: z.string().describe('One or two Turkish sentences for the caption, at most 200 characters'),
    }),
  ),
});
export type CopyDraft = z.infer<typeof Draft>;

export const COPY_LIMITS = { title: 32, line: 52, de: 56, detail: 260 };

const SYSTEM = `Berlin Konuşuyor'un pazartesi Reels'i için etkinlik kartlarının metnini yazıyorsun. Kartta tarih, yer ve saat zaten yazıyor.

- title: etkinliğin adı, en fazla 26 karakter. Sanatçı ve yapım adını olduğu gibi bırak.
- line: etkinliğin ne olduğunu söyleyen tek kısa cümle, en fazla 42 karakter, sonunda nokta. Örnek ton: "Vals ve dev bir orkestra." "İki gün pist bisikleti."
- de: aynı cümlenin doğal Almancası, en fazla 46 karakter.
- detail: Reels'in altındaki açıklamada bu etkinlik için bir iki cümle, en fazla 200 karakter. line cümlesini tekrarlama.
${CAPTION_STYLE}
- Dil bilgi verir, davet etmez: emir kipi, "kaçırma", "gel", "keşfet", "seni bekliyor", soru, ünlem, emoji ve övgü yok.
- Yalnızca kayıtta yazan bilgiyi kullan. Tarih, saat, fiyat ve yer yazma.`;

const INVITING = /[!?]|kaçırma|kaçmaz|keşfet|bekliyor|hazır mısın|davetli|(?:^|\s)(?:gel|gelin|git|gidin|haydi|hadi)(?=[\s.,]|$)/iu;

/** Plain words per category, for when the model's line is missing or breaks a rule. */
const PLAIN: Record<EventCategory, { line: string; de: string }> = {
  MÜZİK: { line: 'Canlı müzik.', de: 'Live-Musik.' },
  SAHNE: { line: 'Sahne gösterisi.', de: 'Auf der Bühne.' },
  FİLM: { line: 'Film gösterimi.', de: 'Filmvorführung.' },
  TOPLULUK: { line: 'Topluluk etkinliği.', de: 'Veranstaltung der Community.' },
  ÇOCUK: { line: 'Çocuklar için program.', de: 'Programm für Kinder.' },
  'PAZAR/FESTİVAL': { line: 'Pazar ve festival.', de: 'Markt und Fest.' },
};

const tidy = (t: string) => t.replace(/\s+/g, ' ').trim();

/** The pick's facts plus the model's words where they keep the rules. */
export function toReelEvent(p: EventPick, isoDate: string, draft?: CopyDraft['events'][number]): ReelEvent {
  const e = p.event;
  const line = tidy(draft?.line ?? '');
  const de = tidy(draft?.de ?? '');
  const usable = line !== '' && de !== '' && line.length <= COPY_LIMITS.line && de.length <= COPY_LIMITS.de && !INVITING.test(line) && !/[!?]/.test(de) && !/\d/.test(line + de);
  const detail = tidy(draft?.detail ?? '');
  const detailUsable = detail !== '' && detail.length <= COPY_LIMITS.detail && !INVITING.test(detail) && !soundsGeneric(detail) && !/\d/.test(detail);
  const title = tidy(draft?.title ?? '').replace(/\.$/, '');
  const from = e.date < isoDate ? isoDate : e.date;
  const until = e.endDate && e.endDate > from ? e.endDate : from;
  return {
    from,
    until,
    title: title && title.length <= COPY_LIMITS.title && !/[!?]/.test(title) ? title : p.title,
    ...(detailUsable ? { detail } : {}),
    ...(usable ? { line, de } : PLAIN[p.category]),
    place: [e.venue, e.time?.replace(':', '.') ?? (e.price === 0 ? 'ücretsiz' : undefined)].filter(Boolean).join(', '),
    image: p.image!,
    url: e.url,
  };
}

async function writeCopy(picks: EventPick[], client = new Anthropic()): Promise<CopyDraft> {
  const user = picks.map((p, i) => `${i + 1}. [${p.category}] ${p.title}. Kayıt: ${p.event.title}. ${(p.event.text ?? p.why).slice(0, 300)}`).join('\n');
  const response = await client.beta.messages.parse({
    model: config.model,
    max_tokens: 2000,
    system: SYSTEM,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'low', format: betaZodOutputFormat(Draft) },
  });
  if (!response.parsed_output) throw new Error(`stop_reason ${response.stop_reason}`);
  return response.parsed_output;
}

/** The three events of this Monday. */
export async function reelContent(edition: ReelEdition, now: Date): Promise<ReelContent> {
  const { isoDate } = edition;
  const curated = loadCurated(isoDate);
  if (curated) return curated;

  const warnings: string[] = [];
  const before = await shownBefore(isoDate);
  let picks = varied((await leftFromThursday(isoDate)).filter((p) => !before.includes(eventKey(p.event))), config.reels.count);
  const fromThursday = picks.length > 0;
  const missing = config.reels.count - picks.length;
  if (missing > 0) {
    // One web search round a week at most, and only when Thursday left too little.
    try {
      const until = addDays(isoDate, config.reels.windowDays);
      const gathered = await gatherEvents(now, isoDate, until, { web: true });
      const { events } = filterEvents(gathered.events.filter((e) => fits(e, isoDate)), { from: isoDate, until, published: [...before, ...picks.map((p) => eventKey(p.event))], blacklist: loadBlacklist() });
      if (events.length > 0) picks = varied([...picks, ...(await selectEvents(events, { isoDate, until, count: missing })).picks], config.reels.count);
    } catch (err) {
      warnings.push(`Ek etkinlik aranamadı: ${(err as Error).message}`);
    }
  }
  if (picks.length < config.reels.minEvents) throw new Error(`Reels için yalnızca ${picks.length} etkinlik var, bu hafta Reels hazırlanmadı`);
  if (picks.some((p) => !p.image)) {
    const chosen = await chooseImages(picks);
    // Photos already chosen on Thursday stay.
    picks = picks.map((p, i) => (p.image ? p : chosen.picks[i]!));
    if (picks.some((p) => !p.image)) throw new Error('Reels için uygun görsel bulunamadı');
  }
  let draft: CopyDraft = { events: [] };
  try {
    draft = await writeCopy(picks);
  } catch (err) {
    warnings.push(`Kart cümleleri hazır metinle yazıldı (Claude: ${(err as Error).message})`);
  }
  return {
    events: picks.map((p, i) => toReelEvent(p, isoDate, draft.events.find((d) => d.id === i + 1))),
    warnings: [...warnings, ...(picks.some((p) => p.event.source === 'web') ? ['Web taramasından gelen etkinlik var: tarih ve saati linkten kontrol et.'] : [])],
    keys: picks.map((p) => eventKey(p.event)),
    checkedOn: fromThursday ? addDays(isoDate, -4) : isoDate,
  };
}
