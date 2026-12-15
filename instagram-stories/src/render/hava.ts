import { readdirSync } from 'node:fs';
import { config } from '../config.ts';
import { POOL_DIR } from '../images.ts';
import { turkishDate } from '../time.ts';
import type { AlertLevel, Icon, Weather, WeatherAlert } from '../weather.ts';
import { escapeHtml, page, photoDataUri } from './templates.ts';

/*
 * Weather slide: a Berlin street in the day's weather under a deep shade,
 * the temperature as the one big thing, then what the day does hour by
 * hour, any DWD warning, and the next five days as range bars. All text
 * stays inside y 230–1620 (Instagram's own UI covers the rest).
 */

/** "−4°" with a real minus sign (U+2212), never "-0". */
export function degrees(n: number): string {
  return `${n < 0 ? '−' : ''}${Math.abs(n)}°`;
}

/* ---------- icons: filled glyphs on a 64 grid ---------- */

const SUN = '#FFC24B';
const CLOUD = '#F2F1EC';
const CLOUD_DARK = '#C9CDD3';
const DROP = '#7DB9FF';
const MOON = '#E9E3CF';

const cloudPath = 'M20 48H46A10 10 0 0 0 47 28A14 14 0 0 0 20.5 25A11.5 11.5 0 0 0 20 48Z';
const cloud = (fill = CLOUD, dy = 0) => `<path transform="translate(0 ${dy})" d="${cloudPath}" fill="${fill}"/>`;
const sun = (cx: number, cy: number, r: number) => {
  const rays = Array.from({ length: 8 }, (_, i) => {
    const a = (i * Math.PI) / 4;
    const [x1, y1, x2, y2] = [cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4), cx + Math.cos(a) * (r + 9), cy + Math.sin(a) * (r + 9)].map((v) => v.toFixed(1));
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }).join('');
  return `<g stroke="${SUN}" stroke-width="3.4" stroke-linecap="round">${rays}</g><circle cx="${cx}" cy="${cy}" r="${r}" fill="${SUN}"/>`;
};
const moon = (s = 1, tx = 0, ty = 0) => `<path transform="translate(${tx} ${ty}) scale(${s})" d="M38 10A22 22 0 1 0 56 42A17 17 0 1 1 38 10Z" fill="${MOON}"/>`;
const drops = (color = DROP) => `<g stroke="${color}" stroke-width="3.6" stroke-linecap="round"><line x1="24" y1="46" x2="21" y2="56"/><line x1="34" y1="46" x2="31" y2="56"/><line x1="44" y1="46" x2="41" y2="56"/></g>`;
const flake = (x: number, y: number) => `<g stroke="#fff" stroke-width="2.6" stroke-linecap="round"><line x1="${x - 4}" y1="${y}" x2="${x + 4}" y2="${y}"/><line x1="${x - 2}" y1="${y - 3.5}" x2="${x + 2}" y2="${y + 3.5}"/><line x1="${x + 2}" y1="${y - 3.5}" x2="${x - 2}" y2="${y + 3.5}"/></g>`;

const GLYPH: Record<Icon, string> = {
  'clear-day': sun(32, 32, 13),
  'clear-night': moon(),
  'partly-cloudy-day': `${sun(24, 22, 9)}${cloud(CLOUD, 6)}`,
  'partly-cloudy-night': `${moon(0.62, 2, 2)}${cloud(CLOUD, 6)}`,
  cloudy: `<path transform="translate(-6 -6) scale(.8)" d="${cloudPath}" fill="${CLOUD_DARK}"/>${cloud(CLOUD, 4)}`,
  fog: `${cloud(CLOUD, -6)}<g stroke="${CLOUD_DARK}" stroke-width="3.6" stroke-linecap="round"><line x1="12" y1="50" x2="52" y2="50"/><line x1="18" y1="58" x2="46" y2="58"/></g>`,
  wind: `<g fill="none" stroke="${CLOUD}" stroke-width="3.8" stroke-linecap="round"><path d="M8 26H38A6 6 0 1 0 32 20"/><path d="M8 36H48A7 7 0 1 1 41 43"/><path d="M8 46H28"/></g>`,
  rain: `${cloud(CLOUD, -8)}${drops()}`,
  sleet: `${cloud(CLOUD, -8)}<g stroke="${DROP}" stroke-width="3.6" stroke-linecap="round"><line x1="24" y1="46" x2="21" y2="56"/><line x1="44" y1="46" x2="41" y2="56"/></g>${flake(32, 52)}`,
  snow: `${cloud(CLOUD, -8)}${flake(22, 50)}${flake(33, 56)}${flake(44, 50)}`,
  hail: `${cloud(CLOUD, -8)}<g fill="#DDEBFF"><circle cx="23" cy="50" r="3"/><circle cx="33" cy="56" r="3"/><circle cx="43" cy="50" r="3"/></g>`,
  thunderstorm: `${cloud(CLOUD_DARK, -8)}<path d="M34 40L25 54H32L29 63L40 48H33L36 40Z" fill="${SUN}"/>`,
};

