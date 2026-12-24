import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import type { Place } from '../gorunum.ts';

/*
 * The city model of the evening bulletin (bulten.ts): television tower, Spree,
 * the S-Bahn ring in the accent colour, an office, a block of flats, the
 * Brandenburg Gate. One unbroken flight for the whole bulletin: high above the
 * city at the greeting, down to one place per story, up again at the end, while
 * dusk turns into night and the windows come on. Every place has something going
 * on. An impression of the city, not a map: nothing in it is to scale.
 *
 * Drawn by sahne.js with three.js in the page's canvases mk (picture), mf (out
 * of focus) and mi (glow). Defines window.__maket: ciz(t) draws the video second
 * t, yer(i) says where on the screen the place of scene i is, for its signs.
 */

export interface Leg {
  start: number;
  end: number;
  /** None → high above the city (opening and closing card). */
  place?: Place;
}

/** The scene (sahne.js) bundled with three.js as one classic script, for one flight. */
export function modelScript(legs: Leg[], weather = ''): string {
  const out = buildSync({
    entryPoints: [fileURLToPath(new URL('sahne.js', import.meta.url))],
    define: { __YOL__: JSON.stringify(legs), __HAVA__: JSON.stringify(weather) },
    bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, legalComments: 'none',
  });
  return out.outputFiles[0]!.text.replace(/<\/script/gi, '<\\/script');
}
