import { buildInput, publishInput, subscriptionText, usesSubscription, type EditionInput } from './abonelik.ts';
import { config } from './config.ts';
import { writeStories, type Story } from './editor.ts';
import { fetchFeeds, type NewsItem } from './feeds.ts';
import { loadPool, pickImages, RECENT_LIMIT } from './images.ts';
import { chooseStoryImages } from './storyImages.ts';
import { ContainerError, GraphError, publishStory } from './instagram.ts';
import { guideFor, loadGuides, nextGuide } from './amt.ts';
import { ffmpegAvailable, findTrack, videosIfMusic, type StoryVideo } from './music.ts';
import type { Look } from './narration.ts';
import { narrateEdition } from './sesli.ts';
import { providerKey } from './tts.ts';
import { toBubbles, writeBubbles } from './ogle.ts';
import { amtScenes } from './render/amt-rehberi.ts';
import { renderAnimated, type MotionScene } from './render/motion.ts';
import { ogleScene } from './render/ogle-arasi.ts';
import { renderSlides, type RenderedSlide } from './render/render.ts';
import { editionSlides } from './render/templates.ts';
import { weatherHtml } from './render/hava.ts';
import { fetchWeather, type Weather } from './weather.ts';
import * as storage from './storage.ts';
import * as telegram from './telegram.ts';
import { commandsBetween } from './commands.ts';
import { loadSponsors, sponsorFor, type Sponsor } from './sponsor.ts';
import { editionKey, isAnimated, previousEdition, publishAt, SLOTS, timeLabel, type Edition } from './schedule.ts';
import { addDays, localParts, sleep, turkishDate } from './time.ts';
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
  /**
   * "60 saniyede gündem": one narrated video that goes out instead of the
   * cards. The cards above stay as fallback if Instagram rejects the video.
   */
  narration?: NarrationInfo;
  /** DWD forecast behind the weather slide, kept so a re-render shows the same numbers. */
  weather?: Weather;
  /** Who wrote the texts: the scheduled task on the subscription, or the paid API. */
  writer?: Writer;
}

export type Writer = 'abonelik' | 'api';

export interface NarrationInfo {
  videoUrl: string;
  seconds: number;
  voice: string;
  script: string[];
  /** Stories left out of the video to stay under 60 s (they are still in `stories`). */
  dropped: number;
  /** Who read it, and the voices that failed before (the fallback's reason). */
  provider?: string;
  failed?: { provider: string; error: string }[];
}

const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Morning and evening editions, when the key of the configured TTS provider is there. */
export function wantsNarration(edition: Edition, env: Record<string, string | undefined> = process.env): boolean {
  return isNarrated(edition) && Boolean(env[providerKey(config.narration.provider)]);
}

/** Read as one script over one moving video (src/sesli.ts), each story on a full-screen photo. */
const isNarrated = (edition: Edition) => config.narration.slots.includes(edition.slot) && !isAnimated(edition.slot);

/** News stories in an edition: its own number, else the usual one. */
export function storyCountOf(slot: Edition['slot']): number {
  const e = config.editions[slot];
  return 'storyCount' in e ? e.storyCount : config.storyCount;
}

export const lookOf = (edition: Edition): Look => (isWeeklyRecap(edition) ? 'hafta' : edition.slot === 'aksam' ? 'aksam' : 'sabah');

