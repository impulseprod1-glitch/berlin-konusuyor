import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config } from '../config.ts';
import { turkishDate } from '../time.ts';
import { BADGES, EVENT_CATEGORIES, type Badge, type EventPick, type RawEvent } from './types.ts';

/*
 * Claude picks the week's five events and writes a Turkish title and one
 * sentence for each. It never writes a fact: date, time, venue, price and
 * link are taken from the source record in code. Badges are checked against
 * the source text, the same idea as figureInSources in ../editor.ts.
 */

const DraftSchema = z.object({
  picks: z.array(
    z.object({
      id: z.string().describe('ID of the input event, e.g. "tm4"'),
      category: z.enum(EVENT_CATEGORIES),
      title: z.string().describe('Turkish title, at most 60 characters'),
      why: z.string().describe('One Turkish sentence, at most 110 characters: why go'),
      badges: z.array(z.enum(BADGES)),
    }),
  ),
});
export type EventDraft = z.infer<typeof DraftSchema>;

const SYSTEM = `Sen "Berlin Konuşuyor" Instagram sayfasının etkinlik editörüsün. Sayfayı Berlin'de yaşayan Türkçe konuşan aileler ve genel izleyici takip ediyor. Her perşembe "Bu hafta Berlin'de" serisi için önümüzdeki günlerin etkinliklerinden seçim yapıyorsun.

Seçim:
- İstenen sayıda etkinlik seç; tarih sırasına göre sırala.
- Çeşitlilik: en fazla ${config.events.maxConcerts} konser (MÜZİK). En az bir etkinlik ailelere/çocuklara uygun ya da ücretsiz olsun.
- Önce Türk topluluğunu doğrudan ilgilendirenler: Türk sanatçılar, Türkçe tiyatro ve film, cami ve dernek etkinlikleri (kermes, iftar, konferans, kurs). Sonra herkesin ilgisini çekecek büyük Berlin etkinlikleri (Noel pazarları, festivaller, önemli konserler).
- Gece hayatı kesinlikle yok: parti, kulüp, disko, DJ, rave, techno, afterwork, bar etkinliği. Listede böyle bir şey kalmışsa seçme.
- Cami ve dernek etkinliklerinde siyasi miting, seçim kampanyası ve propaganda içeriği seçme.

Doğruluk:
- Yalnızca verilen kayıtta yazan bilgiyi kullan. Başlıkta ve cümlede saat, adres, fiyat ya da kaynakta olmayan bir iddia yazma; bunlar karede ayrıca gösteriliyor.
- Sanatçı ve yapım adlarını olduğu gibi bırak; yalnızca açıklayıcı kısmı Türkçeleştir ("Weihnachtsmarkt am Gendarmenmarkt" → "Gendarmenmarkt Noel Pazarı").

Biçim:
- title: en fazla 60 karakter, sonunda nokta yok.
- why: tek cümle, en fazla 110 karakter; neden gidilir. Ünlem, emoji ve abartı yok.
- category: MÜZİK, SAHNE (tiyatro, kabare, dans gösterisi), FİLM, TOPLULUK (cami, dernek, konferans, kurs), ÇOCUK, PAZAR/FESTİVAL.
- badges: "Ücretsiz" yalnızca kayıtta fiyat 0 ya da ücretsiz yazıyorsa; "Çocuklarla" çocuklara/ailelere uygunsa; "Türkçe" etkinlik Türkçe ya da Türk sanatçı/kurum tarafındansa. Emin değilsen rozet koyma.`;

const FREE = /kostenlos|eintritt frei|freier eintritt|free|ücretsiz|bedava|umsonst/i;
const FAMILY = /kind|famil|çocuk|cocuk|aile|kids|children|weihnachtsmarkt|kermes|märchen|puppen/i;
const TURKISH = /türk|turk|tür[kc]|ditib|igmg|yunus emre|cami|moschee|şehitlik|sehitlik|[çğışöüİ]/i;

/** Badges the source record supports; a model badge without support is dropped. */
export function supportedBadges(badges: Badge[], e: RawEvent): Badge[] {
  const text = `${e.title} ${e.venue} ${e.text ?? ''}`;
  return [...new Set(badges)].filter((b) =>
    b === 'Ücretsiz' ? e.price === 0 || (e.price === undefined && FREE.test(text)) : b === 'Çocuklarla' ? FAMILY.test(text) : TURKISH.test(text),
  );
}

