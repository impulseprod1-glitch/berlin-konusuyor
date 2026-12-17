import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleEventPicks } from '../src/events/sample.ts';

/*
 * Thursday's publish posts the stories and the feed carousel. They fail
 * separately, a veto covers both, and nothing is ever posted twice.
 */

const store = new Map<string, unknown>();

vi.mock('../src/storage.ts', () => ({
  exists: vi.fn(async (_d: string, name: string) => store.has(name)),
  loadJson: vi.fn(async (_d: string, name: string) => store.get(name) ?? null),
  saveJson: vi.fn(async (_d: string, name: string, data: unknown) => void store.set(name, data)),
  uploadImage: vi.fn(async (_d: string, name: string) => `https://storage/re-${name}.jpg`),
}));
vi.mock('../src/commands.ts', () => ({ commandsBetween: vi.fn(async () => []), linksSince: vi.fn(async () => []) }));
vi.mock('../src/telegram.ts', async (orig) => ({
  ...(await orig<typeof import('../src/telegram.ts')>()),
  sendMessage: vi.fn(async () => undefined),
  sendAlbum: vi.fn(async () => undefined),
}));
vi.mock('../src/instagram.ts', async (orig) => ({
  ...(await orig<typeof import('../src/instagram.ts')>()),
  publishStory: vi.fn(async (m: { image: string }) => `story-${m.image}`),
  publishCarousel: vi.fn(async () => 'carousel-1'),
}));
vi.mock('../src/events/site.ts', () => ({ syncSiteEvents: vi.fn(async () => ({ written: 5, deleted: 0 })) }));
vi.mock('../src/render/render.ts', () => ({
  renderSlides: vi.fn(async (slides: { name: string }[]) => slides.map((s) => ({ name: s.name, jpeg: Buffer.from(''), overflow: [] }))),
}));

const { publishEvents } = await import('../src/events/edition.ts');
const instagram = await import('../src/instagram.ts');
const commands = await import('../src/commands.ts');
const telegram = await import('../src/telegram.ts');

const edition = { isoDate: '2026-12-17', kind: 'seri' as const };
const picks = sampleEventPicks(edition.isoDate);
const manifest = {
  isoDate: edition.isoDate,
  kind: 'seri',
  preparedAt: '2026-12-17T16:00:00Z',
  from: edition.isoDate,
  until: '2026-12-27',
  picks,
  imageUrls: ['cover', 'e1', 'e2', 'e3', 'e4', 'e5', 'end'].map((n) => `https://storage/${n}.jpg`),
  carouselUrls: ['k0', 'k1', 'k2', 'k3', 'k4', 'k5'].map((n) => `https://storage/${n}.jpg`),
  captionDraft: { intro: 'Haftanın seçkisi.', hashtags: ['#berlin', '#berlintürk'] },
  failedSources: [],
  warnings: [],
};
const cmd = (text: string) => telegram.parseCommand(text)!;

beforeEach(() => {
  store.clear();
  store.set('manifest', manifest);
  vi.clearAllMocks();
});

describe('publishEvents with the carousel', () => {
  it('posts the stories, then the carousel with its caption, and records both', async () => {
    await publishEvents(edition, { immediate: true });
    expect(vi.mocked(instagram.publishStory)).toHaveBeenCalledTimes(7);
    const [urls, caption] = vi.mocked(instagram.publishCarousel).mock.calls[0]!;
    expect(urls).toEqual(manifest.carouselUrls);
    expect(caption).toContain('Haftanın seçkisi.');
    expect(caption).toContain(picks[0]!.title);
    expect(store.get('state-carousel')).toMatchObject({ mediaId: 'carousel-1', count: 6 });
    expect(store.get('state-done')).toMatchObject({ status: 'published', carousel: true });
  });

  it('removes a vetoed event from the carousel and its caption too', async () => {
    vi.mocked(commands.commandsBetween).mockResolvedValueOnce([cmd('/etkinlik cikar 2')]);
    await publishEvents(edition, { immediate: true });
    const [urls, caption] = vi.mocked(instagram.publishCarousel).mock.calls[0]!;
    expect(urls).toEqual(['k00-karusel-kapak', 'k01-karusel', 'k02-karusel', 'k03-karusel', 'k04-karusel'].map((n) => `https://storage/re-${n}.jpg`));
    expect(caption).not.toContain(picks[1]!.title);
    expect(vi.mocked(instagram.publishStory)).toHaveBeenCalledTimes(6);
  });

  it('posts neither when the series is cancelled', async () => {
    vi.mocked(commands.commandsBetween).mockResolvedValueOnce([cmd('/etkinlik iptal')]);
    await publishEvents(edition, { immediate: true });
    expect(instagram.publishStory).not.toHaveBeenCalled();
    expect(instagram.publishCarousel).not.toHaveBeenCalled();
  });

  it('still posts the stories when the carousel fails, and retries only the carousel', async () => {
    vi.mocked(instagram.publishCarousel).mockRejectedValueOnce(new Error('carousel boom'));
    await expect(publishEvents(edition, { immediate: true })).rejects.toThrow('Karusel: carousel boom');
    expect(instagram.publishStory).toHaveBeenCalledTimes(7);
    expect(store.has('state-done')).toBe(false);
    expect(vi.mocked(telegram.sendMessage).mock.calls.at(-1)![0]).toContain('✅');

    vi.clearAllMocks();
    await publishEvents(edition, { immediate: true });
    expect(instagram.publishStory).not.toHaveBeenCalled();
    expect(instagram.publishCarousel).toHaveBeenCalledTimes(1);
    expect(store.get('state-done')).toMatchObject({ status: 'published' });
  });

  it('still posts the carousel when a story fails', async () => {
    vi.mocked(instagram.publishStory).mockRejectedValueOnce(new Error('story boom'));
    await expect(publishEvents(edition, { immediate: true })).rejects.toThrow("Story'ler");
    expect(instagram.publishCarousel).toHaveBeenCalledTimes(1);
    expect(store.has('state-carousel')).toBe(true);
  });

  it('never posts the same carousel twice', async () => {
    store.set('state-carousel', { mediaId: 'old' });
    await publishEvents(edition, { immediate: true });
    expect(instagram.publishCarousel).not.toHaveBeenCalled();
  });
});
