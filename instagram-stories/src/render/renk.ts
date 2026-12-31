/*
 * Colours of the narrated videos. The pages (bulten.ts, durak.ts, sesli.ts,
 * halka.ts, maket.ts) are written in the base palette below; paint() swaps it for
 * the one in config.sabah.colors, in CSS, canvas and 3D scene alike.
 */

/** Light above the horizon of look 'ufuk' (ufuk.ts). */
export interface Sky {
  /** From the horizon upwards: rim, near, middle, high, far. */
  isik: [string, string, string, string, string];
  /** Way of the sun during the video: 1 to the right, -1 to the left. */
  yon: 1 | -1;
  /** Strength of the light at the start and at the end. */
  guc: [number, number];
  yildiz: boolean;
}

export interface Palette {
  /** Voice ring, labels, the filled screen, the S-Bahn ring. Dark text must be readable on it. */
  accent: string;
  /** Background and dark text. */
  dark: string;
  /** City model at dusk: haze, low light, sky light, ground, river. */
  model: { haze: string; sun: string; sky: string; ground: string; water: string };
  sky?: Sky;
  /** Voice line of look 'cam' (cam.ts), left to right; the glass takes its tint from it. */
  neon?: [string, string, string, string];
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
  // Evening: night blue with pearl labels, to match the pearl and gold voice threads.
  gece: {
    accent: '#F8F3E8', dark: '#0F1A2E', model: { haze: '#26364F', sun: '#fff1d4', sky: '#8fa9d6', ground: '#8590a6', water: '#2b4a78' },
  },
  buz: {
    accent: '#B9E6FF', dark: '#0F1B25', model: { haze: '#294456', sun: '#dff1ff', sky: '#93c4e2', ground: '#8fa3b0', water: '#2c6480' },
    neon: ['#5AC2FF', '#B1EDFF', '#5AE6FF', '#2BB1F9'],
  },
  elektrik: {
    accent: '#B8C8FF', dark: '#0F1226', model: { haze: '#2A3160', sun: '#d5dcff', sky: '#93a2ea', ground: '#8a90b5', water: '#2f3f92' },
    neon: ['#3465FF', '#518FFF', '#346FFF', '#4151F9'],
  },
  // Sunrise: gold at the horizon, coral and pink above it, morning blue on top; the light grows.
  safak: {
    accent: '#FFC6B0', dark: '#120E24', model: { haze: '#3A2F58', sun: '#ffd9c4', sky: '#b9a6dc', ground: '#a096b0', water: '#4a4278' },
    sky: { isik: ['#FFF1D2', '#FFC46B', '#FF6F7D', '#C44AA8', '#3E4FC4'], yon: 1, guc: [0.92, 1.18], yildiz: false },
  },
  // After sunset: rose at the horizon, violet and night blue above it, first stars; the light fades a little.
  alacakaranlik: {
    accent: '#C9B4FF', dark: '#0B0B22', model: { haze: '#2E2C5A', sun: '#ffc6dd', sky: '#a29ce6', ground: '#928fb5', water: '#3a3a80' },
    sky: { isik: ['#FFE6F2', '#FF8FC0', '#B04BE0', '#4A3FE0', '#1D2C9C'], yon: 1, guc: [1.12, 0.9], yildiz: true },
  },
} satisfies Record<string, Palette>;
export type PaletteName = keyof typeof PALETTES;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function paint(html: string, p: Palette): string {
  const hex: [string, string][] = [[BASE.accent, p.accent], [BASE.dark, p.dark], ...(Object.keys(BASE.model) as (keyof Palette['model'])[]).map((k): [string, string] => [BASE.model[k], p.model[k]])];
  // Tokens with "#" or commas never occur in the inlined base64 photos and fonts.
  let out = hex.reduce((h, [from, to]) => h.replaceAll(from, to).replaceAll(from.toLowerCase(), to), html);
  for (const [from, to] of [[BASE.accent, p.accent], [BASE.dark, p.dark]]) out = out.replaceAll(rgb(from!).join(','), rgb(to!).join(','));
  return out;
}
