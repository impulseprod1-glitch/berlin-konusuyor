import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from '../src/config.ts';
import { buildCaption, CAPTION_MAX_CHARS, captionProblems, cleanHashtags, hashtagCount, LINK_NOTE, NO_SITE_NOTE } from '../src/events/caption.ts';
import { sampleEventPicks } from '../src/events/sample.ts';
import { publishCarousel, publishReel } from '../src/instagram.ts';

const from = '2026-12-17';

const events = config.events as { siteUrl: string };

describe('carousel caption', () => {
  afterEach(() => {
    events.siteUrl = '';
  });

  const picks = sampleEventPicks(from);
  const draft = { intro: "Bu hafta Berlin'de dolu dolu bir program var.", hashtags: ['#berlin', 'berlindeyaşam', '#Berlin', '#berlintürk', '#a b', '#konser', '#aile', '#fazla'] };

  it('lists every event as date · title · venue, with the link note, the CC BY credit and at most five tags', () => {
    const caption = buildCaption(draft, picks, from);
    for (const p of picks) expect(caption).toContain(`${p.title} · ${p.event.venue}`);
    expect(caption).toContain(NO_SITE_NOTE);
    expect(caption).not.toMatch(/https?:|\.com|berlinkonusuyor|profildeki|sitede/i);
    expect(caption).toContain('(CC BY)');
    expect(hashtagCount(caption)).toBe(5);
    expect(caption.split('\n').at(-1)).toBe('#berlin #berlindeyaşam #berlintürk #ab #konser');
  });

  it('drops a removed event and its credit line goes with the last open-data pick', () => {
    const kept = picks.filter((p) => !p.event.credit);
    const caption = buildCaption(draft, kept, from);
    expect(caption).not.toContain(picks.find((p) => p.event.credit)!.title);
    expect(caption).not.toContain('CC BY');
  });

  it('stays inside Instagram limits even with a runaway intro', () => {
    const caption = buildCaption({ intro: `${'çok uzun bir giriş #etiket '.repeat(200)}`, hashtags: [] }, [...picks, ...picks], from);
    expect([...caption].length).toBeLessThanOrEqual(CAPTION_MAX_CHARS);
    expect(hashtagCount(caption)).toBeLessThanOrEqual(5);
    expect(captionProblems(caption)).toEqual([]);
    expect(caption).toContain(NO_SITE_NOTE);
  });

  it('writes the address back into the caption once siteUrl is set', () => {
    events.siteUrl = 'berlinkonusuyor.com/#etkinlikler';
    const caption = buildCaption(draft, picks, from);
    expect(caption).toContain(`${LINK_NOTE}berlinkonusuyor.com/#etkinlikler`);
    expect(caption).not.toContain(NO_SITE_NOTE);
  });

  it('reports captions Instagram would reject', () => {
    expect(captionProblems('x'.repeat(2201))).toHaveLength(1);
    expect(captionProblems(Array.from({ length: 31 }, (_, i) => `#t${i}`).join(' '))).toHaveLength(1);
  });

  it('falls back to our own tags', () => {
    expect(cleanHashtags([])).toEqual(['#berlin', '#berlindeyaşam', '#berlintürk', '#berlinetkinlik']);
  });
});

describe('publishCarousel', () => {
  const calls: { method: string; path: string; body: Record<string, string> }[] = [];
  let next = 0;

  beforeEach(() => {
    calls.length = 0;
    next = 0;
    vi.stubEnv('IG_ACCESS_TOKEN', 'token');
    vi.stubEnv('IG_USER_ID', '42');
    vi.stubEnv('IG_GRAPH_BASE', 'https://graph.test/v1');
    vi.stubGlobal('fetch', vi.fn(async (url: URL, init: RequestInit) => {
      const body = init.body ? Object.fromEntries(new URLSearchParams(init.body as URLSearchParams)) : {};
      calls.push({ method: init.method!, path: url.pathname.replace('/v1', ''), body });
      const json = init.method === 'GET' ? { status_code: 'FINISHED' } : { id: url.pathname.endsWith('media_publish') ? 'post-1' : `c${++next}` };
      return new Response(JSON.stringify(json), { status: 200 });
    }));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('creates the items in order, then the CAROUSEL container with its children, then publishes', async () => {
    const id = await publishCarousel(['https://s/a.jpg', 'https://s/b.jpg', 'https://s/c.jpg'], 'Açıklama');
    expect(id).toBe('post-1');
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts.map((c) => c.path)).toEqual(['/42/media', '/42/media', '/42/media', '/42/media', '/42/media_publish']);
    expect(posts.slice(0, 3).map((c) => [c.body.image_url, c.body.is_carousel_item])).toEqual([
      ['https://s/a.jpg', 'true'],
      ['https://s/b.jpg', 'true'],
      ['https://s/c.jpg', 'true'],
    ]);
    expect(posts[3]!.body).toMatchObject({ media_type: 'CAROUSEL', children: 'c1,c2,c3', caption: 'Açıklama' });
    expect(posts[4]!.body.creation_id).toBe('c4');
    expect(posts.every((c) => c.body.access_token === 'token' && !('media_type' in c.body && c.body.media_type === 'STORIES'))).toBe(true);
  });

  it('publishes a Reel with cover and caption, also in the feed', async () => {
    expect(await publishReel('https://s/r.mp4', 'Açıklama', 'https://s/k.jpg')).toBe('post-1');
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts.map((c) => c.path)).toEqual(['/42/media', '/42/media_publish']);
    expect(posts[0]!.body).toMatchObject({ media_type: 'REELS', video_url: 'https://s/r.mp4', cover_url: 'https://s/k.jpg', caption: 'Açıklama', share_to_feed: 'true' });
  });

  it('sends cards with music as videos', async () => {
    await publishCarousel([{ video: 'https://s/a.mp4' }, { video: 'https://s/b.mp4' }], 'x');
    const items = calls.filter((c) => c.method === 'POST').slice(0, 2);
    for (const c of items) expect(c.body).toMatchObject({ media_type: 'VIDEO', is_carousel_item: 'true' });
    expect(items.map((c) => c.body.video_url)).toEqual(['https://s/a.mp4', 'https://s/b.mp4']);
  });

  it('refuses a carousel of one image before calling Instagram', async () => {
    await expect(publishCarousel(['https://s/a.jpg'], 'x')).rejects.toThrow('2–10 images');
    expect(calls).toHaveLength(0);
  });
});
