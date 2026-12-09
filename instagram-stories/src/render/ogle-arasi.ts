import { escapeHtml } from './templates.ts';
import { motionPage, type MotionScene } from './motion.ts';
import { turkishDate } from '../time.ts';

/*
 * "Öğle arası Berlin": up to three short Berlin items appear one after
 * another as speech bubbles above the skyline with the TV tower. 13 seconds:
 * time to read all three before the story moves on.
 */

export interface Bubble {
  /** District, e.g. "Neukölln" – shown in capitals. */
  district: string;
  text: string;
}

export const OGLE_SECONDS = 13;

/** Bottom first, like a chat: red, black, white. */
const SLOTS = [
  { x: 0, y: 700, bg: 'var(--accent)', fg: '#fff', radius: '8px 44px 44px 44px', at: 2.6 },
  { x: 300, y: 400, bg: 'var(--ink)', fg: '#fff', radius: '44px 44px 44px 8px', at: 5.0 },
  { x: 40, y: 60, bg: '#fff', fg: 'var(--ink)', radius: '44px 44px 8px 44px', at: 7.4 },
];

const WINDOWS = [[75, 275], [140, 300], [190, 240], [205, 260], [260, 295], [540, 250], [600, 295], [665, 255], [780, 240], [790, 265], [860, 305]];

const CSS = `
h1{font-family:Fraunces;font-weight:560;font-size:132px;line-height:1;letter-spacing:-.025em;margin-top:70px}
h1 em{color:var(--accent);display:inline-block}
.stage{position:relative;flex:1;margin-top:40px}
.b{position:absolute;width:600px;padding:36px 42px;box-shadow:0 22px 50px rgba(20,20,19,.16)}
.b .k{font-size:24px;font-weight:800;letter-spacing:.16em;opacity:.7}
.b .t{font-family:Fraunces;font-size:54px;font-weight:600;line-height:1.1;margin-top:10px}
.b .t span{display:inline-block}
.sky{position:absolute;bottom:0;left:0;width:900px;overflow:visible}
.foot{margin-top:30px}
`;

const upper = (s: string) => s.toLocaleUpperCase('tr-TR');

export function ogleScene(bubbles: Bubble[], isoDate: string, time = '12:30'): MotionScene {
  const { date } = turkishDate(isoDate);
  const shown = bubbles.slice(0, SLOTS.length);
  const items = shown
    .map((b, i) => {
      const s = SLOTS[i]!;
      const words = escapeHtml(b.text)
        .split(' ')
        .map((w, j) => `<span data-in="${(s.at + 0.35 + j * 0.09).toFixed(2)}" data-d="0.6" data-k="word">${w}&nbsp;</span>`)
        .join('');
      return `<div class="b" data-box="${i + 1}" data-in="${s.at}" data-d="1.1" data-k="bubble" style="left:${s.x}px;top:${s.y}px;background:${s.bg};color:${s.fg};border-radius:${s.radius};transform-origin:${i === 0 ? '0% 0%' : '100% 100%'}">
  <div class="k">${i + 1} · ${escapeHtml(upper(b.district))}</div><div class="t">${words}</div></div>`;
    })
    .join('\n');
  const windows = WINDOWS.map(
    ([x, y], i) => `<rect x="${x}" y="${y}" width="12" height="14" fill="#F5C400" data-in="${(2.6 + i * 0.35).toFixed(2)}" data-d="0.8" data-k="fade" data-o="0.85"/>`,
  ).join('');
  const body = `
<div class="top" data-in="0" data-d="1" data-y="-14"><span class="seri">Öğle arası · ${time}</span><span class="brand">Berlin Konuşuyor</span></div>
<h1><span style="display:inline-block" data-in="0.3" data-d="1.2" data-y="60">Öğle arası</span> <em data-in="0.9" data-d="1.2" data-k="clip">Berlin</em></h1>
<div class="stage">
${items}
<svg class="sky" viewBox="0 0 900 380">
 <g data-in="1.0" data-d="1.6" data-y="120"><path d="M0 380 L0 300 L60 300 L60 260 L120 260 L120 290 L170 290 L170 220 L230 220 L230 280 L300 280 L300 250 L340 250 L340 280 L420 280 L420 380 Z M452 380 L452 280 L520 280 L520 230 L540 210 L560 230 L560 280 L640 280 L640 240 L700 240 L700 270 L760 270 L760 220 L820 220 L820 290 L900 290 L900 380Z" fill="#141413"/>${windows}</g>
 <g data-in="1.5" data-d="1.5" data-k="line" style="transform-origin:436px 380px"><path d="M420 380 L420 170 L432 170 L432 80 L436 20 L440 80 L440 115 A24 24 0 1 1 440 163 L440 170 L452 170 L452 380Z" fill="#141413"/>
  <circle cx="436" cy="22" r="8" fill="#D63F27" data-in="3.0" data-k="pulse"/></g>
</svg>
</div>
<div class="foot" data-in="10.2" data-d="1.2"><span>Detaylar sitede</span><span>${escapeHtml(date)}</span></div>`;
  return { name: '00-ogle-arasi', seconds: OGLE_SECONDS, html: motionPage(body, CSS) };
}
