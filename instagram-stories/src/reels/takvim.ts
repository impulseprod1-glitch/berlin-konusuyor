import { addDays } from '../time.ts';
import type { ReelEvent } from './icerik.ts';

/* The calendar behind the Reel, without any drawing: which days are shown, which are taken, and what the headline may claim. */

const noon = (iso: string) => new Date(`${iso}T12:00:00Z`);
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('tr-TR', { ...o, timeZone: 'UTC' }).format(noon(iso));
/** 0 = Monday. */
const column = (iso: string) => (noon(iso).getUTCDay() + 6) % 7;
const day = (iso: string) => Number(iso.slice(8, 10));

export interface Cell {
  isoDate: string;
  label: string;
  row: number;
  column: number;
  /** Indexes of the events on this day. */
  events: number[];
}

export interface Calendar {
  cells: Cell[];
  rows: number;
  /** Rows that stay in the closing scene. */
  keep: { first: number; last: number };
  /** The cell each event's card grows out of. */
  origins: number[];
  takenDays: number;
  headline: [string, string];
  closing: [string, string];
}

/** Every event starts by this week's Sunday. */
export const isThisWeek = (events: ReelEvent[], isoDate: string) => events.every((e) => e.from <= addDays(isoDate, 6 - column(isoDate)));

const COUNT = ['', 'Bir', 'İki', 'Üç'];

/** The month of the edition, or five weeks from the edition's Monday when an event reaches into the next month. */
export function buildCalendar(events: ReelEvent[], isoDate: string): Calendar {
  const month = isoDate.slice(0, 7);
  const wholeMonth = events.every((e) => e.from.slice(0, 7) === month && e.until.slice(0, 7) === month);
  const start = wholeMonth ? `${month}-01` : addDays(isoDate, -column(isoDate));
  const end = wholeMonth ? addDays(`${addDays(`${month}-28`, 4).slice(0, 7)}-01`, -1) : addDays(start, 34);
  const cells: Cell[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const n = cells.length + column(start);
    cells.push({
      isoDate: d,
      label: !wholeMonth && day(d) === 1 ? `1 ${fmt(d, { month: 'short' }).replace(/\.$/, '')}` : String(day(d)),
      row: Math.floor(n / 7),
      column: n % 7,
      events: events.flatMap((e, i) => (d >= e.from && d <= e.until ? [i] : [])),
    });
  }
  const outside = events.find((e) => e.from < start || e.until > end);
  if (outside) throw new Error(`${outside.title} (${outside.from} – ${outside.until}) takvimin dışında kalıyor`);
  const taken = cells.filter((c) => c.events.length > 0);
  // A day of its own if there is one, so two cards do not grow out of the same cell.
  const origins = events.map((_, i) => {
    const alone = cells.findIndex((c) => c.events.length === 1 && c.events[0] === i);
    return alone >= 0 ? alone : cells.findIndex((c) => c.events.includes(i));
  });
  const n = events.length;
  const monthName = fmt(isoDate, { month: 'long' });
  const headline: [string, string] =
    wholeMonth && taken.length >= 8 ? [`${monthName} ayının`, `${taken.length} günü dolu.`] : isThisWeek(events, isoDate) ? ['Bu haftanın', `${n} etkinliği.`] : ['Berlin’de', `sıradaki ${n} etkinlik.`];
  return {
    cells,
    rows: cells.at(-1)!.row + 1,
    keep: { first: taken[0]!.row, last: taken.at(-1)!.row },
    origins,
    takenDays: taken.length,
    headline,
    closing: [`${COUNT[n] ?? n} etkinlik,`, `${taken.length} gün.`],
  };
}

/** "15–24" and "Ocak"; "29–2" and "Oca–Şub" across months. */
export function dateLabel(e: Pick<ReelEvent, 'from' | 'until'>): { days: string; month: string } {
  const single = e.from === e.until;
  const sameMonth = e.from.slice(0, 7) === e.until.slice(0, 7);
  const short = (iso: string) => fmt(iso, { month: 'short' }).replace(/\.$/, '');
  return { days: single ? String(day(e.from)) : `${day(e.from)}–${day(e.until)}`, month: sameMonth ? fmt(e.from, { month: 'long' }) : `${short(e.from)}–${short(e.until)}` };
}