/** "Ücretsiz", "€25'ten", or nothing when the source has no price. */
export function priceLabel(e: RawEvent): string | undefined {
  if (e.price === 0) return 'Ücretsiz';
  if (e.price === undefined) return undefined;
  const euros = Number.isInteger(e.price) ? String(e.price) : e.price.toFixed(2).replace('.', ',');
  return `€${euros}'${ablative(euros.split(',').at(-1)!)}`;
}

/** Turkish "from" suffix after a number, by how its last word is said: 25'ten, 30'dan, 100'den. */
export function ablative(digits: string): string {
  const n = Number(digits);
  const UNITS = ['', 'den', 'den', 'ten', 'ten', 'ten', 'dan', 'den', 'den', 'dan'];
  const TENS = ['', 'dan', 'den', 'dan', 'tan', 'den', 'tan', 'ten', 'den', 'dan'];
  if (n % 10 !== 0) return UNITS[n % 10]!;
  if (n % 100 !== 0) return TENS[(n % 100) / 10]!;
  return 'den'; // yüz, bin
}

/** Turns the model's draft into picks bound to real records; enforces count and variety. */
export function resolveEventDraft(draft: EventDraft, events: RawEvent[], count: number): { picks: EventPick[]; warnings: string[] } {
  const byId = new Map(events.map((e) => [e.id, e]));
  const picks: EventPick[] = [];
  const warnings: string[] = [];
  const used = new Set<string>();
  for (const p of draft.picks) {
    const event = byId.get(p.id);
    if (!event || used.has(p.id)) {
      warnings.push(`Kaynağı olmayan öneri atıldı: ${p.title}`);
      continue;
    }
    if (p.category === 'MÜZİK' && picks.filter((x) => x.category === 'MÜZİK').length >= config.events.maxConcerts) {
      warnings.push(`Konser sınırı: ${p.title} atıldı`);
      continue;
    }
    used.add(p.id);
    const price = priceLabel(event);
    picks.push({
      title: tidy(p.title).replace(/\.$/, ''),
      why: tidy(p.why),
      category: p.category,
      badges: supportedBadges(p.badges, event),
      ...(price ? { priceLabel: price } : {}),
      event,
    });
  }
  const chosen = picks.slice(0, count).sort((a, b) => a.event.date.localeCompare(b.event.date) || (a.event.time ?? '').localeCompare(b.event.time ?? ''));
  if (!chosen.some((p) => p.badges.includes('Ücretsiz') || p.badges.includes('Çocuklarla') || p.category === 'ÇOCUK')) {
    warnings.push('Aileye uygun ya da ücretsiz etkinlik yok');
  }
  return { picks: chosen, warnings };
}

export async function selectEvents(events: RawEvent[], opts: { isoDate: string; until: string; count?: number; client?: Anthropic }): Promise<{ picks: EventPick[]; warnings: string[] }> {
  const count = opts.count ?? config.events.count;
  const client = opts.client ?? new Anthropic();
  const { date, weekday } = turkishDate(opts.isoDate);
  const lines = events.map((e) =>
    JSON.stringify({
      id: e.id,
      title: e.title,
      date: e.endDate ? `${e.date} – ${e.endDate}` : e.date,
      time: e.time ?? null,
      venue: [e.venue, e.district].filter(Boolean).join(', '),
      price: e.price ?? null,
      source: e.source,
      text: e.text ?? '',
    }),
  );
  const user = [`Bugün: ${date} ${weekday}. Aralık: ${opts.isoDate} – ${opts.until}.`, `Seçilecek etkinlik sayısı: ${count}`, '', 'Etkinlikler (her satır bir JSON nesnesi):', ...lines].join('\n');

  const response = await client.beta.messages.parse({
    model: config.model,
    max_tokens: 8000,
    system: SYSTEM,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: config.effort, format: betaZodOutputFormat(DraftSchema) },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
  if (response.stop_reason === 'refusal') throw new Error(`Claude declined the events selection (${response.stop_details?.category ?? 'no category'})`);
  if (!response.parsed_output) throw new Error(`Claude returned no usable selection (stop_reason: ${response.stop_reason})`);
  return resolveEventDraft(response.parsed_output, events, count);
}

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
