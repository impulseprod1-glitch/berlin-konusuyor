import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.ts';

/*
 * Background images are cinematic Berlin street scenes produced ahead of time
 * with Google Flow (it has no API, so this is a manual library – see
 * assets/FLOW_PROMPTS.md), one folder per edition: assets/backgrounds/sabah/
 * and assets/backgrounds/aksam/. A slide picks one deterministically from its
 * headline, so a re-render after /cikar keeps the same image.
 */

const ROOT = fileURLToPath(new URL(`../../${config.backgroundsDir}/`, import.meta.url));
const MIME: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

export function listBackgrounds(folder: string, root = ROOT): string[] {
  const dir = join(root, folder);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => MIME[extname(f).toLowerCase()])
    .sort()
    .map((f) => join(dir, f));
}

/** Stable small hash (FNV-1a) – same text, same image. */
export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  return h;
}

/** A data URI for the chosen image, or null when the folder is empty. */
export function pickBackground(folder: string, seed: string, root = ROOT): string | null {
  const files = listBackgrounds(folder, root);
  if (files.length === 0) return null;
  const file = files[hash(seed) % files.length]!;
  return `data:${MIME[extname(file).toLowerCase()]};base64,${readFileSync(file).toString('base64')}`;
}
