import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storyInsights } from '../src/insights.ts';
import { GraphError } from '../src/instagram.ts';
import { advice, formatWeek, keepRate, titleOf, weekStats, type PostStats, type WeekStats } from '../src/weekly.ts';

const post = (over: Partial<PostStats>): PostStats => ({
  title: 'Marketler üç gün kapalı', permalink: 'https://www.instagram.com/p/a/', kind: 'karusel', timestamp: '2026-12-23T17:30:00Z',
  reach: 1000, saved: 40, shares: 60, watchSeconds: null, skipRate: null, ...over,
});
const week = (over: Partial<WeekStats>): WeekStats => ({
  followers: 5980, reach: 4000, reachBefore: 3200, newPeople: 1600, followed: 42, unfollowed: 9, posts: [post({})], ...over,
});

const NO_PERMISSION = '(#10) Application does not have permission for this action';
const FEW_VIEWERS = '(#10) Not enough viewers for the media to show insights';

/** Answers Graph calls by path and metric; a string is an error message with code 10. */
function stubGraph(answer: (path: string, metric: string | null, url: URL) => unknown) {
  vi.stubGlobal('fetch', vi.fn(async (input: URL) => {
    const url = new URL(input);
    const body = answer(url.pathname.replace(/^\/v[\d.]+/, ''), url.searchParams.get('metric'), url);
    return typeof body === 'string'
      ? new Response(JSON.stringify({ error: { message: body, code: 10 } }), { status: 400 })
      : new Response(JSON.stringify(body), { status: 200 });
  }));
}

beforeEach(() => {
  vi.stubEnv('IG_USER_ID', '1');
  vi.stubEnv('IG_ACCESS_TOKEN', 't');
  vi.stubEnv('IG_GRAPH_BASE', '');
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('error 10', () => {
  it('tells a missing permission from a story with few viewers', () => {
    expect(new GraphError(NO_PERMISSION, 10)).toMatchObject({ isPermission: true, isTooFewViewers: false });
    expect(new GraphError(FEW_VIEWERS, 10)).toMatchObject({ isPermission: false, isTooFewViewers: true });
    expect(new GraphError('Permissions error', 200).isPermission).toBe(true);
    expect(new GraphError('Rate limit', 4).isPermission).toBe(false);
  });

  it('stops the story report without the permission instead of filling it with dashes', async () => {
    stubGraph((path) => (path === '/1/stories' ? { data: [{ id: 's', timestamp: '2026-12-21T06:30:00Z' }] } : NO_PERMISSION));
    await expect(storyInsights()).rejects.toMatchObject({ isPermission: true });
  });

  it('keeps a story with few viewers as dashes', async () => {
    stubGraph((path) => (path === '/1/stories' ? { data: [{ id: 's', timestamp: '2026-12-21T06:30:00Z' }] } : FEW_VIEWERS));
    expect(await storyInsights()).toMatchObject([{ id: 's', reach: null }]);
  });
});

describe('weekStats', () => {
  it('reads the account and only the posts of the last seven days', async () => {
    const now = new Date('2026-12-28T07:00:00Z');
    stubGraph((path, metric, url) => {
      if (path === '/1') return { followers_count: 5980 };
      if (path === '/1/media') {
        return { data: [
          { id: 'r', caption: 'Bir dakikada Berlin', media_type: 'VIDEO', media_product_type: 'REELS', permalink: 'https://x/r', timestamp: '2026-12-27T17:00:00Z' },
          { id: 'old', caption: 'Eski', media_type: 'IMAGE', media_product_type: 'FEED', timestamp: '2026-12-10T17:00:00Z' },
        ] };
      }
      if (path === '/1/insights' && metric === 'reach' && url.searchParams.get('breakdown')) {
        return { data: [{ total_value: { value: 900, breakdowns: [{ results: [{ dimension_values: ['FOLLOWER'], value: 500 }, { dimension_values: ['NON_FOLLOWER'], value: 400 }] }] } }] };
      }
      if (path === '/1/insights' && metric === 'reach') return { data: [{ total_value: { value: 600 } }] };
      if (path === '/r/insights' && metric === 'ig_reels_avg_watch_time') return { data: [{ values: [{ value: 14500 }] }] };
      if (path === '/r/insights' && metric === 'reach') return { data: [{ values: [{ value: 300 }] }] };
      return { data: [] };
    });
    const w = await weekStats(now);
    expect(w).toMatchObject({ followers: 5980, reach: 900, reachBefore: 600, newPeople: 400, followed: null });
    expect(w.posts).toHaveLength(1);
    expect(w.posts[0]).toMatchObject({ kind: 'reels', reach: 300, watchSeconds: 14.5, saved: null });
  });
});

describe('formatWeek', () => {
  it('shows the trend, the share of new people and ranks by saves and shares per reach', () => {
    const report = formatWeek(week({ posts: [post({ title: 'Büyük ama zayıf', reach: 5000, saved: 5, shares: 5 }), post({})] }));
    expect(report).toContain('<b>4.000</b> (geçen haftaya göre %25 fazla)');
    expect(report).toContain('Takipçi olmayan: 1.600 (%40)');
    expect(report).toContain('5.980 (42 yeni, 9 ayrılan)');
    expect(report.indexOf('Marketler')).toBeLessThan(report.indexOf('Büyük ama zayıf'));
    expect(report).toContain('100 kişide 10');
    expect(report).toContain('Öneri:</b> En çok kaydedilen ve paylaşılan konu "Marketler');
  });

  it('lists a post with little reach without ranking it, and escapes captions', () => {
    expect(keepRate(post({ reach: 40 }))).toBeNull();
    const report = formatWeek(week({ posts: [post({ title: '<b>A & B', reach: 40 })] }));
    expect(report).toContain('&lt;b&gt;A &amp; B');
    expect(report).not.toContain('100 kişide');
  });
});

describe('advice', () => {
  it('names the weakest point first', () => {
    expect(advice(week({ posts: [] }))).toContain('gönderi çıkmadı');
    expect(advice(week({ posts: [post({ kind: 'reels', skipRate: 62 })] }))).toContain('ilk 3 saniyede');
    expect(advice(week({ newPeople: 300 }))).toContain('Yeni insan için');
  });
});

it('takes the first line of a caption as the title', () => {
  expect(titleOf('\n  Kısa başlık \nDevamı')).toBe('Kısa başlık');
  expect(titleOf('kelime '.repeat(20)).length).toBeLessThanOrEqual(60);
  expect(titleOf(undefined)).toBe('Başlıksız gönderi');
});
