import { readFileSync } from 'node:fs';
import { commandsBetween } from '../commands.ts';
import { config } from '../config.ts';
import { ContainerError, GraphError, publishCarousel, publishPhoto } from '../instagram.ts';
import * as storage from '../storage.ts';
import * as telegram from '../telegram.ts';
import { cardVideos } from './muzik.ts';
import { clock, timeLabel, type CarouselPost } from './takvim.ts';

/*
 * Feed posts from the calendar go out only with the editor's yes. Unlike the
 * news editions, silence means no: prepare sends the slides and the caption
 * to Telegram a day ahead, publish looks for /ok05 and otherwise
 * posts nothing. The approval is looked for at the publish time and again a
 * few times after it (config.carousel.attemptMinutes).
 */

interface Manifest {
  hash: string;
  preparedAt: string;
  imageUrls: string[];
  /** The same cards with music; the images stay as the way out if Instagram refuses the videos. */
  videoUrls?: string[];
}

const PENDING = 'state-pending';
const UNCLEAR = 'state-unclear';
const DONE = 'state-done';

export const carouselKey = (post: Pick<CarouselPost, 'code'>) => `karusel-${post.code}`;

const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const minutesLate = (post: CarouselPost, now: Date) => (now.getTime() - post.publishAt!.getTime()) / 60_000;
const lastAttempt = () => Math.max(...config.carousel.attemptMinutes);

/** Times at which publish looks for the approval, from `now` on. */
function attemptsAfter(post: CarouselPost, now: Date): string[] {
  if (!post.publishAt) return [];
  return config.carousel.attemptMinutes
    .map((m) => new Date(post.publishAt!.getTime() + m * 60_000))
    .filter((t) => t > now)
    .map(clock);
}

/** The scheduler's steps carry only the code: a post moved to another day must not go out on the old one. */
export function isDue(post: CarouselPost, step: 'prepare' | 'publish', now: Date): boolean {
  if (!post.publishAt) return false;
  const m = minutesLate(post, now);
  // GitHub needs a moment to start a run; the last attempt still counts when it starts late.
  if (step === 'publish') return m >= -2 && m <= lastAttempt() + 60;
  return m >= -config.carousel.previewLeadMinutes - 15 && m <= lastAttempt();
}

export function previewText(post: CarouselPost, now: Date): string {
  const when = timeLabel(post);
  const times = attemptsAfter(post, now);
  return [
    `<b>Karusel ${post.code} · ${esc(post.title)}</b> (${post.slides.length} kare)`,
    when ? `Planlanan: <b>${esc(when)}</b>` : 'Tarihsiz gönderi: onaydan sonra Actions → Stories: carousel → publish ile çıkar.',
    ...(post.check ? ['', `⚠️ <b>Onaydan önce kontrol:</b> ${esc(post.check)}`] : []),
    '',
    esc(post.caption),
    '',
    `Yayınla: ${telegram.verdictCommand('approve', post.code)}`,
    `Vazgeç: ${telegram.verdictCommand('cancel', post.code)}`,
    `<b>Onay vermezsen yayınlanmaz.</b>${times.length > 0 ? ` Bot onaya şu saatlerde bakar: ${times.join(', ')}.` : ''}`,
  ].join('\n');
}

/** Uploads the slides and sends the preview; does nothing when this exact version was already shown. */
/** Music is an extra: without ffmpeg or after a failed encode the cards go out as images. */
async function musicVideos(post: CarouselPost): Promise<Buffer[] | null> {
  if (!post.music) return null;
  try {
    return await cardVideos(post.slides.map((s) => s.path), post.music);
  } catch (err) {
    console.warn(`Music skipped for ${post.code}: ${(err as Error).message}`);
    return null;
  }
}

export async function prepareCarousel(post: CarouselPost, now: Date, opts: { force?: boolean } = {}): Promise<void> {
  const key = carouselKey(post);
  if (await storage.exists(key, DONE)) {
    console.log(`${post.code} is already published – nothing to do`);
    return;
  }
  const previous = await storage.loadJson<Manifest>(key, 'manifest');
  if (previous?.hash === post.hash && !opts.force) {
    console.log(`${post.code} was already sent for approval – skipping (use --force to resend)`);
    return;
  }
  const files = post.slides.map((s) => ({ name: s.name, jpeg: readFileSync(s.path) }));
  const imageUrls = await Promise.all(files.map((f) => storage.uploadImage(key, f.name, f.jpeg)));
  const videos = await musicVideos(post);
  const videoUrls = videos && (await Promise.all(videos.map((v, i) => storage.uploadVideo(key, files[i]!.name, v))));
  if (videoUrls) await telegram.sendAlbum(videoUrls, 'video');
  else if (imageUrls.length > 1) await telegram.sendAlbum(imageUrls);
  else await telegram.sendPhotoFile(files[0]!.jpeg, `${post.code}.jpg`);
  // Taken before the text with the commands goes out, whole seconds like Telegram's own clock.
  const preparedAt = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
  await telegram.sendMessage(`${previous && previous.hash !== post.hash ? '🔄 Gönderi değişti, önceki onay geçersiz.\n' : ''}${videoUrls ? '🎵 Kartlar müzikli.\n' : post.music ? '⚠️ Müzik eklenemedi, kartlar resim olarak çıkar.\n' : ''}${previewText(post, now)}`);
  // Saved last: if Telegram failed, the next run sends the preview again.
  await storage.saveJson(key, 'manifest', { hash: post.hash, preparedAt, imageUrls, ...(videoUrls ? { videoUrls } : {}) } satisfies Manifest);
  console.log(`Sent ${post.code} for approval (${imageUrls.length} slides)`);
}

