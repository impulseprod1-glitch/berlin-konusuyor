import { config } from './config.ts';
import { writeStories, type Story } from './editor.ts';
import { fetchFeeds, type NewsItem } from './feeds.ts';
import { loadPool, pickImages, RECENT_LIMIT } from './images.ts';
import { ContainerError, GraphError, publishStory } from './instagram.ts';
import { guideFor, loadGuides, nextGuide } from './amt.ts';
import { ffmpegAvailable, findTrack, videosIfMusic, type StoryVideo } from './music.ts';
import { toBubbles, writeBubbles } from './ogle.ts';
import { amtScenes } from './render/amt-rehberi.ts';
import { renderAnimated, type MotionScene } from './render/motion.ts';
import { ogleScene } from './render/ogle-arasi.ts';
import { renderSlides, type RenderedSlide } from './render/render.ts';
import { editionSlides } from './render/templates.ts';
import * as storage from './storage.ts';
import * as telegram from './telegram.ts';
import { commandsBetween } from './commands.ts';
import { loadSponsors, sponsorFor, type Sponsor } from './sponsor.ts';
import { editionKey, isAnimated, previousEdition, publishAt, timeLabel, type Edition } from './schedule.ts';
import { sleep, turkishDate } from './time.ts';
import { isWeeklyRecap, storiesAsItems, weekStories } from './week.ts';

/*
 * Three editions per Berlin day (morning, lunch and evening, see schedule.ts), each in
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
  /** Set when the lunch slot carried an Amt Rehberi guide instead of news (guide number). */
  amt?: number;
}

