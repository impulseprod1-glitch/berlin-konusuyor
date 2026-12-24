import { commandsBetween } from '../commands.ts';
import { config } from '../config.ts';
import { DEFAULT_HASHTAGS } from '../events/caption.ts';
import { ContainerError, GraphError, publishReel } from '../instagram.ts';
import * as storage from '../storage.ts';
import * as telegram from '../telegram.ts';
import { localParts, turkishDate } from '../time.ts';
import { reelContent, type ReelContent } from './icerik.ts';
import { reelCode, reelKey, reelPublishAt, type ReelEdition } from './plan.ts';
import { buildCalendar, dateLabel } from './takvim.ts';
import { reelVideo } from './video.ts';

/*
 * The Monday Reel in two steps, with the rules of the feed calendar
 * (../karusel/yayin.ts): prepare makes the video and sends it to Telegram;
 * publish posts it only if /okR0104 came back. Silence means no.
 */

interface ReelManifest {
  preparedAt: string;
  videoUrl: string;
  coverUrl: string;
  caption: string;
  /** Shown events, so the next Reels leave them out. */
  keys: string[];
}

const PENDING = 'state-pending';
const UNCLEAR = 'state-unclear';
const DONE = 'state-done';

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const clock = (d: Date) => {
  const p = localParts(d);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
};
const attemptsAfter = (e: ReelEdition, now: Date) =>
  config.reels.attemptMinutes
    .map((m) => new Date(reelPublishAt(e).getTime() + m * 60_000))
    .filter((t) => t > now)
    .map(clock);

/** The same informing tone as the video: what is on, when and where. */
export function reelCaption(content: ReelContent, isoDate: string): string {
  const { headline } = buildCalendar(content.events, isoDate);
  return [
    headline.join(' '),
    '',
    ...content.events.map((e) => {
      const d = dateLabel(e);
      return `${d.days} ${d.month}: ${e.title}, ${e.place}`;
    }),
    '',
    'Saat ve fiyatlar değişebilir.',
    '',
    DEFAULT_HASHTAGS.join(' '),
  ].join('\n');
}

export function reelPreviewText(edition: ReelEdition, content: ReelContent, caption: string, now: Date): string {
  const code = reelCode(edition);
  const { date, weekday } = turkishDate(edition.isoDate);
  const times = attemptsAfter(edition, now);
  const links = content.events.map((e, i) => `${i + 1}. ${esc(e.title)}${e.url ? ` <a href="${esc(e.url)}">link</a>` : ''}`);
  return [
    `<b>Reels ${code} · Takvim</b>`,
    `Planlanan: <b>${esc(date)} ${esc(weekday)} ${clock(reelPublishAt(edition))}</b>`,
    ...(content.warnings.length > 0 ? ['', ...content.warnings.map((w) => `⚠️ ${esc(w)}`)] : []),
    '',
    ...links,
    '',
    esc(caption),
    '',
    `Yayınla: ${telegram.verdictCommand('approve', code)}`,
    `Vazgeç: ${telegram.verdictCommand('cancel', code)}`,
    `<b>Onay vermezsen yayınlanmaz.</b>${times.length > 0 ? ` Bot onaya şu saatlerde bakar: ${times.join(', ')}.` : ''}`,
  ].join('\n');
}

export async function prepareReel(edition: ReelEdition, now: Date, opts: { force?: boolean } = {}): Promise<void> {
  const key = reelKey(edition);
  if (await storage.exists(key, DONE)) {
    console.log(`${key} is already published – nothing to do`);
    return;
  }
  const previous = await storage.exists(key, 'manifest');
  if (previous && !opts.force) {
    console.log(`${key} was already sent for approval – skipping (use --force to redo)`);
    return;
  }
  const content = await reelContent(edition, now);
  const caption = reelCaption(content, edition.isoDate);
  const { mp4, cover } = await reelVideo(content.events, edition.isoDate, content.checkedOn);
  const [videoUrl, coverUrl] = await Promise.all([storage.uploadVideo(key, 'takvim', mp4), storage.uploadImage(key, 'kapak', cover)]);
  await telegram.sendVideoFile(mp4, `${reelCode(edition)}.mp4`);
  // Taken before the text with the commands goes out, whole seconds like Telegram's own clock.
  const preparedAt = new Date(Math.floor(Date.now() / 1000) * 1000).toISOString();
  await telegram.sendMessage(`${previous ? '🔄 Reels yenilendi, önceki onay geçersiz.\n' : ''}${reelPreviewText(edition, content, caption, now)}`);
  // Saved last: if Telegram failed, the next run sends the preview again.
  await storage.saveJson(key, 'manifest', { preparedAt, videoUrl, coverUrl, caption, keys: content.keys } satisfies ReelManifest);
  console.log(`Sent ${key} for approval`);
}

