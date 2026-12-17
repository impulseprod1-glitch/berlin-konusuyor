import { config } from '../config.ts';
import type { Category, Story } from '../editor.ts';
import { turkishDate } from '../time.ts';
import { readFileSync } from 'node:fs';
import { POOL_DIR } from '../images.ts';
import { fontFaceCss } from './fonts.ts';
import { SPONSOR_DIR, type Sponsor } from '../sponsor.ts';

/*
 * Design: a printed morning paper, not a social graphic. Monochrome paper
 * and ink, one vermilion accent, a serif for what is said and a grotesk for
 * the furniture around it. No agency photos: they cannot be licensed for
 * this. News slides may carry a background photo from our own pool
 * (assets/arkaplan/, see images.ts); without one they fall back to paper.
 *
 * Instagram draws its own UI over the top ~13 % and bottom ~15 % of a story,
 * so text stays between y=230 and y=1620; only decoration bleeds outside.
 */

export interface SlideSource {
  name: string;
  html: string;
  /** Viewport height; stories are 1920 (9:16), feed carousel slides 1350 (4:5). */
  height?: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Numbers set apart from the words: every run of digits (with its separators,
 * "20:00", "39,90", "15–19") in the condensed numeral face. Takes text that
 * is already escaped and leaves entities such as &#39; alone.
 */
export function num(escaped: string): string {
  return escaped.replace(/(?<!&#\d*)\d(?:[\d.,:/–-]*\d)?/g, (m) => `<span class="n">${m}</span>`);
}

/** escapeHtml + num, for labels that mix words and numbers. */
export const escNum = (text: string) => num(escapeHtml(text));

/*
 * EU AI Act Art. 50(4): AI-written news text published to inform the public
 * must say so unless a person reviews it before publication. The Telegram
 * step is only a veto, so every slide carries the note.
 */
export const AI_TEXT = 'METİN: YAPAY ZEKÂ DESTEKLİ';

const GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='320'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .6 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const BASE_CSS = `
:root{
  --ink:#141413; --ink-soft:#33312C; --paper:#F3EFE6; --paper-deep:#E8E2D5;
  --mute:#8A8377; --accent:#D63F27;
  --serif:'Fraunces',Georgia,serif; --sans:'Inter',system-ui,sans-serif;
  --num:'Big Shoulders Display','Inter',sans-serif;
}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden}
body{font-family:var(--sans);-webkit-font-smoothing:antialiased;font-kerning:normal;font-feature-settings:'kern','liga'}
.frame{position:relative;width:1080px;height:1920px;overflow:hidden;display:flex;flex-direction:column;padding:228px 84px 300px}
.frame::after{content:'';position:absolute;inset:0;background-image:${GRAIN};opacity:.07;pointer-events:none}
.masthead{position:relative;z-index:1;display:flex;justify-content:space-between;align-items:baseline;padding-bottom:26px;border-bottom:2px solid currentColor}
.wordmark{font-weight:700;font-size:25px;letter-spacing:.3em}
.masthead .right{font-weight:500;font-size:25px;letter-spacing:.08em;font-variant-numeric:tabular-nums}
.serif{font-family:var(--serif)}
/* Numbers: a condensed poster face, never the text faces. */
.n{font-family:var(--num);font-weight:800;letter-spacing:.01em;font-variant-numeric:lining-nums tabular-nums;font-size:1.18em;line-height:1}
.figure{display:flex;flex-direction:column;margin-bottom:40px}
.figure .value{font-family:var(--num);font-weight:900;font-size:210px;line-height:.86;letter-spacing:-.01em;color:var(--accent);font-variant-numeric:lining-nums;white-space:nowrap}
.figure .label{margin-top:18px;font-weight:600;font-size:38px;line-height:1.2;letter-spacing:-.005em;color:var(--ink-soft)}
`;

const FIT_SCRIPT = `
<script>
window.__ready = async () => {
  await document.fonts.ready;
  const overflow = [];
  for (const el of document.querySelectorAll('[data-fit]')) {
    const max = Number(el.dataset.max), min = Number(el.dataset.min), maxh = Number(el.dataset.maxh);
    let size = max;
    el.style.fontSize = size + 'px';
    while (el.scrollHeight > maxh && size > min) { size -= 2; el.style.fontSize = size + 'px'; }
    if (el.scrollHeight > maxh) overflow.push(el.dataset.fit);
  }
  return overflow;
};
</script>`;

/*
 * Fixed boxes (data-box) are checked after the text has been fitted: content
 * that still spills out of its box counts as overflow, like a data-fit block.
 */
const BOX_SCRIPT = `
<script>
{ const fit = window.__ready;
  window.__ready = async () => {
    const overflow = await fit();
    for (const el of document.querySelectorAll('[data-box]')) if (el.scrollHeight > el.clientHeight + 1) overflow.push(el.dataset.box);
    return overflow;
  };
}
</script>`;

export function page(body: string, css: string): string {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}${BASE_CSS}${css}</style></head><body>${body}${FIT_SCRIPT}${body.includes('data-box') ? BOX_SCRIPT : ''}</body></html>`;
}

const photoCache = new Map<string, string>();
export function photoDataUri(path: string, dir = POOL_DIR): string {
  let uri = photoCache.get(dir + path);
  if (!uri) {
    const lower = path.toLowerCase();
    const type = lower.endsWith('.png') ? 'png' : lower.endsWith('.webp') ? 'webp' : lower.endsWith('.svg') ? 'svg+xml' : 'jpeg';
    uri = `data:image/${type};base64,${readFileSync(dir + path).toString('base64')}`;
    photoCache.set(dir + path, uri);
  }
  return uri;
}

/*
 * Cover: same language as the photo slides – a Berlin photo under a heavy
 * shade, a large tightly set Inter title, and the table of contents.
 */
const COVER_CSS = `
.cover{background:#0d0d0f;color:#fff}
.cover::after{display:none}
.cover .photo{position:absolute;inset:0;z-index:0;background-size:cover;background-position:center}
.cover .shade{position:absolute;inset:0;z-index:0;background:linear-gradient(180deg,rgba(10,10,12,.7) 0%,rgba(10,10,12,.45) 22%,rgba(10,10,12,.6) 40%,rgba(10,10,12,.90) 62%,rgba(10,10,12,.96) 100%)}
.cover .masthead{border-bottom:0;padding-bottom:0}
.cover .wordmark{font-weight:800;font-size:28px}
.cover .masthead .right{font-size:26px;color:rgba(255,255,255,.75)}
.cover > *{position:relative;z-index:1}
.cover > .photo,.cover > .shade{position:absolute}
.dateline{display:flex;align-items:baseline;gap:18px;margin-top:64px}
.dateline .weekday{font-weight:700;font-size:30px;letter-spacing:.2em;text-transform:uppercase;color:var(--accent)}
.dateline .date{font-weight:600;font-size:30px;letter-spacing:.02em;color:rgba(255,255,255,.85)}
.title{text-shadow:0 4px 40px rgba(0,0,0,.4);font-weight:800;font-size:188px;line-height:.9;letter-spacing:-.055em;margin-top:22px;font-variation-settings:'opsz' 32}
.title .dot{color:var(--accent)}
.toc{list-style:none;margin-top:auto}
.toc li{display:grid;grid-template-columns:70px minmax(0,1fr);column-gap:6px;padding:.6em 0;border-top:1.5px solid rgba(255,255,255,.18)}
.toc .num{font-family:var(--num);font-weight:800;font-size:1.05em;line-height:1;color:var(--accent);padding-top:.05em;font-variant-numeric:tabular-nums}
.toc .cat{display:block;font-weight:700;font-size:.52em;letter-spacing:.2em;color:rgba(255,255,255,.55);margin-bottom:.3em}
.toc .head{font-weight:650;line-height:1.16;letter-spacing:-.015em;text-wrap:balance}
.footline{display:flex;justify-content:space-between;margin-top:34px;padding-top:22px;border-top:1.5px solid rgba(255,255,255,.18);font-weight:500;font-size:26px;letter-spacing:.02em;color:rgba(255,255,255,.65)}
.footline .cta{color:#fff;font-weight:700}
.cover .ai{margin-top:14px;align-self:flex-end;font-weight:500;font-size:24px;letter-spacing:.08em;color:rgba(255,255,255,.55)}
`;

export function coverHtml(stories: Story[], isoDate: string, label: string, image?: string, title = 'Günün özeti'): string {
  const { date, weekday } = turkishDate(isoDate);
  const [firstWord, ...rest] = title.split(' ');
  const toc = stories
    .map(
      (s, i) => `<li><span class="num">${pad(i + 1)}</span><span><span class="cat">${escapeHtml(s.category)}</span><span class="head">${escapeHtml(s.headline)}</span></span></li>`,
    )
    .join('');
  const photo = image ? `<div class="photo" style="background-image:url('${photoDataUri(image)}')"></div>` : '';
  return page(
    `<main class="frame cover">
      ${photo}<div class="shade"></div>
      <header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">${escNum(label)}</span></header>
      <div class="dateline"><span class="weekday">${escapeHtml(weekday)}</span><span class="date">${escNum(date)}</span></div>
      <h1 class="title">${escapeHtml(firstWord ?? '')}<br>${escapeHtml(rest.join(' '))}<span class="dot">.</span></h1>
      <ol class="toc" data-fit="cover-toc" data-max="40" data-min="30" data-maxh="720">${toc}</ol>
      <footer class="footline"><span>${stories.length} haber · ${escapeHtml(config.brand.handle)}</span><span class="cta">Okumak için dokun →</span></footer>
      <span class="ai">${AI_TEXT}</span>
    </main>`,
    COVER_CSS,
  );
}

const STORY_CSS = `
.story{background:var(--paper);color:var(--ink)}
.bignum{position:absolute;z-index:0;right:-40px;top:250px;font-family:var(--num);font-weight:900;font-size:1000px;line-height:.9;letter-spacing:-.02em;color:var(--paper-deep);font-variant-numeric:lining-nums}
.content{position:relative;z-index:1;margin-top:auto;display:flex;flex-direction:column}
.tags{display:flex;align-items:center;gap:22px;margin-bottom:38px}
.tag{font-weight:700;font-size:26px;letter-spacing:.24em;padding:12px 18px 11px 20px;border:2px solid var(--ink)}
.tag--BERLİN{background:var(--accent);border-color:var(--accent);color:var(--paper)}
.tag--ALMANYA{background:var(--ink);color:var(--paper)}
.tag--DÜNYA{background:transparent;color:var(--ink)}
.kicker{font-family:var(--serif);font-style:italic;font-size:36px;font-weight:400;color:var(--ink-soft);font-variation-settings:'opsz' 36}
.headline{font-family:var(--serif);font-weight:540;line-height:1.04;letter-spacing:-.016em;font-variation-settings:'opsz' 60,'SOFT' 0;text-wrap:balance}
.bar{width:104px;height:7px;background:var(--accent);margin:48px 0 40px}
.summary{font-weight:400;line-height:1.42;color:var(--ink-soft);text-wrap:pretty;font-variation-settings:'opsz' 28}
.meta{display:flex;justify-content:space-between;align-items:baseline;gap:24px;margin-top:56px;padding-top:24px;border-top:1.5px solid rgba(20,20,19,.18);font-weight:500;font-size:28px;letter-spacing:.04em;color:var(--mute)}
.meta b{font-weight:600;color:var(--ink-soft)}
.story .ai{margin-top:14px;align-self:flex-end;font-weight:500;font-size:24px;letter-spacing:.08em;color:var(--mute)}
`;

/*
 * Photo slide: the picture fills the frame, a dark gradient rises from the
 * bottom and the text sits on it in white. Set in Inter throughout – a heavy,
 * tightly tracked headline and a large summary, sized for reading on a phone.
 */
const PHOTO_CSS = `
.photo-slide{background:#0d0d0f;color:#fff}
.photo-slide::after{display:none}
.photo{position:absolute;inset:0;z-index:0;background-size:cover;background-position:center}
.shade{position:absolute;inset:0;z-index:0;background:linear-gradient(180deg,rgba(10,10,12,.6) 0%,rgba(10,10,12,.05) 16%,rgba(10,10,12,0) 26%,rgba(10,10,12,.42) 40%,rgba(10,10,12,.85) 56%,rgba(10,10,12,.95) 70%,rgba(10,10,12,.97) 100%)}
.photo-slide .masthead{border-bottom:0;padding-bottom:0}
.photo-slide .wordmark{font-weight:800;font-size:28px;text-shadow:0 1px 12px rgba(0,0,0,.35)}
.photo-slide .masthead .right{font-size:26px;text-shadow:0 1px 12px rgba(0,0,0,.35)}
.photo-slide .content{position:relative;z-index:1;margin-top:auto;display:flex;flex-direction:column}
.photo-slide .label{align-self:flex-start;display:inline-flex;align-items:center;gap:14px;margin-bottom:20px;padding:11px 20px 12px 16px;background:#111;font-weight:800;font-size:29px;letter-spacing:.01em;color:#fff}
.photo-slide .label i{width:14px;height:14px;background:var(--band)}
/* Manşet: white Anton on the photo; colour only in the label, so the eye rests on the words. */
.photo-slide .headline{font-family:'Anton',var(--sans);font-weight:400;line-height:1.13;letter-spacing:.004em;color:#fff;text-shadow:0 2px 28px rgba(0,0,0,.55);text-wrap:balance}
.photo-slide .headline .nb{white-space:nowrap}
.photo-slide .rule{width:88px;height:6px;margin:34px 0 30px;background:var(--band)}
.photo-slide .summary{max-width:880px;font-weight:420;line-height:1.42;letter-spacing:0;color:rgba(255,255,255,.88);text-wrap:pretty}
.photo-slide .meta{display:flex;justify-content:space-between;gap:24px;margin-top:46px;padding-top:22px;border-top:1.5px solid rgba(255,255,255,.3);font-weight:500;font-size:26px;letter-spacing:.02em;color:rgba(255,255,255,.72)}
.photo-slide .meta b{font-weight:600;color:#fff}
.photo-slide .figure .value{font-family:'Anton',var(--sans);font-weight:400;letter-spacing:-.01em;line-height:1;color:#fff;text-shadow:0 4px 40px rgba(0,0,0,.45)}
.photo-slide .figure{margin-bottom:34px}
.photo-slide .figure .label{color:rgba(255,255,255,.88)}
.photo-slide .ai{margin-top:14px;align-self:flex-end;font-weight:500;font-size:24px;letter-spacing:.08em;color:rgba(255,255,255,.7)}
`;

/** The key number, when the story has one: it takes room from the headline. */
function figureHtml(story: Story): string {
  if (!story.figure) return '';
  return `<div class="figure"><span class="value" data-fit="figure" data-max="260" data-min="150" data-maxh="230">${escapeHtml(story.figure.value)}</span><span class="label">${escapeHtml(story.figure.label)}</span></div>`;
}

/** Category accent (label square and the rule under the headline): Berlin red, Germany blue, world yellow. */
export const BAND: Record<Category, { bg: string; ink: string }> = {
  BERLİN: { bg: '#E0452C', ink: '#fff' },
  ALMANYA: { bg: '#4C7DFF', ink: '#fff' },
  DÜNYA: { bg: '#F2C230', ink: '#141413' },
};

const CATEGORY_NAME: Record<Category, string> = { BERLİN: 'Berlin', ALMANYA: 'Almanya', DÜNYA: 'Dünya' };

/** "Berlin · Ulaşım": the category, then the kicker. */
const labelOf = (story: Story) => (story.kicker ? `${CATEGORY_NAME[story.category]} · ${story.kicker}` : CATEGORY_NAME[story.category]);

/** "S-Bahn", "Mietpreis-Bremse": never broken at the hyphen. */
const keepHyphenated = (html: string) => html.replace(/[^\s<>]+-[^\s<>]+/g, (w) => `<span class="nb">${w}</span>`);

function photoStoryHtml(story: Story, image: string, index: number, total: number, date: string): string {
  const headlineMax = story.figure ? 300 : 540;
  return page(
    `<main class="frame photo-slide" style="--band:${BAND[story.category].bg};--band-ink:${BAND[story.category].ink}">
      <div class="photo" style="background-image:url('${photoDataUri(image)}')"></div>
      <div class="shade"></div>
      <header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">${num(`${pad(index + 1)} / ${pad(total)}`)}</span></header>
      <section class="content">
        <span class="label"><i></i>${escapeHtml(labelOf(story))}</span>
        ${figureHtml(story)}
        <h2 class="headline" data-fit="headline" data-max="${story.figure ? 74 : 88}" data-min="${story.figure ? 58 : 66}" data-maxh="${headlineMax}">${keepHyphenated(escapeHtml(story.headline))}</h2>
        <div class="rule"></div>
        <p class="summary" data-fit="summary" data-max="44" data-min="36" data-maxh="360">${escapeHtml(story.summary)}</p>
        <footer class="meta"><span>Kaynak: <b>${escapeHtml(story.sources.join(' · '))}</b></span><span>${escapeHtml(date)}</span></footer>
        <span class="ai">${AI_TEXT} · GÖRSEL: YAPAY ZEKÂ</span>
      </section>
    </main>`,
    PHOTO_CSS,
  );
}

export function storyHtml(story: Story, index: number, total: number, isoDate: string): string {
  const { date } = turkishDate(isoDate);
  if (story.image) return photoStoryHtml(story, story.image, index, total, date);
  const category: Category = story.category;
  const headlineMax = story.figure ? 320 : 560;
  return page(
    `<main class="frame story">
      <div class="bignum" aria-hidden="true">${pad(index + 1)}</div>
      <header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">${num(`${pad(index + 1)} / ${pad(total)}`)}</span></header>
      <section class="content">
        <div class="tags"><span class="tag tag--${category}">${escapeHtml(category)}</span><span class="kicker">${escapeHtml(story.kicker)}</span></div>
        ${figureHtml(story)}
        <h2 class="headline" data-fit="headline" data-max="${story.figure ? 80 : 100}" data-min="58" data-maxh="${headlineMax}">${escapeHtml(story.headline)}</h2>
        <div class="bar"></div>
        <p class="summary" data-fit="summary" data-max="40" data-min="30" data-maxh="400">${escapeHtml(story.summary)}</p>
        <footer class="meta"><span>Kaynak: <b>${escapeHtml(story.sources.join(' · '))}</b></span><span>${escapeHtml(date)}</span></footer>
        <span class="ai">${AI_TEXT}</span>
      </section>
    </main>`,
    STORY_CSS,
  );
}

/*
 * Sponsor slide: last in the edition, on paper so it never passes for a news
 * slide, labelled as an ad at the top and the bottom (MStV §22: clearly
 * recognisable and separated from the editorial content).
 */
const SPONSOR_CSS = `
.sponsor{background:var(--paper);color:var(--ink)}
.sponsor .masthead .right{font-weight:700;letter-spacing:.2em;color:var(--accent)}
.sponsor .body{position:relative;z-index:1;margin:auto 0;display:flex;flex-direction:column;align-items:center;text-align:center}
.sponsor .eyebrow{align-self:stretch;display:flex;align-items:center;justify-content:center;gap:24px;white-space:nowrap;font-weight:800;font-size:38px;letter-spacing:.2em;color:var(--ink)}
.sponsor .eyebrow::before,.sponsor .eyebrow::after{content:'';flex:0 1 90px;min-width:24px;height:4px;background:var(--accent)}
.sponsor .logo{margin:64px 0 56px;max-width:720px;max-height:280px;object-fit:contain}
.sponsor .brand{font-weight:800;font-size:72px;letter-spacing:-.03em;line-height:1}
.sponsor .message{margin-top:40px;font-weight:450;font-size:46px;line-height:1.3;color:var(--ink-soft);text-wrap:balance}
.sponsor .address{margin-top:48px;font-weight:700;font-size:44px;letter-spacing:.01em;color:var(--accent)}
.sponsor .badge{position:relative;z-index:1;align-self:center;font-weight:800;font-size:34px;letter-spacing:.24em;padding:18px 30px 16px 34px;border:3px solid var(--ink)}
.sponsor.offer .body{margin:56px 0 auto}
.sponsor.offer .logo{margin:36px 0 32px;max-width:520px;max-height:140px}
.sponsor.offer .deal{padding:40px 40px 44px}
.sponsor.offer .deal .big{font-size:170px}
.sponsor .deal{width:100%;border-radius:36px;padding:52px 40px 56px;color:#fff;display:flex;flex-direction:column;align-items:center}
.sponsor .deal .top{font-weight:800;font-size:34px;letter-spacing:.22em}
.sponsor .deal .big{margin-top:6px;font-family:var(--num);font-weight:900;font-size:220px;letter-spacing:-.01em;line-height:1;font-variant-numeric:tabular-nums}
.sponsor .deal .sub{margin-top:10px;font-weight:600;font-size:38px;opacity:.92}
.sponsor .code{margin-top:44px;display:flex;flex-direction:column;align-items:center;gap:6px;border:4px dashed var(--ink);border-radius:24px;padding:22px 40px 24px}
.sponsor .code span{font-weight:800;font-size:28px;letter-spacing:.2em;color:var(--accent)}
.sponsor .code b{font-weight:900;font-size:60px;letter-spacing:.05em;line-height:1.1}
.sponsor .code small{font-weight:500;font-size:28px;color:var(--ink-soft)}
.sponsor.offer .message{margin-top:32px;font-size:36px}
.sponsor.offer .address{margin-top:24px}
.sponsor.offer .code{margin-top:32px}
.sponsor .note{position:relative;z-index:1;margin-top:22px;text-align:center;font-weight:500;font-size:26px;letter-spacing:.04em;color:var(--mute)}
/* Photo card: the week's destination fills the frame, the offer sits on a white card. */
.sponsor.trip{background:#111;color:#fff}
.sponsor.trip .photo{position:absolute;inset:0;z-index:0;background-size:cover;background-position:center}
.sponsor.trip .masthead{border-bottom:0;padding-bottom:0}
.sponsor.trip .masthead .wordmark,.sponsor.trip .masthead .right{text-shadow:0 1px 14px rgba(0,0,0,.4)}
.sponsor.trip .masthead .right{color:#fff}
.sponsor.trip .shade{position:absolute;inset:0;z-index:0;background:linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,0) 22%,rgba(0,0,0,0) 40%,rgba(0,0,0,.35) 58%,rgba(0,0,0,.82) 100%)}
.sponsor.trip .place{position:relative;z-index:1;margin-top:34px;align-self:flex-start;display:flex;align-items:center;gap:14px;font-weight:700;font-size:34px;letter-spacing:.01em;text-shadow:0 1px 14px rgba(0,0,0,.5)}
.sponsor.trip .place::before{content:'';width:14px;height:14px;border-radius:50%;background:var(--deal);box-shadow:0 0 0 5px rgba(255,255,255,.85)}
.sponsor.trip .card{position:relative;z-index:1;margin-top:auto;background:#fff;color:var(--ink);border-radius:40px;padding:44px 52px 46px;display:flex;flex-direction:column;box-shadow:0 30px 80px rgba(0,0,0,.35)}
.sponsor.trip .card .head{display:flex;justify-content:space-between;align-items:center;gap:24px}
.sponsor.trip .card .logo{margin:0;max-width:340px;max-height:84px;object-fit:contain;object-position:left center}
.sponsor.trip .card .eyebrow{display:block;align-self:auto;font-size:22px;letter-spacing:.18em;color:var(--mute)}
.sponsor.trip .card .eyebrow::before,.sponsor.trip .card .eyebrow::after{display:none}
.sponsor.trip .card .top{margin-top:34px;font-weight:800;font-size:32px;letter-spacing:.16em;color:var(--deal)}
.sponsor.trip .card .price{display:flex;align-items:baseline;gap:18px;flex-wrap:wrap}
.sponsor.trip .card .big{font-family:'Anton',var(--sans);font-weight:400;font-size:150px;line-height:1.05;letter-spacing:.005em;color:var(--deal);font-variant-numeric:tabular-nums}
.sponsor.trip .card .sub{font-weight:600;font-size:34px;color:var(--ink-soft)}
.sponsor.trip .card .message{margin-top:14px;font-size:36px;line-height:1.32;color:var(--ink-soft);text-wrap:pretty}
.sponsor.trip .card .foot{margin-top:30px;padding-top:26px;border-top:2px solid var(--paper-deep);display:flex;justify-content:space-between;align-items:center;gap:24px}
.sponsor.trip .card .code{margin:0;align-items:flex-start;border:3px dashed var(--deal);border-radius:20px;padding:12px 24px 14px}
.sponsor.trip .card .code span{font-size:20px;color:var(--deal)}
.sponsor.trip .card .code b{font-size:40px}
.sponsor.trip .card .code small{display:none}
.sponsor.trip .card .address{margin:0;font-size:38px;color:var(--ink)}
.sponsor.trip .note{color:rgba(255,255,255,.78);margin-top:24px;text-shadow:0 1px 10px rgba(0,0,0,.5)}
`;

export const AD_LABEL = 'ANZEIGE · REKLAM';

const SPONSOR_WORDS = {
  tr: { label: AD_LABEL, eyebrow: 'BU BÜLTENİN SPONSORU', note: 'Reklam içeriğidir. Haberlerimiz sponsordan bağımsızdır.', code: 'İNDİRİM KODU', codeHint: 'Ödeme sayfasında bu kodu gir' },
  de: { label: 'ANZEIGE', eyebrow: 'SPONSOR DIESER AUSGABE', note: 'Anzeige. Unsere Nachrichten sind unabhängig vom Sponsor.', code: 'RABATTCODE', codeHint: 'Beim Bezahlen eingeben' },
} as const;

export function sponsorHtml(sponsor: Sponsor): string {
  const words = SPONSOR_WORDS[sponsor.dil];
  const deal = sponsor.kampanya;
  if (deal?.gorsel) return tripSponsorHtml(sponsor, deal, words);
  const dealHtml = deal
    ? `<div class="deal" style="background:${deal.renk ?? 'var(--accent)'}">
          ${deal.ust ? `<span class="top">${escapeHtml(deal.ust)}</span>` : ''}
          <span class="big">${escapeHtml(deal.vurgu)}</span>
          ${deal.alt ? `<span class="sub">${escapeHtml(deal.alt)}</span>` : ''}
        </div>
        ${deal.kod ? `<div class="code"><span>${words.code}</span><b>${escapeHtml(deal.kod)}</b><small>${words.codeHint}</small></div>` : ''}`
    : '';
  return page(
    `<main class="frame sponsor${deal ? ' offer' : ''}" lang="${sponsor.dil}">
      <header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">${words.label}</span></header>
      <section class="body">
        <span class="eyebrow">${words.eyebrow}</span>
        <img class="logo" src="${photoDataUri(sponsor.logo, SPONSOR_DIR)}" alt="${escapeHtml(sponsor.marka)}">
        ${sponsor.isimGoster ? `<span class="brand">${escapeHtml(sponsor.marka)}</span>` : ''}
        ${dealHtml}
        <p class="message">${escapeHtml(sponsor.mesaj)}</p>
        ${sponsor.adres ? `<span class="address">${escapeHtml(sponsor.adres)}</span>` : ''}
      </section>
      <span class="badge">${words.label}</span>
      <p class="note">${words.note}</p>
    </main>`,
    SPONSOR_CSS,
  );
}

/** Photo card for a campaign with a destination photo; the ad label stays in the masthead and the note. */
function tripSponsorHtml(
  sponsor: Sponsor,
  deal: NonNullable<Sponsor['kampanya']>,
  words: (typeof SPONSOR_WORDS)[keyof typeof SPONSOR_WORDS],
): string {
  return page(
    `<main class="frame sponsor trip" lang="${sponsor.dil}" style="--deal:${deal.renk ?? 'var(--accent)'}">
      <div class="photo" style="background-image:url('${photoDataUri(deal.gorsel!, SPONSOR_DIR)}')"></div>
      <div class="shade"></div>
      <header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">${words.label}</span></header>
      ${deal.yer ? `<span class="place">${escapeHtml(deal.yer)}</span>` : ''}
      <section class="card">
        <div class="head">
          <img class="logo" src="${photoDataUri(sponsor.logo, SPONSOR_DIR)}" alt="${escapeHtml(sponsor.marka)}">
          <span class="eyebrow">${words.eyebrow}</span>
        </div>
        ${deal.ust ? `<span class="top">${escapeHtml(deal.ust)}</span>` : ''}
        <div class="price"><span class="big">${escapeHtml(deal.vurgu)}</span>${deal.alt ? `<span class="sub">${escapeHtml(deal.alt)}</span>` : ''}</div>
        <p class="message">${escapeHtml(sponsor.mesaj)}</p>
        <div class="foot">
          ${deal.kod ? `<div class="code"><span>${words.code}</span><b>${escapeHtml(deal.kod)}</b></div>` : ''}
          ${sponsor.adres ? `<span class="address">${escapeHtml(sponsor.adres)}</span>` : ''}
        </div>
      </section>
      <p class="note">${words.note}</p>
    </main>`,
    SPONSOR_CSS,
  );
}

export function editionSlides(
  stories: Story[],
  isoDate: string,
  label = 'Sabah Bülteni',
  coverImage?: string,
  title = 'Günün özeti',
  sponsor?: Sponsor,
  /** Weather slide (see hava.ts): right after the cover, outside the story count. */
  weather?: string,
): SlideSource[] {
  return [
    { name: '00-cover', html: coverHtml(stories, isoDate, label, coverImage, title) },
    ...(weather ? [{ name: '00-hava', html: weather }] : []),
    ...stories.map((story, i) => ({ name: `${pad(i + 1)}-story`, html: storyHtml(story, i, stories.length, isoDate) })),
    ...(sponsor ? [{ name: `${pad(stories.length + 1)}-sponsor`, html: sponsorHtml(sponsor) }] : []),
  ];
}

/*
 * Weekly question: the poll sticker cannot be added through the API, so this
 * slide leaves a clear band in the middle where the editor places it by hand.
 */
const POLL_CSS = `
.poll{background:var(--paper);color:var(--ink)}
.poll .eyebrow{margin-top:70px;font-weight:700;font-size:30px;letter-spacing:.06em;color:var(--accent)}
.poll .question{margin-top:26px;font-family:var(--serif);font-weight:560;line-height:1.04;letter-spacing:-.02em;font-variation-settings:'opsz' 72;text-wrap:balance}
.poll .sticker-zone{flex:1;min-height:420px}
.poll .context{font-weight:450;font-size:32px;line-height:1.4;color:var(--ink-soft);text-wrap:pretty}
.poll .meta{display:flex;justify-content:space-between;margin-top:36px;padding-top:22px;border-top:1.5px solid rgba(20,20,19,.18);font-weight:500;font-size:28px;color:var(--mute)}
.poll .ai{margin-top:14px;align-self:flex-end;font-weight:500;font-size:24px;letter-spacing:.08em;color:var(--mute)}
`;

export function pollHtml(question: string, context: string, isoDate: string): string {
  const { date } = turkishDate(isoDate);
  return page(
    `<main class="frame poll">
      <header class="masthead"><span class="wordmark">${escapeHtml(config.brand.wordmark)}</span><span class="right">${escNum(date)}</span></header>
      <div class="eyebrow">Haftanın sorusu</div>
      <h1 class="question" data-fit="question" data-max="96" data-min="64" data-maxh="420">${escapeHtml(question)}</h1>
      <div class="sticker-zone"></div>
      <p class="context" data-fit="context" data-max="32" data-min="26" data-maxh="140">${escapeHtml(context)}</p>
      <footer class="meta"><span>Oyla, sonucu hemen gör</span><span>${escapeHtml(config.brand.handle)}</span></footer>
      <span class="ai">${AI_TEXT}</span>
    </main>`,
    POLL_CSS,
  );
}
