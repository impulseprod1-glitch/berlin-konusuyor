import { config } from './config.ts';
import { addDays, localParts } from './time.ts';

/*
 * Berlin weather from the Deutscher Wetterdienst, through Bright Sky
 * (https://brightsky.dev): free, no key, DWD's open data as JSON. DWD data
 * may be reused with the source named, so every weather slide says "DWD".
 *
 * Everything said about the weather here is built from the numbers, never
 * written by a model: a forecast or a warning must not be made up.
 */

export const ICONS = [
  'clear-day',
  'clear-night',
  'partly-cloudy-day',
  'partly-cloudy-night',
  'cloudy',
  'fog',
  'wind',
  'rain',
  'sleet',
  'snow',
  'hail',
  'thunderstorm',
] as const;
export type Icon = (typeof ICONS)[number];

export interface HourForecast {
  hour: number;
  temp: number;
  icon: Icon;
}

export interface DayForecast {
  isoDate: string;
  /** "Cum", "Cmt" … */
  weekday: string;
  icon: Icon;
  high: number;
  low: number;
}

/** DWD warning levels: 1 Wetterwarnung (yellow) … 4 extreme Unwetterwarnung (violet). */
export type AlertLevel = 1 | 2 | 3 | 4;

export interface WeatherAlert {
  id: string;
  level: AlertLevel;
  /** "Buzlanma uyarısı" */
  title: string;
  /** What to do, one sentence. */
  tip: string;
  /** "22:00 – Cuma 10:00", Berlin time. */
  window: string;
  onset: string;
  expires: string | null;
  /** DWD's own English event name, kept for the logs. */
  event: string;
  /** DWD's German headline, shown as the official wording on the warning story. */
  headline?: string;
  /** Weather the warning is about, for the background photo. */
  icon: Icon;
}

export interface Weather {
  /** The day the slide is about: today in the morning, tomorrow in the evening. */
  isoDate: string;
  when: 'bugün' | 'yarın';
  /** The big number: the temperature at publish time today, the day's high for tomorrow. */
  lead: number;
  leadLabel: string;
  icon: Icon;
  condition: string;
  high: number;
  low: number;
  /** Strongest mean wind of the day, km/h. */
  wind: number;
  /** Highest hourly precipitation probability, % (absent when DWD gives none). */
  rainChance?: number;
  hours: HourForecast[];
  days: DayForecast[];
  /** Most severe first. */
  alerts: WeatherAlert[];
}

export const CONDITION: Record<Icon, string> = {
  'clear-day': 'Güneşli',
  'clear-night': 'Açık',
  'partly-cloudy-day': 'Parçalı bulutlu',
  'partly-cloudy-night': 'Parçalı bulutlu',
  cloudy: 'Kapalı',
  fog: 'Sisli',
  wind: 'Rüzgârlı',
  rain: 'Yağmurlu',
  sleet: 'Karla karışık yağmur',
  snow: 'Karlı',
  hail: 'Dolu',
  thunderstorm: 'Gök gürültülü sağanak',
};

const WEEKDAY_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const WEEKDAY_LONG = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const weekdayIndex = (isoDate: string) => new Date(`${isoDate}T12:00:00Z`).getUTCDay();

/* ---------- forecast ---------- */

/** One hourly record of Bright Sky's /weather, the fields used here. */
export interface BrightSkyRecord {
  timestamp: string;
  temperature: number | null;
  icon: string | null;
  wind_speed: number | null;
  precipitation_probability?: number | null;
}

const asIcon = (s: string | null | undefined): Icon | null => (ICONS as readonly string[]).includes(s ?? '') ? (s as Icon) : null;
const toDay = (icon: Icon): Icon => (icon === 'clear-night' ? 'clear-day' : icon === 'partly-cloudy-night' ? 'partly-cloudy-day' : icon);

/** Wet and rough weather outweighs the clear hours around it: that is what people dress for. */
const WEIGHT: Partial<Record<Icon, number>> = { thunderstorm: 4, hail: 4, snow: 3, sleet: 3, rain: 2, fog: 1.5, wind: 1.5 };

