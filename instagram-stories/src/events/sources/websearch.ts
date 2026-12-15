import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { BetaContentBlock, BetaMessageParam } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import { z } from 'zod';
import { config } from '../../config.ts';
import { addDays, turkishDate } from '../../time.ts';
import type { RawEvent } from '../types.ts';

/*
 * Claude with the web_search tool finds what no list has: Turkish concerts,
 * mosque events (DİTİB, IGMG: kermes, iftar, talks – never political rallies),
 * Turkish theatre and film. Links the editors sent with /ekle are read with
 * web_fetch. Every suggestion must come back with a URL Claude actually saw
 * and a quote from that page that contains the date; anything else is dropped.
 * Sites whose terms forbid scraping are blocked for both tools; ticket and
 * venue sites (Eventim, Tempodrom, ...) may appear as search results and
 * source links but are never fetched.
 *
 * Concerts of the Turkish artists in assets/etkinlik/sanatcilar.json are
 * searched in groups ("A" OR "B" OR ... Berlin), a handful of names per query,
 * so the whole list costs about five searches.
 */

export const ARTISTS_FILE = fileURLToPath(new URL('../../../assets/etkinlik/sanatcilar.json', import.meta.url));

export function loadArtists(file = ARTISTS_FILE): string[] {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as { sanatcilar?: unknown };
    return Array.isArray(data.sanatcilar) ? data.sanatcilar.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : [];
  } catch {
    return [];
  }
}

/** Artist names grouped into search queries: `"A" OR "B" Berlin Konzert 2026`. */
export function artistQueries(artists: string[], perQuery: number, year: string): string[] {
  const names = [...new Set(artists.map((a) => a.trim()).filter(Boolean))];
  const queries: string[] = [];
  for (let i = 0; i < names.length; i += perQuery) {
    const group = names.slice(i, i + perQuery).map((n) => `"${n.replace(/"/g, '')}"`);
    queries.push(`${group.join(' OR ')} Berlin Konzert ${year}`);
  }
  return queries;
}

/** Domains web_fetch may not open: the blocked sites and the search-only ticket and venue sites. */
export const noFetchDomains = (): string[] => [...config.events.blockedDomains, ...config.events.searchOnlyDomains];

const Suggestion = z.object({
  title: z.string(),
  date: z.string().describe('YYYY-MM-DD'),
  endDate: z.string().nullable().describe('YYYY-MM-DD for multi-day events, else null'),
  time: z.string().nullable().describe('HH:MM if the page gives a start time, else null'),
  venue: z.string(),
  district: z.string().nullable(),
  url: z.string().describe('The page the event is described on – one you found or opened'),
  price: z.number().nullable().describe('Lowest price in euros as stated on the page; 0 if the page says free; null if not stated'),
  dateQuote: z.string().describe('Verbatim text from that page that contains the date'),
  description: z.string().describe('One or two sentences from the page: what happens there'),
});
const Result = z.object({ events: z.array(Suggestion) });
export type Suggestion = z.infer<typeof Suggestion>;

const MONTHS: string[][] = [
  ['jan', 'ocak', 'januar', 'jän'],
  ['feb', 'şubat', 'subat', 'februar'],
  ['mar', 'märz', 'maerz', 'mart'],
  ['apr', 'nisan', 'april'],
  ['may', 'mai', 'mayıs', 'mayis'],
  ['jun', 'haziran', 'juni'],
  ['jul', 'temmuz', 'juli'],
  ['aug', 'ağustos', 'agustos'],
  ['sep', 'eylül', 'eylul'],
  ['oct', 'okt', 'ekim'],
  ['nov', 'kasım', 'kasim'],
  ['dec', 'dez', 'aralık', 'aralik'],
];

