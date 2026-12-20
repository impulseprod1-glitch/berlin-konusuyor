import { config } from '../config.ts';
import type { EventCategory, EventPick } from '../events/types.ts';
import { AI_TEXT, escapeHtml, escNum, page, photoDataUri, type SlideSource } from './templates.ts';

/*
 * "Bu hafta Berlin'de": the paper's events page. Same identity as the news
 * slides – paper and ink, Fraunces for what is said, Inter for the furniture,
 * one vermilion accent. Text stays between y=230 and y=1620 (Instagram's UI
 * covers the rest). The Graph API cannot add a link sticker, so the links live
 * on the site and the slides name its short address.
 */

const pad = (n: number) => String(n).padStart(2, '0');
const noon = (iso: string) => new Date(`${iso}T12:00:00Z`);
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('tr-TR', { ...o, timeZone: 'UTC' }).format(noon(iso));
const upper = (s: string) => s.toLocaleUpperCase('tr-TR').replace(/\.$/, '');

/** "CUM", "19", "ARA" for the date chip. */
export function dateChip(iso: string): { weekday: string; day: string; month: string } {
  return { weekday: upper(fmt(iso, { weekday: 'short' })), day: String(Number(iso.slice(8, 10))), month: upper(fmt(iso, { month: 'short' })) };
}

/** "18–21 Ara", "30 Ara – 3 Oca". */
export function dateRange(from: string, until: string): string {
  const day = (iso: string) => String(Number(iso.slice(8, 10)));
  const month = (iso: string) => fmt(iso, { month: 'short' }).replace(/\.$/, '');
  if (from === until) return `${day(from)} ${month(from)}`;
  if (from.slice(0, 7) === until.slice(0, 7)) return `${day(from)}–${day(until)} ${month(until)}`;
  return `${day(from)} ${month(from)} – ${day(until)} ${month(until)}`;
}

/** The day an event is shown under: its start, or the series start if it is already running. */
export const shownDate = (p: EventPick, from: string) => (p.event.date < from ? from : p.event.date);

const ICON = {
  pin: '<svg viewBox="0 0 24 24"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.6"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/></svg>',
  ticket: '<svg viewBox="0 0 24 24"><path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 6v12" stroke-dasharray="2 2.4"/></svg>',
};

/** Category icons for the typographic slide (no fitting photo). Stroke drawings, 24×24. */
const CATEGORY_ICON: Record<EventCategory, string> = {
  MÜZİK: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  SAHNE: '<svg viewBox="0 0 24 24"><path d="M2 3h20M2 21h20"/><path d="M4 3v16c2.5 0 4.5-3 4.5-7.5S7.5 5 7 3"/><path d="M20 3v16c-2.5 0-4.5-3-4.5-7.5S16.5 5 17 3"/><path d="M10 17h4"/></svg>',
  FİLM: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M7 4v16M17 4v16M3 8h4M3 12h4M3 16h4M17 8h4M17 12h4M17 16h4"/></svg>',
  TOPLULUK: '<svg viewBox="0 0 24 24"><circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M2.5 20c0-3.3 2.5-6 5.5-6s5.5 2.7 5.5 6"/><path d="M14 14.4c.8-.3 1.6-.4 2.5-.4 2.8 0 5 2.4 5 5.5"/></svg>',
  ÇOCUK: '<svg viewBox="0 0 24 24"><path d="M12 15c-3.3 0-6-3-6-6.5S8.7 2 12 2s6 3 6 6.5-2.7 6.5-6 6.5z"/><path d="M11 15l-.5 1.5h3L13 15"/><path d="M12 16.5c0 2-2 2.5-2 4.5"/></svg>',
  'PAZAR/FESTİVAL': '<svg viewBox="0 0 24 24"><path d="M3 9l2-5h14l2 5"/><path d="M3 9c0 1.4 1 2.5 2.25 2.5S7.5 10.4 7.5 9c0 1.4 1 2.5 2.25 2.5S12 10.4 12 9c0 1.4 1 2.5 2.25 2.5S16.5 10.4 16.5 9c0 1.4 1 2.5 2.25 2.5S21 10.4 21 9"/><path d="M5 11.5V20h14v-8.5"/><path d="M10 20v-5h4v5"/></svg>',
};