/** The icon a day is remembered by: weighted most frequent among its daytime hours. */
export function dominantIcon(icons: Icon[]): Icon {
  const score = new Map<Icon, number>();
  for (const icon of icons.map(toDay)) score.set(icon, (score.get(icon) ?? 0) + (WEIGHT[icon] ?? 1));
  let best: Icon = 'cloudy';
  let max = -1;
  const w = (icon: Icon) => WEIGHT[icon] ?? 1;
  // A tie goes to the rougher weather.
  for (const [icon, s] of score) if (s > max || (s === max && w(icon) > w(best))) [best, max] = [icon, s];
  return best;
}

/** Berlin-local date and hour of a Bright Sky timestamp (requested with tz=Europe/Berlin). */
function localOf(timestamp: string): { isoDate: string; hour: number } {
  const p = localParts(new Date(timestamp));
  return { isoDate: p.isoDate, hour: p.hour };
}

const round = (n: number) => {
  const r = Math.round(n);
  return r === 0 ? 0 : r; // no "-0"
};

interface DayRecords {
  isoDate: string;
  rows: { hour: number; temp: number; icon: Icon | null; wind: number | null; rain: number | null }[];
}

function byDay(records: BrightSkyRecord[]): Map<string, DayRecords> {
  const days = new Map<string, DayRecords>();
  for (const r of records) {
    if (r.temperature === null || r.temperature === undefined) continue;
    const { isoDate, hour } = localOf(r.timestamp);
    const day = days.get(isoDate) ?? { isoDate, rows: [] };
    day.rows.push({ hour, temp: r.temperature, icon: asIcon(r.icon), wind: r.wind_speed, rain: r.precipitation_probability ?? null });
    days.set(isoDate, day);
  }
  return days;
}

function summarize(day: DayRecords): DayForecast {
  const temps = day.rows.map((r) => r.temp);
  const daytime = day.rows.filter((r) => r.hour >= 8 && r.hour <= 20 && r.icon).map((r) => r.icon!);
  const icons = daytime.length > 0 ? daytime : day.rows.filter((r) => r.icon).map((r) => r.icon!);
  return {
    isoDate: day.isoDate,
    weekday: WEEKDAY_SHORT[weekdayIndex(day.isoDate)]!,
    icon: dominantIcon(icons),
    high: round(Math.max(...temps)),
    low: round(Math.min(...temps)),
  };
}

export const STRIP_HOURS = [9, 12, 15, 18, 21];

/**
 * Hourly records (several days, Berlin time) → the slide's numbers for `isoDate`.
 * `leadHour`: the hour whose temperature is the big number; without it, the day's high.
 */
export function buildForecast(records: BrightSkyRecord[], isoDate: string, leadHour?: number): Omit<Weather, 'when' | 'alerts'> {
  const days = byDay(records);
  const today = days.get(isoDate);
  // A day needs most of its hours, or its high and low are not the day's.
  if (!today || today.rows.length < 18) throw new Error(`Bright Sky: no full forecast for ${isoDate}`);
  const summary = summarize(today);
  const at = (hour: number) => today.rows.find((r) => r.hour === hour);
  const leadRow = leadHour === undefined ? undefined : at(leadHour);
  const hours = STRIP_HOURS.map((hour) => at(hour))
    .filter((r): r is NonNullable<typeof r> => r !== undefined && r.icon !== null)
    .map((r) => ({ hour: r.hour, temp: round(r.temp), icon: r.icon! }));
  const winds = today.rows.map((r) => r.wind).filter((w): w is number => w !== null);
  const rains = today.rows.filter((r) => r.hour >= 6).map((r) => r.rain).filter((p): p is number => p !== null);
  const next = [1, 2, 3, 4, 5]
    .map((d) => days.get(addDays(isoDate, d)))
    .filter((d): d is DayRecords => d !== undefined && d.rows.length >= 18)
    .map(summarize);
  return {
    isoDate,
    lead: leadRow ? round(leadRow.temp) : summary.high,
    leadLabel: leadRow ? `Saat ${String(leadHour).padStart(2, '0')}:00` : 'Gündüz',
    icon: leadRow?.icon && leadRow.hour >= 8 ? leadRow.icon : summary.icon,
    condition: CONDITION[summary.icon],
    high: summary.high,
    low: summary.low,
    wind: winds.length > 0 ? round(Math.max(...winds)) : 0,
    ...(rains.length > 0 ? { rainChance: Math.round(Math.max(...rains) / 10) * 10 } : {}),
    hours,
    days: next,
  };
}