/** Narrated video, uploaded. Never throws: a failure leaves the card edition and says why. */
async function narrated(key: string, edition: Edition, rendered: RenderedSlide[], stories: Story[], sponsor?: Sponsor, weather?: Weather): Promise<{ info?: NarrationInfo; mp4?: Buffer; issue?: string }> {
  if (!wantsNarration(edition)) return {};
  try {
    if (!(await ffmpegAvailable())) throw new Error('ffmpeg bulunamadı');
    // One full-screen photo and short headline per story, the read sentence as subtitle; the sponsor's card slide closes it.
    const sponsorJpeg = sponsor ? rendered.find((r) => r.name.endsWith('-sponsor'))?.jpeg : undefined;
    const out = await narrateEdition({ stories, isoDate: edition.isoDate, slot: edition.slot, look: lookOf(edition), ...(sponsor ? { sponsor } : {}), ...(sponsorJpeg ? { sponsorJpeg } : {}), ...(weather ? { weather } : {}) });
    const videoUrl = await storage.uploadVideo(key, edition.slot, out.mp4);
    console.log(`Narrated ${edition.slot}: ${out.seconds.toFixed(1)} s, ${out.words} words, ${out.provider} (${out.voice})${out.dropped ? `, ${out.dropped} stories left out` : ''}`);
    return {
      info: { videoUrl, seconds: Math.round(out.seconds * 10) / 10, voice: `${out.provider} · ${out.voice}`, script: out.script, dropped: out.dropped, provider: out.provider, failed: out.failed },
      mp4: out.mp4,
    };
  } catch (err) {
    console.warn(`Narration skipped: ${(err as Error).message}`);
    return { issue: (err as Error).message.slice(0, 200) };
  }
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
  weather?: Weather;
  /** Narrated editions: photos that could not be matched to their story. */
  imageWarnings?: string[];
  writer?: Writer;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The cover always shows a general Berlin view. */
const COVER_PICK = { category: 'BERLİN', topic: 'berlin-genel', kicker: '', headline: '', summary: '' } as const;

/** The editions of the week before this one, newest first, so that a topic does not come back every other day. */
async function previousManifests(edition: Edition): Promise<Manifest[]> {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return [];
  const before: Edition[] = [];
  for (let e = previousEdition(edition); before.length < 7 * SLOTS.length; e = previousEdition(e)) before.push(e);
  const found = await Promise.all(before.map((e) => storage.loadJson<Manifest>(editionKey(e), 'manifest').catch(() => null)));
  return found.filter((m): m is Manifest => m !== null);
}

const WEEKLY = {
  label: 'Hafta Sonu',
  title: 'Haftanın özeti',
  brief:
    'Haftanın özeti (pazar akşamı): bu hafta yayınladığımız haberlerden okurun hayatını en çok etkileyen gelişmeleri seç. Aynı konudaki haberleri tek haberde birleştir; özet, konunun hafta boyunca nereye vardığını anlatsın.',
};

const slides = (stories: Story[], edition: Edition, coverImage?: string, sponsor?: Sponsor, weather?: Weather) => {
  const look = isWeeklyRecap(edition) ? WEEKLY : config.editions[edition.slot];
  const hava = weather ? weatherHtml(weather, timeLabel(edition)) : undefined;
  return editionSlides(stories, edition.isoDate, look.label, coverImage, look.title, sponsor, hava);
};

/** The slides of the narrated morning video: story slides without their summary. */

/** Today's weather in the morning, tomorrow's in the evening. Never throws: no data, no slide. */
async function editionWeather(edition: Edition): Promise<Weather | undefined> {
  const when = config.weather.slots[edition.slot];
  if (!when) return undefined;
  const at = publishAt(edition);
  try {
    const weather = await fetchWeather({
      isoDate: when === 'bugün' ? edition.isoDate : addDays(edition.isoDate, 1),
      when,
      from: at,
      ...(when === 'bugün' ? { leadHour: localParts(at).hour } : {}),
    });
    console.log(`Weather: ${weather.condition}, ${weather.low}…${weather.high} °C, ${weather.alerts.length} warnings`);
    return weather;
  } catch (err) {
    console.warn(`Weather slide skipped: ${(err as Error).message}`);
    return undefined;
  }
}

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

const ogleScenes = (stories: Story[], edition: Edition) => [ogleScene(toBubbles(stories), timeLabel(edition))];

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
  const pictured = withPhotos(stories, recentImages, editionKey(edition));
  const out = await animate(ogleScenes(pictured.stories, edition), edition.slot);
  return { stories: pictured.stories, ...out, failedFeeds: failed, recentImages: pictured.recentImages, sponsorProblems: guides.problems };
}