const EVENTS_CSS = `
.ev{background:var(--paper);color:var(--ink)}
.ev .masthead .right{font-weight:700;letter-spacing:.16em;color:var(--accent)}
.ai{margin-top:14px;align-self:flex-end;font-weight:500;font-size:24px;letter-spacing:.08em;color:var(--mute)}

/* Cover */
.ev-cover .eyebrow{margin-top:64px;font-weight:700;font-size:30px;letter-spacing:.22em;color:var(--accent)}
.ev-cover .title{margin-top:18px;font-family:var(--serif);font-weight:560;font-size:200px;line-height:.9;letter-spacing:-.035em;font-variation-settings:'opsz' 144,'SOFT' 0}
.ev-cover .title em{font-style:italic;font-weight:400}
.ev-cover .title .dot{color:var(--accent)}
.ev-cover .range{margin-top:30px;font-weight:650;font-size:44px;letter-spacing:-.01em;color:var(--ink-soft)}
.ev-cover .toc{list-style:none;margin-top:auto}
.ev-cover .toc li{display:grid;grid-template-columns:150px minmax(0,1fr);column-gap:28px;align-items:center;padding:.5em 0;border-top:1.5px solid rgba(20,20,19,.16)}
.ev-cover .toc .chip{justify-self:start;font-weight:800;font-size:.6em;letter-spacing:.12em;padding:.42em .6em .36em;background:var(--ink);color:var(--paper);white-space:nowrap;font-variant-numeric:tabular-nums}
.ev-cover .toc li:first-child .chip{background:var(--accent)}
.ev-cover .toc .head{font-family:var(--serif);font-weight:520;line-height:1.12;letter-spacing:-.01em;text-wrap:balance}
.ev-cover .footline{display:flex;justify-content:space-between;margin-top:30px;padding-top:22px;border-top:2px solid var(--ink);font-weight:500;font-size:27px;color:var(--ink-soft)}
.ev-cover .footline b{font-weight:700;color:var(--ink)}

/* Event slide: photo above, paper below */
.ev-item{padding-top:0}
.ev-item .top{position:absolute;left:0;top:0;width:1080px;height:820px;overflow:hidden;background:#1b1a18}
.ev-item .top .img{position:absolute;inset:0;background-size:cover;background-position:center}
.ev-item .top::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,10,12,.62) 0%,rgba(10,10,12,.05) 34%,rgba(10,10,12,0) 70%,rgba(10,10,12,.25) 100%)}
.ev-item .masthead{margin-top:228px;color:#fff;border-bottom:0;padding-bottom:0;text-shadow:0 1px 12px rgba(0,0,0,.4)}
.ev-item .masthead .right{color:#fff}
.ev-item .chip{position:relative;z-index:1;align-self:flex-start;margin-top:40px;width:200px;display:flex;flex-direction:column;align-items:center;background:var(--accent);color:#fff;padding:22px 0 24px;box-shadow:0 12px 40px rgba(0,0,0,.25)}
.ev-item .chip .wd{font-weight:800;font-size:34px;letter-spacing:.22em;padding-left:.22em}
.ev-item .chip .d{font-family:var(--num);font-weight:900;font-size:150px;line-height:.86;letter-spacing:-.01em;font-variant-numeric:lining-nums}
.ev-item .chip .m{font-weight:800;font-size:34px;letter-spacing:.22em;padding-left:.22em}
.ev-item .until{position:relative;z-index:1;align-self:flex-start;margin-top:12px;font-weight:700;font-size:26px;letter-spacing:.04em;color:#fff;background:rgba(20,20,19,.78);padding:8px 14px}
.ev-item .content{position:absolute;z-index:1;left:84px;right:84px;top:862px;bottom:280px;display:flex;flex-direction:column;overflow:hidden}
.ev-item .kicker{display:flex;justify-content:space-between;align-items:baseline;font-weight:700;font-size:27px;letter-spacing:.22em;color:var(--accent)}
.ev-item .kicker .src{font-weight:600;font-size:24px;letter-spacing:.06em;color:var(--mute)}
.ev-item .headline{margin-top:18px;font-family:var(--serif);font-weight:560;line-height:1.02;letter-spacing:-.018em;font-variation-settings:'opsz' 72,'SOFT' 0;text-wrap:balance}
.ev-item .why{margin-top:18px;font-weight:450;line-height:1.32;color:var(--ink-soft);text-wrap:pretty}
.ev-item .facts{list-style:none;margin-top:auto;border-top:1.5px solid rgba(20,20,19,.16)}
.ev-item .facts li{display:flex;align-items:center;gap:20px;padding:12px 0;border-bottom:1.5px solid rgba(20,20,19,.16);font-weight:600;font-size:34px;letter-spacing:-.005em}
.ev-item .facts li span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ev-item .facts li small{font-weight:500;color:var(--mute)}
.ev-item .facts svg{flex:none;width:38px;height:38px;fill:none;stroke:var(--accent);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.ev-item .badges{display:flex;gap:14px;margin-top:20px}
.ev-item .badge{font-weight:700;font-size:24px;letter-spacing:.06em;padding:7px 15px 6px;border:2px solid var(--ink);border-radius:40px}
.ev-item .badge.free{background:var(--ink);color:var(--paper)}

/* Typographic slide: no fitting photo, so plain paper, a big date and the category icon */
.noimg .top{background:#e8e1d2}
.noimg .top::after{display:none}
.noimg .masthead,.noimg .masthead .right{color:var(--ink);text-shadow:none}
.noimg .masthead{border-bottom:2px solid var(--ink);padding-bottom:20px}
.noimg .masthead .right{color:var(--accent)}
.typo{position:absolute;left:84px;right:84px;bottom:56px;display:flex;justify-content:space-between;align-items:flex-end;color:var(--ink)}
.typo .date{display:flex;flex-direction:column}
.typo .wd{font-weight:800;font-size:44px;letter-spacing:.22em;color:var(--accent)}
.typo .d{font-family:var(--num);font-weight:900;font-size:420px;line-height:.78;letter-spacing:-.01em;font-variant-numeric:lining-nums}
.typo .m{margin-top:18px;font-weight:700;font-size:44px;letter-spacing:.06em}
.typo .m small{font-weight:600;font-size:.7em;letter-spacing:.02em;color:var(--mute)}
.typo svg{width:220px;height:220px;fill:none;stroke:var(--accent);stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}

/* Closing and Monday list */
.ev-end .body{margin:auto 0;display:flex;flex-direction:column}
.ev-end .lead{font-family:var(--serif);font-weight:540;font-size:96px;line-height:1;letter-spacing:-.025em;text-wrap:balance}
.ev-end .site{margin-top:44px;font-weight:800;font-size:58px;letter-spacing:-.02em;color:var(--accent);word-break:break-all}
.ev-end .note{margin-top:22px;font-weight:450;font-size:34px;line-height:1.35;color:var(--ink-soft)}
.ev-end .ask{margin-top:90px;padding-top:36px;border-top:2px solid var(--ink)}
.ev-end .ask b{display:block;font-family:var(--serif);font-weight:560;font-size:64px;letter-spacing:-.02em}
.ev-end .ask span{display:block;margin-top:16px;font-weight:500;font-size:34px;color:var(--ink-soft)}
.ev-week .eyebrow{margin-top:64px;font-weight:700;font-size:30px;letter-spacing:.22em;color:var(--accent)}
.ev-week .title{margin-top:16px;font-family:var(--serif);font-weight:560;font-size:150px;line-height:.92;letter-spacing:-.03em}
.ev-week .title .dot{color:var(--accent)}
.ev-week .days{list-style:none;margin-top:auto}
.ev-week .days li{display:grid;grid-template-columns:120px minmax(0,1fr);column-gap:24px;padding:.55em 0;border-top:1.5px solid rgba(20,20,19,.16)}
.ev-week .days .wd{font-weight:800;font-size:.66em;letter-spacing:.12em;color:var(--accent);padding-top:.22em}
.ev-week .days .head{display:block;font-family:var(--serif);font-weight:540;line-height:1.1;letter-spacing:-.01em}
.ev-week .days .where{display:block;margin-top:.3em;font-weight:500;font-size:.6em;color:var(--mute)}
.ev-week .footline{display:flex;justify-content:space-between;margin-top:30px;padding-top:22px;border-top:2px solid var(--ink);font-weight:500;font-size:27px;color:var(--ink-soft)}
.ev-week .footline b{color:var(--accent);font-weight:700}
`;