/* ---------- warnings ---------- */

/** One warning of Bright Sky's /alerts, the fields used here. */
export interface BrightSkyAlert {
  id?: number;
  alert_id: string;
  status: string;
  category: string | null;
  severity: string;
  event_en: string | null;
  event_de?: string | null;
  headline_de?: string | null;
  onset: string;
  expires: string | null;
}

const LEVEL: Record<string, AlertLevel> = { minor: 1, moderate: 2, severe: 3, extreme: 4 };

/*
 * DWD's event names (event_en) → our wording. Checked in order: the first
 * match wins, so "THUNDERSTORM" comes before "STORM", "STRONG FROST" before "FROST".
 */
const KINDS: { match: RegExp; title: string; tip: string; icon: Icon }[] = [
  { match: /THUNDERSTORM/, title: 'Gök gürültülü fırtına uyarısı', tip: 'Açık alanlardan ve ağaç altlarından uzak durun; bisiklet ve tekne gezisini erteleyin.', icon: 'thunderstorm' },
  { match: /BLACK ICE|GLAZE|ICE|SLIPPER/, title: 'Buzlanma uyarısı', tip: 'Köprüler ve kaldırımlar kaygan olabilir. Bisikletle çıkacaksanız dikkatli olun.', icon: 'sleet' },
  { match: /SNOW/, title: 'Kar uyarısı', tip: 'Yollarda kar birikebilir; otobüs ve trenlerde gecikmeye hazırlıklı olun.', icon: 'snow' },
  { match: /RAIN/, title: 'Kuvvetli yağış uyarısı', tip: 'Alt geçitler ve bodrumlar su basabilir; araçla su birikintisine girmeyin.', icon: 'rain' },
  { match: /HURRICANE|STORM|GALE/, title: 'Fırtına uyarısı', tip: 'Balkondaki eşyaları sabitleyin; parklarda ve ağaçlık yollarda düşen dallara dikkat.', icon: 'wind' },
  { match: /GUST|WIND/, title: 'Kuvvetli rüzgâr uyarısı', tip: 'Balkondaki eşyaları sabitleyin; bisiklette yan rüzgâra dikkat.', icon: 'wind' },
  { match: /FROST/, title: 'Don uyarısı', tip: 'Sabah camlar buzlu olabilir; balkondaki bitkileri ve dış muslukları koruyun.', icon: 'clear-day' },
  { match: /FOG/, title: 'Sis uyarısı', tip: 'Görüş mesafesi düşük; trafikte takip mesafesini açın.', icon: 'fog' },
  { match: /HEAT/, title: 'Sıcak hava uyarısı', tip: 'Bol su için, öğle saatlerinde güneşten uzak durun; yaşlı komşularınızı arayın.', icon: 'clear-day' },
  { match: /UV/, title: 'UV uyarısı', tip: 'Öğle saatlerinde gölgede kalın; güneş kremi ve şapka kullanın.', icon: 'clear-day' },
  { match: /THAW/, title: 'Erime uyarısı', tip: 'Eriyen kar ve buz yolları kaygan, bodrumları ıslak yapabilir.', icon: 'rain' },
];

const hhmm = (d: Date) => {
  const p = localParts(d);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
};

/** "22:00 – Cuma 10:00": the day is named only when it is not the slide's day. */
export function alertWindow(onset: string, expires: string | null, isoDate: string): string {
  const part = (iso: string) => {
    const d = new Date(iso);
    const day = localParts(d).isoDate;
    return day === isoDate ? hhmm(d) : `${WEEKDAY_LONG[weekdayIndex(day)]} ${hhmm(d)}`;
  };
  return expires ? `${part(onset)} – ${part(expires)}` : `${part(onset)} itibarıyla`;
}

/**
 * Bright Sky warnings → the ones that matter on `isoDate`: real (not test),
 * meteorological, not over before `from`, begun by the end of the day.
 * One per kind, most severe first.
 */
