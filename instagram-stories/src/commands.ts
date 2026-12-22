import * as storage from './storage.ts';
import * as telegram from './telegram.ts';

/*
 * Telegram hands out each message only once, but two series now listen to the
 * same chat: the news editions and the weekly events (whose veto window on
 * Thursday overlaps the evening edition's). Whoever reads the queue first
 * appends every command to a log in Storage, and each series reads its own
 * window from the log. /ekle links stay there until the events selection
 * takes them.
 */

const KEY = 'telegram';
const NAME = 'commands';
/** Long enough for a Thursday-to-Thursday /ekle; the log is small. */
const KEEP_DAYS = 10;

/** Old log plus new commands, oldest first, without entries older than KEEP_DAYS. */
export function mergeLog(log: telegram.TimedCommand[], fresh: telegram.TimedCommand[], now: number): telegram.TimedCommand[] {
  const cutoff = now - KEEP_DAYS * 86_400_000;
  return [...log, ...fresh].filter((c) => c.at >= cutoff).sort((a, b) => a.at - b.at);
}

async function syncLog(): Promise<telegram.TimedCommand[]> {
  // Read before the queue is acknowledged, so an unreachable Storage costs no command.
  let log = (await storage.loadJson<telegram.TimedCommand[]>(KEY, NAME)) ?? [];
  const fresh = await telegram.fetchCommands();
  // Another run may have appended meanwhile; saving over that would lose its commands.
  if (fresh.length > 0) log = (await storage.loadJson<telegram.TimedCommand[]>(KEY, NAME).catch(() => null)) ?? log;
  const merged = mergeLog(log, fresh, Date.now());
  // Saved before anything else happens: the queue is already acknowledged.
  if (fresh.length > 0 || merged.length !== log.length) await storage.saveJson(KEY, NAME, merged);
  return merged;
}

/** Commands sent between `from` and `until`, whoever read them off the queue. */
export async function commandsBetween(from: Date, until: Date): Promise<telegram.Command[]> {
  return (await syncLog()).filter((c) => c.at >= from.getTime() && c.at <= until.getTime()).map((c) => c.command);
}

/** Links sent with /ekle since `since`, newest note wins for a repeated link. */
export async function linksSince(since: Date): Promise<{ url: string; note?: string }[]> {
  const byUrl = new Map<string, { url: string; note?: string }>();
  for (const c of await syncLog()) {
    if (c.at >= since.getTime() && c.command.type === 'add') byUrl.set(c.command.url, { url: c.command.url, ...(c.command.note ? { note: c.command.note } : {}) });
  }
  return [...byUrl.values()];
}
