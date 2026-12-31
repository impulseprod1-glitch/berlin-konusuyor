import type { Category } from './editor.ts';
import type { VideoLook } from './gorunum.ts';
import type { Look } from './narration.ts';
import type { PaletteName } from './render/renk.ts';
import type { Delivery } from './tts/delivery.ts';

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

export const config = {
  timeZone: 'Europe/Berlin',

  /**
   * Two editions a day: the commute before work and the evening after work.
   * Weekends start later. The animated lunch edition (see `format`) is paused
   * to save API cost; it can still be started by hand. Each edition
   * is published without approval; the Telegram preview can still stop it.
   * Once the account has 100+ followers, Instagram reports when followers
   * are online – check these times against that data.
   */
  editions: {
    sabah: {
      label: 'Sabah Bülteni',
      title: 'Günün özeti',
      weekday: { hour: 7, minute: 30 },
      weekend: { hour: 9, minute: 30 },
      /** Covers the evening before and the night. */
      maxItemAgeHours: 20,
      brief:
        'Sabah bülteni: gece ve sabah saatlerindeki gelişmeleri ve günün gündemini ver. Yalnız 3 haber var; ilk sıraya okurun günündeki en çarpıcı olanı koy, bülten onun hook cümlesiyle açılıyor. Bu bültende narration haber başına 22–32 kelime olsun: fazladan yer, haberin okur için ne anlama geldiğine ayrılsın.',
      /** Fewer stories than `storyCount`: each stays on screen longer, and none is dropped for time. */
      storyCount: 3,
    },
    ogle: {
      label: 'Öğle arası Berlin',
      title: 'Öğle arası Berlin',
      weekday: { hour: 12, minute: 30 },
      weekend: { hour: 12, minute: 30 },
      /** Not run on schedule. Remove this line to bring the lunch edition back. */
      paused: true,
      maxItemAgeHours: 18,
      brief: 'Öğle arası: yalnızca Berlin haberleri, semt semt kısa notlar.',
      /**
       * Animated video stories: three short Berlin items as speech bubbles.
       * On a day with a guide in assets/amt-rehberi/ the Amt Rehberi runs instead.
       */
      format: 'animasyon',
    },
    aksam: {
      label: 'Akşam Bülteni',
      title: 'Akşam özeti',
      weekday: { hour: 19, minute: 30 },
      weekend: { hour: 19, minute: 30 },
      /** The day since the morning edition. */
      maxItemAgeHours: 12,
      brief:
        'Akşam bülteni: sabah bülteninden bu yana olan yeni gelişmeleri öne çıkar. Sabah verilen bir haberi ancak önemli bir yeni gelişme varsa tekrar et.',
    },
  },
  /**
   * A scheduled prepare run only proceeds this many minutes or less before an
   * edition's publish time. The cron fires for both UTC offsets; this window
   * discards the wrong one without editing the workflow at every DST switch.
   */
  prepareLeadMinutes: 75,
  /** If the preview reached Telegram late, the veto window is at least this long. */
  minVetoMinutes: 10,
  /** A publish run started later than this after the publish time gives up on that edition. */
  maxPublishDelayHours: 3,

  /**
   * News slides per edition, plus one cover. Kept short on purpose: Instagram
   * story views drop off after about five frames a day, and sabah +
   * akşam already make two sets.
   */
  storyCount: 4,
  /** Fewer usable stories than this and the edition is not produced at all. */
  minStoryCount: 2,
  /** Default news window when no edition is given (tests, previews). */
  maxItemAgeHours: 20,
  maxItemsPerFeed: 25,
  /** News this young is marked "yeni" for the writer, so that a late development is not overlooked. */
  freshHours: 3,

  brand: {
    name: 'Berlin Konuşuyor',
    wordmark: 'BERLİN KONUŞUYOR',
    handle: process.env.BRAND_HANDLE || '@berlin.konusuyor',
  },

  /** Half the token price of the Opus models. */
  model: 'claude-sonnet-5-5',

  /**
   * Bulletins written by a Claude Code scheduled task on the subscription
   * (src/abonelik.ts, ABONELIK.md). Without its text the API writes as before.
   * Minutes count back from the publish time.
   */
  abonelik: {
    enabled: true,
    slots: ['sabah', 'aksam'],
    inputBranch: 'bulten-girdi',
    /**
     * The news list is made this early: late enough for the last news before
     * the bulletin, early enough for the task, which starts about 10 minutes
     * later and needs 2–3. Moving it means moving the scheduled tasks as well.
     */
    listLeadMinutes: 72,
    /** Prepare looks for the text until then, and then asks the API. */
    waitUntilMinutes: 38,
    /** The task waits this long for a list and ignores one older than that. */
    inputWaitMinutes: 8,
    maxInputAgeMinutes: 75,
  },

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
    // The front page: breaking news appears here first.
    { name: 'tagesschau', url: 'https://www.tagesschau.de/index~rss2.xml', region: 'MIXED' },
    { name: 'tagesschau', url: 'https://www.tagesschau.de/inland/index~rss2.xml', region: 'DE' },
    { name: 'tagesschau', url: 'https://www.tagesschau.de/ausland/index~rss2.xml', region: 'WORLD' },
    { name: 'rbb24', url: 'https://www.rbb24.de/aktuell/index.xml/feed=rss.xml', region: 'BERLIN' },
    { name: 'DW Türkçe', url: 'https://rss.dw.com/rdf/rss-tur-all', region: 'MIXED' },
    { name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', region: 'WORLD' },
    { name: 'TRT Deutsch', url: 'https://www.trtdeutsch.com/feed/rss.xml', region: 'MIXED' },
    // Pro-government line: the model should confirm its claims with a second outlet.
    { name: 'Sabah Avrupa', url: 'https://www.sabah.com.tr/rss/avrupa.xml', region: 'MIXED' },
    // Discoveries and curiosities, for the one light story a bulletin may carry.
    { name: 'tagesschau', url: 'https://www.tagesschau.de/wissen/index~rss2.xml', region: 'WORLD' },
    { name: 'BBC News', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml', region: 'WORLD' },
    { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', region: 'WORLD' },
  ] satisfies FeedSource[],

  /**
   * Background music (optional): put a track in assets/muzik/ – `sabah.mp3` /
   * `aksam.mp3` for one per edition, or any single file for both. Each slide
   * is then published as a short video with the music running on.
   */
  music: {
    coverSeconds: 5,
    slideSeconds: 7,
    fadeSeconds: 0.3,
    /** 1 = the track as mastered; story music sits better a little lower. */
    volume: 0.8,
  },

  /** Animated editions (Öğle arası Berlin, Amt Rehberi). */
  animation: {
    /** 60 keeps the motion smooth; 30 halves the render time. */
    fps: 60,
    /** Öğle arası Berlin needs at least this many Berlin items, at most three. */
    minItems: 2,
  },

  /**
   * "60 saniyede gündem": the morning and evening editions as one narrated
   * video (ElevenLabs or Gemini TTS over the slides, music ducked under the
   * voice). Needs the provider's key; without it, or if anything fails, the
   * card stories go out.
   */
  /**
   * Weather slide after the cover (DWD data via Bright Sky, no key): today in
   * the morning, tomorrow in the evening. `alerts`: separate warning stories
   * for DWD level 3+ (severe, extreme), checked every two hours.
   */
  weather: {
    lat: 52.52,
    lon: 13.405,
    slots: { sabah: 'bugün', aksam: 'yarın' } as Record<string, 'bugün' | 'yarın'>,
    alerts: { minLevel: 3, vetoMinutes: 15 },
  },

  narration: {
    slots: ['sabah', 'aksam'] as readonly string[],
    /** Who reads the edition. Needs that provider's key (ELEVENLABS_API_KEY or GEMINI_API_KEY). */
    provider: 'elevenlabs' as 'elevenlabs' | 'gemini',
    /**
     * Ömer's professional clone, fine-tuned on about 16 minutes of recordings.
     * Adding samples in ElevenLabs resets its training and the voice fails until
     * it is retrained; his instant clone (unzv5KzHIscG8H1XEqfm) is the fallback.
     * Samples: `tsx src/cli.ts voices`.
     */
    elevenlabs: {
      voice: 'kur12deh5PREZdEk716F',
      label: 'Ömer',
      model: 'eleven_v4',
      /** How he reads (src/tts/delivery.ts). Compare: `tsx src/cli.ts tts-compare --takes`. */
      delivery: {
        // No tag and no settings: the voice as it is, only quicker and crisper (chosen by ear, 22 Dec 2026).
        maxPause: 0.24,
        /** His own rate is about 15.5. */
        pace: 18.2,
        maxTempo: 1.2,
        tone: 'highpass=f=75,equalizer=f=230:t=q:w=1:g=-2.5,equalizer=f=3300:t=q:w=1.1:g=3,acompressor=threshold=0.1:ratio=2.5:attack=8:release=120',
      } as Delivery,
    },
    gemini: {
      model: 'gemini-3.8-flash-tts',
      voice: 'Charon',
      style: 'Sevilen bir Türk radyo sunucusu: sıcak, samimi, güven veren, net diksiyon; dinleyiciyle sohbet eder gibi canlı ama abartısız bir tempo, haberin tonuna göre gülümseyen ya da ölçülü bir ses.',
    },
    /** Instagram cuts story videos at 60 s. */
    maxSeconds: 58,
    /** Silence after each slide's voice before the cut: the anchor's breath between stories. */
    tailSeconds: 0.55,
    /** Silence between two clips on the same slide. */
    clipGapSeconds: 0.3,
    /** Cross-fade between slides. */
    crossfadeSeconds: 0.5,
    fps: 30,
    /** Music level under the voice (before ducking). A calmer `anlatim.mp3` in assets/muzik/ wins. */
    musicVolume: 0.22,
  },

  /**
   * Voices for the morning edition (src/tts/). `primary` reads; when it fails
   * or has no key, the other one does. Compare both with `tsx src/cli.ts tts-compare`.
   */
  tts: {
    primary: 'elevenlabs' as 'elevenlabs' | 'gemini',
    /** Speaking rate assumed when a voice gives no word timings (subtitles, fake voice). */
    wordsPerSecond: 2.35,
  },

  /**
   * Sesli sabah bülteni: one script read in one take (greeting with the
   * weather, four stories, closing), the slides change with the story being
   * read and the sentence runs as a subtitle. Evening keeps `narration`.
   */
  sabah: {
    /** Whole script; four stories of 18–28 words plus greeting and closing. */
    maxWords: 138,
    /** One story's narration: 2–3 short sentences. */
    storyWords: { min: 10, max: 48 },
    /** Editions that open on the lead story's one-line `hook`, before the greeting. */
    hookLooks: ['sabah'] as Look[],
    /** Length of that line; outside it the edition opens with the greeting. */
    hookWords: { min: 3, max: 9 },
    /** On-screen headline in the video (`title`): longer ones show the card headline. */
    titleWords: 8,
    /** Short, plain cross-fade between scenes. */
    crossfadeSeconds: 0.4,
    /** Typeface pair of the video (src/render/sesli.ts → FONTS). */
    font: 'inter-tight',
    /** Instagram cuts story videos at 60 s; this leaves a safety margin. */
    maxSeconds: 58,
    /** The read may be sped up by at most this much to fit, before a story is dropped. */
    maxSpeedUp: 1.06,
    /** Silence before the voice starts and after it ends. */
    leadSeconds: 0.4,
    tailSeconds: 1.0,
    /** Words per subtitle line. */
    captionWords: 7,
    /** Voice ring above the scenes (src/render/halka.ts); false → the video without it. */
    ring: true,
    /**
     * One look per edition, kept from start to end (src/gorunum.ts). Morning
     * and evening share the big words that light up as they are read, once
     * green and once night blue with pearl (`colors`). Sunday's recap: speech bubbles. A look
     * that fails to render falls back to 'durak', then to 'foto'.
     */
    looks: { sabah: 'kelime', aksam: 'kelime', hafta: 'balon' } as Record<Look, VideoLook>,
    /** Colours of the video, by edition (src/render/renk.ts → PALETTES). */
    colors: { sabah: 'yosun', aksam: 'gece', hafta: 'lavanta' } as Record<Look, PaletteName>,
    /**
     * Last sentences, by edition. `gunler` (0 = Sunday … 6 = Saturday) and
     * `tarihler` (MM-DD) win over `her`, which takes turns day by day.
     */
    closings: {
      sabah: {
        her: [
          'Şimdilik bu kadar. Güzel bir gün geçirin, akşam yine buradayız.',
          'Sabahın gündemi böyle. Gününüz güzel geçsin, akşam görüşmek üzere.',
          'Bu sabahlık bizden bu kadar. Hepinize iyi günler, akşam görüşürüz.',
        ],
        gunler: {
          0: 'Şimdilik bu kadar. Güzel bir pazar geçirin, akşam haftanın özetinde görüşürüz.',
          1: 'Şimdilik bu kadar. Hepinize güzel bir hafta, akşam görüşürüz.',
          6: 'Şimdilik bu kadar. İyi hafta sonları, akşam görüşürüz.',
        },
        tarihler: {},
      },
      aksam: {
        her: [
          'Bugünlük bu kadar. İyi akşamlar, yarın sabah görüşmek üzere.',
          'Günün özeti böyle. Güzel bir akşam geçirin, yarın sabah yine buradayız.',
          'Bugün öne çıkanlar bunlardı. İyi akşamlar, sabah görüşürüz.',
        ],
        gunler: { 5: 'Bugünlük bu kadar. İyi hafta sonları, yarın sabah görüşürüz.' },
        tarihler: { '12-31': 'Yılın son bülteni buydu. Mutlu yıllar, yeni yılda görüşmek üzere.' },
      },
      hafta: { her: ['Haftanın özeti böyle. İyi akşamlar, yarın sabah yeni haftada görüşürüz.'], gunler: {}, tarihler: {} },
    } as Record<'sabah' | 'aksam' | 'hafta', { her: string[]; gunler: Record<number, string>; tarihler: Record<string, string> }>,
    /**
     * Calm views behind a story without a photo of its own (every look but 'maket'):
     * places, not a picture of the news. By day and after dark.
     */
    backdrops: {
      BERLİN: {
        sabah: ['berlin-genel/karl-marx-allee-sabah.jpg', 'berlin-genel/sisli-cadde-safak.jpg', 'berlin-genel/friedrichstraße-and-unter-den-li.jpg', 'berlin-genel/moabit-kiez-along-spree-river.jpg', 'berlin-genel/mediaspree-riverside-district-in.jpg', 'berlin-genel/modern-glass-architecture-near-b.jpg'],
        aksam: ['berlin-genel/pedestrian-bridge-over-berlin-av.jpg', 'berlin-genel/kurfürstendamm-rainy-night-neon.jpg', 'berlin-genel/sony-center-illuminated-tent-roof.jpg', 'hava-cevre/vintage-streetlamp-with-winter-m.jpg', 'berlin-genel/zafer-aniti-safak.jpg'],
      },
      ALMANYA: {
        sabah: ['siyaset-almanya/german-bundestag-building-exteri.jpg', 'dunya/european-house-at-pariser-platz.jpg', 'siyaset-almanya/basbakanlik-cephe.jpg'],
        aksam: ['dunya/television-news-van-parked.jpg', 'siyaset-almanya/bundestag-genel-kurul-bos.jpg', 'siyaset-almanya/german-bundestag-building-exteri.jpg'],
      },
      DÜNYA: {
        sabah: ['dunya/international-flags-waving-in-be.jpg', 'dunya/press-gathered-outside-foreign-o.jpg', 'dunya/european-house-at-pariser-platz.jpg'],
        aksam: ['dunya/digital-news-ticker-on-building.jpg', 'dunya/kuresel-zirve-salonu.jpg', 'dunya/international-flags-waving-in-be.jpg'],
      },
    } as Record<Category, Record<'sabah' | 'aksam', string[]>>,
    /** Opening photo of the evening video (Berlin after dark), one per day in turn; the morning takes the pool's "sabah" photos. */
    eveningCovers: [
      'berlin-genel/kurfürstendamm-rainy-night-neon.jpg',
      'ekonomi-fiyatlar/spatkauf-sokagi-aksam.jpg',
      'berlin-genel/sony-center-illuminated-tent-roof.jpg',
      'ekonomi-fiyatlar/firin-kis-aksami.jpg',
    ],
  },

  /** Story images are deleted from Firebase Storage after this many days. */
  retentionDays: 14,

  /**
   * Weekly events series "Bu hafta Berlin'de" (src/events/). Thursday evening:
   * cover, five events and a closing slide; Monday evening: one slide with the
   * rest of the week. Nightlife never makes it in (see assets/etkinlik/kara-liste.json).
   */
  /**
   * Finished feed posts (karuseller/): shown on Telegram this long before
   * their time, then posted only if approved. Minutes after the publish time
   * at which the approval is looked for; uneven, so these runs do not read
   * Telegram at the same moment as an edition.
   */
  carousel: { previewLeadMinutes: 24 * 60, attemptMinutes: [0, 40, 100, 190] },

  /**
   * Reels (src/reels/), made on the day they are published: Mondays the event
   * calendar, Fridays one story of the day. Shown on Telegram first and posted
   * at 18:30 unless stopped there. `from` is the first day.
   */
  reels: {
    from: '2027-01-04',
    hour: 18,
    minute: 30,
    kinds: {
      takvim: { weekday: 1, prepareLeadMinutes: 390 },
      /** Late enough for the day's news, early enough to be seen before it goes out. */
      haber: { weekday: 5, prepareLeadMinutes: 150 },
    },
    /** Reels finished by hand (reels-hazir/) are shown a day ahead. */
    readyLeadMinutes: 1440,
    /** A Reel goes out only after the preview has been on Telegram for this long. */
    vetoMinutes: 20,
    newsMaxAgeHours: 24,
    /** Different outlets that must carry the story. */
    minOutlets: 2,
    newsScenes: { min: 4, max: 5 },
    maxSearches: 6,
    maxFetches: 8,
    /** How often a draft that failed its checks goes back to Claude. */
    maxCorrections: 2,
    maxSeconds: 58,
    newsHashtags: ['#berlinhaberleri', '#almanyahaberleri', '#berlintürk'],
    attemptMinutes: [0, 40, 100, 190],
    count: 3,
    minEvents: 2,
    /** How far ahead missing events are searched for. */
    windowDays: 21,
    /** Longer events would colour the whole calendar; windowDays + maxDays must fit its five weeks. */
    maxDays: 14,
    /** Tracks of assets/karusel-muzik/ taking turns; bars of 2.4 s fit the 24 s video. */
    tracks: [
      { parca: 'vibrafon', ilkVurus: 0.28 },
      { parca: 'islik-piyano', ilkVurus: 9.88 },
    ],
  },

  events: {
    /**
     * Off since 31 December 2026: the weekly web search was the largest item
     * on the API bill. While off, neither slot runs by itself and a Monday Reel
     * is made only from a file in assets/etkinlik/reels/. Runs by hand still work.
     */
    enabled: false as boolean,
    /** Day of week as in Date.getUTCDay(): 0 = Sunday, 1 = Monday, 4 = Thursday. */
    seri: { weekday: 4, hour: 20, minute: 0, prepareLeadMinutes: 180 },
    pazartesi: { weekday: 1, hour: 18, minute: 0, prepareLeadMinutes: 30 },
    count: 5,
    /** Events further away than this are left for a later week. */
    windowDays: 10,
    /** Variety rules for the selection. */
    maxConcerts: 2,
    /**
     * At most this many web searches per week (Claude web_search, $10 per
     * 1000). 12 = about 5 grouped artist queries for Turkish concerts (they
     * replaced Ticketmaster) plus 7 general ones.
     */
    maxWebSearches: 12,
    /** Artists of assets/etkinlik/sanatcilar.json per search query. */
    artistsPerQuery: 9,
    /** Published events are not picked again for this many days. */
    repeatDays: 14,
    /**
     * The public address of the events page. Empty until the domain exists:
     * while empty it appears in no frame and no caption. Set it (for example
     * 'berlinkonusuyor.com/#etkinlikler') and the old texts come back.
     */
    siteUrl: '' as string,
    /** Sites whose terms forbid scraping; never fetched, only an inspiration. */
    blockedDomains: ['berlin.de', 'visitberlin.de', 'berlindeyiz.de'],
    /**
     * Ticket and venue sites: allowed as search results and source links,
     * never opened with web_fetch (their pages are not scraped).
     */
    searchOnlyDomains: [
      'eventim.de',
      'tempodrom.de',
      'huxleysneuewelt.com',
      'columbiahalle.berlin',
      'columbia-halle.berlin',
      'uber-eats-music-hall.de',
      'uber-eats-music-hall.com',
    ],
  },
} as const;
