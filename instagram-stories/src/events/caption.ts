import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config } from '../config.ts';
import { shownDate } from '../render/etkinlik.ts';
import type { EventPick } from './types.ts';

/*
 * Caption of the Thursday feed carousel. Claude writes the opening lines and
 * picks the hashtags; the event lines (date · title · venue), the link note
 * and the CC BY credit are built in code from the picks, so no fact comes
 * from the model and removing an event only drops its line.
 */

/** Instagram's limits for a caption. */
export const CAPTION_MAX_CHARS = 2200;
export const CAPTION_MAX_HASHTAGS = 30;
/** Our own, stricter rule: a few relevant tags, no wall of them. */
export const MAX_HASHTAGS = 5;
export const DEFAULT_HASHTAGS = ['#berlin', '#berlindeyaşam', '#berlintürk', '#berlinetkinlik'];
export const LINK_NOTE = 'Tüm linkler profildeki bağlantıda / sitede: ';
/** Used while config.events.siteUrl is empty. */
export const NO_SITE_NOTE = 'Detaylar ve bilet için etkinlik sayfalarına göz at; gönderiyi kaydet.';

export interface CaptionDraft {
  intro: string;
  hashtags: string[];
}

const Draft = z.object({
  intro: z.string().describe('Two or three Turkish sentences, at most 300 characters, no hashtags, no emoji walls'),
  hashtags: z.array(z.string()).describe('3 to 5 hashtags, each starting with #'),
});

const SYSTEM = `Berlin Konuşuyor'un Instagram hesabı için haftalık etkinlik karuselinin açıklamasının giriş kısmını yazıyorsun. Okur Berlin'de yaşayan Türkçe konuşan topluluk.

- Giriş 2-3 cümle, en fazla 300 karakter. Sıcak ama abartısız; ünlem yağmuru yok, en fazla bir emoji.
- Belirli bir etkinliğin adını, tarihini, saatini, fiyatını veya mekânını yazma: etkinlik satırları ayrıca eklenecek ve listeden etkinlik çıkarılabilir.
- Hashtag'leri giriş metnine koyma; ayrı alanda 3-5 tane ver. Türkçe ve Berlin'e özgü olsun (#berlin, #berlindeyaşam, #berlintürk gibi). Alakasız popüler etiketler yok.`;

const weekday = (iso: string) => new Intl.DateTimeFormat('tr-TR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

/** "Cum 19 Ara · Mabel Matiz konseri · Huxleys" */
export function eventLine(p: EventPick, from: string): string {
  return [weekday(shownDate(p, from)).replace(/\./g, ''), p.title, p.event.venue].join(' · ');
}

/** Up to MAX_HASHTAGS distinct, well-formed tags; our defaults if the model gave none. */
export function cleanHashtags(tags: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags.length > 0 ? tags : DEFAULT_HASHTAGS) {
    const tag = `#${raw.trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '')}`;
    const lower = tag.toLocaleLowerCase('tr');
    if (tag.length < 3 || seen.has(lower)) continue;
    seen.add(lower);
    out.push(tag);
    if (out.length >= MAX_HASHTAGS) break;
  }
  return out;
}

export const hashtagCount = (text: string) => (text.match(/(^|\s)#[\p{L}\p{N}_]+/gu) ?? []).length;

/**
 * The whole caption. The intro loses its hashtags and is shortened first if
 * the caption would pass Instagram's 2200 characters; event lines stay whole.
 */
export function buildCaption(draft: CaptionDraft, picks: EventPick[], from: string): string {
  const credit = [...new Set(picks.map((p) => p.event.credit).filter((c): c is string => !!c))];
  const tags = cleanHashtags(draft.hashtags);
  const tail = [
    '',
    ...picks.map((p) => `📍 ${eventLine(p, from)}`),
    '',
    config.events.siteUrl ? `${LINK_NOTE}${config.events.siteUrl}` : NO_SITE_NOTE,
    'Saat ve fiyatlar değişebilir; gitmeden önce etkinlik sayfasına bak.',
    ...(credit.length > 0 ? ['', ...credit] : []),
    '',
    tags.join(' '),
  ].join('\n');
  let intro = draft.intro.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const room = CAPTION_MAX_CHARS - tail.length - 1;
  if (intro.length > room) intro = `${intro.slice(0, Math.max(room - 1, 0)).trimEnd()}…`;
  return `${intro}\n${tail}`.slice(0, CAPTION_MAX_CHARS);
}

/** Instagram rejects longer captions or more tags; checked before the carousel goes out. */
export function captionProblems(caption: string): string[] {
  const problems: string[] = [];
  if ([...caption].length > CAPTION_MAX_CHARS) problems.push(`açıklama ${[...caption].length} karakter (en fazla ${CAPTION_MAX_CHARS})`);
  if (hashtagCount(caption) > CAPTION_MAX_HASHTAGS) problems.push(`${hashtagCount(caption)} hashtag (en fazla ${CAPTION_MAX_HASHTAGS})`);
  return problems;
}

export const fallbackDraft = (): CaptionDraft => ({
  intro: "Bu hafta Berlin'de neler var? Konserden aile etkinliğine, haftanın seçkisi kaydırınca.",
  hashtags: DEFAULT_HASHTAGS,
});

/** Claude's intro and tags; a plain fallback if the call fails, so the carousel never waits on it. */
export async function writeCaptionDraft(picks: EventPick[], opts: { from: string; client?: Anthropic }): Promise<{ draft: CaptionDraft; warning?: string }> {
  try {
    const client = opts.client ?? new Anthropic();
    const user = ['Bu haftanın etkinlikleri (yalnızca bağlam için, adlarını yazma):', ...picks.map((p) => `- [${p.category}] ${p.title}`)].join('\n');
    const response = await client.beta.messages.parse({
      model: config.model,
      max_tokens: 2000,
      system: SYSTEM,
      messages: [{ role: 'user', content: user }],
      output_config: { effort: 'low', format: betaZodOutputFormat(Draft) },
    });
    if (!response.parsed_output) throw new Error(`stop_reason ${response.stop_reason}`);
    return { draft: response.parsed_output };
  } catch (err) {
    return { draft: fallbackDraft(), warning: `Karusel açıklaması hazır metinle yazıldı (Claude: ${(err as Error).message})` };
  }
}
