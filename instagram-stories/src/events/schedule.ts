import { config } from '../config.ts';
import { localParts, zonedTime } from '../time.ts';

/*
 * Two events slots a week: the series on Thursday evening and the one-slide
 * reminder on Monday evening. Like the news editions, a run decides from the
 * Berlin clock alone whether it is due.
 */

export type EventsKind = 'seri' | 'pazartesi';
export const EVENTS_KINDS: EventsKind[] = ['seri', 'pazartesi'];

export interface EventsEdition {
  isoDate: string;
  kind: EventsKind;
}

/** Storage folder, next to the news editions under stories/. */
export function eventsKey(e: EventsEdition): string {
  return e.kind === 'seri' ? `etkinlik-${e.isoDate}` : `etkinlik-${e.isoDate}-pazartesi`;
}

const weekday = (isoDate: string) => new Date(`${isoDate}T12:00:00Z`).getUTCDay();

/** The events slot on this Berlin day, if any. */
export function kindOn(isoDate: string): EventsKind | null {
  return EVENTS_KINDS.find((k) => config.events[k].weekday === weekday(isoDate)) ?? null;
}

export function eventsPublishAt(e: EventsEdition): Date {
  const t = config.events[e.kind];
  return zonedTime(e.isoDate, t.hour, t.minute);
}

export function eventsTimeLabel(e: EventsEdition): string {
  const p = localParts(eventsPublishAt(e));
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** Scheduled runs only; a run by hand does not ask. */
function today(now: Date): EventsEdition | null {
  if (!config.events.enabled) return null;
  const isoDate = localParts(now).isoDate;
  const kind = kindOn(isoDate);
  return kind ? { isoDate, kind } : null;
}

const minutesFrom = (e: EventsEdition, now: Date) => (now.getTime() - eventsPublishAt(e).getTime()) / 60_000;

/** The slot a scheduled prepare run should produce now, if any. */
export function dueEventsPrepare(now: Date): EventsEdition | null {
  const e = today(now);
  if (!e) return null;
  const m = minutesFrom(e, now);
  return m < 0 && m >= -config.events[e.kind].prepareLeadMinutes - 15 ? e : null;
}

/** The slot a scheduled publish run should post now (opens 40 minutes early; the job waits). */
export function dueEventsPublish(now: Date): EventsEdition | null {
  const e = today(now);
  if (!e) return null;
  const m = minutesFrom(e, now);
  return m >= -40 && m <= config.maxPublishDelayHours * 60 ? e : null;
}

/** Today's slot for manual runs, or the most recent one before today. */
export function latestEventsEdition(isoDate: string): EventsEdition {
  for (let d = 0; d < 7; d++) {
    const day = new Date(Date.parse(`${isoDate}T12:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);
    const kind = kindOn(day);
    if (kind) return { isoDate: day, kind };
  }
  return { isoDate, kind: 'seri' };
}
