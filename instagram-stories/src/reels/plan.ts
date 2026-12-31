import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from '../config.ts';
import { addDays, localParts, zonedTime } from '../time.ts';
import { readyReel } from './hazir.ts';

/*
 * Which Reel is due when: the event calendar on Mondays, the news of the day
 * on Fridays, from config.reels.from on. Both are made on the day itself and
 * go out by themselves unless the editor stops them. A Reel finished by hand
 * (hazir.ts) has its own day and time and is shown a day ahead.
 */

type AutomaticKind = keyof typeof config.reels.kinds;
export type ReelKind = AutomaticKind | 'hazir';

export interface ReelEdition {
  isoDate: string;
}

export const CURATED_DIR = fileURLToPath(new URL('../../assets/etkinlik/reels/', import.meta.url));
/** The hand-written events of one Monday (icerik.ts). */
export const curatedFile = (isoDate: string, dir = CURATED_DIR) => `${dir}${isoDate}.json`;

export const reelKey = (e: ReelEdition) => `reels-${e.isoDate}`;
/** "R0104" for 4 January: what the Telegram commands carry. */
export const reelCode = (e: ReelEdition) => `R${e.isoDate.slice(5, 7)}${e.isoDate.slice(8, 10)}`;

/** The Reel of this Berlin day, if it has one. */
export function reelKind(isoDate: string): ReelKind | null {
  if (readyReel(isoDate)) return 'hazir';
  if (isoDate < config.reels.from) return null;
  const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay();
  const kind = (Object.keys(config.reels.kinds) as AutomaticKind[]).find((k) => config.reels.kinds[k].weekday === day) ?? null;
  // Without the weekly events search only the Mondays written by hand have a Reel.
  return kind === 'takvim' && !config.events.enabled && !existsSync(curatedFile(isoDate)) ? null : kind;
}

/** German subtitles every other week from the first one on, to compare the two (test until 5 February 2027). */
export const showsGerman = (isoDate: string) =>
  Math.floor((Date.parse(isoDate) - Date.parse(config.reels.from)) / (7 * 86_400_000)) % 2 === 0;

export function reelPublishAt(e: ReelEdition): Date {
  const { hour, minute } = readyReel(e.isoDate) ?? config.reels;
  return zonedTime(e.isoDate, hour, minute);
}

export const prepareLead = (kind: ReelKind) => (kind === 'hazir' ? config.reels.readyLeadMinutes : config.reels.kinds[kind].prepareLeadMinutes);

/** The Reel of today, or of the most recent Reel day, for manual runs. */
export function latestReel(isoDate: string): ReelEdition | null {
  for (let d = 0; d < 7; d++) {
    const day = addDays(isoDate, -d);
    if (reelKind(day)) return { isoDate: day };
  }
  return null;
}

/** What a scheduled run should work on now, if anything. The scheduler names the day: a ready Reel is prepared the day before. */
export function dueReel(step: 'prepare' | 'publish', now: Date, isoDate: string = localParts(now).isoDate): ReelEdition | null {
  const e = { isoDate };
  const kind = reelKind(e.isoDate);
  if (!kind) return null;
  const m = (now.getTime() - reelPublishAt(e).getTime()) / 60_000;
  const last = Math.max(...config.reels.attemptMinutes);
  // GitHub needs a moment to start a run; the last attempt still counts when it starts late.
  const due = step === 'publish' ? m >= -2 && m <= last + 60 : m >= -prepareLead(kind) - 15 && m <= last;
  return due ? e : null;
}
