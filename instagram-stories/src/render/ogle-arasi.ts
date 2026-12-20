import { escapeHtml, photoDataUri } from './templates.ts';
import { fitSize, motionPage, photoLayer, progressBars, spanAttr, storyHeader, TEXT_Y, windows, type MotionScene } from './motion.ts';

/*
 * "Öğle arası Berlin": three Berlin notes, one after another, each with its
 * own photo on top and the note in big white type on black below. The first
 * note is readable on the very first frame; the bars show how many follow.
 */

export interface Bubble {
  /** District, e.g. "Neukölln". */
  district: string;
  text: string;
  /** Photo relative to assets/arkaplan/; none → a general Berlin street. */
  photo?: string;
}

export const OGLE_SECONDS = 12;
export const DEFAULT_PHOTO = 'berlin-genel/karl-marx-allee-sabah.jpg';
/** Note length (characters) → headline size; notes are at most 60 characters. */
const SIZES: [number, number][] = [[34, 96], [48, 84]];

export function ogleScene(bubbles: Bubble[], time = '12:30'): MotionScene {
  const shown = bubbles.slice(0, 3);
  const spans = windows(shown.length, 0, OGLE_SECONDS / Math.max(1, shown.length));

  const notes = shown
    .map(
      (b, i) => `<div class="slot" style="top:${TEXT_Y}px" data-box="${i + 1}" data-group="not" data-w="${spanAttr(spans[i]!)}">
 <div class="kick">${escapeHtml(b.district)}</div>
 <div class="head" style="font-size:${fitSize(b.text, SIZES, 74)}px;margin-top:22px">${escapeHtml(b.text)}</div></div>`,
    )
    .join('\n');

  const body = `${photoLayer(shown.map((b, i) => ({ src: photoDataUri(b.photo ?? DEFAULT_PHOTO), span: spans[i]! })))}
${storyHeader(`Öğle arası · <span class="n">${escapeHtml(time)}</span>`)}
${notes}
${progressBars(spans)}`;
  return { name: '00-ogle-arasi', seconds: OGLE_SECONDS, html: motionPage(body) };
}
