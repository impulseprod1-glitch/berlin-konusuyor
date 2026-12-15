import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localParts, sleep } from '../../time.ts';
import type { RawEvent } from '../types.ts';

/*
 * Ticketmaster Discovery API v2 (free key, 5 requests/s, 5000/day). Two kinds
 * of query: Berlin's music and stage events of the window, and one keyword
 * query per Turkish artist in assets/etkinlik/sanatcilar.json, because their
 * concerts drown among a thousand others. Club, dance and electronic events
 * are excluded twice: in the query and again here.
 */

const API = 'https://app.ticketmaster.com/discovery/v2/events.json';
const SEGMENTS = {
  music: 'KZFzniwnSyZfZ7v7nJ',
  arts: 'KZFzniwnSyZfZ7v7na',
};
/** Genre "Dance/Electronic"; a leading minus excludes it. */
const EXCLUDED_GENRE = 'KnvZfZ7vAvF';
const NIGHTLIFE = /club|dance|electronic|techno|house|rave|party/i;

export const ARTISTS_FILE = fileURLToPath(new URL('../../../assets/etkinlik/sanatcilar.json', import.meta.url));

export function loadArtists(file = ARTISTS_FILE): string[] {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as { sanatcilar?: unknown };
    return Array.isArray(data.sanatcilar) ? data.sanatcilar.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : [];
  } catch {
    return [];
  }
}

interface TmEvent {
  id: string;
  name: string;
  url?: string;
  info?: string;
  pleaseNote?: string;
  dates?: { start?: { localDate?: string; localTime?: string; dateTime?: string } };
  images?: { url: string; ratio?: string; width?: number }[];
  priceRanges?: { min?: number; currency?: string }[];
  classifications?: { segment?: { name?: string }; genre?: { name?: string }; subGenre?: { name?: string } }[];
  _embedded?: { venues?: { name?: string; city?: { name?: string }; address?: { line1?: string } }[] };
}

const tmTime = (d: Date) => `${d.toISOString().slice(0, 19)}Z`;

/** Ticketmaster record → RawEvent; null for nightlife, other cities or no date. */
export function fromTicketmaster(e: TmEvent, n: number): RawEvent | null {
  const date = e.dates?.start?.localDate;
  const venue = e._embedded?.venues?.[0];
  if (!date || !e.url) return null;
  if (venue?.city?.name && !/berlin/i.test(venue.city.name)) return null;
  const genres = (e.classifications ?? []).flatMap((c) => [c.segment?.name, c.genre?.name, c.subGenre?.name]).filter((x): x is string => !!x);
  if (genres.some((g) => NIGHTLIFE.test(g))) return null;
  const euro = (e.priceRanges ?? []).filter((p) => (p.currency ?? 'EUR') === 'EUR' && typeof p.min === 'number');
  const price = euro.length > 0 ? Math.min(...euro.map((p) => p.min!)) : undefined;
  const image = [...(e.images ?? [])].filter((i) => i.ratio === '16_9').sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;
  return {
    id: `tm${n}`,
    title: e.name,
    date,
    ...(e.dates?.start?.localTime ? { time: e.dates.start.localTime.slice(0, 5) } : {}),
    venue: venue?.name ?? 'Berlin',
    url: e.url,
    ...(price !== undefined ? { price } : {}),
    source: 'Ticketmaster',
    ...(image ? { image } : {}),
    text: [genres.filter((g) => g !== 'Undefined').join(', '), e.info, e.pleaseNote].filter(Boolean).join(' · ').slice(0, 500),
  };
}

async function query(params: Record<string, string>, key: string): Promise<TmEvent[]> {
  const url = new URL(API);
  Object.entries({ ...params, apikey: key, countryCode: 'DE', city: 'Berlin', size: '100', sort: 'date,asc', locale: '*' }).forEach(([k, v]) => url.searchParams.set(k, v));
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  // The URL carries the key, so it is never part of an error message.
  if (!res.ok) throw new Error(`Ticketmaster HTTP ${res.status}`);
  const json = (await res.json()) as { _embedded?: { events?: TmEvent[] } };
  return json._embedded?.events ?? [];
}

export async function fetchTicketmaster(now: Date, windowDays: number, artists = loadArtists()): Promise<{ events: RawEvent[]; failed: string[] }> {
  const key = process.env.TICKETMASTER_API_KEY;
  if (!key) return { events: [], failed: ['Ticketmaster (TICKETMASTER_API_KEY yok)'] };
  const range = { startDateTime: tmTime(now), endDateTime: tmTime(new Date(now.getTime() + windowDays * 86_400_000)) };
  const found = new Map<string, TmEvent>();
  const failed: string[] = [];
  const run = async (label: string, params: Record<string, string>) => {
    try {
      for (const e of await query({ ...range, ...params }, key)) found.set(e.id, e);
    } catch (err) {
      console.warn(`Ticketmaster ${label}: ${(err as Error).message}`);
      failed.push(`Ticketmaster: ${label}`);
    }
    await sleep(250); // 5 requests per second at most
  };
  await run('müzik', { segmentId: SEGMENTS.music, classificationId: `-${EXCLUDED_GENRE}` });
  await run('sahne', { segmentId: SEGMENTS.arts });
  for (const artist of artists) await run(artist, { keyword: artist });
  const events = [...found.values()].map((e, i) => fromTicketmaster(e, i)).filter((e): e is RawEvent => e !== null);
  console.log(`Ticketmaster: ${events.length} events (Berlin, ${localParts(now).isoDate} + ${windowDays} days)`);
  return { events, failed };
}