export function iconSvg(icon: Icon, size: number): string {
  return `<svg class="wx" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${GLYPH[icon]}</svg>`;
}

/* ---------- colour of a temperature, for the range bars ---------- */

const STOPS: [number, [number, number, number]][] = [
  [-12, [111, 134, 255]],
  [0, [122, 196, 255]],
  [10, [140, 226, 178]],
  [20, [255, 207, 92]],
  [30, [255, 118, 66]],
];

export function tempColor(t: number): string {
  const first = STOPS[0]!;
  const last = STOPS[STOPS.length - 1]!;
  if (t <= first[0]) return `rgb(${first[1].join(',')})`;
  if (t >= last[0]) return `rgb(${last[1].join(',')})`;
  const i = STOPS.findIndex(([at]) => at > t);
  const [a, ca] = STOPS[i - 1]!;
  const [b, cb] = STOPS[i]!;
  const k = (t - a) / (b - a);
  return `rgb(${ca.map((c, j) => Math.round(c + (cb[j]! - c) * k)).join(',')})`;
}

/* ---------- photo ---------- */

const PHOTO_DIR = 'hava-cevre/';

/** Filename keywords per kind of weather; winter photos only when it is cold. */
export function pickWeatherPhoto(w: Pick<Weather, 'icon' | 'high' | 'isoDate'>, files: string[]): string | undefined {
  const has = (re: RegExp) => files.filter((f) => re.test(f));
  const notSnow = (list: string[]) => list.filter((f) => !/snow/.test(f));
  const notWinter = (list: string[]) => list.filter((f) => !/snow|winter|kis/.test(f));
  let candidates: string[];
  switch (w.icon) {
    case 'snow':
    case 'sleet':
    case 'hail':
      candidates = has(/snow/);
      break;
    case 'rain':
    case 'thunderstorm':
      candidates = notSnow(has(/rain|wet|damp|puddle/));
      break;
    case 'fog':
      candidates = notSnow(has(/steam|damp|streetlamp|fog/));
      break;
    default:
      candidates = w.high >= 10 ? notWinter(has(/autumn|leaves|perspective|kreuzberg|street|canal|kanal/)) : notSnow(has(/canal|kanal|winter|streetlamp|leaves|kreuzberg/));
  }
  if (candidates.length === 0) candidates = w.high >= 10 ? notWinter(files) : notSnow(files);
  if (candidates.length === 0) return undefined;
  let h = 0;
  for (const c of w.isoDate) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PHOTO_DIR + candidates.sort()[h % candidates.length];
}

function photoFiles(): string[] {
  try {
    return readdirSync(POOL_DIR + PHOTO_DIR).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
  } catch {
    return [];
  }
}

const weatherPhoto = (w: Weather) => pickWeatherPhoto(w, photoFiles());

/* ---------- slide ---------- */

/** DWD's own warning colours. */
export const LEVEL_COLOR: Record<AlertLevel, string> = { 1: '#F5C842', 2: '#F59A2A', 3: '#E8412C', 4: '#A2358F' };
const LEVEL_NAME: Record<AlertLevel, string> = { 1: 'Seviye 1 · Hafif', 2: 'Seviye 2 · Önemli', 3: 'Seviye 3 · Şiddetli', 4: 'Seviye 4 · Aşırı' };

