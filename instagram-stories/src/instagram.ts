import { env } from './env.ts';
import { sleep } from './time.ts';

/*
 * Instagram content publishing is a two-step API: create a media container
 * from a public image URL, wait until Instagram has fetched it, then publish.
 * Stories appear in publishing order, so callers publish strictly in sequence.
 */

export class GraphError extends Error {
  constructor(
    message: string,
    readonly code?: number,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'GraphError';
  }

  /** Error 190: the token expired or was revoked – needs a human, not a retry. */
  get isAuth(): boolean {
    return this.code === 190;
  }

  /**
   * Error 10 has two meanings on the insights endpoints: a story with fewer
   * than 5 viewers ("Not enough viewers …") and a token without the insights
   * permission ("Application does not have permission …"). Only the text tells
   * them apart, and only the second one needs a human.
   */
  get isTooFewViewers(): boolean {
    return this.code === 10 && /not enough viewers/i.test(this.message);
  }

  /** The token lacks a permission: 10 (see above) and the 200–299 range. */
  get isPermission(): boolean {
    const code = this.code ?? -1;
    return (code === 10 && !this.isTooFewViewers) || (code >= 200 && code <= 299);
  }

  /** Rate limits and transient faults: nothing was published, trying again is safe. */
  get isRetryable(): boolean {
    return [1, 2, 4, 17, 32, 613].includes(this.code ?? -1);
  }
}

const base = () => (process.env.IG_GRAPH_BASE || 'https://graph.facebook.com/v26.0').replace(/\/$/, '');

/** Instagram Login tokens talk to graph.instagram.com, Facebook Login tokens to graph.facebook.com. */
export const usesInstagramLogin = () => base().includes('graph.instagram.com');

export async function graph<T>(method: 'GET' | 'POST', path: string, params: Record<string, string>): Promise<T> {
  const url = new URL(`${base()}${path}`);
  const all = { ...params, access_token: env('IG_ACCESS_TOKEN') };
  let init: RequestInit = { method };
  if (method === 'GET') Object.entries(all).forEach(([k, v]) => url.searchParams.set(k, v));
  else init = { method, body: new URLSearchParams(all) };

  const res = await fetch(url, init);
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!res.ok || json.error) {
    throw new GraphError(json.error?.message ?? `HTTP ${res.status}`, json.error?.code, res.status);
  }
  return json;
}

async function retrying<T>(what: string, fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof GraphError) || !err.isRetryable || i >= attempts) throw err;
      console.warn(`${what} failed (${err.message}), retry ${i}/${attempts - 1}`);
      await sleep(10_000 * i);
    }
  }
}

/**
 * Thrown before anything was published (container failed or never became
 * ready), so publishing the same slide another way cannot post it twice.
 */
export class ContainerError extends GraphError {
  constructor(message: string, code?: number, status?: number) {
    super(message, code, status);
    this.name = 'ContainerError';
  }
}

async function waitUntilReady(containerId: string, attempts: number, everyMs: number): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    const { status_code } = await graph<{ status_code?: string }>('GET', `/${containerId}`, { fields: 'status_code' });
    if (status_code === 'FINISHED') return;
    if (status_code === 'ERROR' || status_code === 'EXPIRED') {
      throw new ContainerError(`Container ${containerId} ended in status ${status_code}`);
    }
    await sleep(everyMs);
  }
  throw new ContainerError(`Container ${containerId} was not ready after ${(attempts * everyMs) / 1000} s`);
}

export type StoryMedia = { image: string } | { video: string };

/** Creates a media container and waits until Instagram has it; any failure is a ContainerError. */
async function container(igUser: string, what: string, params: Record<string, string>, slow: boolean): Promise<string> {
  try {
    const created = await retrying(`Create ${what}`, () => graph<{ id: string }>('POST', `/${igUser}/media`, params));
    // Instagram transcodes videos first; that takes far longer than fetching an image.
    if (slow) await waitUntilReady(created.id, 60, 5_000);
    else await waitUntilReady(created.id, 30, 3_000);
    return created.id;
  } catch (err) {
    if (err instanceof ContainerError || !(err instanceof GraphError) || err.isAuth) throw err;
    throw new ContainerError(err.message, err.code, err.status);
  }
}

function createContainer(igUser: string, m: StoryMedia): Promise<string> {
  const source: Record<string, string> = 'video' in m ? { video_url: m.video } : { image_url: m.image };
  return container(igUser, 'story container', { ...source, media_type: 'STORIES' }, 'video' in m);
}

/** Publishes one story (image, or video with sound) and returns the Instagram media id. */
export async function publishStory(media: StoryMedia | string): Promise<string> {
  const m: StoryMedia = typeof media === 'string' ? { image: media } : media;
  const igUser = env('IG_USER_ID');
  const creationId = await createContainer(igUser, m);
  // Only rate-limit errors are retried here: a timeout after a successful
  // publish would otherwise post the same story twice.
  const published = await retrying('Publish story', () =>
    graph<{ id: string }>('POST', `/${igUser}/media_publish`, { creation_id: creationId }),
  );
  return published.id;
}

/** Publishes one image with a caption as a feed post. */
export async function publishPhoto(imageUrl: string, caption: string): Promise<string> {
  const igUser = env('IG_USER_ID');
  const creationId = await container(igUser, 'feed photo', { image_url: imageUrl, caption }, false);
  const published = await retrying('Publish photo', () =>
    graph<{ id: string }>('POST', `/${igUser}/media_publish`, { creation_id: creationId }),
  );
  return published.id;
}

/**
 * Publishes a feed carousel (2–10 images or videos, same aspect ratio) with a
 * caption: one container per card with is_carousel_item, then the CAROUSEL container
 * with the children in order, then media_publish. Everything before the last
 * step throws ContainerError, i.e. nothing went out.
 */
export async function publishCarousel(cards: (string | StoryMedia)[], caption: string): Promise<string> {
  if (cards.length < 2 || cards.length > 10) throw new ContainerError(`A carousel needs 2–10 images, got ${cards.length}`);
  const igUser = env('IG_USER_ID');
  const children: string[] = [];
  for (const card of cards) {
    const video = typeof card === 'object' && 'video' in card;
    const source: Record<string, string> = video ? { media_type: 'VIDEO', video_url: card.video } : { image_url: typeof card === 'string' ? card : card.image };
    children.push(await container(igUser, 'carousel item', { ...source, is_carousel_item: 'true' }, video));
  }
  const parent = await container(igUser, 'carousel container', { media_type: 'CAROUSEL', children: children.join(','), caption }, false);
  const published = await retrying('Publish carousel', () =>
    graph<{ id: string }>('POST', `/${igUser}/media_publish`, { creation_id: parent }),
  );
  return published.id;
}

/**
 * Publishes a Reel that also appears in the feed. Everything before the last
 * step throws ContainerError, i.e. nothing went out.
 */
export async function publishReel(videoUrl: string, caption: string, coverUrl: string): Promise<string> {
  const igUser = env('IG_USER_ID');
  const creationId = await container(igUser, 'reel', { media_type: 'REELS', video_url: videoUrl, cover_url: coverUrl, caption, share_to_feed: 'true' }, true);
  const published = await retrying('Publish reel', () =>
    graph<{ id: string }>('POST', `/${igUser}/media_publish`, { creation_id: creationId }),
  );
  return published.id;
}
