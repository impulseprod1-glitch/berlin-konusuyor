import { appendFileSync } from 'node:fs';
import { config } from './config.ts';
import { graph, GraphError, usesInstagramLogin } from './instagram.ts';
import { loadSponsors, type SponsorBookings } from './sponsor.ts';
import { bucketReachable } from './storage.ts';
import { botUsername, sendMessage } from './telegram.ts';
import { localParts } from './time.ts';

/*
 * Connection check for the story bot (`npm run check`, workflow
 * "Stories: connection check"). It tells the owner what works and what is
 * still missing, and finds IG_USER_ID so nobody has to dig through the Graph
 * API Explorer. It never prints a secret, and the only thing it writes is one
 * test message to the configured Telegram chat.
 */

type Status = 'ok' | 'warn' | 'fail';
interface Row {
  status: Status;
  item: string;
  detail: string;
}

/** instagram_content_publish covers stories and feed carousels alike; nothing extra for the events carousel. */
export const REQUIRED_PERMISSIONS = ['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement'];

export interface PageAccount {
  name?: string;
  instagram_business_account?: { id: string; username?: string };
}

/** Instagram professional accounts reachable through the token's Facebook Pages. */
export function instagramCandidates(pages: PageAccount[]): { page: string; id: string; username: string }[] {
  return pages
    .filter((p) => p.instagram_business_account?.id)
    .map((p) => ({
      page: p.name ?? '?',
      id: p.instagram_business_account!.id,
      username: p.instagram_business_account!.username ?? '?',
    }));
}

export function missingPermissions(granted: { permission: string; status: string }[]): string[] {
  const have = new Set(granted.filter((p) => p.status === 'granted').map((p) => p.permission));
  return REQUIRED_PERMISSIONS.filter((p) => !have.has(p));
}

async function checkInstagram(rows: Row[]): Promise<void> {
  if (!process.env.IG_ACCESS_TOKEN) {
    rows.push({ status: 'fail', item: 'Instagram token', detail: '`IG_ACCESS_TOKEN` secret eksik.' });
    return;
  }

  let candidates: { page: string; id: string; username: string }[] = [];
  try {
    if (usesInstagramLogin()) {
      const me = await graph<{ user_id?: string; id?: string; username?: string }>('GET', '/me', { fields: 'user_id,username' });
      candidates = [{ page: '(Instagram Login)', id: me.user_id ?? me.id ?? '?', username: me.username ?? '?' }];
      rows.push({ status: 'ok', item: 'Instagram token', detail: `Geçerli, hesap @${me.username ?? '?'}.` });
    } else {
      const me = await graph<{ name?: string }>('GET', '/me', { fields: 'id,name' });
      rows.push({ status: 'ok', item: 'Instagram token', detail: `Geçerli, sahibi: ${me.name ?? 'bilinmiyor'}.` });

      try {
        const perms = await graph<{ data: { permission: string; status: string }[] }>('GET', '/me/permissions', {});
        const missing = missingPermissions(perms.data ?? []);
        rows.push(
          missing.length === 0
            ? { status: 'ok', item: 'İzinler', detail: 'Gerekli tüm izinler verilmiş.' }
            : { status: 'fail', item: 'İzinler', detail: `Eksik: ${missing.join(', ')}. Token'ı bu izinlerle yeniden oluştur.` },
        );
      } catch {
        rows.push({ status: 'warn', item: 'İzinler', detail: 'Bu token türünde izin listesi okunamadı; yayın testi aşağıda.' });
      }

      const accounts = await graph<{ data: PageAccount[] }>('GET', '/me/accounts', {
        fields: 'name,instagram_business_account{id,username}',
      });
      candidates = instagramCandidates(accounts.data ?? []);
    }
  } catch (err) {
    const detail = err instanceof GraphError && err.isAuth ? 'Token geçersiz veya süresi dolmuş.' : (err as Error).message;
    rows.push({ status: 'fail', item: 'Instagram token', detail });
    return;
  }

  const configured = process.env.IG_USER_ID;
  if (!configured) {
    rows.push(
      candidates.length > 0
        ? {
            status: 'fail',
            item: 'IG_USER_ID',
            detail: `Secret eksik. Bulunan hesap(lar): ${candidates.map((c) => `@${c.username} → \`${c.id}\` (Sayfa: ${c.page})`).join('; ')}. Doğru olanı \`IG_USER_ID\` olarak ekle.`,
          }
        : {
            status: 'fail',
            item: 'IG_USER_ID',
            detail: 'Token hiçbir Instagram profesyonel hesabı görmüyor. Instagram hesabı bir Facebook Sayfasına bağlı mı ve sistem kullanıcısına atandı mı?',
          },
    );
    return;
  }

  try {
    const account = await graph<{ username?: string }>('GET', `/${configured}`, { fields: 'username' });
    const limit = await graph<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(
      'GET',
      `/${configured}/content_publishing_limit`,
      { fields: 'quota_usage,config' },
    );
    const usage = limit.data?.[0];
    rows.push({
      status: 'ok',
      item: 'Yayın yetkisi',
      detail: `@${account.username ?? '?'} için paylaşım açık (son 24 saatte ${usage?.quota_usage ?? 0}/${usage?.config?.quota_total ?? 25}).`,
    });
  } catch (err) {
    rows.push({ status: 'fail', item: 'Yayın yetkisi', detail: `\`IG_USER_ID\` ile paylaşım kontrolü başarısız: ${(err as Error).message}` });
  }
}