const masthead = (right: string) =>
  `<header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">${escNum(right)}</span></header>`;

export function eventsCoverHtml(picks: EventPick[], from: string): string {
  const until = picks.reduce((max, p) => (shownDate(p, from) > max ? shownDate(p, from) : max), from);
  const toc = picks
    .map((p) => {
      const c = dateChip(shownDate(p, from));
      return `<li><span class="chip">${c.weekday} <span class="n">${c.day}</span></span><span class="head">${escapeHtml(p.title)}</span></li>`;
    })
    .join('');
  return page(
    `<main class="frame ev ev-cover" data-box="cover">
      ${masthead('ETKİNLİK')}
      <div class="eyebrow">HAFTALIK SEÇKİ</div>
      <h1 class="title">Bu hafta<br><em>Berlin'de</em><span class="dot">.</span></h1>
      <div class="range">${escNum(dateRange(from, until))}</div>
      <ol class="toc" data-fit="toc" data-max="48" data-min="34" data-maxh="640">${toc}</ol>
      <footer class="footline"><span>${picks.length} etkinlik · <b>${escapeHtml(config.brand.handle)}</b></span><span>Görmek için dokun →</span></footer>
      <span class="ai">${AI_TEXT}</span>
    </main>`,
    EVENTS_CSS,
  );
}

