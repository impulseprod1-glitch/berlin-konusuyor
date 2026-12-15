import { createHash } from 'node:crypto';
import * as storage from '../storage.ts';
import type { EventPick } from './types.ts';

/*
 * The site's events section (src/features/events.js) reads the Firestore
 * collection "events": {title, summary_tr, date, location, category, image,
 * url}. Published picks are written there; documents this bot wrote for days
 * already over are deleted. Documents an admin entered by hand stay.
 */

export interface SiteEvent {
  title: string;
  summary_tr: string;
  /** YYYY-MM-DD; the site hides past dates and sorts by it. */
  date: string;
  location: string;
  category: string;
  image: string | null;
  url: string;
  /** Marks documents the story bot owns (and may delete). */
  bot: true;
  endDate?: string;
  time?: string;
  price?: string;
}

export function siteEvent(p: EventPick, image: string | undefined, from: string): SiteEvent {
  const e = p.event;
  return {
    title: p.title,
    summary_tr: p.title,
    // A market already running is listed under the week's first day, so the site does not hide it.
    date: e.date < from ? from : e.date,
    location: [e.venue, e.district].filter(Boolean).join(', '),
    category: p.category,
    image: image ?? null,
    url: e.url,
    bot: true,
    ...(e.endDate ? { endDate: e.endDate } : {}),
    ...(e.time ? { time: e.time } : {}),
    ...(p.priceLabel ? { price: p.priceLabel } : {}),
  };
}

/** Same event, same document: a re-run updates instead of duplicating. */
export const siteDocId = (e: EventPick['event']) => `bot-${createHash('sha1').update(`${e.url}|${e.date}`).digest('hex').slice(0, 16)}`;

export async function syncSiteEvents(picks: EventPick[], images: (string | undefined)[], from: string, today: string): Promise<{ written: number; deleted: number }> {
  const db = storage.firestore();
  const col = db.collection('events');
  const batch = db.batch();
  picks.forEach((p, i) => batch.set(col.doc(siteDocId(p.event)), siteEvent(p, images[i], from)));
  const old = await col.where('bot', '==', true).get();
  const stale = old.docs.filter((d) => {
    const data = d.data() as Partial<SiteEvent>;
    return (data.endDate ?? data.date ?? '') < today;
  });
  stale.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return { written: picks.length, deleted: stale.length };
}