async function checkTelegram(rows: Row[]): Promise<void> {
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    rows.push({ status: 'fail', item: 'Telegram botu', detail: '`TELEGRAM_BOT_TOKEN` secret eksik (@BotFather → /newbot).' });
    return;
  }
  try {
    const name = await botUsername();
    rows.push({ status: 'ok', item: 'Telegram botu', detail: `Geçerli: @${name}.` });
  } catch (err) {
    rows.push({ status: 'fail', item: 'Telegram botu', detail: (err as Error).message });
    return;
  }
  if (!process.env.TELEGRAM_CHAT_ID) {
    rows.push({ status: 'fail', item: 'Telegram sohbeti', detail: '`TELEGRAM_CHAT_ID` secret eksik. Bota bir mesaj yaz, sonra getUpdates ile chat.id değerini al.' });
    return;
  }
  try {
    await sendMessage('✅ Berlin Konuşuyor bağlantı testi: story önizlemeleri bu sohbete gelecek.');
    rows.push({ status: 'ok', item: 'Telegram sohbeti', detail: 'Test mesajı gönderildi.' });
  } catch (err) {
    rows.push({ status: 'fail', item: 'Telegram sohbeti', detail: `Mesaj gönderilemedi: ${(err as Error).message}` });
  }
}

async function checkStorage(rows: Row[]): Promise<void> {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    rows.push({ status: 'fail', item: 'Firebase Storage', detail: '`FIREBASE_SERVICE_ACCOUNT` secret eksik.' });
    return;
  }
  try {
    rows.push(
      (await bucketReachable())
        ? { status: 'ok', item: 'Firebase Storage', detail: 'Bucket erişilebilir.' }
        : { status: 'fail', item: 'Firebase Storage', detail: 'Bucket bulunamadı (FIREBASE_STORAGE_BUCKET doğru mu?).' },
    );
  } catch (err) {
    rows.push({ status: 'fail', item: 'Firebase Storage', detail: (err as Error).message });
  }
}

/**
 * Voices of the morning edition: each row tells whether that service can
 * read. Neither is required (without both the cards go out), so a missing
 * key is a warning; a key the service rejects is a failure.
 */