/** Real photographs in the pool end in ".foto.jpg"; every other file is AI-made. */
export const isRealPhoto = (path: string) => /\.foto\.(jpe?g|png|webp)$/i.test(path);

function photoStyle(p: EventPick): string {
  if (p.image) return `background-image:url('${photoDataUri(p.image)}')`;
  return '';
}

const SOURCE_LABEL: Record<EventPick['event']['source'], string> = { 'açık veri': 'AÇIK VERİ', elle: 'EDİTÖR', web: 'WEB' };

/** The top of a slide without a fitting photo: weekday, big day, month (and end date), category icon. */
function typoBlock(p: EventPick, from: string, until: string): string {
  const c = dateChip(shownDate(p, from));
  const month = fmt(shownDate(p, from), { month: 'long' });
  return `<div class="typo"><div class="date"><span class="wd">${c.weekday}</span><span class="d">${c.day}</span><span class="m">${escapeHtml(month.toLocaleUpperCase('tr-TR'))}${until ? ` <small>· ${escNum(until)}</small>` : ''}</span></div>${CATEGORY_ICON[p.category]}</div>`;
}

export function eventHtml(p: EventPick, index: number, total: number, from: string): string {
  const e = p.event;
  const chip = dateChip(shownDate(p, from));
  const month = e.endDate ? fmt(e.endDate, { month: 'long' }) : '';
  const until = e.endDate ? `${Number(e.endDate.slice(8, 10))} ${month}'${/eylül|ekim/i.test(month) ? 'e' : 'a'} kadar` : '';
  const facts = eventFacts(p);
  const badges = p.badges.map((b) => `<span class="badge${b === 'Ücretsiz' ? ' free' : ''}">${escapeHtml(b)}</span>`).join('');
  return page(
    `<main class="frame ev ev-item${p.image ? '' : ' noimg'}">
      <div class="top">${p.image ? `<div class="img" style="${photoStyle(p)}"></div>` : typoBlock(p, from, until)}</div>
      ${masthead(`${pad(index + 1)} / ${pad(total)}`)}
      ${p.image ? `<div class="chip"><span class="wd">${chip.weekday}</span><span class="d">${chip.day}</span><span class="m">${chip.month}</span></div>` : ''}
      ${e.endDate && p.image ? `<span class="until">${escNum(until)}</span>` : ''}
      <section class="content" data-box="content">
        <div class="kicker"><span>${escapeHtml(p.category)}</span><span class="src">${escapeHtml(e.credit ?? `KAYNAK: ${SOURCE_LABEL[e.source]}`)}</span></div>
        <h2 class="headline" data-fit="headline" data-max="86" data-min="56" data-maxh="240">${escapeHtml(p.title)}</h2>
        <p class="why" data-fit="why" data-max="34" data-min="28" data-maxh="128">${escapeHtml(p.why)}</p>
        <ul class="facts">${facts}</ul>
        ${badges ? `<div class="badges">${badges}</div>` : ''}
        <span class="ai">${AI_TEXT}${p.image ? (isRealPhoto(p.image) ? ' · GÖRSEL TEMSİLİ' : ' · GÖRSEL: YAPAY ZEKÂ, TEMSİLİ') : ''}</span>
      </section>
    </main>`,
    EVENTS_CSS,
  );
}

