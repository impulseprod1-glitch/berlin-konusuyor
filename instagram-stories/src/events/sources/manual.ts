import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { RawEvent } from '../types.ts';

/*
 * Events the editors enter by hand in assets/etkinlik/elle.json: Yunus Emre
 * Enstitüsü, TBB, Ballhaus Naunynstraße, Babylon, the consulate, IGMG and
 * DİTİB mosques – organisers no ticket platform lists. A broken entry is
 * reported in the Telegram preview and skipped, never fatal.
 *
 * Links sent with /ekle in Telegram are not events yet (no title, no date);
 * they go to the web search step, which reads the page (see websearch.ts).
 */

export const MANUAL_FILE = fileURLToPath(new URL('../../../assets/etkinlik/elle.json', import.meta.url));

const Entry = z.object({
  baslik: z.string().min(3),
  tarih: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'tarih YYYY-MM-DD olmalı'),
  bitis: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  saat: z.string().regex(/^\d{2}:\d{2}$/, 'saat SS:DD olmalı').optional(),
  mekan: z.string().min(2),
  semt: z.string().optional(),
  link: z.url(),
  fiyat: z.number().min(0).optional(),
  aciklama: z.string().optional(),
});

export function parseManual(json: unknown): { events: RawEvent[]; problems: string[] } {
  const list = (json as { etkinlikler?: unknown[] })?.etkinlikler;
  if (!Array.isArray(list)) return { events: [], problems: ['elle.json: "etkinlikler" listesi yok'] };
  const events: RawEvent[] = [];
  const problems: string[] = [];
  list.forEach((raw, i) => {
    const parsed = Entry.safeParse(raw);
    if (!parsed.success) {
      problems.push(`elle.json #${i + 1}: ${parsed.error.issues.map((x) => `${x.path.join('.')} ${x.message}`).join('; ')}`);
      return;
    }
    const e = parsed.data;
    events.push({
      id: `el${i}`,
      title: e.baslik,
      date: e.tarih,
      ...(e.bitis ? { endDate: e.bitis } : {}),
      ...(e.saat ? { time: e.saat } : {}),
      venue: e.mekan,
      ...(e.semt ? { district: e.semt } : {}),
      url: e.link,
      ...(e.fiyat !== undefined ? { price: e.fiyat } : {}),
      source: 'elle',
      ...(e.aciklama ? { text: e.aciklama } : {}),
    });
  });
  return { events, problems };
}

export function loadManual(file = MANUAL_FILE): { events: RawEvent[]; problems: string[] } {
  try {
    return parseManual(JSON.parse(readFileSync(file, 'utf8')));
  } catch (err) {
    return { events: [], problems: [`elle.json okunamadı: ${(err as Error).message}`] };
  }
}
