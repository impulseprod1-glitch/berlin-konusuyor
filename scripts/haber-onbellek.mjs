import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

/*
 * What the editor model already wrote, by URL. The page keeps only the
 * selected items; without this file the rejected ones would be translated,
 * and paid for, again on every run while they are still in the feeds.
 */

const FIELDS = ['title_tr', 'summary_tr', 'category', 'importance', 'relevant', 'scope', 'incident'];
export const KEEP_DAYS = 5;

export function editorialFields(item) {
  return Object.fromEntries(FIELDS.filter((k) => item[k] !== undefined).map((k) => [k, item[k]]));
}

/** Fills in earlier translations; the page's own version wins over the cache. */
export function reuse(articles, oldArticles, cache) {
  const shown = new Map(oldArticles.filter((a) => a.title_tr).map((a) => [a.url, a]));
  for (const a of articles) {
    const known = shown.get(a.url) ?? (Object.hasOwn(cache, a.url) ? cache[a.url] : undefined);
    if (known) Object.assign(a, editorialFields(known));
  }
}

/** Adds this run's translations and forgets items not seen in a feed for some days. */
export function updateCache(cache, articles, now = new Date()) {
  const oldest = now.getTime() - KEEP_DAYS * 86_400_000;
  const next = Object.fromEntries(Object.entries(cache).filter(([, e]) => new Date(e.seen).getTime() >= oldest));
  for (const a of articles) {
    if (a.url && a.title_tr) next[a.url] = { ...editorialFields(a), seen: now.toISOString() };
  }
  return next;
}

/** An unreadable file only costs a new translation, never the run. */
export function loadCache(path) {
  try {
    const data = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
    return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
  } catch (err) {
    console.warn(`  ⚠️ Çeviri önbelleği okunamadı: ${err.message}`);
    return {};
  }
}

export function saveCache(path, cache) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(cache, null, 1)}\n`, 'utf8');
}