const HAVA_CSS = `
.hava{background:#0c1015;color:#fff}
.hava::after{opacity:.05}
.hava > .photo,.hava > .shade,.hava > .sky{position:absolute;inset:0;z-index:0}
.hava > .photo{background-size:cover;background-position:center}
.hava > .shade{background:linear-gradient(180deg,rgba(9,12,16,.72) 0%,rgba(9,12,16,.38) 16%,rgba(9,12,16,.55) 34%,rgba(9,12,16,.86) 52%,rgba(9,12,16,.94) 70%,rgba(9,12,16,.97) 100%)}
.hava > .sky{background:radial-gradient(120% 70% at 80% 10%,#2a3a52 0%,#121a26 55%,#0c1015 100%)}
.hava > *:not(.photo):not(.shade):not(.sky){position:relative;z-index:1}
.hava .masthead{border-bottom:0;padding-bottom:0}
.hava .wordmark{font-weight:800;font-size:28px;text-shadow:0 1px 12px rgba(0,0,0,.35)}
.hava .masthead .right{font-size:26px;color:rgba(255,255,255,.8)}
.hava .dateline{display:flex;align-items:baseline;gap:18px;margin-top:44px}
.hava .dateline .when{align-self:center;font-weight:800;font-size:28px;padding:6px 16px 7px;border-radius:10px;background:var(--accent);color:#fff}
.hava .dateline .date{font-weight:600;font-size:32px;color:rgba(255,255,255,.88)}
.hero{display:flex;align-items:flex-start;justify-content:space-between;margin-top:6px}
.lead{display:flex;flex-direction:column}
.lead .temp{font-weight:800;font-size:290px;line-height:.9;letter-spacing:-.065em;font-variant-numeric:tabular-nums lining-nums;text-shadow:0 6px 60px rgba(0,0,0,.35);white-space:nowrap}
.lead .temp .minus{display:inline-block;width:.34em;height:.07em;margin:0 .06em .3em 0;vertical-align:middle;border-radius:.02em;background:currentColor}
.lead .temp .deg{font-weight:500;font-size:.5em;vertical-align:.8em;letter-spacing:0;margin-left:.04em}
.lead .lead-label{margin-top:6px;font-weight:500;font-size:28px;color:rgba(255,255,255,.6)}
.hero .wx{margin-top:20px;margin-right:-14px;filter:drop-shadow(0 8px 30px rgba(0,0,0,.35))}
.condition{margin-top:18px;font-weight:750;font-size:60px;line-height:1.05;letter-spacing:-.025em}
.stats{display:grid;grid-template-columns:repeat(4,1fr);margin-top:30px;border-top:1.5px solid rgba(255,255,255,.2);border-bottom:1.5px solid rgba(255,255,255,.2)}
.stat{padding:18px 0 18px 22px;border-left:1.5px solid rgba(255,255,255,.14)}
.stat:first-child{padding-left:0;border-left:0}
.stat .k{display:block;font-weight:500;font-size:25px;color:rgba(255,255,255,.58)}
.stat .v{display:block;margin-top:6px;font-weight:750;font-size:44px;letter-spacing:-.02em;font-variant-numeric:tabular-nums;white-space:nowrap}
.stat .v small{font-size:26px;font-weight:600;letter-spacing:0;color:rgba(255,255,255,.75)}
.hours{display:grid;grid-template-columns:repeat(5,1fr);margin-top:28px;padding:18px 10px;border-radius:30px;background:rgba(255,255,255,.07);border:1.5px solid rgba(255,255,255,.1)}
.hour{display:flex;flex-direction:column;align-items:center;gap:6px}
.hour .h{font-weight:600;font-size:26px;color:rgba(255,255,255,.62);font-variant-numeric:tabular-nums}
.hour .t{font-weight:750;font-size:38px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.alert{display:grid;grid-template-columns:86px 1fr;column-gap:22px;margin-top:28px;padding:24px 28px 26px 24px;border-radius:30px;background:color-mix(in srgb,var(--lvl) 17%,rgba(12,16,21,.85));border:2px solid color-mix(in srgb,var(--lvl) 60%,transparent)}
.alert .sign{width:86px;height:86px;border-radius:24px;background:var(--lvl);display:flex;align-items:center;justify-content:center}
.alert .level{font-weight:700;font-size:24px;color:var(--lvl)}
.alert .title{margin-top:4px;font-weight:800;font-size:44px;line-height:1.08;letter-spacing:-.02em}
.alert .window{margin-top:8px;font-weight:600;font-size:28px;color:rgba(255,255,255,.8);font-variant-numeric:tabular-nums}
.alert .tip{grid-column:1 / -1;margin-top:14px;font-weight:450;font-size:32px;line-height:1.36;color:rgba(255,255,255,.9);text-wrap:pretty}
.alert .more{grid-column:1 / -1;margin-top:12px;font-weight:600;font-size:25px;color:rgba(255,255,255,.6)}
.days{list-style:none;margin-top:auto}
.days li{display:grid;grid-template-columns:96px 64px 92px 1fr 92px;align-items:center;column-gap:18px;padding:9px 0;border-top:1.5px solid rgba(255,255,255,.12)}
.days li:first-child{border-top:0}
.days .d{font-weight:700;font-size:34px}
.days .lo,.days .hi{font-weight:700;font-size:36px;font-variant-numeric:tabular-nums;text-align:right;white-space:nowrap}
.days .lo{color:rgba(255,255,255,.62)}
.days .track{position:relative;height:12px;border-radius:6px;background:rgba(255,255,255,.12)}
.days .range{position:absolute;top:0;bottom:0;border-radius:6px}
.hava .footline{display:flex;justify-content:space-between;margin-top:18px;padding-top:18px;border-top:1.5px solid rgba(255,255,255,.18);font-weight:500;font-size:25px;color:rgba(255,255,255,.62)}
.hava .footline b{color:#fff;font-weight:700}
`;