/** One pool photo per note, avoiding the photos of the last days; returns the updated recent list. */
function withPhotos(stories: Story[], recent: string[], seed: string): { stories: Story[]; recentImages: string[] } {
  const images = pickImages(stories, loadPool(), recent, seed);
  const used = images.filter((x): x is string => x !== undefined);
  return {
    stories: stories.map((story, i) => (images[i] ? { ...story, image: images[i] } : story)),
    recentImages: [...recent.filter((x) => !used.includes(x)), ...used].slice(-RECENT_LIMIT),
  };
}

/** Sample notes for `preview --sample`: the day's guide if there is one, else three sample bubbles. */
export async function previewAnimated(edition: Edition): Promise<{ rendered: RenderedSlide[]; videos: StoryVideo[] }> {
  const { guides } = loadGuides();
  const guide = guideFor(edition.isoDate, guides);
  if (guide) return animate(amtScenes(guide, nextGuide(edition.isoDate, guides)), edition.slot);
  const sample = (kicker: string, headline: string): Story => ({ category: 'BERLİN', kicker, headline, summary: '', sources: ['örnek'], links: [] });
  return animate(
    ogleScenes(
      withPhotos(
        [
          sample('Neukölln', 'Sonnenallee’de yeni pazar alanı açılıyor'),
          sample('Mitte', 'U5 hattında hafta sonu çalışma'),
          sample('Pankow', 'Kira tavanı davasında yeni karar'),
        ],
        [],
        editionKey(edition),
      ).stories,
      edition,
    ),
    edition.slot,
  );
}

/** The news an edition is written from, with what the writer must know about the days before. */
async function gatherNews(edition: Edition, now: Date, previous: Manifest[]): Promise<Omit<EditionInput, 'id' | 'key' | 'isoDate' | 'createdAt'>> {
  const { items, failed, brief, weekly } = await editionInput(edition, now, config.editions[edition.slot].maxItemAgeHours);
  console.log(`${items.length} ${weekly ? 'stories of the week' : 'fresh items'}, ${failed.length} feeds failed`);
  if (items.length < config.minStoryCount) {
    throw new Error(`Only ${items.length} fresh news items – feeds may be down (${failed.join(', ') || 'none failed'})`);
  }

  return {
    items,
    failed,
    weekly,
    brief: `${brief} Yayın saati: ${timeLabel(edition)}.`,
    count: storyCountOf(edition.slot),
    // The recap repeats the week on purpose.
    previousHeadlines: weekly ? [] : previous.flatMap((m) => m.stories.map((s) => s.headline)),
    recent: previous.find((m) => m.recentImages)?.recentImages ?? [],
  };
}

/** Collects the news of an edition for the scheduled task that writes it (abonelik.ts). */
export async function publishNewsList(edition: Edition, now: Date): Promise<void> {
  await publishInput(buildInput(edition, await gatherNews(edition, now, await previousManifests(edition)), now));
}

/**
 * News in, rendered slides out. No side effects besides API calls.
 * `subscription`: take the text of the scheduled task if it is there, waiting
 * for it until the given time; otherwise the API writes.
 */