/** True when a quoted text states the given day: "18.12.", "18. Dezember", "18 Aralık", "Dec 18", "2026-12-18". */
export function dateInQuote(isoDate: string, quote: string): boolean {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  const text = quote.toLocaleLowerCase('tr');
  const day = `0?${d}`;
  const names = MONTHS[m - 1]!.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const patterns = [
    new RegExp(`(?<!\\d)${day}\\.\\s?0?${m}\\.`),
    new RegExp(`(?<!\\d)${day}\\s?/\\s?0?${m}(?!\\d)`),
    new RegExp(`(?<!\\d)${day}\\.?\\s+(${names})`, 'u'),
    new RegExp(`(${names})[a-zçğıöşü]*\\.?\\s+${day}(?!\\d)`, 'u'),
    new RegExp(`${y}-0?${m}-0?${d}(?!\\d)`),
  ];
  return patterns.some((p) => p.test(text));
}

/** Same page, whatever the scheme, "www." or trailing slash. */
export function sameUrl(a: string, b: string): boolean {
  const norm = (u: string) => u.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[#?].*$/, '').replace(/\/+$/, '');
  return norm(a) === norm(b);
}

const blocked = (url: string) => {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return config.events.blockedDomains.some((d) => host === d || host.endsWith(`.${d}`));
  } catch {
    return true;
  }
};

/**
 * Keeps suggestions with a URL from `seen`, a date inside the window and a
 * quote that states that date. Returns RawEvents marked as web finds.
 */
export function verifySuggestions(found: Suggestion[], seen: string[], from: string, until: string): { events: RawEvent[]; dropped: string[] } {
  const events: RawEvent[] = [];
  const dropped: string[] = [];
  found.forEach((s, i) => {
    const why = !/^https?:\/\//.test(s.url)
      ? 'URL yok'
      : blocked(s.url)
        ? 'yasaklı site'
        : !seen.some((u) => sameUrl(u, s.url))
          ? 'URL aramada görülmedi'
          : !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || (s.endDate ?? s.date) < from || s.date > until
            ? 'tarih pencere dışında'
            : !dateInQuote(s.date, s.dateQuote) && !(s.endDate && s.date < from)
              ? 'tarih sayfada doğrulanamadı'
              : null;
    if (why) {
      dropped.push(`${s.title} (${why})`);
      return;
    }
    events.push({
      id: `ws${i}`,
      title: s.title,
      date: s.date,
      ...(s.endDate && s.endDate > s.date ? { endDate: s.endDate } : {}),
      ...(s.time && /^\d{2}:\d{2}$/.test(s.time) ? { time: s.time } : {}),
      venue: s.venue,
      ...(s.district ? { district: s.district } : {}),
      url: s.url,
      ...(s.price !== null && s.price >= 0 ? { price: s.price } : {}),
      source: 'web',
      text: `${s.description} · Sayfadan: "${s.dateQuote}"`.slice(0, 600),
    });
  });
  return { events, dropped };
}

const SYSTEM = `Berlin'deki Türkçe konuşan topluluk için haftalık etkinlik listesi hazırlayan bir araştırmacısın. Web'de arama yaparak Berlin'de verilen tarih aralığında gerçekleşecek etkinlikleri bul.

Aranacaklar: Türk sanatçıların konserleri (sana verilen sanatçı sorgularıyla), DİTİB ve IGMG camilerinin etkinlikleri (kermes, iftar, konferans, kurs, kültür günü), Türkçe tiyatro, Türk filmleri ve film günleri, Türk toplum kuruluşlarının aile etkinlikleri.
Asla önerme: gece hayatı (parti, kulüp, disko, DJ, rave, techno, afterwork, bar etkinlikleri), siyasi miting ve kampanya etkinlikleri, seçim propagandası.

Doğruluk:
- Yalnızca bir web sayfasında açıkça yazan etkinlikleri öner. Tarih, saat, mekân ve fiyat sayfada yazdığı gibi olsun; tahmin etme. Saat ya da fiyat sayfada yoksa null ver.
- url alanına etkinliğin anlatıldığı sayfanın adresini yaz; yalnızca arama sonuçlarında gördüğün ya da açtığın sayfalar olabilir.
- dateQuote alanına o sayfadan tarihi içeren kısa bir alıntıyı kelimesi kelimesine kopyala.
- Bilet ve mekân siteleri (Eventim, Tempodrom, Huxleys, Columbiahalle, Uber Eats Music Hall) yalnızca arama sonucu olarak kullanılabilir; açılamazlar. Tarih alıntısını arama sonucundaki metinden al; url alanına o sonucun adresini yaz.
- Emin olmadığın etkinliği listeye koyma. Az ama doğru sonuç, çok ama şüpheli sonuçtan iyidir.`;

