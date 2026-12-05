import { config, SLOTS, type Slot } from '../config.ts';
import type { Category, Story } from '../editor.ts';
import { turkishDate } from '../time.ts';
import { pickBackground } from './backgrounds.ts';
import { fontFaceCss } from './fonts.ts';

/*
 * Design language: a campaign poster, not a newspaper. Black and off-white,
 * heavy condensed type, generous negative space, one accent per slide.
 * Turkish heritage stays a quiet signature: a small Seljuk eight-pointed
 * star beside the wordmark, çini turquoise and Ottoman red as the only
 * colours. Nothing else decorates the slide.
 *
 * Optional full-bleed backgrounds come from the Google Flow library
 * (backgrounds.ts); a dark gradient keeps text legible on any image.
 *
 * Instagram draws its own UI over the top ~13 % and bottom ~15 % of a story,
 * so text stays between y=230 and y=1620; only decoration bleeds outside.
 */

export interface SlideSource {
  name: string;
  html: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

const svg = (markup: string) => `url("data:image/svg+xml;utf8,${encodeURIComponent(markup)}")`;

/** Seljuk eight-pointed star, line only. */
const STAR = (color: string, stroke = 3) =>
  `<svg viewBox='-100 -100 200 200' xmlns='http://www.w3.org/2000/svg'><g fill='none' stroke='${color}' stroke-width='${stroke}'><rect x='-70' y='-70' width='140' height='140'/><rect x='-70' y='-70' width='140' height='140' transform='rotate(45)'/><circle r='38'/><rect x='-26' y='-26' width='52' height='52' transform='rotate(45)'/></g></svg>`;

const BASE_CSS = `
:root{
  --ink:#0B0B0C; --paper:#F5F3EE; --mute:rgba(245,243,238,.62); --line:rgba(245,243,238,.22);
  --turkuaz:#00A19B; --kirmizi:#D7262E;
  --display:'Archivo',system-ui,sans-serif; --sans:'Inter',system-ui,sans-serif;
}
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:var(--ink)}
body{font-family:var(--sans);color:var(--paper);-webkit-font-smoothing:antialiased;font-kerning:normal}
.frame{position:relative;width:1080px;height:1920px;overflow:hidden;display:flex;flex-direction:column;padding:200px 96px 300px}
.bg{position:absolute;inset:0;background-size:cover;background-position:center;z-index:0}
.bg::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(11,11,12,.55) 0%,rgba(11,11,12,0) 16%,rgba(11,11,12,0) 36%,rgba(11,11,12,.85) 56%,#0B0B0C 70%)}
.cover .bg::after{background:linear-gradient(180deg,rgba(11,11,12,.6) 0%,rgba(11,11,12,.15) 20%,rgba(11,11,12,.5) 34%,rgba(11,11,12,.9) 50%,#0B0B0C 62%)}
.masthead,.content,.cover-body{position:relative;z-index:1}
.masthead{display:flex;justify-content:space-between;align-items:center}
.wordmark{font-family:var(--display);font-weight:800;font-stretch:80%;font-size:30px;letter-spacing:.14em}
.masthead .right{font-weight:600;font-size:24px;letter-spacing:.12em;color:var(--mute);font-variant-numeric:tabular-nums}
.wordmark{display:flex;align-items:center;gap:14px}
.mark{display:block;width:34px;height:34px}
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

// lang="tr" makes text-transform:uppercase turn i into İ.
function page(body: string, css: string): string {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}${BASE_CSS}${css}</style></head><body>${body}${FIT_SCRIPT}</body></html>`;
}

const wordmark = () =>
  `<span class="wordmark"><span class="mark" aria-hidden="true">${STAR('#00A19B', 9)}</span>${escapeHtml(config.brand.wordmark)}</span>`;

const background = (dataUri: string | null) => (dataUri ? `<div class="bg" style="background-image:url('${dataUri}')"></div>` : '');

const COVER_CSS = `
.cover-body{flex:1;display:flex;flex-direction:column}
.dateline{display:flex;justify-content:space-between;align-items:baseline;margin-top:72px;font-weight:600;font-size:28px;letter-spacing:.16em;text-transform:uppercase}
.dateline .weekday{color:var(--mute)}
.title{font-family:var(--display);font-weight:900;font-stretch:62%;text-transform:uppercase;font-size:244px;line-height:.86;letter-spacing:-.01em;margin-top:40px}
.title .l2{display:block;color:var(--turkuaz)}
.title .dot{color:var(--kirmizi)}
.toc{list-style:none;margin-top:auto}
.toc li{display:grid;grid-template-columns:92px minmax(0,1fr);padding:.55em 0;border-top:2px solid var(--line)}
.toc li:last-child{border-bottom:2px solid var(--line)}
.toc .num{font-weight:600;font-size:.7em;padding-top:.3em;color:var(--mute);font-variant-numeric:tabular-nums}
.toc .cat{display:block;font-weight:700;font-size:.48em;letter-spacing:.2em;color:var(--mute);margin-bottom:.3em}
.toc .head{font-family:var(--display);font-weight:700;font-stretch:88%;line-height:1.1;text-wrap:balance}
.footline{display:flex;justify-content:space-between;margin-top:36px;font-weight:600;font-size:24px;letter-spacing:.06em;color:var(--mute)}
.footline .cta{color:var(--paper)}
`;

