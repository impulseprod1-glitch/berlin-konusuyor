/*
 * The weekly events series: every source returns RawEvents; the filter drops
 * nightlife, the past and repeats; Claude picks five and writes them up as
 * EventPicks. Facts (date, time, venue, price, link) always come from the
 * source record, never from the model.
 */

export type EventSourceName = 'açık veri' | 'elle' | 'web';

export interface RawEvent {
  /** Stable within one run ("tm3", "od12"); what the model cites. */
  id: string;
  title: string;
  /** YYYY-MM-DD, Berlin calendar day of the (first) date. */
  date: string;
  /** Last day of a multi-day event (markets, festivals). */
  endDate?: string;
  /** HH:MM local time, only when the source gives one. */
  time?: string;
  venue: string;
  district?: string;
  url: string;
  /** Lowest ticket price in euros; 0 = free. Unknown when absent. */
  price?: number;
  source: EventSourceName;
  /** Short description from the source: what the model reads and the badges are checked against. */
  text?: string;
  /** Licence note shown on the slide, e.g. open data under CC BY. */
  credit?: string;
}

export const EVENT_CATEGORIES = ['MÜZİK', 'SAHNE', 'FİLM', 'TOPLULUK', 'ÇOCUK', 'PAZAR/FESTİVAL'] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const BADGES = ['Ücretsiz', 'Çocuklarla', 'Türkçe'] as const;
export type Badge = (typeof BADGES)[number];

export interface EventPick {
  /** Turkish title written by the model. */
  title: string;
  /** One sentence: why go. */
  why: string;
  category: EventCategory;
  badges: Badge[];
  /** "Ücretsiz", "€25'ten" or none – computed from the source price. */
  priceLabel?: string;
  /** The source record the pick is based on; its facts are the slide's facts. */
  event: RawEvent;
  /** Background photo from assets/arkaplan/; none = the typographic slide. */
  image?: string;
  /** How the photo was chosen, for the preview: venue tag, the model's reason, or why there is none. */
  imageNote?: string;
}