const WARN_SIGN = `<svg width="54" height="54" viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8L60 56H4Z" fill="none" stroke="#141413" stroke-width="5.5" stroke-linejoin="round"/><line x1="32" y1="26" x2="32" y2="40" stroke="#141413" stroke-width="5.5" stroke-linecap="round"/><circle cx="32" cy="48" r="3.4" fill="#141413"/></svg>`;

function alertHtml(alert: WeatherAlert, more: number): string {
  return `<section class="alert" style="--lvl:${LEVEL_COLOR[alert.level]}">
      <span class="sign">${WARN_SIGN}</span>
      <div><span class="level">DWD · ${LEVEL_NAME[alert.level]}</span>
      <h2 class="title">${escapeHtml(alert.title)}</h2>
      <p class="window">${escapeHtml(alert.window)}</p></div>
      <p class="tip">${escapeHtml(alert.tip)}</p>
      ${more > 0 ? `<p class="more">+${more} uyarı daha · dwd.de</p>` : ''}
    </section>`;
}

function tempHtml(n: number): string {
  return `${n < 0 ? '<span class="minus" aria-label="eksi"></span>' : ''}${Math.abs(n)}<span class="deg">°</span>`;
}

/** The slide. `time`: publish time, for the masthead ("07:30"). */
export function weatherHtml(w: Weather, time: string): string {
  const { date, weekday } = turkishDate(w.isoDate);
  const photo = weatherPhoto(w);
  const background = photo ? `<div class="photo" style="background-image:url('${photoDataUri(photo)}')"></div><div class="shade"></div>` : '<div class="sky"></div>';
  // With a warning card the hourly strip goes, so five days still fit above y 1620.
  const alert = w.alerts[0];
  const hours =
    !alert && w.hours.length >= 4
      ? `<section class="hours">${w.hours.map((h) => `<div class="hour"><span class="h">${String(h.hour).padStart(2, '0')}:00</span>${iconSvg(h.icon, 70)}<span class="t">${degrees(h.temp)}</span></div>`).join('')}</section>`
      : '';
  const days = w.days.slice(0, alert ? 4 : 5);
  const lo = Math.min(w.low, ...days.map((d) => d.low));
  const hi = Math.max(w.high, ...days.map((d) => d.high));
  const span = Math.max(1, hi - lo);
  const rows = days
    .map((d) => {
      const left = ((d.low - lo) / span) * 100;
      const width = Math.max(6, ((d.high - d.low) / span) * 100);
      return `<li><span class="d">${escapeHtml(d.weekday)}</span>${iconSvg(d.icon, 54)}<span class="lo">${degrees(d.low)}</span><span class="track"><span class="range" style="left:${left.toFixed(1)}%;width:${Math.min(width, 100 - left).toFixed(1)}%;background:linear-gradient(90deg,${tempColor(d.low)},${tempColor(d.high)})"></span></span><span class="hi">${degrees(d.high)}</span></li>`;
    })
    .join('');
  const rain = w.rainChance !== undefined ? `<div class="stat"><span class="k">Yağış ihtimali</span><span class="v">%${w.rainChance}</span></div>` : '';
  const stats = [
    `<div class="stat"><span class="k">En yüksek</span><span class="v">${degrees(w.high)}</span></div>`,
    `<div class="stat"><span class="k">En düşük</span><span class="v">${degrees(w.low)}</span></div>`,
    `<div class="stat"><span class="k">Rüzgâr</span><span class="v">${w.wind} <small>km/sa</small></span></div>`,
    rain,
  ].join('');
  return page(
    `<main class="frame hava">
      ${background}
      <header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">Hava · ${escapeHtml(time)}</span></header>
      <div class="dateline"><span class="when">${w.when === 'bugün' ? 'Bugün' : 'Yarın'}</span><span class="date">${escapeHtml(weekday)}, ${escapeHtml(date.replace(/ \d{4}$/, ''))}</span></div>
      <div class="hero"><div class="lead"><span class="temp">${tempHtml(w.lead)}</span><span class="lead-label">${escapeHtml(w.leadLabel)} · Berlin</span></div>${iconSvg(w.icon, 230)}</div>
      <p class="condition">${escapeHtml(w.condition)}</p>
      <section class="stats" style="grid-template-columns:repeat(${rain ? 4 : 3},1fr)">${stats}</section>
      ${hours}
      ${alert ? alertHtml(alert, w.alerts.length - 1) : ''}
      <ol class="days">${rows}</ol>
      <footer class="footline"><span>Kaynak: Deutscher Wetterdienst</span><b>${escapeHtml(config.brand.handle)}</b></footer>
    </main>`,
    HAVA_CSS,
  );
}

