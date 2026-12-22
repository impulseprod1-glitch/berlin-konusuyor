import { env } from './env.ts';
import { graph, GraphError } from './instagram.ts';

/*
 * The week on the feed, sent to Telegram on Monday: how many people were
 * reached, how many of them do not follow the page yet, and which post earned
 * the most saves and shares. Stories have their own daily report (insights.ts)
 * because their numbers disappear after 24 hours; feed numbers stay.
 *
 * Posts are ranked by saves and shares per reached person, not by likes: a
 * post that was shown to more people would win every comparison of raw counts.
 */

const DAY = 86_400_000;
const escapeHtml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Below this reach one single save moves the rate by whole percents, so the post is listed but not ranked. */
const MIN_REACH_TO_RANK = 100;

export interface PostStats {
  title: string;
  permalink: string;
  kind: 'karusel' | 'reels' | 'gönderi';
  timestamp: string;
  reach: number | null;
  saved: number | null;
  shares: number | null;
  /** Average watch time in seconds, reels only. */
  watchSeconds: number | null;
  /** Share of viewers gone within the first 3 seconds in percent, reels only. */
  skipRate: number | null;
}

export interface WeekStats {
  followers: number | null;
  reach: number | null;
  reachBefore: number | null;
  /** People reached who do not follow the page. */
  newPeople: number | null;
  followed: number | null;
  unfollowed: number | null;
  posts: PostStats[];
}

interface InsightsResponse {
  data?: {
    values?: { value: number }[];
    total_value?: { value?: number; breakdowns?: { results?: { dimension_values: string[]; value: number }[] }[] };
  }[];
}

interface Media {
  id: string;
  caption?: string;
  media_type?: string;
  media_product_type?: string;
  permalink?: string;
  timestamp: string;
}

/** A metric Instagram does not offer for this post costs only itself; a missing permission stops the report. */
async function metric(path: string, name: string, params: Record<string, string> = {}): Promise<NonNullable<InsightsResponse['data']>[number] | null> {
  try {
    return (await graph<InsightsResponse>('GET', `${path}/insights`, { metric: name, ...params })).data?.[0] ?? null;
  } catch (err) {
    if (err instanceof GraphError && (err.isPermission || err.isAuth)) throw err;
    console.warn(`${path} ${name}: ${(err as Error).message}`);
    return null;
  }
}

const total = (m: Awaited<ReturnType<typeof metric>>) => m?.total_value?.value ?? m?.values?.[0]?.value ?? null;
const part = (m: Awaited<ReturnType<typeof metric>>, dimension: string) =>
  m?.total_value?.breakdowns?.[0]?.results?.find((r) => r.dimension_values[0] === dimension)?.value ?? null;

