/**
 * Everything an editor may want to tune lives here. Secrets never do – they
 * come from the environment (see .env.example and env.ts).
 */

/** Where a feed's items usually belong; the editor model makes the final call. */
export type Region = 'BERLIN' | 'DE' | 'WORLD' | 'MIXED';

export interface FeedSource {
  name: string;
  url: string;
  region: Region;
}

/** Two editions a day. The slot id is part of every storage path. */
export type SlotId = 'sabah' | 'aksam';

export interface Slot {
  id: SlotId;
  /** Shown on the cover masthead. */
  label: string;
  /** Cover headline, two lines: "Sabah / gündemi". */
  title: [string, string];
  /** Local Berlin time the stories go live. */
  publishAt: { hour: number; minute: number };
  /**
   * A scheduled prepare run only proceeds inside this local hour. The cron
   * fires twice (summer and winter UTC offset); this check discards the wrong
   * one without having to edit the workflow at every DST switch.
   */
  prepareHour: number;
  /** News older than this is not considered for the edition. */
  maxItemAgeHours: number;
  /** Tells the editor model what this edition is for. */
  brief: string;
}

export const SLOTS: Record<SlotId, Slot> = {
  sabah: {
    id: 'sabah',
    label: 'SABAH BÜLTENİ',
    title: ['Sabah', 'gündemi'],
    publishAt: { hour: 8, minute: 0 },
    prepareHour: 7,
    maxItemAgeHours: 14,
    brief:
      'Sabah bülteni (08:00). Gece ve sabah saatlerinde olanlar, bugün yürürlüğe giren düzenlemeler, günün beklenen gelişmeleri (oylamalar, grevler, görüşmeler, hava uyarıları).',
  },
  aksam: {
    id: 'aksam',
    label: 'AKŞAM BÜLTENİ',
    title: ['Akşam', 'özeti'],
    publishAt: { hour: 19, minute: 0 },
    prepareHour: 18,
    maxItemAgeHours: 12,
    brief:
      'Akşam bülteni (19:00). Gün içinde kesinleşen kararlar ve açıklamalar, günün en önemli siyasi gelişmesi, yarını etkileyecek haberler. Sabah bülteninde verilmiş bir konu ancak gün içinde önemli bir gelişme olduysa tekrar girer.',
  },
};

export const config = {
  timeZone: 'Europe/Berlin',
  /** If the preview reached Telegram late, the veto window is at least this long. */
  minVetoMinutes: 10,
  /** A publish run started later than this after publishAt gives up for the day. */
  maxPublishDelayHours: 4,

  /** News slides per day, plus one cover. */
  storyCount: 5,
  /** Fewer usable stories than this and the edition is not produced at all. */
  minStoryCount: 3,
  maxItemsPerFeed: 25,

  brand: {
    name: 'Berlin Konuşuyor',
    wordmark: 'BERLİN KONUŞUYOR',
    handle: process.env.BRAND_HANDLE || '@berlin.konusuyor',
  },

  /**
   * Background images made in advance with Google Flow, one folder per
   * category: assets/backgrounds/<category-slug>/*.jpg. An empty folder
   * falls back to the purely typographic slide. See assets/FLOW_PROMPTS.md.
   */
  backgroundsDir: 'assets/backgrounds',

  model: 'claude-opus-5-5',
  /**
   * Selecting five stories from ~100 headlines and writing them in Turkish is
   * a routine editorial task; medium keeps the daily cost at a few cents.
   */
  effort: 'medium',

  /**
   * Feeds are only used to find out *what* happened. The model writes every
   * line itself, in Turkish, and the slides name the outlets as sources.
   * Check each outlet's feed terms before monetising the account – rbb24, for
   * example, licenses its feed for non-commercial use only.
   */
  feeds: [
    { name: 'tagesschau', url: 'https://www.tagesschau.de/inland/index~rss2.xml', region: 'DE' },
    { name: 'tagesschau', url: 'https://www.tagesschau.de/ausland/index~rss2.xml', region: 'WORLD' },
    { name: 'rbb24', url: 'https://www.rbb24.de/aktuell/index.xml/feed=rss.xml', region: 'BERLIN' },
    { name: 'tagesschau', url: 'https://www.tagesschau.de/wirtschaft/index~rss2.xml', region: 'DE' },
    { name: 'Deutschlandfunk', url: 'https://www.deutschlandfunk.de/nachrichten-100.rss', region: 'MIXED' },
    { name: 'Berlin.de', url: 'https://www.berlin.de/presse/pressemitteilungen/index/feed', region: 'BERLIN' },
    { name: 'DW Türkçe', url: 'https://rss.dw.com/rdf/rss-tur-all', region: 'MIXED' },
    { name: 'BBC Türkçe', url: 'https://feeds.bbci.co.uk/turkce/rss.xml', region: 'MIXED' },
    { name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', region: 'WORLD' },
  ] satisfies FeedSource[],

  /** Story images are deleted from Firebase Storage after this many days. */
  retentionDays: 14,
} as const;