export function eventsClosingHtml(): string {
  return page(
    `<main class="frame ev ev-end" data-box="closing">
      ${masthead('ETKİNLİK')}
      <section class="body">
        ${
          config.events.siteUrl
            ? `<p class="lead">Tüm liste ve bilet linkleri sitemizde<span style="color:var(--accent)">.</span></p>
        <span class="site">${escapeHtml(config.events.siteUrl)}</span>`
            : `<p class="lead">Bilet ve detaylar için etkinlik adını arat · Kaydet, arkadaşına gönder<span style="color:var(--accent)">.</span></p>`
        }
        <p class="note">Saat ve fiyatlar değişebilir; gitmeden önce etkinlik sayfasına bak.</p>
        <div class="ask"><b>Etkinliğini bize yaz.</b><span>Dernek, cami, konser, tiyatro: DM'den ${escapeHtml(config.brand.handle)}</span></div>
      </section>
      <span class="ai">${AI_TEXT}</span>
    </main>`,
    EVENTS_CSS,
  );
}

/** Monday: what is left of the week, day by day. */
export function weekListHtml(picks: EventPick[], from: string): string {
  const until = picks.reduce((max, p) => (shownDate(p, from) > max ? shownDate(p, from) : max), from);
  const rows = picks
    .map((p) => {
      const wd = fmt(shownDate(p, from), { weekday: 'short' }).replace(/\.$/, '');
      const where = [p.event.time, p.event.venue].filter(Boolean).join(' · ');
      return `<li><span class="wd">${escapeHtml(wd)}</span><span><span class="head">${escapeHtml(p.title)}</span><span class="where">${escNum(where)}</span></span></li>`;
    })
    .join('');
  return page(
    `<main class="frame ev ev-week" data-box="week">
      ${masthead(dateRange(from, until))}
      <div class="eyebrow">HAFTANIN GERİ KALANI</div>
      <h1 class="title">Bu hafta<span class="dot">.</span></h1>
      <ul class="days" data-fit="days" data-max="54" data-min="36" data-maxh="820">${rows}</ul>
      <footer class="footline"><span>${config.events.siteUrl ? `Linkler: <b>${escapeHtml(config.events.siteUrl)}</b>` : 'Bilet için etkinlik adını arat'}</span><span>${escapeHtml(config.brand.handle)}</span></footer>
      <span class="ai">${AI_TEXT}</span>
    </main>`,
    EVENTS_CSS,
  );
}

