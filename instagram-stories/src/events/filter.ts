import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RawEvent } from './types.ts';

/*
 * Hard rules that run in code, before any model sees the list. The account is
 * for families: nightlife never gets in, whatever a source calls it.
 */

export const BLACKLIST_FILE = fileURLToPath(new URL('../../assets/etkinlik/kara-liste.json', import.meta.url));

/** Words matched anywhere, also inside compounds ("Technoparty", "Ü30-Party"). */
const ANYWHERE = ['party', 'techno', 'afterwork', 'after-work', 'after work', 'clubnight', 'club night', 'partisi', 'gece kulübü', 'nachtclub'];
/** Words matched only as a whole word ("Bar" but not "Barenboim", "rave" but not "Ravensburg"). */
const WHOLE_WORD = ['club', 'clubbing', 'rave', 'dj', 'djs', 'dj-set', 'disco', 'disko', 'diskothek', 'bar', 'parti', 'kulüp', 'ü18', 'ü 18', '18+', 'ü30', 'ü40'];

export interface Blacklist {
  words: string[];
  venues: string[];
}

export function loadBlacklist(file = BLACKLIST_FILE): Blacklist {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as { kelimeler?: unknown; mekanlar?: unknown };
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.trim() !== '') : []);
    return { words: strings(data.kelimeler), venues: strings(data.mekanlar) };
  } catch {
    return { words: [], venues: [] };
  }
}

const fold = (text: string) => text.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '');
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wholeWord = (w: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(fold(w))}(?![\\p{L}\\p{N}])`, 'u');

/** Why an event is nightlife, or null when it may be shown. */
export function blacklistReason(e: RawEvent, extra: Blacklist = { words: [], venues: [] }): string | null {
  const text = fold(`${e.title} ${e.text ?? ''}`);
  const venue = fold(e.venue);
  for (const w of ANYWHERE) if (text.includes(fold(w))) return `kelime "${w}"`;
  for (const w of [...WHOLE_WORD, ...extra.words]) if (wholeWord(w).test(text)) return `kelime "${w}"`;
  for (const v of extra.venues) if (venue.includes(fold(v)) || wholeWord(v).test(text)) return `mekân "${v}"`;
  return null;
}

/** Inside the window: not over yet, starts no later than `until` (multi-day events count while they run). */
export function inWindow(e: RawEvent, from: string, until: string): boolean {
  return (e.endDate ?? e.date) >= from && e.date <= until;
}

/** Same event across sources: folded title without punctuation plus the date. */
export function eventKey(e: Pick<RawEvent, 'title' | 'date'>): string {
  return `${fold(e.title).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}|${e.date}`;
}

/** Source preference when two records are the same event: hand-entered facts are the most reliable. */
const RANK: Record<RawEvent['source'], number> = { elle: 0, 'açık veri': 1, Ticketmaster: 2, web: 3 };

export interface FilterResult {
  events: RawEvent[];
  /** "title: reason", for the Telegram preview and the log. */
  dropped: string[];
}

/**
 * Nightlife out, past and far-off dates out, duplicates merged, and events
 * already published in the last weeks (`published` keys) out.
 */
export function filterEvents(all: RawEvent[], opts: { from: string; until: string; published?: string[]; blacklist?: Blacklist }): FilterResult {
  const dropped: string[] = [];
  const published = new Set(opts.published ?? []);
  const byKey = new Map<string, RawEvent>();
  for (const e of all) {
    const reason = blacklistReason(e, opts.blacklist);
    if (reason) {
      dropped.push(`${e.title}: gece hayatı (${reason})`);
      continue;
    }
    if (!inWindow(e, opts.from, opts.until)) continue; // not news: most of every source is outside the window
    const key = eventKey(e);
    if (published.has(key)) {
      dropped.push(`${e.title}: son haftalarda paylaşıldı`);
      continue;
    }
    const twin = byKey.get(key);
    if (!twin || RANK[e.source] < RANK[twin.source]) byKey.set(key, twin ? { ...twin, ...e, text: e.text ?? twin.text, image: e.image ?? twin.image } : e);
  }
  const events = [...byKey.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''));
  return { events, dropped };
}