export function coverHtml(stories: Story[], isoDate: string, slot: Slot, opts: { sample?: boolean } = {}): string {
  const { date, weekday } = turkishDate(isoDate);
  const label = opts.sample ? 'TASARIM ÖRNEĞİ' : slot.label;
  const toc = stories
    .map(
      (s, i) =>
        `<li><span class="num">${pad(i + 1)}</span><span><span class="cat">${escapeHtml(s.category)} · ${escapeHtml(s.kicker)}</span><span class="head">${escapeHtml(s.headline)}</span></span></li>`,
    )
    .join('');
  return page(
    `<main class="frame cover">
      ${background(pickBackground(slot.id, `kapak-${isoDate}`))}
      <header class="masthead">${wordmark()}<span class="right">${escapeHtml(label)}</span></header>
      <div class="cover-body">
        <div class="dateline"><span class="weekday">${escapeHtml(weekday)}</span><span>${escapeHtml(date)}</span></div>
        <h1 class="title">${escapeHtml(slot.title[0])}<span class="l2">${escapeHtml(slot.title[1])}<span class="dot">.</span></span></h1>
        <ol class="toc" data-fit="cover-toc" data-max="38" data-min="28" data-maxh="720">${toc}</ol>
        <footer class="footline"><span>${stories.length} haber · ${escapeHtml(config.brand.handle)}</span><span class="cta">Dokun →</span></footer>
      </div>
    </main>`,
    COVER_CSS,
  );
}

const CATEGORY_COLOR: Record<Category, string> = {
  BERLİN: 'var(--kirmizi)',
  ALMANYA: 'var(--paper)',
  DİASPORA: 'var(--turkuaz)',
  DÜNYA: 'var(--paper)',
};

const STORY_CSS = `
.content{margin-top:auto;display:flex;flex-direction:column}
.tags{display:flex;align-items:baseline;gap:18px;margin-bottom:34px}
.tag{font-weight:800;font-size:24px;letter-spacing:.2em}
.kicker{font-weight:700;font-size:26px;letter-spacing:.14em;text-transform:uppercase;color:var(--mute)}
.headline{font-family:var(--display);font-weight:800;font-stretch:72%;line-height:.98;letter-spacing:-.005em;text-wrap:balance}
.bar{display:flex;gap:8px;margin:44px 0 38px}
.bar i{display:block;height:6px;width:64px;background:var(--turkuaz)}
.bar i:nth-child(2){width:16px;background:var(--kirmizi)}
.summary{font-weight:400;line-height:1.5;max-width:820px;color:rgba(245,243,238,.86);text-wrap:pretty}
.meta{display:flex;justify-content:space-between;align-items:baseline;gap:24px;margin-top:52px;padding-top:24px;border-top:2px solid var(--line);font-weight:500;font-size:22px;letter-spacing:.04em;color:var(--mute)}
.meta b{font-weight:700;color:var(--paper)}
`;

export function storyHtml(story: Story, index: number, total: number, isoDate: string, slot: Slot): string {
  const { date } = turkishDate(isoDate);
  const category: Category = story.category;
  const bg = pickBackground(slot.id, story.headline);
  return page(
    `<main class="frame story${bg ? ' has-bg' : ''}">
      ${background(bg)}
      <header class="masthead">${wordmark()}<span class="right">${pad(index + 1)} / ${pad(total)}</span></header>
      <section class="content">
        <div class="tags"><span class="tag" style="color:${CATEGORY_COLOR[category]}">${escapeHtml(category)}</span><span class="kicker">${escapeHtml(story.kicker)}</span></div>
        <h2 class="headline" data-fit="headline" data-max="104" data-min="60" data-maxh="460">${escapeHtml(story.headline)}</h2>
        <div class="bar" aria-hidden="true"><i></i><i></i></div>
        <p class="summary" data-fit="summary" data-max="36" data-min="28" data-maxh="320">${escapeHtml(story.summary)}</p>
        <footer class="meta"><span>Kaynak: <b>${escapeHtml(story.sources.join(' · '))}</b></span><span>${escapeHtml(date)} · ${escapeHtml(slot.title[0])}</span></footer>
      </section>
    </main>`,
    STORY_CSS,
  );
}

export function editionSlides(stories: Story[], isoDate: string, slot: Slot = SLOTS.sabah, opts: { sample?: boolean } = {}): SlideSource[] {
  return [
    { name: '00-cover', html: coverHtml(stories, isoDate, slot, opts) },
    ...stories.map((story, i) => ({ name: `${pad(i + 1)}-story`, html: storyHtml(story, i, stories.length, isoDate, slot) })),
  ];
}
