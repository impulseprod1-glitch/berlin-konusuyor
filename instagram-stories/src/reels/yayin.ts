import { commandsBetween } from '../commands.ts';
import { config } from '../config.ts';
import { ContainerError, GraphError, publishReel } from '../instagram.ts';
import * as storage from '../storage.ts';
import * as telegram from '../telegram.ts';
import { localParts, turkishDate } from '../time.ts';
import { reelCode, reelKey, reelPublishAt, type ReelEdition } from './plan.ts';
import { makeReel, type FinishedReel } from './uret.ts';

/*
 * A Reel in two steps, with the veto of the news editions: prepare makes the
 * video and sends it to Telegram; publish posts it unless /noR0108 came back.
 * Only a Reel with an open check ("hold") or an unclear earlier attempt waits
 * for a yes.
 */

interface ReelManifest {
  preparedAt: string;
  videoUrl: string;
  coverUrl: string;
  caption: string;
  keys: string[];
  /** Open check: without a yes it is not posted. */
  hold?: string;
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

export function reelPreviewText(edition: ReelEdition, reel: Pick<FinishedReel, 'title' | 'links' | 'warnings' | 'caption' | 'hold'>, now: Date): string {
  const code = reelCode(edition);
  const { date, weekday } = turkishDate(edition.isoDate);
  const at = clock(reelPublishAt(edition));
  const next = attemptsAfter(edition, new Date(now.getTime() + config.reels.vetoMinutes * 60_000))[0];
  const stop = telegram.verdictCommand('cancel', code);
  const go = telegram.verdictCommand('approve', code);
  const end = reel.hold
    ? [`⚠️ Önce kontrol: ${esc(reel.hold)}`, `Bu yüzden onayını bekliyor: ${go}`, `Vazgeç: ${stop}`]
    : next
      ? [`<b>${next}’da kendiliğinden yayınlanır.</b>`, `Durdur: ${stop}`]
      : [`Bugünün yayın saatleri geçti. Çıksın dersen: ${go} yaz, sonra Actions → Stories: reels → publish.`];
  return [
    `<b>Reels ${code} · ${esc(reel.title)}</b>`,
    `${esc(date)} ${esc(weekday)} ${at}`,
    ...(reel.warnings.length > 0 ? ['', ...reel.warnings.map((w) => `⚠️ ${esc(w)}`)] : []),
    ...(reel.links.length > 0 ? ['', reel.links.map((l) => (l.url ? `<a href="${esc(l.url)}">${esc(l.text)}</a>` : esc(l.text))).join(' · ')] : []),
    '',
    esc(reel.caption),
    '',
    ...end,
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
    console.log(`${key} is already on Telegram – skipping (use --force to redo)`);
    return;
  }
  const started = Date.now();
  const reel = await makeReel(edition, now);
  const [videoUrl, coverUrl] = await Promise.all([storage.uploadVideo(key, 'reels', reel.mp4), storage.uploadImage(key, 'kapak', reel.cover)]);
  await telegram.sendVideoFile(reel.mp4, `${reelCode(edition)}.mp4`);
  // Taken before the text with the commands goes out, whole seconds like Telegram's own clock.
  const preparedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  await telegram.sendMessage(`${previous ? '🔄 Reels yenilendi, önceki kararın geçersiz.\n' : ''}${reelPreviewText(edition, reel, new Date(now.getTime() + Date.now() - started))}`);
  // Saved last: if Telegram failed, the next run sends the preview again.
  await storage.saveJson(key, 'manifest', { preparedAt: preparedAt.toISOString(), videoUrl, coverUrl, caption: reel.caption, keys: reel.keys, ...(reel.hold ? { hold: reel.hold } : {}) } satisfies ReelManifest);
  console.log(`Sent ${key} to Telegram`);
}

async function verdict(edition: ReelEdition, since: Date): Promise<'approve' | 'cancel' | null> {
  const code = reelCode(edition);
  const last = (await commandsBetween(since, new Date())).filter((c) => c.type === 'carousel' && c.code === code).at(-1);
  return last?.type === 'carousel' ? last.action : null;
}

export async function publishDueReel(edition: ReelEdition, now: Date): Promise<void> {
  const key = reelKey(edition);
  const code = reelCode(edition);
  if (await storage.exists(key, DONE)) {
    console.log(`${key} is already published – nothing to do`);
    return;
  }
  const manifest = await storage.loadJson<ReelManifest>(key, 'manifest');
  if (!manifest) {
    // Never shown: the editor has to be able to see and stop it first, a later attempt may post it.
    await prepareReel(edition, now);
    return;
  }
  // After an unclear attempt only a fresh yes counts (the editor looked at the profile first).
  const unclear = await storage.loadJson<{ at: string }>(key, UNCLEAR);
  const answer = await verdict(edition, new Date(unclear?.at ?? manifest.preparedAt));
  const needsYes = Boolean(manifest.hold) || unclear !== null;
  if (answer === 'cancel' || (needsYes && answer !== 'approve')) {
    await reportPending(edition, answer, now);
    return;
  }
  if (answer === null && now.getTime() - Date.parse(manifest.preparedAt) < config.reels.vetoMinutes * 60_000) {
    console.log(`${key}: the preview is too fresh to post without a yes – next attempt`);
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
async function reportPending(edition: ReelEdition, answer: 'approve' | 'cancel' | null, now: Date): Promise<void> {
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