/*
 * Warning story (DWD level 3+): one message, as large as it can be. The
 * level colour carries the urgency; DWD's German headline stays as the
 * official wording, our Turkish text says what it means and what to do.
 */
const ALERT_CSS = `
.uyari .badge{align-self:flex-start;margin-top:56px;padding:10px 20px 11px;border-radius:12px;background:var(--lvl);color:#141413;font-weight:800;font-size:30px}
.uyari .big-sign{margin-top:64px;width:200px;height:200px;border-radius:52px;background:var(--lvl);display:flex;align-items:center;justify-content:center;box-shadow:0 20px 80px color-mix(in srgb,var(--lvl) 45%,transparent)}
.uyari .headline{margin-top:52px;font-weight:800;font-size:124px;line-height:.98;letter-spacing:-.045em;text-wrap:balance}
.uyari .window{margin-top:34px;font-weight:700;font-size:50px;letter-spacing:-.01em;color:var(--lvl);font-variant-numeric:tabular-nums}
.uyari .tip{margin-top:30px;font-weight:450;font-size:44px;line-height:1.32;color:rgba(255,255,255,.92);text-wrap:pretty}
.uyari .official{margin-top:auto;padding:24px 28px;border-left:8px solid var(--lvl);border-radius:6px;background:rgba(255,255,255,.07)}
.uyari .official .k{display:block;font-weight:600;font-size:25px;color:rgba(255,255,255,.6)}
.uyari .official .v{display:block;margin-top:8px;font-weight:600;font-size:32px;line-height:1.3}
`;

export function alertStoryHtml(alert: WeatherAlert, isoDate: string, time: string): string {
  const { date, weekday } = turkishDate(isoDate);
  const photo = pickWeatherPhoto({ icon: alert.icon, high: alert.icon === 'clear-day' && /Sıcak|UV/.test(alert.title) ? 30 : 0, isoDate }, photoFiles());
  const background = photo ? `<div class="photo" style="background-image:url('${photoDataUri(photo)}')"></div><div class="shade"></div>` : '<div class="sky"></div>';
  const sign = WARN_SIGN.replace('width="54" height="54"', 'width="128" height="128"');
  return page(
    `<main class="frame hava uyari" style="--lvl:${LEVEL_COLOR[alert.level]}">
      ${background}
      <header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">${escapeHtml(weekday)}, ${escapeHtml(date.replace(/ \d{4}$/, ''))} · ${escapeHtml(time)}</span></header>
      <span class="badge">DWD · ${LEVEL_NAME[alert.level]}</span>
      <span class="big-sign">${sign}</span>
      <h1 class="headline" data-fit="uyari-baslik" data-max="124" data-min="84" data-maxh="260">${escapeHtml(alert.title.replace(/ uyarısı$/, ''))}<br>uyarısı</h1>
      <p class="window">${escapeHtml(alert.window)}</p>
      <p class="tip">${escapeHtml(alert.tip)}</p>
      ${alert.headline ? `<div class="official"><span class="k">Resmî uyarı metni (DWD)</span><span class="v" data-fit="uyari-dwd" data-max="32" data-min="24" data-maxh="130">${escapeHtml(alert.headline)}</span></div>` : ''}
      <footer class="footline"><span>Kaynak: Deutscher Wetterdienst · dwd.de</span><b>${escapeHtml(config.brand.handle)}</b></footer>
    </main>`,
    HAVA_CSS + ALERT_CSS,
  );
}