export async function voiceRows(env = process.env, fetchImpl: typeof fetch = fetch): Promise<Row[]> {
  const rows: Row[] = [];
  const primary = config.tts.primary;
  const role = (name: string) => (name === primary ? 'ana ses' : 'yedek ses');
  const voiceId = env.ELEVENLABS_VOICE_ID?.trim() || config.narration.elevenlabs.voice;
  if (!env.ELEVENLABS_API_KEY) {
    rows.push({ status: 'warn', item: `ElevenLabs (${role('elevenlabs')})`, detail: '`ELEVENLABS_API_KEY` secret yok.' });
  } else if (!voiceId) {
    rows.push({ status: 'warn', item: `ElevenLabs (${role('elevenlabs')})`, detail: 'Anahtar var, `ELEVENLABS_VOICE_ID` yok: ses seçilmeden okunmaz.' });
  } else {
    try {
      const res = await fetchImpl(`https://api.elevenlabs.io/v1/voices/${encodeURIComponent(voiceId)}`, { headers: { 'xi-api-key': env.ELEVENLABS_API_KEY } });
      const json = (await res.json().catch(() => ({}))) as { name?: string };
      rows.push(
        res.ok
          ? { status: 'ok', item: `ElevenLabs (${role('elevenlabs')})`, detail: `Anahtar geçerli, ses: ${json.name ?? voiceId}.` }
          : { status: 'fail', item: `ElevenLabs (${role('elevenlabs')})`, detail: `HTTP ${res.status}: anahtar ya da ses id'si geçersiz.` },
      );
    } catch (err) {
      rows.push({ status: 'fail', item: `ElevenLabs (${role('elevenlabs')})`, detail: (err as Error).message });
    }
  }
  if (!env.GEMINI_API_KEY) {
    rows.push({ status: 'warn', item: `Gemini TTS (${role('gemini')})`, detail: '`GEMINI_API_KEY` secret yok.' });
  } else {
    try {
      const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${config.narration.model}`, { headers: { 'x-goog-api-key': env.GEMINI_API_KEY } });
      rows.push(
        res.ok
          ? { status: 'ok', item: `Gemini TTS (${role('gemini')})`, detail: `Anahtar geçerli, model ${config.narration.model}.` }
          : { status: 'fail', item: `Gemini TTS (${role('gemini')})`, detail: `HTTP ${res.status}: anahtar geçersiz ya da model yok.` },
      );
    } catch (err) {
      rows.push({ status: 'fail', item: `Gemini TTS (${role('gemini')})`, detail: (err as Error).message });
    }
  }
  if (rows.every((r) => r.status !== 'ok')) rows.push({ status: 'warn', item: 'Sesli sabah bülteni', detail: 'Okuyacak ses yok: sabah bülteni kart story olarak çıkar.' });
  return rows;
}

/** Runs every check, prints a table and returns whether everything is ready. */
/** Sponsor bookings: a broken entry is only a warning, the edition goes out without it. */
export function sponsorRow({ sponsors, problems }: SponsorBookings, today: string): Row {
  if (problems.length > 0) return { status: 'warn', item: 'Sponsorlar', detail: `Kullanılmayacak kayıtlar: ${problems.join('; ')}` };
  if (sponsors.length === 0) return { status: 'ok', item: 'Sponsorlar', detail: 'Tanımlı sponsor yok.' };
  const now = sponsors.filter((s) => s.baslangic <= today && today <= s.bitis).map((s) => s.marka);
  return { status: 'ok', item: 'Sponsorlar', detail: `${sponsors.length} kayıt; bugün: ${now.join(', ') || 'yok'}.` };
}

export async function runConnectionCheck(): Promise<boolean> {
  const rows: Row[] = [];
  await checkInstagram(rows);
  await checkTelegram(rows);
  await checkStorage(rows);
  rows.push(sponsorRow(loadSponsors(), localParts(new Date()).isoDate));
  rows.push(...(await voiceRows()));
  rows.push(
    process.env.ANTHROPIC_API_KEY
      ? { status: 'ok', item: 'Claude API', detail: 'Anahtar tanımlı.' }
      : { status: 'fail', item: 'Claude API', detail: '`ANTHROPIC_API_KEY` secret eksik (console.anthropic.com).' },
  );

  const icon: Record<Status, string> = { ok: '✅', warn: '⚠️', fail: '❌' };
  const table = ['| | Kontrol | Sonuç |', '|---|---|---|', ...rows.map((r) => `| ${icon[r.status]} | ${r.item} | ${r.detail} |`)].join('\n');
  const ready = rows.every((r) => r.status !== 'fail');
  const summary = `## Story botu bağlantı testi\n\n${table}\n\n${ready ? '**Hazır.** İlk bülten için *Stories: prepare* iş akışını elle çalıştırabilirsin.' : '**Eksikler var.** ❌ satırlarını tamamlayıp testi tekrar çalıştır.'}\n`;

  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  return ready;
}