/** First line of the caption, short enough for one Telegram line. */
export function titleOf(caption: string | undefined): string {
  const line = (caption ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? 'Başlıksız gönderi';
  return line.length <= 60 ? line : `${line.slice(0, 57).replace(/\s+\S*$/, '')}…`;
}

async function postStats(m: Media): Promise<PostStats> {
  const reels = m.media_product_type === 'REELS';
  const read = async (name: string) => total(await metric(`/${m.id}`, name));
  const watchMs = reels ? await read('ig_reels_avg_watch_time') : null;
  return {
    title: titleOf(m.caption),
    permalink: m.permalink ?? '',
    kind: reels ? 'reels' : m.media_type === 'CAROUSEL_ALBUM' ? 'karusel' : 'gönderi',
    timestamp: m.timestamp,
    reach: await read('reach'),
    saved: await read('saved'),
    shares: await read('shares'),
    watchSeconds: watchMs === null ? null : watchMs / 1000,
    skipRate: reels ? await read('reels_skip_rate') : null,
  };
}

export async function weekStats(now: Date): Promise<WeekStats> {
  const account = `/${env('IG_USER_ID')}`;
  const seconds = (daysAgo: number) => String(Math.floor((now.getTime() - daysAgo * DAY) / 1000));
  const week = { period: 'day', metric_type: 'total_value', since: seconds(7), until: seconds(0) };

  const { followers_count } = await graph<{ followers_count?: number }>('GET', account, { fields: 'followers_count' });
  const reach = await metric(account, 'reach', { ...week, breakdown: 'follow_type' });
  const before = await metric(account, 'reach', { ...week, since: seconds(14), until: seconds(7) });
  const follows = await metric(account, 'follows_and_unfollows', { ...week, breakdown: 'follow_type' });

  const media = await graph<{ data?: Media[] }>('GET', `${account}/media`, {
    fields: 'id,caption,media_type,media_product_type,permalink,timestamp',
    limit: '50',
  });
  const posts: PostStats[] = [];
  for (const m of media.data ?? []) {
    if (Date.parse(m.timestamp) > now.getTime() - 7 * DAY) posts.push(await postStats(m));
  }
  return {
    followers: followers_count ?? null,
    reach: total(reach),
    reachBefore: total(before),
    newPeople: part(reach, 'NON_FOLLOWER'),
    followed: part(follows, 'FOLLOWER'),
    unfollowed: part(follows, 'NON_FOLLOWER'),
    posts,
  };
}

/** Saves and shares per 100 reached people; null when the post is too small to compare. */
export function keepRate(p: PostStats): number | null {
  if (p.reach === null || p.reach < MIN_REACH_TO_RANK || (p.saved === null && p.shares === null)) return null;
  return (((p.saved ?? 0) + (p.shares ?? 0)) / p.reach) * 100;
}

const n = (v: number | null) => (v === null ? '–' : v.toLocaleString('tr-TR'));
const dec = (v: number) => v.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
const link = (p: PostStats) => (p.permalink ? `<a href="${escapeHtml(p.permalink)}">${escapeHtml(p.title)}</a>` : escapeHtml(p.title));

function trend(now: number | null, before: number | null): string {
  if (now === null || !before) return '';
  const change = Math.round(((now - before) / before) * 100);
  return change === 0 ? ' (geçen haftayla aynı)' : ` (geçen haftaya göre %${Math.abs(change)} ${change > 0 ? 'fazla' : 'az'})`;
}

/** One suggestion the numbers support, or none. */
export function advice(w: WeekStats): string | null {
  if (w.posts.length === 0) return 'Bu hafta gönderi çıkmadı. Tek bir karusel bile haftayı boş bırakmaktan iyidir.';
  const slow = w.posts.find((p) => p.skipRate !== null && p.skipRate >= 50 && (p.reach ?? 0) >= MIN_REACH_TO_RANK);
  if (slow) return `"${escapeHtml(slow.title)}" videosunda izleyenlerin yarısından fazlası ilk 3 saniyede gitti. Sonraki videoda sonucu ilk cümlede söyle.`;
  if (w.reach && w.newPeople !== null && w.newPeople / w.reach < 0.25) {
    return 'Ulaşılanların çoğu zaten takipçi. Yeni insan için bu hafta bir Reels ve bir ortak gönderi dene.';
  }
  const best = ranked(w.posts)[0];
  return best ? `En çok kaydedilen ve paylaşılan konu "${escapeHtml(best.title)}". Bu konunun devamını yap.` : null;
}

const ranked = (posts: PostStats[]) =>
  posts.filter((p) => keepRate(p) !== null).sort((a, b) => keepRate(b)! - keepRate(a)!);

/** Telegram HTML. */
export function formatWeek(w: WeekStats): string {
  const lines = ['📈 <b>Haftanın özeti</b>', '', `Ulaşılan kişi: <b>${n(w.reach)}</b>${trend(w.reach, w.reachBefore)}`];
  if (w.reach && w.newPeople !== null) lines.push(`Takipçi olmayan: ${n(w.newPeople)} (%${Math.round((w.newPeople / w.reach) * 100)})`);
  lines.push(`Takipçi: ${n(w.followers)}${w.followed === null ? '' : ` (${n(w.followed)} yeni, ${n(w.unfollowed)} ayrılan)`}`);

  if (w.posts.length > 0) lines.push('', '<b>Gönderiler</b>');
  const order = ranked(w.posts);
  for (const p of [...order, ...w.posts.filter((x) => !order.includes(x))]) {
    const rate = keepRate(p);
    lines.push(
      `• ${link(p)} (${p.kind})`,
      `  erişim ${n(p.reach)} · kaydetme ${n(p.saved)} · paylaşım ${n(p.shares)}${rate === null ? '' : ` · 100 kişide ${dec(rate)}`}` +
        (p.watchSeconds === null ? '' : ` · ortalama ${dec(p.watchSeconds)} sn izlendi`),
    );
  }
  const tip = advice(w);
  if (tip) lines.push('', `<b>Öneri:</b> ${tip}`);
  lines.push('', '<i>Sıralama kaydetme ve paylaşım oranına göre. Son iki günün gönderileri henüz yolun başında.</i>');
  return lines.join('\n');
}
