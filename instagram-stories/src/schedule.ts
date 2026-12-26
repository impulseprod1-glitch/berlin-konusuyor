import { config } from './config.ts';
import { addDays, localParts, zonedTime } from './time.ts';

/*
 * The editions of a Berlin day: "sabah", "ogle" (paused, see config) and "aksam". This file answers which
 * edition a cron run is for, when it goes live and where its files live.
 * The cron fires for both UTC offsets and sometimes runs late; the windows
 * below pick the right edition from the Berlin clock alone.
 */

export type Slot = keyof typeof config.editions;
/** Every edition, paused ones included: their published stories still count as history. */
export const SLOTS = Object.keys(config.editions) as Slot[];
/** The editions that run on schedule. */
export const ACTIVE_SLOTS = SLOTS.filter((slot) => !('paused' in config.editions[slot]));

export interface Edition {
  isoDate: string;
  slot: Slot;
}

/** Editions published as animated video instead of photo slides. */
export function isAnimated(slot: Slot): boolean {
  return 'format' in config.editions[slot] && config.editions[slot].format === 'animasyon';
}

export function isSlot(value: string): value is Slot {
  return (SLOTS as string[]).includes(value);
}

/**
 * Storage folder of an edition. The morning keeps the bare date, so editions
 * prepared before the evening slot existed still resolve.
 */
export function editionKey(e: Edition): string {
  return e.slot === 'sabah' ? e.isoDate : `${e.isoDate}-${e.slot}`;
}

export function isWeekend(isoDate: string): boolean {
  const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

export function publishAt(e: Edition): Date {
  const s = config.editions[e.slot];
  const t = isWeekend(e.isoDate) ? s.weekend : s.weekday;
  return zonedTime(e.isoDate, t.hour, t.minute);
}

/** "07:30" in Berlin time. */
export function timeLabel(e: Edition): string {
  const p = localParts(publishAt(e));
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

const todays = (now: Date): Edition[] => ACTIVE_SLOTS.map((slot) => ({ isoDate: localParts(now).isoDate, slot }));
const minutesFrom = (e: Edition, now: Date) => (now.getTime() - publishAt(e).getTime()) / 60_000;

/** The edition a scheduled prepare run should produce now, if any. */
export function duePrepare(now: Date, leadMinutes: number = config.prepareLeadMinutes): Edition | null {
  return todays(now).find((e) => minutesFrom(e, now) < 0 && minutesFrom(e, now) >= -leadMinutes) ?? null;
}

/**
 * The edition a scheduled publish run should post now, if any. Starts 40
 * minutes early (the job waits for the publish time) and stays open for
 * late or retried runs.
 */
export function duePublish(now: Date): Edition | null {
  const open = todays(now).filter((e) => minutesFrom(e, now) >= -40 && minutesFrom(e, now) <= config.maxPublishDelayHours * 60);
  // If windows overlap, the newer edition wins.
  return open[open.length - 1] ?? null;
}

/** Today's edition closest to now – the default for manual runs. */
export function nearestEdition(now: Date): Edition {
  return todays(now).reduce((a, b) => (Math.abs(minutesFrom(a, now)) <= Math.abs(minutesFrom(b, now)) ? a : b));
}

/** The edition before this one: lunch follows the morning, the morning last night's evening. */
export function previousEdition(e: Edition): Edition {
  const i = SLOTS.indexOf(e.slot);
  return i > 0 ? { isoDate: e.isoDate, slot: SLOTS[i - 1]! } : { isoDate: addDays(e.isoDate, -1), slot: SLOTS[SLOTS.length - 1]! };
}
