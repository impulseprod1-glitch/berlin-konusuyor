/**
 * Pulls our latest YouTube and Instagram videos into Firestore (`videos`),
 * so the site's video section updates on its own after every upload.
 *
 * - YouTube: the channel's public RSS feed (no key needed).
 * - Instagram: Graph API media of the business account (IG_ACCESS_TOKEN,
 *   IG_USER_ID — the same secrets the story bot uses). Only videos/reels.
 * - Thumbnails are copied to our Firebase Storage (`videos/…`): visitors never
 *   load Google or Meta hosts before consent, and Instagram's CDN URLs expire.
 *
 * Runs in the news workflow. Needs FIREBASE_SERVICE_ACCOUNT; each platform is
 * skipped on its own when its source is unavailable.
 *
 *   node scripts/fetch-videos.mjs
 */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const YT_CHANNEL_ID = 'UCfTS80Ba1ZPzMlzsszGJ-_A';
const BUCKET = 'berlin-konusuyor.firebasestorage.app';
const KEEP = 24; // newest videos kept per platform

const decode = (s = '') =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .trim();

const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`));
  return m ? decode(m[1]) : '';
};

/** Entries of a YouTube channel Atom feed. */
export function parseYouTubeFeed(xml) {
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  return entries.map((e) => {
    const id = tag(e, 'yt:videoId');
    const link = (e.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/) || [])[1] || '';
    const thumb = (e.match(/<media:thumbnail[^>]*url="([^"]+)"/) || [])[1] || '';
    return {
      platform: 'youtube',
      id,
      title: tag(e, 'title') || tag(e, 'media:title'),
      url: link || `https://www.youtube.com/watch?v=${id}`,
      kind: link.includes('/shorts/') ? 'short' : 'video',
      publishedAt: tag(e, 'published'),
      sourceThumb: thumb || `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    };
  }).filter((v) => v.id && v.publishedAt);
}

/** Video posts (reels included) from a Graph API `/media` response. */
export function pickInstagramVideos(data) {
  return (data?.data || [])
    .filter((m) => m.media_type === 'VIDEO' && m.thumbnail_url && m.permalink)
    .map((m) => ({
      platform: 'instagram',
      id: m.id,
      title: firstLine(m.caption),
      url: m.permalink,
      kind: m.media_product_type === 'REELS' ? 'reel' : 'video',
      publishedAt: m.timestamp,
      sourceThumb: m.thumbnail_url,
    }));
}

/** First sentence-ish line of a caption, without hashtags, max 120 chars. */
export function firstLine(caption = '') {
  const line = caption.split('\n').map((l) => l.replace(/#[\p{L}\p{N}_]+/gu, '').trim()).find(Boolean) || '';
  return line.length > 120 ? `${line.slice(0, 117).trimEnd()}…` : line;
}

async function fetchYouTube() {
  const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${YT_CHANNEL_ID}`);
  if (!res.ok) throw new Error(`YouTube feed ${res.status}`);
  return parseYouTubeFeed(await res.text()).slice(0, KEEP);
}

async function fetchInstagram() {
  const { IG_ACCESS_TOKEN: token, IG_USER_ID: user } = process.env;
  if (!token || !user) {
    console.log('  ⏭️  Instagram: IG_ACCESS_TOKEN / IG_USER_ID yok, atlanıyor');
    return [];
  }
  const base = (process.env.IG_GRAPH_BASE || 'https://graph.facebook.com/v26.0').replace(/\/$/, '');
  const fields = 'id,caption,media_type,media_product_type,thumbnail_url,permalink,timestamp';
  const qs = new URLSearchParams({ fields, limit: '50', access_token: token });
  const res = await fetch(`${base}/${user}/media?${qs}`);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Instagram ${res.status}: ${body?.error?.message || 'unknown error'}`);
  return pickInstagramVideos(body).slice(0, KEEP);
}

/** Copies a thumbnail into Storage once; returns its public download URL. */
async function storeThumb(bucket, video) {
  const path = `videos/${video.platform}-${video.id}.jpg`;
  const file = bucket.file(path);
  const [exists] = await file.exists();
  let token;
  if (exists) {
    const [meta] = await file.getMetadata();
    token = meta.metadata?.firebaseStorageDownloadTokens;
  }
  if (!token) {
    const res = await fetch(video.sourceThumb);
    if (!res.ok) throw new Error(`thumbnail ${res.status}`);
    token = randomUUID();
    await file.save(Buffer.from(await res.arrayBuffer()), {
      contentType: res.headers.get('content-type') || 'image/jpeg',
      metadata: { cacheControl: 'public, max-age=31536000', metadata: { firebaseStorageDownloadTokens: token } },
    });
  }
  return `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

async function main() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    console.log('⏭️  Videolar: FIREBASE_SERVICE_ACCOUNT yok, atlanıyor');
    return;
  }
  const { default: admin } = await import('firebase-admin');
  const app = admin.apps[0] || admin.initializeApp({
    credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)),
    storageBucket: BUCKET,
  });
  const db = admin.firestore(app);
  const bucket = admin.storage(app).bucket(BUCKET);

  const sources = await Promise.allSettled([fetchYouTube(), fetchInstagram()]);
  const videos = [];
  for (const [i, s] of sources.entries()) {
    if (s.status === 'fulfilled') videos.push(...s.value);
    else console.error(`  ❌ ${i ? 'Instagram' : 'YouTube'}: ${s.reason.message}`);
  }

  let saved = 0;
  for (const v of videos) {
    try {
      const thumb = await storeThumb(bucket, v);
      await db.collection('videos').doc(`${v.platform}_${v.id}`).set({
        platform: v.platform,
        title: v.title,
        url: v.url,
        kind: v.kind,
        thumb,
        publishedAt: admin.firestore.Timestamp.fromDate(new Date(v.publishedAt)),
      }, { merge: true });
      saved++;
    } catch (err) {
      console.error(`  ⚠️  ${v.platform} ${v.id}: ${err.message}`);
    }
  }
  console.log(`🎬 Videolar: ${saved}/${videos.length} kaydedildi`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('❌ Videolar:', err);
    process.exitCode = 1;
  });
}