export async function produce(edition: Edition, now: Date, subscription?: { until?: Date }): Promise<Production> {
  const previous = await previousManifests(edition);
  if (isAnimated(edition.slot)) return produceAnimated(edition, now, previous);
  const ready = subscription && usesSubscription(edition) ? await subscriptionText(edition, subscription.until) : null;
  const news = ready?.input ?? (await gatherNews(edition, now, previous));
  const { failed } = news;
  const written = ready?.text.stories ?? (await writeStories(news.items, { createdAt: now.toISOString(), ...news, isoDate: edition.isoDate }));
  if (written.length < config.minStoryCount) {
    throw new Error(`Only ${written.length} usable stories – not enough for an edition`);
  }

  const recent = previous.find((m) => m.recentImages)?.recentImages ?? [];
  const pool = loadPool();
  const seed = editionKey(edition);
  // The narrated video shows each story as one full-screen photo: tag, then Claude, then none (src/storyImages.ts).
  let imageWarnings: string[] = [];
  let images: (string | undefined)[];
  if (isNarrated(edition)) {
    const chosen = await chooseStoryImages(written, { pool, recent, seed, ...(ready ? { draft: ready.text.images } : {}) });
    images = chosen.choices.map((c) => c.image);
    imageWarnings = chosen.warnings;
  } else images = pickImages(written, pool, recent, seed);
  const stories = written.map((story, i) => (images[i] ? { ...story, image: images[i] } : story));
  const storyImages = images.filter((x): x is string => x !== undefined);
  const [coverImage] = pickImages([COVER_PICK], pool.filter((p) => !storyImages.includes(p.path)), recent, `${seed}:cover`);
  const used = [...storyImages, ...(coverImage ? [coverImage] : [])];
  const recentImages = [...recent.filter((x) => !used.includes(x)), ...used].slice(-RECENT_LIMIT);

  const bookings = loadSponsors();
  bookings.problems.forEach((p) => console.warn(`Sponsor: ${p}`));
  const sponsor = sponsorFor(edition, bookings.sponsors);
  if (sponsor) console.log(`Sponsor: ${sponsor.marka}`);

  const weather = await editionWeather(edition);
  const rendered = await renderSlides(slides(stories, edition, coverImage, sponsor, weather));
  return { stories, rendered, failedFeeds: failed, recentImages, coverImage, sponsor, sponsorProblems: bookings.problems, writer: ready ? 'abonelik' : 'api', ...(weather ? { weather } : {}), ...(imageWarnings.length ? { imageWarnings } : {}) };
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

export async function prepareEdition(edition: Edition, now: Date, waitForText?: Date): Promise<Manifest> {
  const key = editionKey(edition);
  const { stories, rendered, failedFeeds, recentImages, coverImage, sponsor, sponsorProblems, videos, track, amt, weather, imageWarnings, writer } = await produce(edition, now, waitForText ? { until: waitForText } : {});
  const { musicIssue, ...uploaded } = await uploadEdition(key, edition.slot, rendered, videos ? { videos, track } : undefined);
  const voice = videos ? {} : await narrated(key, edition, rendered, stories, sponsor, weather);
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
    ...(voice.info ? { narration: voice.info } : {}),
    ...(weather ? { weather } : {}),
    ...(writer ? { writer } : {}),
  };
  await storage.saveJson(key, 'manifest', manifest);
  if (voice.mp4 && voice.info) {
    await telegram
      .sendVideoFile(voice.mp4, `${edition.slot}.mp4`, `🎙️ ${{ sabah: 'Sesli sabah bülteni', aksam: 'Sesli akşam bülteni', hafta: 'Haftanın sesli özeti' }[lookOf(edition)]} · ${voice.info.seconds} sn · ses: ${voice.info.voice}`)
      .catch((err: Error) => console.warn(`Telegram video preview failed: ${err.message}`));
  }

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
        ...(voice.issue ? [`Sesli bülten üretilemedi, kart story'ler yayınlanacak: ${voice.issue}`] : []),
        ...sponsorProblems.map((p) => (isAnimated(edition.slot) ? `Amt Rehberi: ${p}` : `Sponsor: ${p}`)),
        ...(imageWarnings ?? []).map((w) => `Görsel: ${w}`),
      ],
    }) +
      (videos ? `\n\n🎬 Animasyonlu video story (${rendered.length} sahne); albümde son kareler var.` : '') +
      (manifest.narration
        ? `\n\n🎙️ <b>Sesli bülten</b> (${manifest.narration.seconds} sn): kartların yerine bu tek video yayınlanacak.` +
          (manifest.narration.dropped ? ` Süre için son ${manifest.narration.dropped} haber videoya girmedi.` : '') +
          (manifest.narration.failed?.length ? `\n⚠️ Yedek ses okudu (${escapeHtml(manifest.narration.voice)}); ${manifest.narration.failed.map((f) => `${f.provider}: ${escapeHtml(f.error)}`).join(' · ')}` : '') +
          `\nOkunan metin:\n${manifest.narration.script.map((l) => `• ${escapeHtml(l)}`).join('\n')}`
        : manifest.music
          ? `\n\n🎵 Müzik: ${manifest.music} (story'ler sesli video olarak yayınlanacak)`
          : '') +
      (weather ? `\n\n🌤️ Hava karesi kapaktan sonra: ${escapeHtml(weather.condition)}, ${weather.low}…${weather.high} °C${weather.alerts[0] ? ` · ⚠️ ${escapeHtml(weather.alerts[0].title)}` : ''} (DWD)` : '') +
      (usesSubscription(edition) ? `\n\n✍️ Metni yazan: ${writer === 'abonelik' ? 'Claude aboneliği' : 'ücretli API (abonelik metni gelmedi ya da kullanılamadı)'}` : '') +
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
  let narration = manifest.narration;
  if (decision.removed.length > 0) {
    // Removing a story changes the cover list and every "02 / 05" counter.
    const kept = manifest.stories.filter((_, i) => !decision.removed.includes(i + 1));
    if (isAnimated(edition.slot)) {
      const { rendered, ...own } = await animate(ogleScenes(kept, edition), edition.slot);
      ({ imageUrls, videoUrls } = await uploadEdition(key, edition.slot, rendered, own));
    } else {
      const rendered = await renderSlides(slides(kept, edition, manifest.coverImage, manifest.sponsor, manifest.weather));
      ({ imageUrls, videoUrls } = await uploadEdition(key, edition.slot, rendered));
      // The narration names the removed story too: read it again without it.
      if (narration) narration = (await narrated(key, edition, rendered, kept, manifest.sponsor, manifest.weather)).info;
    }
    console.log(`Re-rendered without stories ${decision.removed.join(', ')}`);
  }

  if (narration && (await publishNarrated(key, narration))) {
    await storage.saveJson(key, 'state-done', { status: 'published', count: 1, narrated: true, at: new Date().toISOString() });
    await telegram.sendMessage(`✅ ${label} yayında: ${narration.seconds} saniyelik sesli bülten.`);
    await cleanup();
    return;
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
      : `✅ ${label} yayında: ${imageUrls.length} story (kapak${manifest.weather ? ' + hava' : ''} + ${imageUrls.length - 1 - (manifest.sponsor ? 1 : 0) - (manifest.weather ? 1 : 0)} haber${manifest.sponsor ? ' + sponsor' : ''}).`,
  );

  await cleanup();
}

