import type { Guide } from '../amt.ts';
import { escapeHtml, photoDataUri } from './templates.ts';
import { BARS_Y, fitSize, motionPage, photoLayer, progressBars, spanAttr, storyHeader, TEXT_Y, windows, type MotionScene, type Span } from './motion.ts';

/*
 * Amt Rehberi in three animated scenes, in the look of every animated story:
 * the guide's photo on top, white type on black below.
 *  cover (8 s): the topic, why it matters and where the facts were checked;
 *  steps (~3 s each): one step at a time, a bar per step;
 *  reminder (10 s): the one thing not to forget, and next week's topic.
 * Every scene is readable on its first frame.
 */

export const STEP_START = 1.8;
export const STEP_GAP = 3.0;

const bold = (text: string) => escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const header = (guide: Guide) => storyHeader(`Amt Rehberi · <span class="n">${String(guide.no).padStart(2, '0')}</span>`);
const foot = (left: string, page: string) =>
  `<div class="foot" style="top:${BARS_Y - 18}px"><span>${left}</span><span class="n">${page}</span></div>`;

export function amtScenes(guide: Guide, next?: Guide): MotionScene[] {
  const photo = photoDataUri(guide.foto);
  const whole = (seconds: number): Span => [0, seconds];
  const n = guide.adimlar.length;

  const cover = `${photoLayer([{ src: photo, span: whole(8) }], 1080)}
${header(guide)}
<div class="slot" style="top:${TEXT_Y - 110}px" data-box="kapak">
 <div class="head" style="font-size:${fitSize(guide.konu, [[11, 124], [16, 104]], 88)}px">${escapeHtml(guide.konu)}<br><span style="color:var(--accent)">nasıl yapılır?</span></div>
 <p class="body" style="margin-top:36px">${bold(guide.giris)}</p>
 <div style="font-size:28px;font-weight:600;color:rgba(255,255,255,.45);margin-top:28px">Kaynak: ${escapeHtml(guide.kaynak)} · genel bilgi</div>
</div>
${foot('Kaydet, lazım olacak 🔖', '1 / 3')}`;

  const stepsSeconds = STEP_START + STEP_GAP * n + 1.5;
  const spans = windows(n, STEP_START, STEP_GAP);
  spans[n - 1] = [spans[n - 1]![0], stepsSeconds];
  const steps = `${photoLayer([{ src: photo, span: whole(stepsSeconds) }])}
${header(guide)}
${guide.adimlar
  .map(
    (a, i) => `<div class="slot" style="top:${TEXT_Y}px" data-box="adim-${i + 1}" data-group="adim" data-w="${spanAttr(spans[i]!)}">
 <div class="kick">${escapeHtml(guide.konu)} · Adım <span class="n">${i + 1} / ${n}</span></div>
 <div class="head" style="font-size:${fitSize(a.baslik, [[14, 96], [19, 84]], 72)}px;margin-top:22px">${escapeHtml(a.baslik)}</div>
 <p class="body" style="margin-top:24px">${escapeHtml(a.aciklama)}</p></div>`,
  )
  .join('\n')}
${progressBars(spans)}`;

  const h = guide.hatirlatma;
  const remind = `${photoLayer([{ src: photo, span: whole(10) }], 980)}
${header(guide)}
<div class="slot" style="top:${TEXT_Y - 200}px" data-box="hatirlatma">
 <div class="kick">Unutma</div>
 <div class="head" style="font-size:${fitSize(h.baslik + h.vurgu, [[18, 104], [24, 92]], 80)}px;margin-top:22px">${escapeHtml(h.baslik)} <span style="color:var(--accent)">${escapeHtml(h.vurgu)}</span></div>
 ${h.alt ? `<div style="font-size:52px;font-weight:700;line-height:1.15;margin-top:20px">${escapeHtml(h.alt)}</div>` : ''}
 <p class="body" style="margin-top:28px">${escapeHtml(guide.ipucu)}</p>
</div>
${foot(next ? `Gelecek hafta: <span style="color:#fff">${escapeHtml(next.konu)}</span>` : 'Kaydet 🔖 · Paylaş ↗', '3 / 3')}`;

  return [
    { name: '00-amt-kapak', seconds: 8, html: motionPage(cover) },
    { name: '01-amt-adimlar', seconds: stepsSeconds, html: motionPage(steps) },
    { name: '02-amt-hatirlatma', seconds: 10, html: motionPage(remind) },
  ];
}