async function verdict(edition: ReelEdition, since: Date): Promise<'approve' | 'cancel' | null> {
  const code = reelCode(edition);
  const last = (await commandsBetween(since, new Date())).filter((c) => c.type === 'carousel' && c.code === code).at(-1);
  return last?.type === 'carousel' ? last.action : null;
}

export async function publishReelIfApproved(edition: ReelEdition, now: Date): Promise<void> {
  const key = reelKey(edition);
  const code = reelCode(edition);
  if (await storage.exists(key, DONE)) {
    console.log(`${key} is already published – nothing to do`);
    return;
  }
  const manifest = await storage.loadJson<ReelManifest>(key, 'manifest');
  if (!manifest) {
    // Never shown: the editor has to see it first, a later look may post it.
    await prepareReel(edition, now);
    return;
  }
  // After an unclear attempt only a fresh yes counts (the editor looked at the profile first).
  const unclear = await storage.loadJson<{ at: string }>(key, UNCLEAR);
  const answer = await verdict(edition, new Date(unclear?.at ?? manifest.preparedAt));
  if (answer !== 'approve') {
    await reportPending(edition, answer, now);
    return;
  }
  let mediaId: string;
  try {
    mediaId = await publishReel(manifest.videoUrl, manifest.caption, manifest.coverUrl);
  } catch (err) {
    // Refused by Instagram, so nothing went out: the next attempt may try again.
    if (err instanceof ContainerError || (err instanceof GraphError && err.code !== undefined)) throw new Error(`Reels ${code}: ${err.isAuth ? 'Instagram token geçersiz veya süresi dolmuş (README → Token). ' : ''}${err.message}`);
    // No clear answer from Instagram: it may be out. Posting again on our own could double it.
    await storage.saveJson(key, UNCLEAR, { at: new Date(Math.ceil(Date.now() / 1000) * 1000).toISOString() });
    throw new Error(`Reels ${code}: bağlantı koptu, çıkıp çıkmadığı belli değil. Profile bak; yoksa tekrar ${telegram.verdictCommand('approve', code)} yaz. (${(err as Error).message})`);
  }
  // Saved right away: a later failure must never post the same Reel twice.
  await storage.saveJson(key, DONE, { status: 'published', mediaId, at: new Date().toISOString() });
  console.log(`Published ${key}: ${mediaId}`);
  await telegram.sendMessage(`✅ Reels ${code} yayında.`);
}

/** Says once that nothing went out and why, and once more when the last attempt passed. */
async function reportPending(edition: ReelEdition, answer: 'cancel' | null, now: Date): Promise<void> {
  const key = reelKey(edition);
  const code = reelCode(edition);
  const times = attemptsAfter(edition, now);
  const state = answer === 'cancel' ? 'cancelled' : times.length === 0 ? 'expired' : 'waiting';
  console.log(`${key} not published: ${state}`);
  if ((await storage.loadJson<{ state: string }>(key, PENDING))?.state === state) return;
  const approve = telegram.verdictCommand('approve', code);
  const text = {
    cancelled: `⏸️ Reels ${code} iptal edildi, yayınlanmadı.${times.length > 0 ? ` Fikrin değişirse: ${approve}` : ''}`,
    waiting: `⏳ Reels ${code} onayını bekliyor: ${approve}\nBot tekrar bakacak: ${times.join(', ')}.`,
    expired: `⌛ Reels ${code} için onay gelmedi, yayınlanmadı. Yine de çıksın dersen: ${approve} yaz, sonra Actions → Stories: reels → publish.`,
  }[state];
  await telegram.sendMessage(text);
  await storage.saveJson(key, PENDING, { state });
}
