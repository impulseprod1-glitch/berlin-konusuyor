import { config } from './config.ts';
import { writeStories, type Story } from './editor.ts';
import { fetchFeeds } from './feeds.ts';
import { loadPool, pickImages, RECENT_LIMIT } from './images.ts';
import { ContainerError, GraphError, publishStory } from './instagram.ts';
import { videosIfMusic } from './music.ts';
import { renderSlides, type RenderedSlide } from './render/render.ts';
import { editionSlides } from './render/templates.ts';
import * as storage from './storage.ts';
import * as telegram from './telegram.ts';
import { loadSponsors, sponsorFor, type Sponsor } from './sponsor.ts';
import { editionKey, previousEdition, publishAt, timeLabel, type Edition } from './schedule.ts';
import { sleep, turkishDate } from './time.ts';

/*
 * Two editions per Berlin day (morning and evening, see schedule.ts), each in
 * two steps:
 *   prepare (~50 min before) – news → stories → slides → Storage → Telegram preview
 *   publish (publish time)   – read the veto, then post the slides as stories
 * Every step leaves a marker in Firebase Storage, so a re-run (the second cron in
 * summer, or a manual run) resumes where the last one stopped and never posts
 * a slide twice.
 */

export interface Manifest {
  isoDate: string;
  preparedAt: string;
  stories: Story[];
  /** Cover first, then one image per story. */
  imageUrls: string[];
  /** Same slides as MP4 with background music; absent when no track is set up. */
  videoUrls?: string[];
  /** File name of the music track, for the preview. */
  music?: string;
  failedFeeds: string[];
  /** Background photos of the last days, newest last, so they are not repeated soon. */
  recentImages?: string[];
  coverImage?: string;
  /** Booked sponsor of this edition; its ad slide comes last. */
  sponsor?: Sponsor;
}

