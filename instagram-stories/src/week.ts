import type { Story } from './editor.ts';
import type { Manifest } from './edition.ts';
import type { NewsItem } from './feeds.ts';
import type { Region } from './config.ts';
import { editionKey, SLOTS, type Edition } from './schedule.ts';
import * as storage from './storage.ts';
import { addDays } from './time.ts';

/*
 * The week as we published it: every story of the seven days up to a date,
 * read back from the stored manifests. Feeds the Sunday recap and the poll.
 */

/** Sunday's evening edition looks back at the week instead of the day. */
export function isWeeklyRecap(e: Edition): boolean {
  return e.slot === 'aksam' && new Date(`${e.isoDate}T12:00:00Z`).getUTCDay() === 0;
}

export async function weekStories(isoDate: string): Promise<Story[]> {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return [];
  const keys = Array.from({ length: 7 }, (_, i) => addDays(isoDate, -i)).flatMap((d) => SLOTS.map((slot) => editionKey({ isoDate: d, slot })));
  const manifests = await Promise.all(keys.map((k) => storage.loadJson<Manifest>(k, 'manifest').catch(() => null)));
  const seen = new Set<string>();
  return manifests
    .flatMap((m) => m?.stories ?? [])
    .filter((s) => !seen.has(s.headline) && seen.add(s.headline));
}

const REGION: Record<Story['category'], Region> = { 'BERLİN': 'BERLIN', ALMANYA: 'DE', 'DÜNYA': 'WORLD' };

/**
 * Published stories as editor input. Their texts were already checked
 * against the outlets once; sources and links carry over to the recap.
 */
export function storiesAsItems(stories: Story[]): NewsItem[] {
  return stories.map((s, i) => ({
    id: `h${i + 1}`,
    source: s.sources.join(', '),
    region: REGION[s.category],
    title: s.headline,
    summary: s.summary,
    link: s.links[0] ?? '',
    publishedAt: '',
  }));
}
