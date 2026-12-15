import type { RawEvent } from '../types.ts';

/*
 * Berlin open data (daten.berlin.de): the Senate's lists of Christmas markets
 * and street/folk festivals, as SimpleSearch JSON. Licence CC BY 3.0 DE, so
 * every slide built from them names the source. No key needed.
 *
 * berlin.de sits behind a bot shield that sometimes answers with a challenge
 * page instead of JSON; that counts as a failed source, never as an error of
 * the run – the other sources carry the week.
 */

export const OPEN_DATA = [
  { name: 'Weihnachtsmärkte', url: 'https://www.berlin.de/sen/web/service/maerkte-feste/weihnachtsmaerkte/index.php/index/all.json?q=' },
  { name: 'Straßen- und Volksfeste', url: 'https://www.berlin.de/sen/web/service/maerkte-feste/strassen-volksfeste/index.php/index/all.json?q=' },
] as const;

export const OPEN_DATA_CREDIT = 'Kaynak: Senatsverwaltung WEB (CC BY)';

type Row = Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

/** "18.12.2026" or "2026-12-18" → "2026-12-18". */
export function isoFromGerman(text: string): string | undefined {
  const de = text.match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (de) return `${de[3]}-${de[2]!.padStart(2, '0')}-${de[1]!.padStart(2, '0')}`;
  const iso = text.match(/(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : undefined;
}

function withScheme(url: string): string {
  if (!url) return '';
  return /^https?:\/\//i.test(url) ? url : `https://${url.replace(/^\/+/, '')}`;
}

/** One SimpleSearch row → RawEvent; field names differ between the two lists. */
export function openDataRow(row: Row, n: number, list: string): RawEvent | null {
  const title = str(row.name) || str(row.bezeichnung) || str(row.titel) || str(row.veranstaltung);
  const date = isoFromGerman(str(row.von) || str(row.beginn) || str(row.datum));
  if (!title || !date) return null;
  const endDate = isoFromGerman(str(row.bis) || str(row.ende));
  const street = str(row.strasse) || str(row.ort) || str(row.adresse);
  const hours = str(row.oeffnungszeiten) || str(row.zeit) || str(row.zeiten);
  const remark = str(row.bemerkungen) || str(row.beschreibung);
  return {
    id: `od${n}`,
    title,
    date,
    ...(endDate && endDate !== date ? { endDate } : {}),
    venue: street || 'Berlin',
    ...(str(row.bezirk) ? { district: str(row.bezirk) } : {}),
    url: withScheme(str(row.w3) || str(row.www) || str(row.link)) || 'https://daten.berlin.de',
    source: 'açık veri',
    text: [list, hours && `Öffnungszeiten: ${hours}`, remark].filter(Boolean).join(' · ').slice(0, 600),
    credit: OPEN_DATA_CREDIT,
  };
}

export function parseOpenData(json: unknown, list: string, startAt = 0): RawEvent[] {
  const rows = (json as { index?: Row[] })?.index;
  if (!Array.isArray(rows)) throw new Error('unexpected format (no "index" list)');
  return rows.map((row, i) => openDataRow(row, startAt + i, list)).filter((e): e is RawEvent => e !== null);
}

export async function fetchOpenData(): Promise<{ events: RawEvent[]; failed: string[] }> {
  const events: RawEvent[] = [];
  const failed: string[] = [];
  for (const list of OPEN_DATA) {
    try {
      const res = await fetch(list.url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.includes('json')) throw new Error(`HTTP ${res.status}${type.includes('html') ? ' (bot koruması)' : ''}`);
      events.push(...parseOpenData(await res.json(), list.name, events.length));
    } catch (err) {
      console.warn(`Open data ${list.name}: ${(err as Error).message}`);
      failed.push(`Açık veri: ${list.name}`);
    }
  }
  return { events, failed };
}