export function eventsSlides(picks: EventPick[], from: string): SlideSource[] {
  return [
    { name: '00-etkinlik-kapak', html: eventsCoverHtml(picks, from) },
    ...picks.map((p, i) => ({ name: `${pad(i + 1)}-etkinlik`, html: eventHtml(p, i, picks.length, from) })),
    { name: `${pad(picks.length + 1)}-etkinlik-kapanis`, html: eventsClosingHtml() },
  ];
}

/*
 * Feed carousel (1080×1350, 4:5): the same events as a permanent post on the
 * profile, in the profile's own look: charcoal, its orange, bold Montserrat
 * titles over Inter. Photo-led and quiet; no Instagram UI covers a feed post,
 * so the layout uses the full frame with an even margin.
 */
export const FEED_HEIGHT = 1350;

const FEED_CSS = `
html,body{height:${FEED_HEIGHT}px;background:#1C2024}
.fd{--bg:#1C2024;--bg2:#252A30;--fg:#F3F3F1;--soft:#B7BCC1;--dim:#7E848B;--or:#F07838;--rule:rgba(255,255,255,.12);
  position:relative;width:1080px;height:${FEED_HEIGHT}px;overflow:hidden;background:var(--bg);color:var(--fg);font-family:'Inter',sans-serif}
.fd .n{font-family:inherit;font-weight:inherit;font-size:1em;letter-spacing:inherit;font-variant-numeric:lining-nums tabular-nums}
.fd .bar{position:absolute;z-index:2;left:72px;right:72px;top:60px;display:flex;justify-content:space-between;align-items:center;font-family:'Montserrat',sans-serif;font-weight:700;font-size:22px;letter-spacing:.16em;text-shadow:0 1px 14px rgba(0,0,0,.45)}
.fd .bar .r{color:var(--or)}
.fd .img{position:absolute;background-size:cover;background-position:center}
.fd .ai{font-weight:500;font-size:17px;letter-spacing:.08em;color:var(--dim)}

.fd-cover .img{inset:0}
.fd-cover .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,32,36,.6) 0%,rgba(28,32,36,.05) 16%,rgba(28,32,36,.45) 22%,rgba(28,32,36,.88) 36%,#1C2024 56%)}
.fd-cover .body{position:absolute;z-index:1;left:72px;right:72px;bottom:60px;display:flex;flex-direction:column}
.fd-cover .eyebrow{font-family:'Montserrat',sans-serif;font-weight:700;font-size:24px;letter-spacing:.16em;color:var(--or);text-shadow:0 1px 12px rgba(0,0,0,.6)}
.fd-cover .title{margin-top:14px;font-family:'Montserrat',sans-serif;font-weight:800;font-size:116px;line-height:.98;letter-spacing:-.035em}
.fd-cover .toc{list-style:none;margin-top:40px}
.fd-cover .toc li{display:grid;grid-template-columns:150px minmax(0,1fr);column-gap:20px;align-items:baseline;padding:.5em 0;border-top:1.5px solid var(--rule)}
.fd-cover .toc .day{font-family:'Montserrat',sans-serif;font-weight:800;font-size:.72em;letter-spacing:.1em;color:var(--or);white-space:nowrap;font-variant-numeric:tabular-nums}
.fd-cover .toc .head{font-weight:500;line-height:1.2;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fd-cover .foot{display:flex;justify-content:space-between;align-items:center;margin-top:22px;padding-top:20px;border-top:1.5px solid var(--rule);font-weight:500;font-size:24px;color:var(--soft)}
.fd-cover .foot b{font-weight:700;color:var(--fg)}
.fd-cover .foot .go{font-family:'Montserrat',sans-serif;font-weight:700;color:var(--or)}
.fd-cover .ai{margin-top:14px}

.fd-item .img{left:0;top:0;width:1080px;height:720px}
.fd-item .img::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,32,36,.55) 0%,rgba(28,32,36,0) 26%,rgba(28,32,36,0) 72%,rgba(28,32,36,.6) 100%)}
.fd-item .date{position:absolute;z-index:1;left:72px;top:648px;display:flex;align-items:baseline;gap:14px;background:var(--or);color:#fff;padding:20px 28px 18px;font-family:'Montserrat',sans-serif;font-weight:800;font-variant-numeric:lining-nums}
.fd-item .date .wd,.fd-item .date .m{font-size:28px;letter-spacing:.14em}
.fd-item .date .d{font-size:56px;line-height:.8;letter-spacing:-.02em}
.fd-item .date small{font-weight:600;font-size:22px;letter-spacing:.02em;opacity:.92}
.fd-item .content{position:absolute;z-index:1;left:72px;right:72px;top:790px;bottom:56px;display:flex;flex-direction:column;overflow:hidden}
.fd-item .kicker{display:flex;justify-content:space-between;align-items:baseline;font-family:'Montserrat',sans-serif;font-weight:700;font-size:21px;letter-spacing:.16em;color:var(--or)}
.fd-item .kicker .src{font-family:'Inter',sans-serif;font-weight:500;font-size:18px;letter-spacing:.08em;color:var(--dim)}
.fd-item .headline{margin-top:14px;font-family:'Montserrat',sans-serif;font-weight:800;line-height:1.06;letter-spacing:-.025em;text-wrap:balance}
.fd-item .why{margin-top:12px;font-weight:400;line-height:1.36;color:var(--soft);text-wrap:pretty}
.fd-item .facts{list-style:none;margin-top:auto;display:flex;flex-direction:column;gap:12px}
.fd-item .facts li{display:flex;align-items:center;gap:16px;font-weight:500;font-size:27px;letter-spacing:-.005em}
.fd-item .facts li span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fd-item .facts li small{font-weight:400;color:var(--dim)}
.fd-item .facts svg{flex:none;width:28px;height:28px;fill:none;stroke:var(--or);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.fd-item .foot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px 16px;margin-top:20px;padding-top:16px;border-top:1.5px solid var(--rule)}
.fd-item .badges{display:flex;gap:10px}
.fd-item .badge{font-family:'Montserrat',sans-serif;font-weight:700;font-size:18px;letter-spacing:.1em;padding:7px 14px 6px;border:2px solid var(--or);color:var(--or);border-radius:40px;text-transform:uppercase}
.fd-item .badge.free{background:var(--or);color:#fff}
.fd-item .ai{margin-left:auto;white-space:nowrap}
.fd-item.noimg .plate{position:absolute;left:0;top:0;width:1080px;height:720px;background:var(--bg2);display:flex;align-items:center;justify-content:center}
.fd-item.noimg .plate svg{width:220px;height:220px;fill:none;stroke:#5A6067;stroke-width:1;stroke-linecap:round;stroke-linejoin:round}
`;