export interface Production {
  stories: Story[];
  rendered: RenderedSlide[];
  failedFeeds: string[];
  recentImages: string[];
  coverImage?: string;
  sponsor?: Sponsor;
  /** Problems in sponsorlar.json or the Amt Rehberi files, shown in the Telegram preview. */
  sponsorProblems: string[];
  /** Animated editions come with their videos already encoded. */
  videos?: StoryVideo[];
  track?: string;
  amt?: { no: number; konu: string };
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

const WEEKLY = {
  label: 'Hafta Sonu',
  title: 'Haftanın özeti',
  brief:
    'Haftanın özeti (pazar akşamı): bu hafta yayınladığımız haberlerden okurun hayatını en çok etkileyen gelişmeleri seç. Aynı konudaki haberleri tek haberde birleştir; özet, konunun hafta boyunca nereye vardığını anlatsın.',
};

const slides = (stories: Story[], edition: Edition, coverImage?: string, sponsor?: Sponsor) => {
  const look = isWeeklyRecap(edition) ? WEEKLY : config.editions[edition.slot];
  return editionSlides(stories, edition.isoDate, look.label, coverImage, look.title, sponsor);
};

/** Sunday evening: the week's published stories instead of fresh feeds; feeds if the week cannot be read. */
async function editionInput(edition: Edition, now: Date, maxAgeHours: number): Promise<{ items: NewsItem[]; failed: string[]; brief: string; weekly: boolean }> {
  if (isWeeklyRecap(edition)) {
    const week = await weekStories(edition.isoDate);
    if (week.length >= config.minStoryCount + 2) {
      console.log(`Weekly recap from ${week.length} stories of the week`);
      return { items: storiesAsItems(week), failed: [], brief: WEEKLY.brief, weekly: true };
    }
    console.warn(`Only ${week.length} stories this week – regular evening edition instead`);
  }
  const { items, failed } = await fetchFeeds(config.feeds, now, maxAgeHours);
  return { items, failed, brief: config.editions[edition.slot].brief, weekly: false };
}

/** Renders animated scenes with the edition's track; the posters double as image fallback. */
async function animate(scenes: MotionScene[], slot: string): Promise<{ rendered: RenderedSlide[]; videos: StoryVideo[]; track?: string }> {
  if (!(await ffmpegAvailable())) throw new Error('ffmpeg bulunamadı – animasyonlu story üretilemiyor');
  const track = await findTrack(slot);
  const animated = await renderAnimated(scenes, track);
  return {
    rendered: animated.map(({ name, jpeg, overflow }) => ({ name, jpeg, overflow })),
    videos: animated.map(({ name, mp4 }) => ({ name, mp4 })),
    track: track?.split('/').pop(),
  };
}

const ogleScenes = (stories: Story[], edition: Edition) => [ogleScene(toBubbles(stories), edition.isoDate, timeLabel(edition))];

/**
 * The lunch slot: this day's Amt Rehberi guide if there is one, otherwise
 * Öğle arası Berlin from the latest Berlin news.
 */
async function produceAnimated(edition: Edition, now: Date, previous: Manifest[]): Promise<Production> {
  const recentImages = previous.find((m) => m.recentImages)?.recentImages ?? [];
  const guides = loadGuides();
  guides.problems.forEach((p) => console.warn(`Amt Rehberi: ${p}`));
  const guide = guideFor(edition.isoDate, guides.guides);
  if (guide) {
    console.log(`Amt Rehberi ${guide.no}: ${guide.konu}`);
    const out = await animate(amtScenes(guide, nextGuide(edition.isoDate, guides.guides)), edition.slot);
    return { stories: [], ...out, failedFeeds: [], recentImages, sponsorProblems: guides.problems, amt: { no: guide.no, konu: guide.konu } };
  }

  const look = config.editions[edition.slot];
  const { items, failed } = await fetchFeeds(config.feeds, now, look.maxItemAgeHours);
  // World news cannot be a Berlin note; leaving it out keeps the request small.
  const local = items.filter((i) => i.region !== 'WORLD');
  console.log(`${local.length} fresh Berlin/Germany items, ${failed.length} feeds failed`);
  const stories = await writeBubbles(local, {
    isoDate: edition.isoDate,
    previousHeadlines: previous.flatMap((m) => m.stories.map((s) => s.headline)),
  });
  if (stories.length < config.animation.minItems) {
    throw new Error(`Only ${stories.length} usable Berlin notes – not enough for Öğle arası Berlin`);
  }
  const out = await animate(ogleScenes(stories, edition), edition.slot);
  return { stories, ...out, failedFeeds: failed, recentImages, sponsorProblems: guides.problems };
}

/** Sample notes for `preview --sample`: the day's guide if there is one, else three sample bubbles. */
export async function previewAnimated(edition: Edition): Promise<{ rendered: RenderedSlide[]; videos: StoryVideo[] }> {
  const { guides } = loadGuides();
  const guide = guideFor(edition.isoDate, guides);
  if (guide) return animate(amtScenes(guide, nextGuide(edition.isoDate, guides)), edition.slot);
  const sample = (kicker: string, headline: string): Story => ({ category: 'BERLİN', kicker, headline, summary: '', sources: ['örnek'], links: [] });
  return animate(
    ogleScenes([
      sample('Neukölln', 'Sonnenallee’de yeni pazar alanı açılıyor'),
      sample('Mitte', 'U5 hattında hafta sonu çalışma'),
      sample('Pankow', 'Kira tavanı davasında yeni karar'),
    ], edition),
    edition.slot,
  );
}

/** News in, rendered slides out. No side effects besides API calls. */
export async function produce(edition: Edition, now: Date): Promise<Production> {
  const { isoDate } = edition;
  const look = config.editions[edition.slot];
  const previous = await previousManifests(edition);
  if (isAnimated(edition.slot)) return produceAnimated(edition, now, previous);
  const { items, failed, brief, weekly } = await editionInput(edition, now, look.maxItemAgeHours);
  console.log(`${items.length} ${weekly ? 'stories of the week' : 'fresh items'}, ${failed.length} feeds failed`);
  if (items.length < config.minStoryCount) {
    throw new Error(`Only ${items.length} fresh news items – feeds may be down (${failed.join(', ') || 'none failed'})`);
  }

  const written = await writeStories(items, {
    isoDate,
    brief: `${brief} Yayın saati: ${timeLabel(edition)}.`,
    // The recap repeats the week on purpose.
    previousHeadlines: weekly ? [] : previous.flatMap((m) => m.stories.map((s) => s.headline)),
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

/**
 * Images always; music videos as well when a track is set up and encoding
 * works. Animated editions bring their own videos.
 */
async function uploadEdition(key: string, slot: string, rendered: RenderedSlide[], own?: { videos: StoryVideo[]; track?: string }): Promise<Uploaded> {
  const imageUrls = await uploadAll(key, rendered);
  if (own) {
    const videoUrls = await Promise.all(own.videos.map((v) => storage.uploadVideo(key, v.name, v.mp4)));
    console.log(`Animated: ${videoUrls.length} video stories uploaded${own.track ? ` with ${own.track}` : ' (no music)'}`);
    return { imageUrls, videoUrls, music: own.track };
  }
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
  const { stories, rendered, failedFeeds, recentImages, coverImage, sponsor, sponsorProblems, videos, track, amt } = await produce(edition, now);
  const { musicIssue, ...uploaded } = await uploadEdition(key, edition.slot, rendered, videos ? { videos, track } : undefined);
  const manifest: Manifest = {
    isoDate: edition.isoDate,
    preparedAt: new Date().toISOString(),
    stories,
    ...uploaded,
    failedFeeds,
    recentImages,
    coverImage,
    ...(sponsor ? { sponsor } : {}),
    ...(amt ? { amt: amt.no } : {}),
  };
  await storage.saveJson(key, 'manifest', manifest);

  const { date, weekday } = turkishDate(edition.isoDate);
  await telegram.sendAlbum(manifest.imageUrls);
  await telegram.sendMessage(
    telegram.previewText({
      dateLabel: `${amt ? `Amt Rehberi ${amt.no}: ${amt.konu}` : config.editions[edition.slot].label} · ${date} ${weekday}`,
      publishTime: timeLabel(edition),
      stories,
      failedFeeds,
      warnings: [
        ...rendered.filter((r) => r.overflow.length > 0).map((r) => `${r.name}: metin kutuya sığmadı`),
        ...(musicIssue ? [`Müzik eklenemedi, resim olarak yayınlanacak: ${musicIssue}`] : []),
        ...sponsorProblems.map((p) => (isAnimated(edition.slot) ? `Amt Rehberi: ${p}` : `Sponsor: ${p}`)),
      ],
    }) +
      (videos ? `\n\n🎬 Animasyonlu video story (${rendered.length} sahne); albümde son kareler var.` : '') +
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
    decision = telegram.applyCommands(await commandsBetween(preparedAt, deadline), manifest.stories.length);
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
    if (isAnimated(edition.slot)) {
      const { rendered, ...own } = await animate(ogleScenes(kept, edition), edition.slot);
      ({ imageUrls, videoUrls } = await uploadEdition(key, edition.slot, rendered, own));
    } else {
      const rendered = await renderSlides(slides(kept, edition, manifest.coverImage, manifest.sponsor));
      ({ imageUrls, videoUrls } = await uploadEdition(key, edition.slot, rendered));
    }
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
  await telegram.sendMessage(
    isAnimated(edition.slot)
      ? manifest.amt
        ? `✅ Amt Rehberi ${manifest.amt} yayında: ${imageUrls.length} animasyonlu story.\n📌 Kalıcı rehber: Instagram'da story'leri açıp <b>Öne çıkanlar → Amt Rehberi</b>'ne ekle (API bunu yapamıyor).`
        : `✅ ${label} yayında: ${imageUrls.length} animasyonlu story.`
      : `✅ ${label} yayında: ${imageUrls.length} story (kapak + ${imageUrls.length - 1 - (manifest.sponsor ? 1 : 0)} haber${manifest.sponsor ? ' + sponsor' : ''}).`,
  );

  const deleted = await storage.deleteOlderThan(config.retentionDays, new Date()).catch((err: Error) => {
    console.warn(`Cleanup failed: ${err.message}`);
    return 0;
  });
  if (deleted > 0) console.log(`Deleted ${deleted} old story files`);
}
