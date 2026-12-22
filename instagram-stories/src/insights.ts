import { env } from './env.ts';
import { graph, GraphError, usesInstagramLogin } from './instagram.ts';
import { localParts } from './time.ts';

/*
 * How the stories did. Story metrics live only as long as the story (24 h),
 * so this runs once a day shortly before the oldest story of yesterday
 * expires and reads every story that is still live. The question it answers
 * is the one that decides the format: where do people leave?
 *
 * Metric names follow the Instagram media insights reference: reach, views,
 * shares, follows, profile_visits, and navigation broken down by
 * story_navigation_action_type (tap_forward, tap_back, tap_exit,
 * swipe_forward). replies is skipped: it reads 0 for viewers in Europe.
 */

export interface StoryStats {
  id: string;
  timestamp: string;
  reach: number | null;
  views: number | null;
  shares: number | null;
  follows: number | null;
  profileVisits: number | null;
  forward: number | null;
  back: number | null;
  exit: number | null;
  nextAccount: number | null;
}

interface InsightsResponse {
  data: {
    name: string;
    values?: { value: number }[];
    total_value?: { value?: number; breakdowns?: { results?: { dimension_values: string[]; value: number }[] }[] };
  }[];
}

const empty = (id: string, timestamp: string): StoryStats => ({
  id,
  timestamp,
  reach: null,
  views: null,
  shares: null,
  follows: null,
  profileVisits: null,
  forward: null,
  back: null,
  exit: null,
  nextAccount: null,
});

const tooFewViewers = (err: unknown) => err instanceof GraphError && err.isTooFewViewers;
const noPermission = (err: unknown) => err instanceof GraphError && err.isPermission;

/** The permission behind every number in the reports; the two login types name it differently. */
export const insightsPermission = () => (usesInstagramLogin() ? 'instagram_business_manage_insights' : 'instagram_manage_insights');

/** Sent instead of a report full of dashes when the token may not read insights. */
export const permissionReport = () =>
  [
    '📊 <b>Ölçüm kapalı</b>',
    '',
    `Instagram sayıları vermiyor: token'da <code>${insightsPermission()}</code> izni yok.`,
    'Meta Business ayarlarında aynı sistem kullanıcısı için bu izni de seçerek yeni token oluştur ve GitHub\'da <code>IG_ACCESS_TOKEN</code> secret\'ını güncelle. Paylaşımlar bundan etkilenmiyor.',
  ].join('\n');

async function storyStats(id: string, timestamp: string): Promise<StoryStats> {
  const stats = empty(id, timestamp);
  const value = (m: InsightsResponse['data'][number]) => m.total_value?.value ?? m.values?.[0]?.value ?? null;

  // One metric per call: a metric the API rejects must not hide the others.
  for (const [metric, key] of [
    ['reach', 'reach'],
    ['views', 'views'],
    ['shares', 'shares'],
    ['follows', 'follows'],
    ['profile_visits', 'profileVisits'],
  ] as const) {
    try {
      const res = await graph<InsightsResponse>('GET', `/${id}/insights`, { metric });
      stats[key] = res.data[0] ? value(res.data[0]) : null;
    } catch (err) {
      if (tooFewViewers(err)) return stats;
      if (noPermission(err)) throw err;
      console.warn(`Story ${id} ${metric}: ${(err as Error).message}`);
    }
  }

  try {
    const res = await graph<InsightsResponse>('GET', `/${id}/insights`, {
      metric: 'navigation',
      breakdown: 'story_navigation_action_type',
    });
    for (const r of res.data[0]?.total_value?.breakdowns?.[0]?.results ?? []) {
      const kind = r.dimension_values[0]?.toLowerCase();
      if (kind === 'tap_forward') stats.forward = r.value;
      else if (kind === 'tap_back') stats.back = r.value;
      else if (kind === 'tap_exit') stats.exit = r.value;
      else if (kind === 'swipe_forward') stats.nextAccount = r.value;
    }
  } catch (err) {
    if (!tooFewViewers(err)) console.warn(`Story ${id} navigation: ${(err as Error).message}`);
  }
  return stats;
}

/** Stories posted within 90 minutes of each other belong to one edition. */
export function groupEditions(stories: StoryStats[]): StoryStats[][] {
  const sorted = [...stories].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const groups: StoryStats[][] = [];
  for (const s of sorted) {
    const last = groups.at(-1)?.at(-1);
    if (last && Date.parse(s.timestamp) - Date.parse(last.timestamp) <= 90 * 60_000) groups.at(-1)!.push(s);
    else groups.push([s]);
  }
  return groups;
}

const pct = (part: number | null, whole: number | null) =>
  part === null || !whole ? '–' : `%${Math.round((part / whole) * 100)}`;
const n = (v: number | null) => (v === null ? '–' : String(v));

/** Telegram HTML: one block per edition, one line per story. */
export function formatReport(stories: StoryStats[]): string {
  if (stories.length === 0) return '📊 <b>Story ölçümü</b>\nŞu an yayında story yok.';
  const lines = ['📊 <b>Story ölçümü (son 24 saat)</b>'];
  for (const group of groupEditions(stories)) {
    const t = localParts(new Date(group[0]!.timestamp));
    const first = group[0]!.reach;
    const lastReach = group.at(-1)!.reach;
    lines.push(
      '',
      `<b>${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}</b> · ${group.length} kart · ilk kart ${n(first)} kişi, sona kalan ${pct(lastReach, first)}`,
    );
    group.forEach((s, i) => {
      const extra = [
        s.shares ? `${s.shares} paylaşım` : '',
        s.profileVisits ? `${s.profileVisits} profil` : '',
        s.follows ? `+${s.follows} takip` : '',
      ].filter(Boolean);
      lines.push(
        `${i + 1}. erişim ${n(s.reach)} · çıkış ${n(s.exit)} (${pct(s.exit, s.reach)}) · geri ${n(s.back)}${extra.length ? ` · ${extra.join(' · ')}` : ''}`,
      );
    });
    const worst = group
      .map((s, i) => ({ i, rate: s.exit !== null && s.reach ? s.exit / s.reach : -1 }))
      .sort((a, b) => b.rate - a.rate)[0];
    if (group.length > 1 && worst && worst.rate > 0) lines.push(`En çok çıkış: ${worst.i + 1}. kart`);
  }
  lines.push('', '<i>Çıkış = story\'yi kapatanlar. 5 kişinin altındaki kartlarda Instagram sayı vermez (–).</i>');
  return lines.join('\n');
}

export async function storyInsights(): Promise<StoryStats[]> {
  const live = await graph<{ data: { id: string; timestamp: string }[] }>('GET', `/${env('IG_USER_ID')}/stories`, {
    fields: 'id,timestamp',
  });
  const out: StoryStats[] = [];
  for (const s of live.data ?? []) out.push(await storyStats(s.id, s.timestamp));
  return out;
}
