/*
 * Colours of the narrated videos. The pages (bulten.ts, durak.ts, sesli.ts,
 * halka.ts, maket.ts) are written in the base palette below; paint() swaps it for
 * the one in config.sabah.colors, in CSS, canvas and 3D scene alike.
 */

export interface Palette {
  /** Voice ring, labels, the filled screen, the S-Bahn ring. Dark text must be readable on it. */
  accent: string;
  /** Background and dark text. */
  dark: string;
  /** City model at dusk: haze, low light, sky light, ground, river. */
  model: { haze: string; sun: string; sky: string; ground: string; water: string };
}

export const BASE: Palette = {
  accent: '#F07838',
  dark: '#1C2024',
  model: { haze: '#39434D', sun: '#ffc99a', sky: '#a9bccd', ground: '#9AA4AC', water: '#4C5B67' },
};

export const PALETTES = {
  'gece-mavisi': { accent: '#6CA8FF', dark: '#131B2A', model: { haze: '#2B3B56', sun: '#c9dcff', sky: '#93b4ea', ground: '#8b9ab5', water: '#34507e' } },
  turkuaz: { accent: '#3FCBB8', dark: '#10222A', model: { haze: '#254650', sun: '#cdeeea', sky: '#8fc3c8', ground: '#8aa3a8', water: '#25606b' } },
  yosun: { accent: '#8FCB7A', dark: '#17231D', model: { haze: '#304739', sun: '#e0f0d6', sky: '#a3c4aa', ground: '#94a598', water: '#355c4c' } },
  sari: { accent: '#FFD23F', dark: '#1B1D21', model: { haze: '#3B414B', sun: '#f1f0ea', sky: '#a9b4c2', ground: '#9aa0a8', water: '#4a5668' } },
  lavanta: { accent: '#B9A2FF', dark: '#1D1930', model: { haze: '#3E3860', sun: '#ffc6bd', sky: '#b0a4e4', ground: '#9a94b3', water: '#4a4482' } },
} as const satisfies Record<string, Palette>;
export type PaletteName = keyof typeof PALETTES;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function paint(html: string, p: Palette): string {
  const hex: [string, string][] = [[BASE.accent, p.accent], [BASE.dark, p.dark], ...(Object.keys(BASE.model) as (keyof Palette['model'])[]).map((k): [string, string] => [BASE.model[k], p.model[k]])];
  // Tokens with "#" or commas never occur in the inlined base64 photos and fonts.
  let out = hex.reduce((h, [from, to]) => h.replaceAll(from, to).replaceAll(from.toLowerCase(), to), html);
  for (const [from, to] of [[BASE.accent, p.accent], [BASE.dark, p.dark]]) out = out.replaceAll(rgb(from!).join(','), rgb(to!).join(','));
  return out;
}