export function relevantAlerts(raw: BrightSkyAlert[], isoDate: string, from: Date): WeatherAlert[] {
  const dayEnd = new Date(`${addDays(isoDate, 1)}T06:00:00Z`).getTime(); // ~07:00 Berlin next morning: the night belongs to the day
  const alerts = raw
    .filter((a) => a.status === 'actual' && (a.category ?? 'met') === 'met' && LEVEL[a.severity] !== undefined)
    .filter((a) => (a.expires ? Date.parse(a.expires) > from.getTime() : true) && Date.parse(a.onset) < dayEnd)
    .map((a): WeatherAlert => {
      const event = (a.event_en ?? a.event_de ?? '').toUpperCase();
      const kind = KINDS.find((k) => k.match.test(event));
      return {
        id: a.alert_id,
        level: LEVEL[a.severity]!,
        title: kind?.title ?? 'Hava uyarısı',
        tip: kind?.tip ?? 'Ayrıntılar Deutscher Wetterdienst’in uyarı sayfasında.',
        window: alertWindow(a.onset, a.expires, isoDate),
        onset: a.onset,
        expires: a.expires,
        event,
        ...(a.headline_de ? { headline: a.headline_de } : {}),
        icon: kind?.icon ?? 'cloudy',
      };
    })
    .sort((a, b) => b.level - a.level || Date.parse(a.onset) - Date.parse(b.onset));
  const seen = new Set<string>();
  return alerts.filter((a) => (seen.has(a.title) ? false : (seen.add(a.title), true)));
}

/* ---------- speech ---------- */

/** "eksi 4": TTS voices read "-4" unreliably. */
export const spokenDegrees = (n: number) => (n < 0 ? `eksi ${-n}` : String(n));

/** One sentence (two with a warning) for the narrated edition. */
export function weatherSpeech(w: Weather): string {
  const day = w.when === 'bugün' ? 'Berlin’de bugün hava' : 'Yarın Berlin’de hava';
  let text = `${day} ${w.condition.toLocaleLowerCase('tr-TR')}; en yüksek ${spokenDegrees(w.high)}, en düşük ${spokenDegrees(w.low)} derece.`;
  const alert = w.alerts[0];
  if (alert && alert.level >= 2) text += ` Meteoroloji ${alert.title.toLocaleLowerCase('tr-TR').replace(/ uyarısı$/, '')} uyarısı yaptı.`;
  return text;
}

/* ---------- fetching ---------- */

const API = 'https://api.brightsky.dev';

async function getJson<T>(path: string, params: Record<string, string>, fetchImpl: typeof fetch): Promise<T> {
  const url = `${API}${path}?${new URLSearchParams(params)}`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(20_000), headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Bright Sky ${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export async function fetchAlerts(fetchImpl: typeof fetch = fetch): Promise<BrightSkyAlert[]> {
  const { lat, lon } = config.weather;
  const data = await getJson<{ alerts?: BrightSkyAlert[] }>('/alerts', { lat: String(lat), lon: String(lon), tz: config.timeZone }, fetchImpl);
  return data.alerts ?? [];
}

/**
 * The slide's weather for `isoDate`. `leadHour` as in buildForecast; `from`
 * is when the slide goes out (warnings over by then are left out).
 * Throws on any failure: the caller leaves the slide out.
 */
export async function fetchWeather(o: { isoDate: string; when: Weather['when']; from: Date; leadHour?: number; fetchImpl?: typeof fetch }): Promise<Weather> {
  const f = o.fetchImpl ?? fetch;
  const { lat, lon } = config.weather;
  const [forecast, alerts] = await Promise.all([
    getJson<{ weather?: BrightSkyRecord[] }>('/weather', { lat: String(lat), lon: String(lon), tz: config.timeZone, date: o.isoDate, last_date: addDays(o.isoDate, 7) }, f),
    // A broken warning feed must not cost the forecast.
    fetchAlerts(f).catch((err: Error) => (console.warn(`Bright Sky alerts: ${err.message}`), [] as BrightSkyAlert[])),
  ]);
  return {
    ...buildForecast(forecast.weather ?? [], o.isoDate, o.leadHour),
    when: o.when,
    alerts: relevantAlerts(alerts, o.isoDate, o.from),
  };
}
