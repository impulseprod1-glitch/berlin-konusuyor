import { commandsBetween } from './commands.ts';
import { config } from './config.ts';
import { publishStory } from './instagram.ts';
import { alertStoryHtml } from './render/hava.ts';
import { renderSlides } from './render/render.ts';
import * as storage from './storage.ts';
import * as telegram from './telegram.ts';
import { localParts, sleep } from './time.ts';
import { fetchAlerts, relevantAlerts, type WeatherAlert } from './weather.ts';

/*
 * Severe weather (DWD level 3 and up) gets its own story, outside the
 * editions. A scheduled run every two hours looks at Bright Sky's warnings;
 * a new one is rendered, sent to Telegram, and published after the veto
 * window unless /uyari_iptal comes back. One story per kind of warning per
 * day: DWD re-issues a warning under a new id each time it extends it.
 */

/** Daytime only: nobody reads a 3 a.m. story, and the 06:00 run still finds a warning that lasts. */
export const ALERT_HOURS = { from: 6, to: 22 };

export function alertKey(isoDate: string, alert: Pick<WeatherAlert, 'title'>): string {
  const slug = alert.title
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşüâ]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a' })[c]!)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `uyari-${isoDate}-${slug}`;
}

/** The warning to post now, if any: the most severe one at or above the threshold. */
export function alertToPost(alerts: WeatherAlert[], minLevel: number = config.weather.alerts.minLevel): WeatherAlert | undefined {
  return alerts.find((a) => a.level >= minLevel);
}

export async function runWeatherAlerts(now: Date, opts: { immediate?: boolean } = {}): Promise<void> {
  const local = localParts(now);
  if (!opts.immediate && (local.hour < ALERT_HOURS.from || local.hour >= ALERT_HOURS.to)) {
    console.log(`Berlin ${local.hour}:00 is outside warning hours – skipping`);
    return;
  }
  const alerts = relevantAlerts(await fetchAlerts(), local.isoDate, now);
  console.log(`${alerts.length} current DWD warnings for Berlin: ${alerts.map((a) => `${a.title} (${a.level})`).join(', ') || 'none'}`);
  const alert = alertToPost(alerts);
  if (!alert) return;

  const key = alertKey(local.isoDate, alert);
  if (await storage.exists(key, 'state-done')) {
    console.log(`${alert.title} already handled today (${key}) – skipping`);
    return;
  }

  const time = `${String(local.hour).padStart(2, '0')}:${String(local.minute).padStart(2, '0')}`;
  const [slide] = await renderSlides([{ name: 'uyari', html: alertStoryHtml(alert, local.isoDate, time) }]);
  if (!slide) throw new Error('Warning slide did not render');
  const imageUrl = await storage.uploadImage(key, 'uyari', slide.jpeg);
  const preparedAt = new Date();
  await storage.saveJson(key, 'manifest', { alert, imageUrl, preparedAt: preparedAt.toISOString() });

  const veto = opts.immediate ? 0 : config.weather.alerts.vetoMinutes;
  await telegram.sendPhotoFile(slide.jpeg, 'uyari.jpg');
  await telegram.sendMessage(
    `⚠️ <b>DWD uyarısı: ${alert.title}</b> (seviye ${alert.level})\n${alert.window}\n` +
      (alert.headline ? `DWD: ${alert.headline.replace(/[<>&]/g, '')}\n` : '') +
      (veto > 0 ? `\nBu story <b>${veto} dakika</b> sonra yayınlanacak. Durdurmak için: /uyari_iptal` : '\nElle başlatıldı: hemen yayınlanıyor.'),
  );

  if (veto > 0) {
    await sleep(veto * 60_000);
    // From the command log: an edition's publish may already have acknowledged the Telegram queue.
    const commands = await commandsBetween(preparedAt, new Date());
    if (commands.some((c) => c.type === 'alert-cancel')) {
      await storage.saveJson(key, 'state-done', { status: 'cancelled', at: new Date().toISOString() });
      await telegram.sendMessage(`⏸️ ${alert.title} story'si iptal edildi.`);
      console.log(`Warning story ${key} cancelled from Telegram`);
      return;
    }
  }

  const mediaId = await publishStory({ image: imageUrl });
  await storage.saveJson(key, 'state-done', { status: 'published', mediaId, at: new Date().toISOString() });
  await telegram.sendMessage(`✅ ${alert.title} story'si yayında.`);
  console.log(`Published warning story ${key}: ${mediaId}`);
}