function eventFacts(p: EventPick): string {
  const e = p.event;
  const month = e.endDate ? fmt(e.endDate, { month: 'long' }) : '';
  const until = e.endDate ? `${Number(e.endDate.slice(8, 10))} ${month}'${/eylül|ekim/i.test(month) ? 'e' : 'a'} kadar` : '';
  return [
    `<li>${ICON.pin}<span>${escapeHtml(e.venue)}${e.district ? ` <small>· ${escapeHtml(e.district)}</small>` : ''}</span></li>`,
    e.time ? `<li>${ICON.clock}<span>${escNum(e.time)}${e.endDate ? ' <small>· her gün</small>' : ''}</span></li>` : e.endDate ? `<li>${ICON.clock}<span>${escNum(until)}</span></li>` : '',
    p.priceLabel ? `<li>${ICON.ticket}<span>${escNum(p.priceLabel)}</span></li>` : '',
  ].join('');
}

const feedBar = (right: string) =>
  `<header class="bar"><span>${escapeHtml(config.brand.wordmark)}</span><span class="r">${escNum(right)}</span></header>`;

export function feedCoverHtml(picks: EventPick[], from: string): string {
  const until = picks.reduce((max, p) => (shownDate(p, from) > max ? shownDate(p, from) : max), from);
  const cover = picks.find((p) => p.image);
  const toc = picks
    .map((p) => {
      const c = dateChip(shownDate(p, from));
      return `<li><span class="day">${c.weekday} ${c.day}</span><span class="head">${escapeHtml(p.title)}</span></li>`;
    })
    .join('');
  return page(
    `<main class="fd fd-cover" data-box="cover">
      ${cover ? `<div class="img" style="${photoStyle(cover)}"></div>` : ''}
      <div class="shade"></div>
      ${feedBar('ETKİNLİK')}
      <section class="body">
        <span class="eyebrow">HAFTALIK SEÇKİ · ${escNum(dateRange(from, until).toLocaleUpperCase('tr-TR'))}</span>
        <h1 class="title">Bu hafta<br>Berlin'de</h1>
        <ol class="toc" data-fit="toc" data-max="34" data-min="26" data-maxh="420">${toc}</ol>
        <footer class="foot"><span>${picks.length} etkinlik · <b>${escapeHtml(config.brand.handle)}</b></span><span class="go">Kaydır →</span></footer>
        <span class="ai">${AI_TEXT}${cover ? ' · GÖRSEL TEMSİLİ' : ''}</span>
      </section>
    </main>`,
    FEED_CSS,
  );
}