async function cleanup(): Promise<void> {
  const deleted = await storage.deleteOlderThan(config.retentionDays, new Date()).catch((err: Error) => {
    console.warn(`Cleanup failed: ${err.message}`);
    return 0;
  });
  if (deleted > 0) console.log(`Deleted ${deleted} old story files`);
}

/**
 * The narrated video as the edition's only story. false = Instagram rejected
 * it before anything went live, so the cards go out instead.
 */
async function publishNarrated(key: string, narration: NarrationInfo): Promise<boolean> {
  const marker = 'state-published-gundem';
  if (await storage.exists(key, marker)) return true;
  try {
    const mediaId = await publishStory({ video: narration.videoUrl });
    await storage.saveJson(key, marker, { mediaId, as: 'narrated video', at: new Date().toISOString() });
    console.log(`Published narrated edition: ${mediaId}`);
    return true;
  } catch (err) {
    if (err instanceof GraphError && err.isAuth) {
      throw new Error(`Instagram token geçersiz veya süresi dolmuş (README → Token). Detay: ${err.message}`);
    }
    if (!(err instanceof ContainerError)) throw err;
    console.warn(`Narrated video rejected (${err.message}) – publishing the cards instead`);
    await telegram.sendMessage(`⚠️ Sesli bülten Instagram'a yüklenemedi (${escapeHtml(err.message.slice(0, 150))}); kart story'ler yayınlanıyor.`).catch(() => {});
    return false;
  }
}
