import { readFile } from 'node:fs/promises';
import { reelCaption } from './aciklama.ts';
import { newsReel, type NewsReel } from './haber.ts';
import { newsVideo } from './haberVideo.ts';
import { readyReel } from './hazir.ts';
import { reelContent } from './icerik.ts';
import { reelKind, type ReelEdition } from './plan.ts';
import { reelVideo } from './video.ts';

/** A finished Reel of any kind, ready for the preview and for Instagram. */
export interface FinishedReel {
  title: string;
  mp4: Buffer;
  cover: Buffer;
  caption: string;
  links: { text: string; url?: string }[];
  warnings: string[];
  /** Set when something must be checked by hand: then the Reel waits for a yes. */
  hold?: string;
  /** Events or headline shown, so later Reels do not repeat them. */
  keys: string[];
}

export async function finishNews(reel: NewsReel, isoDate: string, voices?: Parameters<typeof newsVideo>[2]): Promise<FinishedReel> {
  const { mp4, cover, warnings } = await newsVideo(reel, isoDate, voices);
  return { title: `Haber: ${reel.headline}`, mp4, cover, caption: reel.caption, links: reel.links.map((url, i) => ({ text: `Kaynak ${i + 1}`, url })), warnings: [...reel.warnings, ...warnings], keys: [reel.headline] };
}

export async function makeReel(edition: ReelEdition, now: Date): Promise<FinishedReel> {
  const ready = readyReel(edition.isoDate);
  if (ready) {
    const [mp4, cover] = await Promise.all([readFile(ready.videoPath), readFile(ready.coverPath)]);
    // Nobody looked at it on the way from the draft to here: it always waits for a yes.
    return { title: ready.title, mp4, cover, caption: ready.caption, links: [], warnings: [], hold: ready.check, keys: [] };
  }
  if (reelKind(edition.isoDate) === 'haber') return finishNews(await newsReel(edition, now), edition.isoDate);
  const content = await reelContent(edition, now);
  const { mp4, cover } = await reelVideo(content.events, edition.isoDate, content.checkedOn);
  return {
    title: 'Takvim',
    mp4,
    cover,
    caption: reelCaption(content, edition.isoDate),
    links: content.events.map((e) => ({ text: e.title, ...(e.url ? { url: e.url } : {}) })),
    warnings: content.warnings,
    ...(content.hold ? { hold: content.hold } : {}),
    keys: content.keys,
  };
}