export async function searchEvents(
  opts: { isoDate: string; until: string; links: { url: string; note?: string }[]; artists?: string[]; client?: Anthropic },
): Promise<{ events: RawEvent[]; dropped: string[]; searches: number }> {
  const client = opts.client ?? new Anthropic();
  const { date } = turkishDate(opts.isoDate);
  const { date: untilDate } = turkishDate(opts.until);
  const month = new Intl.DateTimeFormat('tr-TR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${opts.isoDate}T12:00:00Z`));
  const concerts = artistQueries(opts.artists ?? loadArtists(), config.events.artistsPerQuery, opts.isoDate.slice(0, 4));
  const user = [
    `Tarih aralığı: ${date} – ${untilDate} (${opts.isoDate} – ${opts.until}).`,
    `En fazla ${config.events.maxWebSearches} arama yap.`,
    ...(concerts.length > 0
      ? [`Önce bu sanatçı sorgularını aynen çalıştır (her biri bir arama); sonuçlarda bu aralıkta Berlin'de bir konser varsa listeye ekle:`, ...concerts.map((q) => `- ${q}`)]
      : []),
    `Kalan aramalar için örnek sorgular: "Berlin Türk konseri ${month}", "DİTİB Şehitlik Camii etkinlik", "IGMG Berlin kermes", "Berlin Türkçe tiyatro", "Berlin Türk filmi".`,
    ...(opts.links.length > 0
      ? ['', 'Editörün gönderdiği bağlantılar (her birini aç; içinde bu aralıkta bir etkinlik varsa listeye ekle):', ...opts.links.map((l) => `- ${l.url}${l.note ? ` (not: ${l.note})` : ''}`)]
      : []),
  ].join('\n');

  const messages: BetaMessageParam[] = [{ role: 'user', content: user }];
  const seen = opts.links.map((l) => l.url);
  let searches = 0;
  // Server tools may pause a long turn; it is continued by sending it back.
  for (let round = 0; round < 4; round++) {
    const response = await client.beta.messages.parse({
      model: config.model,
      max_tokens: 16000,
      system: SYSTEM,
      messages,
      tools: [
        { type: 'web_search_20260209', name: 'web_search', max_uses: config.events.maxWebSearches, blocked_domains: [...config.events.blockedDomains], allowed_callers: ['direct'], user_location: { type: 'approximate', city: 'Berlin', country: 'DE', timezone: 'Europe/Berlin' } },
        { type: 'web_fetch_20260209', name: 'web_fetch', max_uses: Math.max(opts.links.length, 1) + 4, blocked_domains: noFetchDomains(), allowed_callers: ['direct'] },
      ],
      output_config: { effort: config.effort, format: betaZodOutputFormat(Result) },
    });
    seen.push(...seenUrls(response.content));
    searches += response.usage.server_tool_use?.web_search_requests ?? 0;
    if (response.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: response.content });
      continue;
    }
    if (!response.parsed_output) throw new Error(`Web search returned no list (stop_reason: ${response.stop_reason})`);
    const { events, dropped } = verifySuggestions(response.parsed_output.events, seen, opts.isoDate, opts.until);
    return { events, dropped, searches };
  }
  throw new Error('Web search did not finish');
}

/** Every URL a search returned or a fetch opened in this turn. */
export function seenUrls(content: BetaContentBlock[]): string[] {
  const urls: string[] = [];
  for (const block of content) {
    if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) urls.push(...block.content.map((r) => r.url));
    if (block.type === 'web_fetch_tool_result' && block.content.type === 'web_fetch_result') urls.push(block.content.url);
  }
  return urls;
}

/** The last day of the window, for callers. */
export const windowEnd = (isoDate: string) => addDays(isoDate, config.events.windowDays);
