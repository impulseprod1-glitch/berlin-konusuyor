import { config } from '../config.ts';
import { addDays, localParts, zonedTime } from '../time.ts';

/*
 * When the weekly calendar Reel is due: Mondays from config.reels.from on.
 * Like the feed posts it goes out only with the editor's yes.
 */

export interface ReelEdition {
  isoDate: string;
}

export const reelKey = (e: ReelEdition) => `reels-${e.isoDate}`;
/** "R0104" for 4 January: what the Telegram commands carry. */
export const reelCode = (e: ReelEdition) => `R${e.isoDate.slice(5, 7)}${e.isoDate.slice(8, 10)}`;

export function isReelDay(isoDate: string): boolean {
  return isoDate >= config.reels.from && new Date(`${isoDate}T12:00:00Z`).getUTCDay() === config.reels.weekday;
}

export const reelPublishAt = (e: ReelEdition) => zonedTime(e.isoDate, config.reels.hour, config.reels.minute);

/** The Reel of today, or of the most recent Reel day, for manual runs. */
export function latestReel(isoDate: string): ReelEdition {
  for (let d = 0; d < 7; d++) {
    const day = addDays(isoDate, -d);
    if (isReelDay(day)) return { isoDate: day };
  }
  return { isoDate };
}

/** What a scheduled run should work on now, if anything. */
export function dueReel(step: 'prepare' | 'publish', now: Date): ReelEdition | null {
  const e = { isoDate: localParts(now).isoDate };
  if (!isReelDay(e.isoDate)) return null;
  const m = (now.getTime() - reelPublishAt(e).getTime()) / 60_000;
  const last = Math.max(...config.reels.attemptMinutes);
  // GitHub needs a moment to start a run; the last attempt still counts when it starts late.
  const due = step === 'publish' ? m >= -2 && m <= last + 60 : m >= -config.reels.prepareLeadMinutes - 15 && m <= last;
  return due ? e : null;
}
