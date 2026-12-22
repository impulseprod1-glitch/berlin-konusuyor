import { env } from './env.ts';
import { graph } from './instagram.ts';
import { localParts } from './time.ts';

/*
 * What Instagram knows about the followers: when they are online and where
 * they live. The edition times in config.ts should follow this data, so the
 * report is meant to be re-run every few weeks from the Actions tab.
 */

interface InsightsResponse {
  data: {
    name: string;
    values?: { value: Record<string, number>; end_time: string }[];
    total_value?: { breakdowns?: { results?: { dimension_values: string[]; value: number }[] }[] };
  }[];
}

/**
 * online_followers counts followers online per hour of the day. Meta keys the
 * hours in Pacific time; shifting by the Pacific→Berlin offset of the report
 * day gives Berlin hours.
 */
export function toBerlinHours(byPacificHour: Record<string, number>, day: Date): number[] {
  const pacific = localParts(day, 'America/Los_Angeles');
  const berlin = localParts(day, 'Europe/Berlin');
  const shift = (berlin.hour - pacific.hour + 24) % 24;
  const out = new Array<number>(24).fill(0);
  for (const [hour, count] of Object.entries(byPacificHour)) out[(Number(hour) + shift) % 24]! += count;
  return out;
}

async function demographic(breakdown: string): Promise<{ label: string; value: number }[]> {
  const res = await graph<InsightsResponse>('GET', `/${env('IG_USER_ID')}/insights`, {
    metric: 'follower_demographics',
    period: 'lifetime',
    timeframe: 'this_month',
    metric_type: 'total_value',
    breakdown,
  });
  const results = res.data[0]?.total_value?.breakdowns?.[0]?.results ?? [];
  return results.map((r) => ({ label: r.dimension_values.join(' / '), value: r.value })).sort((a, b) => b.value - a.value);
}

export async function audienceReport(): Promise<string> {
  const lines: string[] = ['# Takipçi raporu', ''];
  const account = await graph<{ followers_count?: number; username?: string }>('GET', `/${env('IG_USER_ID')}`, {
    fields: 'username,followers_count',
  });
  lines.push(`@${account.username ?? '?'} · ${account.followers_count ?? '?'} takipçi`, '');

  try {
    const res = await graph<InsightsResponse>('GET', `/${env('IG_USER_ID')}/insights`, { metric: 'online_followers', period: 'lifetime' });
    const days = (res.data[0]?.values ?? []).filter((v) => Object.keys(v.value ?? {}).length > 0);
    if (days.length === 0) throw new Error('boş yanıt');
    const total = new Array<number>(24).fill(0);
    for (const d of days) toBerlinHours(d.value, new Date(d.end_time)).forEach((n, h) => (total[h]! += n / days.length));
    const max = Math.max(...total);
    lines.push(`## Takipçilerin çevrimiçi olduğu saatler (Berlin, ${days.length} günün ortalaması)`, '', '```');
    total.forEach((n, h) => lines.push(`${String(h).padStart(2, '0')}:00 ${'█'.repeat(Math.round((n / max) * 40)).padEnd(40)} ${Math.round(n)}`));
    lines.push('```', '');
    const top = total.map((n, h) => ({ h, n })).sort((a, b) => b.n - a.n).slice(0, 5);
    lines.push(`En yoğun saatler: ${top.map((t) => `${String(t.h).padStart(2, '0')}:00`).join(', ')}`, '');
  } catch (err) {
    lines.push(`Çevrimiçi saat verisi alınamadı: ${(err as Error).message}`, '');
  }

  for (const [breakdown, title] of [
    ['city', 'Şehir'],
    ['country', 'Ülke'],
    ['age', 'Yaş'],
    ['gender', 'Cinsiyet'],
  ] as const) {
    try {
      const rows = await demographic(breakdown);
      const sum = rows.reduce((a, r) => a + r.value, 0) || 1;
      lines.push(`## ${title}`, '', ...rows.slice(0, 10).map((r) => `- ${r.label}: %${Math.round((r.value / sum) * 100)}`), '');
    } catch (err) {
      lines.push(`## ${title}`, '', `alınamadı: ${(err as Error).message}`, '');
    }
  }
  return lines.join('\n');
}
