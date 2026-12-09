import type { Guide } from '../amt.ts';
import { escapeHtml } from './templates.ts';
import { motionPage, type MotionScene } from './motion.ts';

/*
 * Amt Rehberi in three animated scenes: cover (8 s), the steps along a red
 * line that fills as each step arrives (~3 s per step), and the reminder
 * with next week's topic (10 s).
 */

const CSS = `
h1{font-family:Fraunces;font-weight:560;font-size:120px;line-height:1.02;letter-spacing:-.02em}
h1 em{color:var(--accent)}
.kick{font-family:Fraunces;font-style:italic;font-size:44px;color:var(--ink-soft)}
p{font-size:44px;line-height:1.35;color:var(--ink-soft)}
.inl{display:inline-block}
`;

const STEP_START = 1.8;
const STEP_GAP = 3.0;

const bold = (text: string) => escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function top(guide: Guide): string {
  return `<div class="top" data-in="0" data-d="1" data-y="-14"><span class="seri">Amt Rehberi · ${String(guide.no).padStart(2, '0')}</span><span class="brand">Berlin Konuşuyor</span></div>`;
}

export function amtScenes(guide: Guide, next?: Guide): MotionScene[] {
  const n = guide.adimlar.length;
  const konuSize = guide.konu.length > 12 ? 92 : 120;
  const cover = `${top(guide)}
<div style="margin:auto 0;display:flex;flex-direction:column;gap:50px">
 <div style="font-size:300px;line-height:.8" data-in="0.4" data-d="1.4" data-y="80">${escapeHtml(guide.emoji)}</div>
 <h1 style="font-size:${konuSize}px"><span class="inl" data-in="1.0" data-d="1.2">${escapeHtml(guide.konu)}</span><br><span class="inl" style="font-size:120px" data-in="1.4" data-d="1.2">nasıl</span> <em class="inl" style="font-size:120px" data-in="2.0" data-d="1.2" data-k="clip">yapılır?</em></h1>
 <p data-in="3.0" data-d="1.2">${bold(guide.giris)}</p>
</div>
<div class="foot" data-in="4.5" data-d="1"><span>Kaydet, lazım olacak 🔖</span><span>1 / 3</span></div>`;

  const stepsSeconds = STEP_START + STEP_GAP * n + 1.5;
  const steps = `${top(guide)}
<h1 style="font-size:84px;margin-top:80px" data-in="0.3" data-d="1.2">${n} adımda <em>${escapeHtml(guide.konu)}</em></h1>
<div style="margin:auto 0;position:relative;padding-left:120px">
 <div style="position:absolute;left:38px;top:30px;bottom:110px;width:16px;background:#ddd5c6;border-radius:8px"></div>
 <div data-in="${STEP_START}" data-k="line" data-d="${STEP_GAP * (n - 1)}" style="position:absolute;left:38px;top:30px;bottom:110px;width:16px;background:var(--accent);border-radius:8px;transform-origin:top"></div>
 ${guide.adimlar
   .map((a, i) => {
     const at = STEP_START + STEP_GAP * i;
     return `<div style="position:relative;margin-bottom:64px" data-box="adim-${i + 1}">
  <div data-in="${at}" data-k="dot" data-d="0.8" style="position:absolute;left:-112px;top:0;width:76px;height:76px;border-radius:50%;background:var(--paper);border:14px solid var(--accent)"></div>
  <div data-in="${at + 0.2}" data-d="1.0" style="font-size:30px;font-weight:800;letter-spacing:.15em;color:var(--accent)">ADIM ${i + 1}</div>
  <div data-in="${at + 0.35}" data-d="1.1" style="font-family:Fraunces;font-size:62px;font-weight:600;margin:6px 0 10px">${escapeHtml(a.baslik)}</div>
  <p data-in="${at + 0.6}" data-d="1.1" style="font-size:38px">${escapeHtml(a.aciklama)}</p></div>`;
   })
   .join('\n ')}
</div>
<div class="foot" data-in="${STEP_START + STEP_GAP * n - 0.5}" data-d="1"><span>Kaynak: ${escapeHtml(guide.kaynak)} · genel bilgi</span><span>2 / 3</span></div>`;

  const h = guide.hatirlatma;
  const teaser = next
    ? `<div data-in="5.6" data-d="1.3" data-y="60" style="background:var(--ink);color:#fff;border-radius:28px;padding:40px;font-size:40px;font-weight:600">Gelecek hafta: <span style="color:var(--accent)">${escapeHtml(next.konu)}</span> ${escapeHtml(next.emoji)}</div>`
    : '';
  const remind = `${top(guide)}
<div style="margin:auto 0;display:flex;flex-direction:column;gap:46px">
 <div class="kick" data-in="0.4" data-d="1">Unutma:</div>
 <h1 style="font-size:104px"><span class="inl" data-in="0.8" data-d="1.2">${escapeHtml(h.baslik)}</span> <em class="inl" data-in="1.4" data-k="clip" data-d="1.1">${escapeHtml(h.vurgu)}</em>${h.alt ? `<br><span class="inl" style="font-size:80px" data-in="2.4" data-d="1.3">${escapeHtml(h.alt)}</span>` : ''}</h1>
 <p data-in="4.0" data-d="1.2">${escapeHtml(guide.ipucu)}</p>
 ${teaser}
</div>
<div class="foot" data-in="7.0" data-d="1"><span>Kaydet 🔖 · Paylaş ↗</span><span>3 / 3</span></div>`;

  return [
    { name: '00-amt-kapak', seconds: 8, html: motionPage(cover, CSS) },
    { name: '01-amt-adimlar', seconds: stepsSeconds, html: motionPage(steps, CSS) },
    { name: '02-amt-hatirlatma', seconds: 10, html: motionPage(remind, CSS) },
  ];
}
