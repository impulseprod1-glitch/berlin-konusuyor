import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript module of the site, without types
import { loadCache, reuse, saveCache, updateCache } from '../../scripts/haber-onbellek.mjs';

interface Article { url: string; title: string; title_tr?: string; importance?: number; incident?: boolean; relevant?: boolean }
const now = new Date('2026-12-26T12:00:00Z');

describe('translation cache of the site', () => {
  it('does not ask again for an item that was translated but not shown', () => {
    const first: Article[] = [{ url: 'https://a.example/1', title: 'Unfall', title_tr: 'Kaza', incident: true, relevant: false, importance: 0 }];
    const cache = updateCache({}, first, now);
    const again: Article[] = [{ url: 'https://a.example/1', title: 'Unfall' }, { url: 'https://a.example/2', title: 'Neu' }];
    reuse(again, [], cache);
    expect(again[0]).toEqual(first[0]);
    expect(again.filter((a) => !a.title_tr).map((a) => a.title)).toEqual(['Neu']);
  });

  it('prefers the version on the page and copies only the editorial fields', () => {
    const cache = { u: { title_tr: 'eski', seen: now.toISOString() } };
    const list: Article[] = [{ url: 'u', title: 'x' }];
    reuse(list, [{ url: 'u', title: 'başka', title_tr: 'yeni' }], cache);
    expect(list[0]).toEqual({ url: 'u', title: 'x', title_tr: 'yeni' });
    const other: Article[] = [{ url: 'u', title: 'x' }];
    reuse(other, [], cache);
    expect(other[0]).toEqual({ url: 'u', title: 'x', title_tr: 'eski' });
  });

  it('forgets items after some days and never stores untranslated ones', () => {
    const cache = { old: { title_tr: 'a', seen: '2026-12-20T00:00:00Z' }, recent: { title_tr: 'b', seen: '2026-12-24T00:00:00Z' } };
    expect(Object.keys(updateCache(cache, [{ url: 'new', title: 'c' }], now))).toEqual(['recent']);
  });

  it('survives a missing or broken file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'onbellek-'));
    const path = join(dir, 'alt', 'c.json');
    expect(loadCache(path)).toEqual({});
    saveCache(path, { u: { title_tr: 'ş', seen: now.toISOString() } });
    expect(loadCache(path).u.title_tr).toBe('ş');
    expect(readFileSync(path, 'utf8').endsWith('\n')).toBe(true);
    writeFileSync(path, '<<<<<<< broken');
    expect(loadCache(path)).toEqual({});
  });
});
