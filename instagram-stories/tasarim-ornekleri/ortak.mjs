import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const LATIN_EXT = 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
const FACES = [
  ['Fraunces', '@fontsource-variable/fraunces', 'normal', 'fraunces-{s}-full-normal.woff2'],
  ['Fraunces', '@fontsource-variable/fraunces', 'italic', 'fraunces-{s}-full-italic.woff2'],
  ['Inter', '@fontsource-variable/inter', 'normal', 'inter-{s}-opsz-normal.woff2'],
];
export const fonts = FACES.flatMap(([fam, pkg, style, file]) =>
  [['latin', LATIN], ['latin-ext', LATIN_EXT]].map(([s, range]) => {
    const data = readFileSync(`${root}node_modules/${pkg}/files/${file.replace('{s}', s)}`).toString('base64');
    return `@font-face{font-family:'${fam}';font-style:${style};font-weight:100 900;src:url(data:font/woff2;base64,${data}) format('woff2');unicode-range:${range}}`;
  }),
).join('\n');

export function img(rel) {
  const p = `${root}assets/${rel}`;
  const type = p.endsWith('.svg') ? 'svg+xml' : 'jpeg';
  return `data:image/${type};base64,${readFileSync(p).toString('base64')}`;
}

export const GRAIN = (o = .6, f = .85) =>
  `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${f}' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${o} 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")`;

export const BASE = `
*{margin:0;padding:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden}
body{font-family:'Inter',sans-serif;-webkit-font-smoothing:antialiased;font-feature-settings:'kern','liga'}
.serif{font-family:'Fraunces',Georgia,serif}
.f{position:relative;width:1080px;height:1920px;overflow:hidden}
.abs{position:absolute}
.tnum{font-variant-numeric:tabular-nums lining-nums}
`;

export const page = (css, body) =>
  `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fonts}${BASE}${css}</style></head><body>${body}</body></html>`;