/** The editor's last word on this post since `since`. */
async function verdict(post: CarouselPost, since: Date): Promise<'approve' | 'cancel' | null> {
  const mine = (await commandsBetween(since, new Date())).filter((c) => c.type === 'carousel' && c.code === post.code);
  const last = mine.at(-1);
  return last?.type === 'carousel' ? last.action : null;
}

/** With music if there is any; a ContainerError means nothing went out yet, so the images may follow. */
async function send(m: Manifest, caption: string): Promise<{ mediaId: string; muted: boolean }> {
  if (m.imageUrls.length === 1) return { mediaId: await publishPhoto(m.imageUrls[0]!, caption), muted: false };
  if (m.videoUrls) {
    try {
      return { mediaId: await publishCarousel(m.videoUrls.map((video) => ({ video })), caption), muted: false };
    } catch (err) {
      if (!(err instanceof ContainerError) || err.isAuth) throw err;
      console.warn(`Videos refused, posting the images: ${err.message}`);
    }
  }
  return { mediaId: await publishCarousel(m.imageUrls, caption), muted: m.videoUrls !== undefined };
}

export async function publishApproved(post: CarouselPost, now: Date): Promise<void> {
  const key = carouselKey(post);
  if (await storage.exists(key, DONE)) {
    console.log(`${post.code} is already published – nothing to do`);
    return;
  }
  const manifest = await storage.loadJson<Manifest>(key, 'manifest');
  if (!manifest || manifest.hash !== post.hash) {
    // Never shown, or edited since: the editor has to see this version first.
    await prepareCarousel(post, now);
    return;
  }

  // After an unclear attempt only a fresh yes counts (the editor looked at the profile first).
  const unclear = await storage.loadJson<{ at: string }>(key, UNCLEAR);
  const answer = await verdict(post, new Date(unclear?.at ?? manifest.preparedAt));
  if (answer !== 'approve') {
    await reportPending(post, answer, now);
    return;
  }

  let mediaId: string;
  let muted = false;
  try {
    ({ mediaId, muted } = await send(manifest, post.caption));
  } catch (err) {
    // Refused by Instagram, so nothing went out: the next attempt may try again.
    if (err instanceof ContainerError || (err instanceof GraphError && err.code !== undefined)) throw new Error(`Karusel ${post.code}: ${err.isAuth ? 'Instagram token geçersiz veya süresi dolmuş (README → Token). ' : ''}${err.message}`);
    // No clear answer from Instagram: it may be out. Posting again on our own could double it.
    await storage.saveJson(key, UNCLEAR, { at: new Date(Math.ceil(Date.now() / 1000) * 1000).toISOString() });
    throw new Error(`Karusel ${post.code}: bağlantı koptu, çıkıp çıkmadığı belli değil. Profile bak; yoksa tekrar ${telegram.verdictCommand('approve', post.code)} yaz. (${(err as Error).message})`);
  }
  // Saved right away: a later failure must never post the same carousel twice.
  await storage.saveJson(key, DONE, { status: 'published', mediaId, at: new Date().toISOString() });
  console.log(`Published ${post.code}: ${mediaId}`);
  await telegram.sendMessage(`✅ Karusel ${post.code} yayında: ${esc(post.title)}${muted ? '\n⚠️ Instagram müzikli kartları almadı, karusel müziksiz çıktı.' : ''}${post.comment ? `\n📌 Yoruma yazıp sabitle: ${esc(post.comment)}` : ''}`);
}

/** Says once that nothing went out and why, and once more when the last attempt passed. */
async function reportPending(post: CarouselPost, answer: 'cancel' | null, now: Date): Promise<void> {
  const key = carouselKey(post);
  const times = attemptsAfter(post, now);
  const state = answer === 'cancel' ? 'cancelled' : post.publishAt && times.length === 0 ? 'expired' : 'waiting';
  const before = await storage.loadJson<{ state: string; hash: string }>(key, PENDING);
  console.log(`${post.code} not published: ${state}`);
  if (before?.state === state && before.hash === post.hash) return;
  const approve = telegram.verdictCommand('approve', post.code);
  const text = {
    cancelled: `⏸️ Karusel ${post.code} iptal edildi, yayınlanmadı.${times.length > 0 ? ` Fikrin değişirse: ${approve}` : ''}`,
    waiting: `⏳ Karusel ${post.code} onayını bekliyor: ${approve}${times.length > 0 ? `\nBot tekrar bakacak: ${times.join(', ')}.` : ''}`,
    expired: `⌛ Karusel ${post.code} için onay gelmedi, yayınlanmadı. Yine de çıksın dersen: ${approve} yaz, sonra Actions → Stories: carousel → publish.`,
  }[state];
  await telegram.sendMessage(text);
  await storage.saveJson(key, PENDING, { state, hash: post.hash });
}
