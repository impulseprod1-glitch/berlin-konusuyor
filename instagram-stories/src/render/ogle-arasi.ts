import { escapeHtml } from './templates.ts';
import { motionPage, type MotionScene } from './motion.ts';
import { turkishDate } from '../time.ts';

/*
 * "Öğle arası Berlin", drawn as a U-Bahn line (the same picture as the site's
 * mobile menu): each Berlin note is a station named after its district, and a
 * red train rides down the line, stopping at the note that is being read.
 *
 * Everything is on screen from the very first frame – the old version opened
 * on an empty page and the first note was readable only after 3.5 s, by which
 * time most viewers had tapped on. Motion now only guides the reading.
 */

export interface Bubble {
  /** District, e.g. "Neukölln". */
  district: string;
  text: string;
}

export const OGLE_SECONDS = 12;

/** Instagram draws its own header over the top 250 px and the reply bar over the bottom 340 px. */
const SAFE_TOP = 250;
const SAFE_BOTTOM = 340;
/** Vertical distance between stations inside the stage. */
const STEP = 270;
const FIRST = 34;
const TRAIN_H = 92;
/** Reading time per note; afterwards everything stays lit until the end. */
const READ_UNTIL = 10.8;

const CSS = `
body{background:#F4F4EF;padding:${SAFE_TOP}px 90px ${SAFE_BOTTOM}px}
h1{font-family:Fraunces;font-weight:600;font-size:150px;line-height:.92;letter-spacing:-.03em;margin-top:44px}
h1 .city{color:var(--accent)}
.stage{position:relative;flex:1;margin-top:56px}
.line{position:absolute;left:30px;width:14px;background:var(--ink);border-radius:7px}
.end{position:absolute;left:12px;width:50px;height:14px;background:var(--ink);border-radius:7px}
.st{position:absolute;left:0;width:74px;height:74px;border-radius:50%;background:#fff;border:12px solid var(--ink)}
.note{position:absolute;left:130px;right:0}
.note .d{font-size:34px;font-weight:700;color:var(--accent)}
.note .t{font-family:Fraunces;font-size:58px;font-weight:600;line-height:1.08;letter-spacing:-.01em;margin-top:8px}
.train{position:absolute;left:9px;top:0;width:56px;height:${TRAIN_H}px;border-radius:26px 26px 12px 12px;background:var(--accent);border:6px solid var(--ink);z-index:2}
.train::before,.train::after{content:'';position:absolute;left:11px;width:22px;height:16px;border-radius:4px;background:#fff}
.train::before{top:14px}.train::after{top:40px}
.foot{margin-top:24px}
`;

export function ogleScene(bubbles: Bubble[], isoDate: string, time = '12:30'): MotionScene {
  const { date } = turkishDate(isoDate);
  const shown = bubbles.slice(0, 3);
  const turn = READ_UNTIL / Math.max(1, shown.length);
  const stationY = shown.map((_, i) => FIRST + i * STEP);
  const terminus = (stationY.at(-1) ?? FIRST) + STEP - 70;

  const notes = shown
    .map((b, i) => {
      const y = stationY[i]!;
      const from = (i * turn).toFixed(2);
      const to = ((i + 1) * turn).toFixed(2);
      return `<div class="st" style="top:${y - 37}px"></div>
<div class="note" data-box="${i + 1}" data-m="focus" data-from="${from}" data-to="${to}" data-end="${READ_UNTIL}" style="top:${y - 30}px">
  <div class="d">${escapeHtml(b.district)}</div><div class="t">${escapeHtml(b.text)}</div></div>`;
    })
    .join('\n');

  // The train stops at each station, then rolls on to the end of the line.
  const stops = [...stationY, terminus].map((y) => y - TRAIN_H / 2 - 6);
  const at = [0, ...shown.map((_, i) => (i + 1) * turn - 0.4)].slice(0, stops.length);

  const body = `
<div class="top"><span class="seri">Öğle arası · <span class="n">${escapeHtml(time)}</span></span><span class="brand">Berlin Konuşuyor</span></div>
<h1>Öğle arası<br><span class="city">Berlin</span></h1>
<div class="stage">
<div class="line" style="top:${FIRST}px;height:${terminus - FIRST}px"></div>
<div class="end" style="top:${terminus - 7}px"></div>
${notes}
<div class="train" data-m="train" data-stops="${stops.join(',')}" data-at="${at.map((t) => t.toFixed(2)).join(',')}" style="transform:translateY(${stops[0]}px)"></div>
</div>
<div class="foot"><span>Detaylar sitede</span><span>${escapeHtml(date)}</span></div>`;
  return { name: '00-ogle-arasi', seconds: OGLE_SECONDS, html: motionPage(body, CSS) };
}
