import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

/*
 * Amt Rehberi: a weekly guide to one piece of German bureaucracy, written and
 * checked by a person, never by the model. Each guide is a JSON file in
 * assets/amt-rehberi/ with the date it runs ("yayin"); on that day it takes
 * the lunch slot. A day without a guide gets the usual Öğle arası Berlin.
 */

export const GUIDE_DIR = fileURLToPath(new URL('../assets/amt-rehberi/', import.meta.url));

const GuideSchema = z.object({
  no: z.number().int().positive(),
  yayin: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  konu: z.string().min(1).max(22),
  emoji: z.string().max(8).default('📋'),
  /** **bold** marks the key fact. */
  giris: z.string().min(1).max(140),
  adimlar: z
    .array(z.object({ baslik: z.string().min(1).max(24), aciklama: z.string().min(1).max(90) }))
    .min(2)
    .max(4),
  hatirlatma: z.object({ baslik: z.string().min(1).max(16), vurgu: z.string().min(1).max(14), alt: z.string().max(40).default('') }),
  ipucu: z.string().min(1).max(130),
  /** Photo on top of every scene, relative to assets/arkaplan/. */
  foto: z.string().min(1).default('goc-oturum/burgeramt-giris.jpg'),
  /** Where the facts were checked (shown on the steps scene). */
  kaynak: z.string().min(1).max(40),
});
export type Guide = z.infer<typeof GuideSchema>;

export interface Guides {
  guides: Guide[];
  problems: string[];
}

/** Never throws: a broken guide is reported in the Telegram preview and skipped. */
export function parseGuides(files: { name: string; text: string }[]): Guides {
  const guides: Guide[] = [];
  const problems: string[] = [];
  for (const f of files) {
    try {
      const parsed = GuideSchema.safeParse(JSON.parse(f.text));
      if (parsed.success) guides.push(parsed.data);
      else problems.push(`${f.name}: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    } catch (err) {
      problems.push(`${f.name}: ${(err as Error).message}`);
    }
  }
  const dates = guides.map((g) => g.yayin);
  for (const d of new Set(dates.filter((d, i) => dates.indexOf(d) !== i))) problems.push(`${d}: birden fazla rehber, ikisi de atlandı`);
  return { guides: guides.filter((g) => dates.indexOf(g.yayin) === dates.lastIndexOf(g.yayin)).sort((a, b) => a.yayin.localeCompare(b.yayin)), problems };
}

export function loadGuides(dir = GUIDE_DIR): Guides {
  const names = (() => {
    try {
      return readdirSync(dir).filter((n) => n.endsWith('.json'));
    } catch {
      return [];
    }
  })();
  return parseGuides(names.map((name) => ({ name, text: readFileSync(dir + name, 'utf8') })));
}

export function guideFor(isoDate: string, guides: Guide[]): Guide | undefined {
  return guides.find((g) => g.yayin === isoDate);
}

/** The next guide after this date, for the "Gelecek hafta" teaser. */
export function nextGuide(isoDate: string, guides: Guide[]): Guide | undefined {
  return guides.find((g) => g.yayin > isoDate);
}