export function feedEventHtml(p: EventPick, index: number, total: number, from: string): string {
  const e = p.event;
  const chip = dateChip(shownDate(p, from));
  const month = e.endDate ? fmt(e.endDate, { month: 'long' }) : '';
  const until = e.endDate ? `${Number(e.endDate.slice(8, 10))} ${month}'${/eylül|ekim/i.test(month) ? 'e' : 'a'} kadar` : '';
  const badges = p.badges.map((b) => `<span class="badge${b === 'Ücretsiz' ? ' free' : ''}">${escapeHtml(b)}</span>`).join('');
  const top = p.image
    ? `<div class="img" style="${photoStyle(p)}"></div>`
    : `<div class="plate"><span class="typo">${CATEGORY_ICON[p.category]}</span></div>`;
  return page(
    `<main class="fd fd-item${p.image ? '' : ' noimg'}">
      ${top}
      ${feedBar(`${pad(index + 1)} / ${pad(total)}`)}
      <div class="date"><span class="wd">${chip.weekday}</span><span class="d">${chip.day}</span><span class="m">${chip.month}</span>${until ? `<small>· ${escNum(until)}</small>` : ''}</div>
      <section class="content" data-box="content">
        <div class="kicker"><span>${escapeHtml(p.category)}</span><span class="src">${escapeHtml(e.credit ?? `KAYNAK: ${SOURCE_LABEL[e.source]}`)}</span></div>
        <h2 class="headline" data-fit="headline" data-max="64" data-min="44" data-maxh="150">${escapeHtml(p.title)}</h2>
        <p class="why" data-fit="why" data-max="28" data-min="23" data-maxh="78">${escapeHtml(p.why)}</p>
        <ul class="facts">${eventFacts(p)}</ul>
        <div class="foot"><div class="badges">${badges}</div><span class="ai">${AI_TEXT}${p.image ? ' · GÖRSEL TEMSİLİ' : ''}</span></div>
      </section>
    </main>`,
    FEED_CSS,
  );
}

/** Cover plus one slide per event; Instagram allows at most 10 carousel items. */
export function carouselSlides(picks: EventPick[], from: string): SlideSource[] {
  const shown = picks.slice(0, 9);
  return [
    { name: 'k00-karusel-kapak', html: feedCoverHtml(shown, from), height: FEED_HEIGHT },
    ...shown.map((p, i) => ({ name: `k${pad(i + 1)}-karusel`, html: feedEventHtml(p, i, shown.length, from), height: FEED_HEIGHT })),
  ];
}