export interface Production {
  stories: Story[];
  rendered: RenderedSlide[];
  failedFeeds: string[];
  recentImages: string[];
  coverImage?: string;
  sponsor?: Sponsor;
  /** Problems in sponsorlar.json, shown in the Telegram preview. */
  sponsorProblems: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The cover always shows a general Berlin view. */
const COVER_PICK = { category: 'BERLİN', topic: 'berlin-genel', kicker: '', headline: '', summary: '' } as const;

/** The two editions before this one (about a day of news), newest first. */
async function previousManifests(edition: Edition): Promise<Manifest[]> {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return [];
  const one = previousEdition(edition);
  const two = previousEdition(one);
  const found = await Promise.all([one, two].map((e) => storage.loadJson<Manifest>(editionKey(e), 'manifest')));
  return found.filter((m): m is Manifest => m !== null);
}

const slides = (stories: Story[], edition: Edition, coverImage?: string, sponsor?: Sponsor) => {
  const look = config.editions[edition.slot];
  return editionSlides(stories, edition.isoDate, look.label, coverImage, look.title, sponsor);
};

/** News in, rendered slides out. No side effects besides API calls. */
export async function produce(edition: Edition, now: Date): Promise<Production> {
  const { isoDate } = edition;
  const look = config.editions[edition.slot];
  const previous = await previousManifests(edition);
  const { items, failed } = await fetchFeeds(config.feeds, now, look.maxItemAgeHours);
  console.log(`${items.length} fresh items, ${failed.length} feeds failed`);
  if (items.length < config.minStoryCount) {
    throw new Error(`Only ${items.length} fresh news items – feeds may be down (${failed.join(', ') || 'none failed'})`);
  }

  const written = await writeStories(items, {
    isoDate,
    brief: `${look.brief} Yayın saati: ${timeLabel(edition)}.`,
    previousHeadlines: previous.flatMap((m) => m.stories.map((s) => s.headline)),
  });
  if (written.length < config.minStoryCount) {
    throw new Error(`Only ${written.length} usable stories – not enough for an edition`);
  }

  const recent = previous.find((m) => m.recentImages)?.recentImages ?? [];
  const pool = loadPool();
  const seed = editionKey(edition);
  const images = pickImages(written, pool, recent, seed);
  const stories = written.map((story, i) => (images[i] ? { ...story, image: images[i] } : story));
  const storyImages = images.filter((x): x is string => x !== undefined);
  const [coverImage] = pickImages([COVER_PICK], pool.filter((p) => !storyImages.includes(p.path)), recent, `${seed}:cover`);
  const used = [...storyImages, ...(coverImage ? [coverImage] : [])];
  const recentImages = [...recent.filter((x) => !used.includes(x)), ...used].slice(-RECENT_LIMIT);

  const bookings = loadSponsors();
  bookings.problems.forEach((p) => console.warn(`Sponsor: ${p}`));
  const sponsor = sponsorFor(edition, bookings.sponsors);
  if (sponsor) console.log(`Sponsor: ${sponsor.marka}`);

  const rendered = await renderSlides(slides(stories, edition, coverImage, sponsor));
  return { stories, rendered, failedFeeds: failed, recentImages, coverImage, sponsor, sponsorProblems: bookings.problems };
}

async function uploadAll(key: string, rendered: RenderedSlide[]): Promise<string[]> {
  return Promise.all(rendered.map((slide) => storage.uploadImage(key, slide.name, slide.jpeg)));
}

interface Uploaded {
  imageUrls: string[];
  videoUrls?: string[];
  music?: string;
  musicIssue?: string;
}

/** Images always; music videos as well when a track is set up and encoding works. */
async function uploadEdition(key: string, slot: string, rendered: RenderedSlide[]): Promise<Uploaded> {
  const imageUrls = await uploadAll(key, rendered);
  const music = await videosIfMusic(rendered, slot);
  if (!music.videos) {
    console.log(`Music: none – ${music.reason ?? 'no track in assets/muzik/'}; publishing images`);
    return { imageUrls, musicIssue: music.reason ?? undefined };
  }
  const videoUrls = await Promise.all(music.videos.map((v) => storage.uploadVideo(key, v.name, v.mp4)));
  const track = music.track.split('/').pop();
  console.log(`Music: ${track} – ${videoUrls.length} video stories uploaded`);
  return { imageUrls, videoUrls, music: track };
}

export async function prepareEdition(edition: Edition, now: Date): Promise<Manifest> {
  const key = editionKey(edition);
  const { stories, rendered, failedFeeds, recentImages, coverImage, sponsor, sponsorProblems } = await produce(edition, now);
  const { musicIssue, ...uploaded } = await uploadEdition(key, edition.slot, rendered);
  const manifest: Manifest = {
    isoDate: edition.isoDate,
    preparedAt: new Date().toISOString(),
    stories,
    ...uploaded,
    failedFeeds,
    recentImages,
    coverImage,
    ...(sponsor ? { sponsor } : {}),
  };
  await storage.saveJson(key, 'manifest', manifest);

  const { date, weekday } = turkishDate(edition.isoDate);
  await telegram.sendAlbum(manifest.imageUrls);
  await telegram.sendMessage(
    telegram.previewText({
      dateLabel: `${config.editions[edition.slot].label} · ${date} ${weekday}`,
      publishTime: timeLabel(edition),
      stories,
      failedFeeds,
      warnings: [
        ...rendered.filter((r) => r.overflow.length > 0).map((r) => `${r.name}: metin kutuya sığmadı`),
        ...(musicIssue ? [`Müzik eklenemedi, resim olarak yayınlanacak: ${musicIssue}`] : []),
        ...sponsorProblems.map((p) => `Sponsor: ${p}`),
      ],
    }) +
      (manifest.music ? `\n\n🎵 Müzik: ${manifest.music} (story'ler sesli video olarak yayınlanacak)` : '') +
      (sponsor ? `\n\n📢 Sponsor: ${sponsor.marka} (reklam karesi en sonda)` : ''),
  );
  console.log(`Prepared ${stories.length} stories for ${key}`);
  return manifest;
}

/**
 * The music video when there is one; if Instagram rejects it before anything
 * went live, the silent image keeps the edition complete.
 */
async function publishSlide(imageUrl: string, videoUrl: string | undefined): Promise<{ mediaId: string; as: string }> {
  if (!videoUrl) return { mediaId: await publishStory({ image: imageUrl }), as: 'image' };
  try {
    return { mediaId: await publishStory({ video: videoUrl }), as: 'video with music' };
  } catch (err) {
    if (!(err instanceof ContainerError) || err.isAuth) throw err;
    console.warn(`Video story rejected (${err.message}) – publishing the image instead`);
    return { mediaId: await publishStory({ image: imageUrl }), as: 'image (video fallback)' };
  }
}

export async function publishEdition(edition: Edition, opts: { immediate: boolean }): Promise<void> {
  const key = editionKey(edition);
  const label = config.editions[edition.slot].label;
  if (await storage.exists(key, 'state-done')) {
    console.log(`Edition ${key} already finished – nothing to do`);
    return;
  }

  let manifest = await storage.loadJson<Manifest>(key, 'manifest');
  if (!manifest) {
    // The prepare run was skipped or failed; produce now and still give the
    // editor a short veto window rather than posting unseen content.
    console.warn('No prepared edition found – preparing now');
    manifest = await prepareEdition(edition, new Date());
  }

  let decision = await storage.loadJson<telegram.Decision>(key, 'state-decision');
  if (!decision) {
    const preparedAt = new Date(manifest.preparedAt);
    const deadline = opts.immediate
      ? new Date()
      : new Date(Math.max(publishAt(edition).getTime(), preparedAt.getTime() + config.minVetoMinutes * 60_000));
    const wait = deadline.getTime() - Date.now();
    if (wait > 0) {
      console.log(`Waiting ${Math.round(wait / 1000)} s for the veto window to close`);
      await sleep(wait);
    }
    decision = telegram.applyCommands(await telegram.readCommands(preparedAt, deadline), manifest.stories.length);
    // Persisted because Telegram hands out each command only once.
    await storage.saveJson(key, 'state-decision', decision);
  }

  if (decision.cancelled) {
    console.log(`Edition ${key} cancelled from Telegram – nothing published`);
    await storage.saveJson(key, 'state-done', { status: 'cancelled', at: new Date().toISOString() });
    await telegram.sendMessage(`⏸️ ${label} iptal edildi. Instagram'da hiçbir şey yayınlanmadı.`);
    return;
  }

  let { imageUrls, videoUrls } = manifest;
  if (decision.removed.length > 0) {
    // Removing a story changes the cover list and every "02 / 05" counter.
    const kept = manifest.stories.filter((_, i) => !decision.removed.includes(i + 1));
    const rendered = await renderSlides(slides(kept, edition, manifest.coverImage, manifest.sponsor));
    ({ imageUrls, videoUrls } = await uploadEdition(key, edition.slot, rendered));
    console.log(`Re-rendered without stories ${decision.removed.join(', ')}`);
  }

  console.log(videoUrls ? `Publishing ${videoUrls.length} video stories with ${manifest.music ?? 'music'}` : 'Publishing image stories (no music)');
  for (const [i, url] of imageUrls.entries()) {
    const marker = `state-published-${pad(i)}`;
    if (await storage.exists(key, marker)) continue;
    try {
      const { mediaId, as } = await publishSlide(url, videoUrls?.[i]);
      await storage.saveJson(key, marker, { mediaId, as, at: new Date().toISOString() });
      console.log(`Published slide ${i + 1}/${imageUrls.length} as ${as}: ${mediaId}`);
    } catch (err) {
      if (err instanceof GraphError && err.isAuth) {
        throw new Error(`Instagram token geçersiz veya süresi dolmuş (README → Token). Detay: ${err.message}`);
      }
      throw new Error(`Slide ${i + 1}/${imageUrls.length} could not be published: ${(err as Error).message}`);
    }
  }

  await storage.saveJson(key, 'state-done', { status: 'published', count: imageUrls.length, at: new Date().toISOString() });
  await telegram.sendMessage(`✅ ${label} yayında: ${imageUrls.length} story (kapak + ${imageUrls.length - 1 - (manifest.sponsor ? 1 : 0)} haber${manifest.sponsor ? ' + sponsor' : ''}).`);

  const deleted = await storage.deleteOlderThan(config.retentionDays, new Date()).catch((err: Error) => {
    console.warn(`Cleanup failed: ${err.message}`);
    return 0;
  });
  if (deleted > 0) console.log(`Deleted ${deleted} old story files`);
}
