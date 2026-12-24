import Anthropic from '@anthropic-ai/sdk';
import { loadedTerms, SELECTION_RULE, STANCE_RULE, WORDING_RULE } from './wording.ts';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config } from './config.ts';
import type { Story } from './editor.ts';
import type { NewsItem } from './feeds.ts';
import type { Bubble } from './render/ogle-arasi.ts';
import { turkishDate } from './time.ts';

/*
 * Öğle arası Berlin: three Berlin items, each tied to a district and short
 * enough for a speech bubble. Same rules as the bulletins (only what the
 * sources say, every item cites its sources); the result is stored as
 * ordinary stories so the Telegram preview and /cikar work unchanged.
 */

export const DISTRICTS = [
  'Mitte', 'Friedrichshain-Kreuzberg', 'Pankow', 'Charlottenburg-Wilmersdorf', 'Spandau', 'Steglitz-Zehlendorf',
  'Tempelhof-Schöneberg', 'Neukölln', 'Treptow-Köpenick', 'Marzahn-Hellersdorf', 'Lichtenberg', 'Reinickendorf', 'Berlin',
] as const;

/** Fits four lines of the bubble. */
export const BUBBLE_MAX = 60;

const DraftSchema = z.object({
  items: z.array(
    z.object({
      sourceIds: z.array(z.string()).describe('IDs of the input items (e.g. "n4") this note is based on'),
      district: z.enum(DISTRICTS).describe('Bezirk the news happens in; "Berlin" if it concerns the whole city'),
      place: z.string().describe('Shorter place label for the bubble: the Ortsteil or Kiez if the source names one (e.g. "Kreuzberg", "Wedding"), otherwise the district'),
      text: z.string().describe(`One short Turkish sentence, at most ${BUBBLE_MAX} characters, no final period`),
    }),
  ),
});
export type OgleDraft = z.infer<typeof DraftSchema>;

const SYSTEM = `Sen "Berlin Konuşuyor" Instagram sayfasının editörüsün. Öğle arası yayınlanan "Öğle arası Berlin" story'si için Berlin'den 3 kısa haber notu seçiyorsun. Notlar konuşma balonlarında, semt adıyla gösteriliyor.

Seçim:
- Yalnızca Berlin'de (gerekirse Brandenburg'un Berlin'e komşu bölgelerinde) olan ve Berlin'de yaşayanları ilgilendiren haberler: ulaşım, kira ve konut, okullar, belediye hizmetleri, güvenlik, hava, şehir hayatı, etkinlikler.
- Mümkünse farklı semtlerden haberler seç. Bir semt bilgisi kaynakta yoksa district "Berlin" olsun; semt uydurma.
- Ölüm, kaza, ağır suç ve felaket haberlerini bu hafif formatta kullanma.
${SELECTION_RULE}
- Son bir haftada aynı haber verildiyse ancak yeni bir gelişme varsa seç.
- En ilginç not ilk sırada.

Doğruluk:
- Yalnızca kaynak metinlerinde açıkça yazan bilgileri kullan; sayı, isim, tarih uydurma. Belirsiz haberleri seçme.

Biçim:
- text: en fazla ${BUBBLE_MAX} karakter, tek cümle, sonunda nokta yok. Doğru Türkçe karakterler, sade haber dili, emoji ve ünlem yok.
${WORDING_RULE}
${STANCE_RULE}
- place: kaynakta geçen semt (Ortsteil) adı, Almanca yazımıyla ("Neukölln", "Prenzlauer Berg"); en fazla 20 karakter.`;

export async function writeBubbles(
  items: NewsItem[],
  options: { isoDate: string; previousHeadlines: string[]; client?: Anthropic },
): Promise<Story[]> {
  const client = options.client ?? new Anthropic();
  const { date, weekday } = turkishDate(options.isoDate);
  const user = [
    `Bugün: ${date} ${weekday}`,
    'Hazırlanacak not sayısı: 3',
    '',
    'Son bir haftanın bültenlerindeki başlıklar (yeniden eskiye):',
    ...(options.previousHeadlines.length > 0 ? options.previousHeadlines.map((h) => `- ${h}`) : ['- (yok)']),
    '',
    'Haber kaynakları (her satır bir JSON nesnesi):',
    ...items.map((i) => JSON.stringify({ id: i.id, source: i.source, region: i.region, published: i.publishedAt, title: i.title, summary: i.summary })),
  ].join('\n');

  const response = await client.beta.messages.parse({
    model: config.model,
    max_tokens: 8000,
    system: SYSTEM,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: config.effort, format: betaZodOutputFormat(DraftSchema) },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
  if (response.stop_reason === 'refusal') throw new Error(`Claude declined the lunch edition (${response.stop_details?.category ?? 'no category'})`);
  if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
    throw new Error(`Claude returned no usable lunch edition (stop_reason: ${response.stop_reason})`);
  }
  return resolveBubbles(response.parsed_output, items);
}

/** Drops notes without valid sources and shortens over-long ones at a word boundary. */
export function resolveBubbles(draft: OgleDraft, items: NewsItem[]): Story[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const stories: Story[] = [];
  for (const d of draft.items) {
    const cited = d.sourceIds.map((id) => byId.get(id)).filter((x): x is NewsItem => x !== undefined);
    if (cited.length === 0) {
      console.warn(`Dropping note without valid sources: ${d.text}`);
      continue;
    }
    if (loadedTerms(`${d.text} ${d.place}`).length > 0) {
      console.warn(`Dropping note with a forbidden term: ${d.text}`);
      continue;
    }
    const place = tidy(d.place).slice(0, 20) || d.district;
    stories.push({
      category: 'BERLİN',
      topic: 'berlin-genel',
      kicker: place,
      headline: shorten(tidy(d.text).replace(/\.$/, ''), BUBBLE_MAX),
      summary: d.district === place ? '' : d.district,
      sources: [...new Set(cited.map((c) => c.source))],
      links: [...new Set(cited.map((c) => c.link))],
    });
  }
  return stories.slice(0, 3);
}

export const toBubbles = (stories: Story[]): Bubble[] => stories.map((s) => ({ district: s.kicker, text: s.headline, ...(s.image ? { photo: s.image } : {}) }));

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max / 2)).trimEnd()}…`;
}
