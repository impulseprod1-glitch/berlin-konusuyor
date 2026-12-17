import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { isAnimated, type Edition } from './schedule.ts';

/*
 * Edition sponsors. A sponsor booked for a date range gets one extra slide at
 * the end of the edition, after the news and clearly marked as an ad
 * ("ANZEIGE · REKLAM", MStV §22). Bookings live in assets/sponsor/sponsorlar.json
 * next to the logos; without a booking for the edition nothing changes.
 *
 * The Instagram publishing API cannot add link stickers, so the web address is
 * shown as text only.
 */

export const SPONSOR_DIR = fileURLToPath(new URL('../assets/sponsor/', import.meta.url));
export const SPONSOR_FILE = `${SPONSOR_DIR}sponsorlar.json`;

/**
 * Optional offer shown big on the slide: a price, a discount or a short claim.
 * Only what is really on offer: a price must match the sponsor's own site.
 */
const Campaign = z.object({
  /** Small line above the highlight, e.g. "TÜRKİYE". */
  ust: z.string().trim().min(1).max(30).optional(),
  /** The highlight itself, e.g. "5,90 €" or "%10". */
  vurgu: z.string().trim().min(1).max(12),
  /** Small line below, e.g. "'dan başlayan fiyatlarla". */
  alt: z.string().trim().min(1).max(40).optional(),
  /** Discount code; also how the sponsor can count what the slide brought. */
  kod: z.string().regex(/^[A-Z0-9-]{3,20}$/, 'kod: 3–20 büyük harf, rakam ya da tire').optional(),
  /** Background of the offer card, as #RRGGBB; defaults to the bulletin's accent. */
  renk: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'renk: #RRGGBB biçiminde').optional(),
  /** This campaign's own message, in place of the booking's. */
  mesaj: z.string().trim().min(1).max(140).optional(),
  /** Destination photo in assets/sponsor/ (1080×1920); turns the slide into a photo card. */
  gorsel: z.string().regex(/^[\w.-]+\.(png|jpe?g|webp)$/i, 'gorsel: assets/sponsor/ içindeki bir .png, .jpg ya da .webp dosyasının adı').optional(),
  /** Where the photo was taken, shown small on it, e.g. "Kapadokya". */
  yer: z.string().trim().min(1).max(32).optional(),
});

const Booking = z.object({
  marka: z.string().trim().min(1).max(40),
  mesaj: z.string().trim().min(1).max(140),
  logo: z.string().regex(/^[\w.-]+\.(png|jpe?g|webp|svg)$/i, 'logo: assets/sponsor/ içindeki bir .png, .jpg, .webp ya da .svg dosyasının adı'),
  adres: z.string().trim().max(40).optional(),
  /** false when the logo already spells the brand name. */
  isimGoster: z.boolean().default(true),
  baslangic: z.iso.date(),
  bitis: z.iso.date(),
  bulten: z.enum(['sabah', 'aksam', 'ikisi']).default('ikisi'),
  /** Language of the slide's fixed wording; the message is written in it too. */
  dil: z.enum(['tr', 'de']).default('tr'),
  kampanya: Campaign.optional(),
  /**
   * Weekly rotation: week 1 of the booking (from `baslangic`) shows the
   * first, week 2 the second, and so on, starting over after the last.
   * Takes the place of `kampanya`.
   */
  kampanyalar: z.array(Campaign).min(1).max(26).optional(),
});

const File = z.object({ sponsorlar: z.array(z.unknown()) });

export type Sponsor = z.infer<typeof Booking>;

export interface SponsorBookings {
  sponsors: Sponsor[];
  /** Human-readable problems, in Turkish; a booking with a problem is never used. */
  problems: string[];
}

/** Parses and checks the bookings. Never throws: a bad file must not cost an edition. */
export function parseSponsors(json: unknown, fileExists: (file: string) => boolean): SponsorBookings {
  const parsed = File.safeParse(json);
  if (!parsed.success) {
    return {
      sponsors: [],
      problems: parsed.error.issues.map((i) => `sponsorlar.json: ${i.path.join('.') || '(dosya)'} – ${i.message}`),
    };
  }

  const problems: string[] = [];
  const bookings: Sponsor[] = [];
  parsed.data.sponsorlar.forEach((raw, i) => {
    const one = Booking.safeParse(raw);
    if (one.success) bookings.push(one.data);
    else {
      const name = (raw as { marka?: unknown } | null)?.marka;
      const label = typeof name === 'string' && name ? name : `kayıt ${i + 1}`;
      one.error.issues.forEach((issue) => problems.push(`${label}: ${issue.path.join('.')} – ${issue.message}`));
    }
  });
  const valid = bookings.filter((s) => {
    const issues = [
      ...(s.bitis < s.baslangic ? ['bitiş tarihi başlangıçtan önce'] : []),
      ...(fileExists(s.logo) ? [] : [`logo dosyası yok: assets/sponsor/${s.logo}`]),
      ...[s.kampanya, ...(s.kampanyalar ?? [])]
        .flatMap((c) => (c?.gorsel && !fileExists(c.gorsel) ? [`görsel dosyası yok: assets/sponsor/${c.gorsel}`] : [])),
    ];
    issues.forEach((issue) => problems.push(`${s.marka}: ${issue}`));
    return issues.length === 0;
  });

  // Two bookings for the same edition would be a double sale; neither is shown.
  const clashing = new Set<Sponsor>();
  for (const [i, a] of valid.entries()) {
    for (const b of valid.slice(i + 1)) {
      const sameSlot = a.bulten === 'ikisi' || b.bulten === 'ikisi' || a.bulten === b.bulten;
      if (sameSlot && a.baslangic <= b.bitis && b.baslangic <= a.bitis) {
        problems.push(`${a.marka} ve ${b.marka} aynı bültene çakışıyor`);
        clashing.add(a).add(b);
      }
    }
  }
  return { sponsors: valid.filter((s) => !clashing.has(s)), problems };
}

export function loadSponsors(file = SPONSOR_FILE): SponsorBookings {
  if (!existsSync(file)) return { sponsors: [], problems: [] };
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    return { sponsors: [], problems: [`sponsorlar.json okunamadı: ${(err as Error).message}`] };
  }
  return parseSponsors(json, (file) => existsSync(SPONSOR_DIR + file));
}

/** 0 in the booking's first seven days, 1 in the next seven, … */
export function bookingWeek(baslangic: string, isoDate: string): number {
  return Math.floor((Date.parse(`${isoDate}T12:00:00Z`) - Date.parse(`${baslangic}T12:00:00Z`)) / (7 * 86_400_000));
}

/** The booking as shown on `isoDate`: with a rotation, this week's campaign and message. */
export function withWeeklyCampaign(s: Sponsor, isoDate: string): Sponsor {
  const list = s.kampanyalar;
  if (!list || list.length === 0) return s;
  const { mesaj, ...kampanya } = list[bookingWeek(s.baslangic, isoDate) % list.length]!;
  return { ...s, kampanya, mesaj: mesaj ?? s.mesaj };
}

/** Bookings cover the news bulletins ("ikisi" = morning and evening); the animated lunch edition carries no ad. */
export function sponsorFor(edition: Edition, sponsors: Sponsor[]): Sponsor | undefined {
  if (isAnimated(edition.slot)) return undefined;
  const s = sponsors.find(
    (s) => s.baslangic <= edition.isoDate && edition.isoDate <= s.bitis && (s.bulten === 'ikisi' || s.bulten === edition.slot),
  );
  return s ? withWeeklyCampaign(s, edition.isoDate) : undefined;
}
