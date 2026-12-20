/*  ═══════════════════════════════════════════
    BERLIN KONUŞUYOR — 3 Katmanlı Haber Çekici
    Katman 1: RSS Feed
    Katman 2: NewsData.io API
    Katman 3: Gemini AI Özetleme
    ═══════════════════════════════════════════ */

import Parser from 'rss-parser';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { writeFileSync, readFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import * as dotenv from 'dotenv';
import admin from 'firebase-admin';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const DATA_PATH = join(__dirname, '..', 'public', 'data', 'news.json');
const WIDGETS_PATH = join(__dirname, '..', 'public', 'data', 'widgets.json');
const SITEMAP_PATH = join(__dirname, '..', 'public', 'sitemap.xml');
const RSS_PATH = join(__dirname, '..', 'public', 'rss.xml');
const WEATHER_PATH = join(__dirname, '..', 'public', 'data', 'weather.json');

// ── Configuration ───────────────────────────
const CONFIG = {
  // NewsData.io — ücretsiz API key (https://newsdata.io adresinden alın)
  NEWSDATA_API_KEY: process.env.NEWSDATA_API_KEY || '',

  // Google Gemini — ücretsiz API key (https://aistudio.google.com/apikey)
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',

  // RSS Feed kaynakları
  RSS_FEEDS: [
    {
      name: 'RBB24 Berlin',
      url: 'https://www.rbb24.de/aktuell/index.xml/feed=rss.xml',
      lang: 'de',
      category: 'berlin',
    },
    {
      name: 'Berlin.de',
      url: 'https://www.berlin.de/presse/pressemitteilungen/index/feed',
      lang: 'de',
      category: 'berlin',
    },
    {
      name: 'Anadolu Ajansı',
      url: 'https://www.aa.com.tr/tr/rss/default?cat=guncel',
      lang: 'tr',
      category: 'almanya',
    },
  ],

  // Max haber sayısı
  MAX_NEWS: 20,
  MAX_RSS_PER_FEED: 5,

  // Push Bildirim Ayarları
  IMPORTANCE_THRESHOLD: 7, // 0-10 arası, 7 ve üzeri bildirim atar
  PUSH_LIMIT_PER_RUN: 1,  // Her çalışmada max kaç haberi bildirime çevirsin
};

// ── Firebase Admin Kurulumu ──────────────────
let fcmApp = null;
if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  try {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    fcmApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log('✅ Firebase Admin SDK — Başarıyla kuruldu');
  } catch (err) {
    console.error('❌ Firebase Admin SDK — Kurulum hatası:', err.message);
  }
} else {
  console.log('⚠️ Firebase Admin SDK — FIREBASE_SERVICE_ACCOUNT eksik, bildirimler pasif');
}

// ── Katman 1: RSS Feed Çekme ────────────────
async function fetchRSSFeeds() {
  const parser = new Parser({
    timeout: 10000,
    headers: { 'User-Agent': 'BerlinKonusuyor/1.0' },
  });

  const allItems = [];

  for (const feed of CONFIG.RSS_FEEDS) {
    try {
      console.log(`  📡 RSS çekiliyor: ${feed.name}...`);
      const result = await parser.parseURL(feed.url);
      const items = (result.items || []).slice(0, CONFIG.MAX_RSS_PER_FEED).map((item) => ({
        title: item.title || '',
        description: item.contentSnippet || item.content || '',
        url: item.link || '',
        // Publisher photos are not ours to republish; the site picks a stock image.
        image: '',
        date: item.isoDate || item.pubDate || new Date().toISOString(),
        source: feed.name,
        lang: feed.lang,
        category: feed.category,
        type: 'rss',
      }));
      allItems.push(...items);
      console.log(`    ✅ ${items.length} haber alındı`);
    } catch (err) {
      console.log(`    ⚠️  ${feed.name} atlandı: ${err.message}`);
    }
  }

  return allItems;
}

// ── Katman 2: NewsData.io API ───────────────
async function fetchNewsAPI() {
  if (!CONFIG.NEWSDATA_API_KEY) {
    console.log('  ⏭️  NewsData.io atlandı (API key yok)');
    return [];
  }

  const query = encodeURIComponent('Berlin');
  const url = `https://newsdata.io/api/1/latest?apikey=${CONFIG.NEWSDATA_API_KEY}&q=${query}&country=de&language=de,tr,en&size=10`;

  try {
    console.log('  🔍 NewsData.io API çağrılıyor...');
    const res = await fetch(url);
    const data = await res.json();

    if (data.status !== 'success' || !data.results) {
      console.log(`    ⚠️  API hata: ${data.message || 'Bilinmeyen hata'}`);
      return [];
    }

    const items = data.results.map((item) => ({
      title: item.title || '',
      description: item.description || '',
      url: item.link || '',
      image: '',
      date: item.pubDate || new Date().toISOString(),
      source: item.source_name || item.source_id || 'NewsData',
      lang: item.language || 'de',
      category: 'berlin',
      type: 'api',
    }));

    console.log(`    ✅ ${items.length} haber alındı`);
    return items;
  } catch (err) {
    console.log(`    ⚠️  NewsData.io atlandı: ${err.message}`);
    return [];
  }
}

// ── Katman 2.5: Claude — Türkçe başlık, özet ve kategori ──
// The feeds are mostly German. Every new item gets a Turkish headline and
// summary, a category the site's filters understand and a relevance flag for
// a Turkish-speaking audience in Berlin. Items translated in an earlier run
// keep their text (matched by URL), so each run only pays for new items.
const EditorialSchema = z.object({
  items: z.array(
    z.object({
      id: z.number().int(),
      title_tr: z.string(),
      summary_tr: z.string(),
      category: z.enum(['politics', 'economy', 'culture', 'lifestyle', 'gundem']),
      importance: z.number().int().min(0).max(10),
      relevant: z.boolean(),
    }),
  ),
  brief: z.string(),
});

// Words the site never uses: they tie violence and politics to Islam itself
// and so, indirectly, to every Muslim. Same list as instagram-stories/src/wording.ts.
const WORDING_RULE = `"İslamcı", "İslamist", "İslami terör", "radikal İslam", "siyasal İslam", "cihatçı", "İslam Devleti" ve benzeri, şiddeti ya da siyaseti İslam'la ilişkilendiren ifadeleri hiçbir metinde kullanma; kaynak böyle yazsa da (Almanca "Islamist", "Dschihadist", "Islamischer Staat"). Bunun yerine örgütün adını ver (IŞİD için "DEAŞ") ya da "saldırgan", "şüpheli", "aşırılıkçı", "terör örgütü" gibi dine atıf yapmayan ifadeler kullan.`;
const LOADED_TERMS = [
  /islamci/, /islamist/, /islami\s*(teror|terror|asiri|militan|radikal|cihat)/, /radikal\s*islam/, /siyasal\s*islam/,
  /politik\s*islam/, /militan\s*islam/, /cihatci|cihadci|cihadist|cihatist/, /islamofasi/, /islam(i)?\s*devlet/,
];
function hasLoadedTerm(text) {
  const folded = String(text ?? '').toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
  return LOADED_TERMS.some((p) => p.test(folded));
}
/** Drops every item whose Turkish text still carries one of those words. */
function withoutLoadedTerms(articles) {
  return articles.filter((a) => {
    const text = [a.title_tr, a.summary_tr, a.lang === 'tr' ? `${a.title} ${a.description}` : ''].join(' ');
    if (!hasLoadedTerm(text)) return true;
    console.log(`    🚫 Yasaklı ifade, haber çıkarıldı: ${a.title_tr || a.title}`);
    return false;
  });
}

const EDITOR_SYSTEM = `Sen Berlin Konuşuyor'un haber editörüsün. Okur kitlesi Berlin ve Almanya'da yaşayan Türkçe konuşan insanlar.
Her haber için:
- title_tr: Türkçe, kısa ve net bir başlık (en fazla 90 karakter). Tık tuzağı, ünlem ve abartı yok. Yalnız kaynakta yazanı söyle.
- summary_tr: 2 cümlelik Türkçe özet. Kaynakta olmayan bilgi ekleme.
- category: politics (siyaset, hükümet, seçim), economy (ekonomi, fiyatlar, iş), culture (kültür, sanat, etkinlik), lifestyle (şehir yaşamı, ulaşım, hava, sağlık), gundem (diğer).
- importance: 0-10; Berlin'deki gündelik hayatı doğrudan etkileyen haberler (grev, yeni yasa, büyük kaza) 8-10.
- relevant: Berlin/Almanya'daki okur için anlamlıysa true. Yalnızca Türkiye'nin iç gündemini ilgilendiren yerel olaylar (ör. bir ilçedeki kaza) false.
brief: Okur için bugünün en önemli gelişmelerini anlatan 1-2 cümlelik Türkçe özet.
Özel isimleri (kurum, semt, kişi) olduğu gibi bırak.
${WORDING_RULE}`;

async function editWithClaude(articles, oldArticles, oldInsights) {
  const cached = new Map(oldArticles.filter((a) => a.title_tr).map((a) => [a.url, a]));
  for (const a of articles) {
    const old = cached.get(a.url);
    if (old) Object.assign(a, pick(old, ['title_tr', 'summary_tr', 'category', 'importance', 'relevant']));
  }

  const fresh = articles.filter((a) => !a.title_tr);
  if (!process.env.ANTHROPIC_API_KEY) {
    console.log('  ⏭️  Claude atlandı (ANTHROPIC_API_KEY yok)');
    return { articles, brief: oldInsights?.newsBrief };
  }
  if (fresh.length === 0) {
    console.log('  ✅ Yeni haber yok, önceki çeviriler kullanıldı');
    return { articles: keepRelevant(articles), brief: oldInsights?.newsBrief };
  }

  try {
    console.log(`  🤖 Claude: ${fresh.length} yeni haber çevriliyor...`);
    const client = new Anthropic();
    const input = fresh.map((a, id) => JSON.stringify({ id, source: a.source, title: a.title, text: (a.description || '').slice(0, 600) }));
    const response = await client.beta.messages.parse({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      system: EDITOR_SYSTEM,
      messages: [{ role: 'user', content: `Haberler (her satır bir JSON nesnesi):\n${input.join('\n')}` }],
      output_config: { effort: 'low', format: betaZodOutputFormat(EditorialSchema) },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    if (response.stop_reason === 'refusal' || !response.parsed_output) {
      console.log(`    ⚠️  Claude sonuç vermedi (${response.stop_reason})`);
      return { articles, brief: oldInsights?.newsBrief };
    }
    for (const item of response.parsed_output.items) {
      const a = fresh[item.id];
      if (a) Object.assign(a, pick(item, ['title_tr', 'summary_tr', 'category', 'importance', 'relevant']));
    }
    console.log(`    ✅ ${response.parsed_output.items.length} haber çevrildi`);
    return { articles: keepRelevant(articles), brief: response.parsed_output.brief };
  } catch (err) {
    console.log(`    ⚠️  Claude hatası: ${err.message}`);
    return { articles, brief: oldInsights?.newsBrief };
  }
}

function pick(obj, keys) {
  return Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));
}

/** Drops items marked irrelevant, as long as enough news is left to fill the page. */
function keepRelevant(articles) {
  const relevant = articles.filter((a) => a.relevant !== false);
  return relevant.length >= 6 ? relevant : articles;
}

// ── Katman 3: Gemini AI Özetleme ────────────
async function summarizeWithAI(articles) {
  if (!CONFIG.GEMINI_API_KEY) {
    console.log('  ⏭️  AI özetleme atlandı (API key yok)');
    return articles;
  }

  try {
    console.log('  🤖 Gemini AI ile özetleniyor...');
    const genAI = new GoogleGenerativeAI(CONFIG.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    const toSummarize = articles.filter((a) => a.lang !== 'tr' && !a.summary_tr && a.description.length > 100);
    let summarized = 0;

    for (const article of toSummarize.slice(0, 8)) {
      try {
        const prompt = `Aşağıdaki haberi analiz et.
          1. Türkçe 2-3 cümlelik çok kaliteli bir özet yaz. ${WORDING_RULE}
          2. Haberin önem derecesini (0-10 arası) belirle. (Berlin'deki S-Bahn grevleri, büyük kazalar, yeni yasalar 8-10 arası olmalı).
          3. Yanıtı mutlaka şu JSON formatında ver: {"summary": "...", "importance": 8}
          Sadece JSON döndür.
          
          Haber Başlığı: ${article.title}
          Habere İçeriği: ${article.description.substring(0, 500)}`;

        const result = await model.generateContent(prompt);
        let rawText = result.response.text().trim();
        
        // Bazı durumlarda Gemini markdown ```json şeklinde dönebilir
        if (rawText.startsWith('```json')) {
          rawText = rawText.replace(/```json|```/g, '').trim();
        }

        const data = JSON.parse(rawText);

        if (data.summary && data.importance >= 0) {
          article.summary_tr = data.summary;
          article.importance = data.importance;
          summarized++;
        }

        // Rate limit: 15 istek/dk → ~5sn arası bekle
        await sleep(5000);
      } catch (err) {
        console.log(`    ⚠️  Özetleme hatası: ${err.message}`);
      }
    }

    console.log(`    ✅ ${summarized} haber özetlendi`);
  } catch (err) {
    console.log(`    ⚠️  AI modülü atlandı: ${err.message}`);
  }

  return articles;
}

// ── Katman 4: AI Insights (Widgets) ──────────
async function generateAIInsights(articles) {
  if (!CONFIG.GEMINI_API_KEY) {
    console.log('  ⏭️  AI Insight atlandı (API key yok)');
    return { weatherAdvice: "Berlin'de güzel bir gün dileriz!", newsBrief: "Berlin gündemi her zaman hareketli." };
  }

  try {
    console.log('  🤖 Gemini AI — Berlin Insight üretiliyor...');
    const genAI = new GoogleGenerativeAI(CONFIG.GEMINI_API_KEY);
    const model = genAI.getGenerativeModel({ model: 'gemini-2.0-flash' });

    // 1. Haber Özeti (Flash ile hızlı)
    const titles = articles.slice(0, 5).map(a => a.title).join('\n');
    const briefPrompt = `Aşağıdaki haber başlıklarını analiz et ve Berlin halkı için 1-2 cümlelik çok çarpıcı, modern dilli bir "Bugün Bilmeniz Gerekenler" özeti yaz. ${WORDING_RULE} Sadece özeti yaz:\n\n${titles}`;
    
    const briefResult = await model.generateContent(briefPrompt);
    const newsBrief = briefResult.response.text().trim();

    // 2. AI Vibe/Hava Tavsiyesi (Demo için sabit hava verisi, ilerde API eklenebilir)
    const vibePrompt = `Bugün Berlin'de havanın değişken olduğunu varsayarak, Berlin'deki Türk toplumuna (özellikle gençler ve gurbetçilere) hitaben 1 cümlelik çok samimi, şık ve premium bir "vibe" tavsiyesi ver. Örn: 'Hava biraz kapalı ama Kreuzberg'de içeceğin bir Flat White günü aydınlatmaya yeter!'`;
    
    const vibeResult = await model.generateContent(vibePrompt);
    const weatherAdvice = vibeResult.response.text().trim();

    return { weatherAdvice, newsBrief };
  } catch (err) {
    console.log(`    ⚠️  AI Insight hatası: ${err.message}`);
    return { weatherAdvice: "Berlin'in tadını çıkarın!", newsBrief: "Haberleri takipte kalın." };
  }
}

// ── Katman 5: Push Bildirim Gönderme ─────────
async function sendPushNotifications(articles) {
  if (!fcmApp) return;
  // An AI-ranked headline pushed to every subscriber without a human look is
  // a misinformation risk. Automatic pushes are opt-in; the admin panel can
  // still send pushes by hand.
  if (process.env.AUTO_PUSH !== 'true') {
    console.log('  🔕 Otomatik bildirim kapalı (AUTO_PUSH=true ile açılır).');
    return;
  }

  // Sadece yüksek öncelikli ve henüz bildirim gönderilmemiş haberleri seç
  const importantArticles = articles.filter(a => 
    a.importance >= CONFIG.IMPORTANCE_THRESHOLD && 
    !a.notified
  ).slice(0, CONFIG.PUSH_LIMIT_PER_RUN);

  if (importantArticles.length === 0) {
    console.log('  🔕 Gönderilecek önemli yeni haber bulunamadı.');
    return;
  }

  // Firestore'dan aboneleri çek
  const db = admin.firestore();
  console.log('  👥 Bildirim aboneleri taranıyor...');
  const snapshot = await db.collection('fcm_tokens').get();
  const tokens = snapshot.docs.map(doc => doc.data().token);

  if (tokens.length === 0) {
    console.log('  ⚠️ Abone bulunamadı, bildirim gönderilemiyor.');
    return;
  }

  for (const article of importantArticles) {
    console.log(`  🚀 Bildirim gönderiliyor: ${article.title}`);
    
    const message = {
      notification: {
        title: '🚨 Berlin Konuşuyor | Önemli Gelişme',
        body: article.summary_tr || article.title,
        image: article.image || 'https://berlinkonusuyor.com/icon-512.png'
      },
      data: {
        url: article.url || 'https://berlinkonusuyor.com'
      },
      tokens: tokens
    };

    try {
      const response = await admin.messaging().sendEachForMulticast(message);
      console.log(`    ✅ ${response.successCount} cihaza başarıyla gönderildi.`);
      article.notified = true; // Haberi ödüllendir/işaretle ki tekrar atmasın
    } catch (err) {
      console.error('    ❌ Bildirim hatası:', err.message);
    }
  }
}

// ── Helpers ─────────────────────────────────
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function deduplicateByTitle(articles) {
  const seen = new Set();
  return articles.filter((a) => {
    const key = a.title.toLowerCase().trim().substring(0, 60);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// ── Katman 6: Sitemap & RSS Üretimi ──────────
function generateSitemap() {
  console.log('\n🗺️  Sitemap üretiliyor...');
  const baseUrl = 'https://berlinkonusuyor.com';
  const today = new Date().toISOString().split('T')[0];

  let xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${baseUrl}/</loc>
    <lastmod>${today}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
    <xhtml:link rel="alternate" hreflang="tr" href="${baseUrl}/?lang=tr"/>
    <xhtml:link rel="alternate" hreflang="de" href="${baseUrl}/?lang=de"/>
    <xhtml:link rel="alternate" hreflang="en" href="${baseUrl}/?lang=en"/>
  </url>`;

  // News items live at #!news/<id>; crawlers drop the fragment, so listing them
  // would only repeat the home page. They stay discoverable via rss.xml.
  xml += '\n</urlset>';
  writeFileSync(SITEMAP_PATH, xml, 'utf-8');
  console.log(`    ✅ Sitemap güncellendi: ${SITEMAP_PATH}`);
}

function generateRSS(articles) {
  console.log('📡 RSS Feed üretiliyor...');
  const baseUrl = 'https://berlinkonusuyor.com';

  let xml = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2004/atom">
<channel>
  <title>Berlin Konuşuyor — Berlin'in Nabzı</title>
  <link>${baseUrl}</link>
  <description>Berlin'in en güncel haberleri, sokak röportajları ve şehir rehberi.</description>
  <language>tr</language>
  <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
  <atom:link href="${baseUrl}/rss.xml" rel="self" type="application/rss+xml" />`;

  articles.forEach((article, index) => {
    const id = article.id || `news-${index}`;
    const title = article.summary_tr || article.title;
    xml += `
  <item>
    <title><![CDATA[${title}]]></title>
    <link>${baseUrl}/#!news/${id}</link>
    <guid isPermaLink="false">${id}</guid>
    <pubDate>${new Date(article.date).toUTCString()}</pubDate>
    <description><![CDATA[${article.description || title}]]></description>
    <source url="${article.url}">${article.source}</source>
  </item>`;
  });

  xml += '\n</channel>\n</rss>';
  writeFileSync(RSS_PATH, xml, 'utf-8');
  console.log(`    ✅ RSS güncellendi: ${RSS_PATH}`);
}

// ── Main ────────────────────────────────────
// Fetched here rather than in the browser, so wttr.in never sees visitors' IPs.
async function fetchWeather() {
  try {
    const res = await fetch('https://wttr.in/Berlin?format=j1&lang=tr', { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const current = (await res.json()).current_condition?.[0];
    if (!current) throw new Error('no current_condition');
    const weather = {
      tempC: Number(current.temp_C),
      description: current.lang_tr?.[0]?.value || current.weatherDesc?.[0]?.value || '',
      updatedAt: new Date().toISOString(),
    };
    writeFileSync(WEATHER_PATH, JSON.stringify(weather, null, 2), 'utf-8');
    console.log(`  🌤️  Hava durumu: ${weather.tempC}°C ${weather.description}`);
  } catch (err) {
    console.warn('  ⚠️ Hava durumu alınamadı:', err.message);
  }
}

/**
 * The live site reads Firestore `news`. Another job writes German-only items
 * there (other source URLs, so they can't be matched). Write our Turkish-edited
 * articles as their own docs; the site prefers docs that carry `title_tr`.
 */
/**
 * Datenschutz §5 promises chat messages are deleted after 12 months at the latest.
 * Runs with every news job; failures only log, they never stop the news update.
 */
async function purgeOldChat() {
  if (!fcmApp) return;
  const db = admin.firestore();
  const cutoff = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  let removed = 0;
  for (const room of ['genel', 'kreuzberg', 'mitte', 'neukolln']) {
    try {
      const old = await db.collection(`chat_${room}`).where('timestamp', '<', cutoff).limit(400).get();
      if (old.empty) continue;
      const batch = db.batch();
      old.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      removed += old.size;
    } catch (err) {
      console.log(`  ⚠️  Chat temizliği (${room}) atlandı: ${err.message}`);
    }
  }
  if (removed) console.log(`  🧹 12 aydan eski ${removed} sohbet mesajı silindi`);
}

async function syncTurkishToFirestore(articles) {
  if (!fcmApp) return;
  const db = admin.firestore();
  const { createHash } = await import('node:crypto');
  let written = 0;
  for (const a of articles) {
    if (!a.url || !a.title_tr) continue;
    try {
      const id = `bk-${createHash('sha1').update(a.url).digest('hex').slice(0, 20)}`;
      await db.collection('news').doc(id).set({
        title: a.title || a.title_tr,
        title_tr: a.title_tr,
        summary_tr: a.summary_tr || a.title_tr,
        content: a.description || '',
        category: a.category || 'gundem',
        url: a.url,
        source: a.source || '',
        date: a.date || new Date().toISOString(),
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      written++;
    } catch (err) {
      console.warn(`  ⚠️ Firestore yazma (${a.url}): ${err.message}`);
    }
  }
  console.log(`  ✅ ${written} Türkçe haber Firestore'a yazıldı`);
}

async function main() {
  await fetchWeather();
  console.log('╔═══════════════════════════════════════╗');
  console.log('║  Berlin Konuşuyor — Haber Çekici      ║');
  console.log('╚═══════════════════════════════════════╝\n');

  // Katman 1: RSS
  console.log('📡 Katman 1: RSS Feed...');
  const rssArticles = await fetchRSSFeeds();

  // Katman 2: API
  console.log('\n🔍 Katman 2: NewsData.io API...');
  const apiArticles = await fetchNewsAPI();

  // Birleştir ve tekrarları kaldır
  let allArticles = deduplicateByTitle([...rssArticles, ...apiArticles]);

  // Feeds sometimes carry future timestamps (scheduled posts, wrong time zone);
  // cap them at "now" so they don't stick to the top of the list.
  const nowIso = new Date().toISOString();
  for (const a of allArticles) {
    const t = new Date(a.date).getTime();
    if (isNaN(t) || t > Date.now()) a.date = nowIso;
  }

  // Tarihe göre sırala (en yeni ilk)
  allArticles.sort((a, b) => new Date(b.date) - new Date(a.date));

  // Limitle
  allArticles = allArticles.slice(0, CONFIG.MAX_NEWS);

  // Eski verileri yükle (Zaten bildirim gönderilenleri korumak için)
  let oldData = { articles: [] };
  if (existsSync(DATA_PATH)) {
    try {
      oldData = JSON.parse(readFileSync(DATA_PATH, 'utf-8'));
      console.log(`  📂 Eski veriler yüklendi (${oldData.articles.length} haber)`);
    } catch (e) {
      console.warn('  ⚠️ Eski veri okuma hatası, yeni liste temiz oluşturuluyor.');
    }
  }

  // Türkçe başlık/özet/kategori (Claude), sonra varsa Gemini
  console.log('\n🤖 Katman 2.5: Claude editör...');
  const edited = await editWithClaude(allArticles, oldData.articles || [], oldData.insights);
  allArticles = edited.articles;

  // Özetleme ve Önem Analizi (Katman 3)
  console.log('\n🤖 Katman 3: AI Özetleme & Analiz...');
  allArticles = withoutLoadedTerms(await summarizeWithAI(allArticles));

  // Eski bildirim durumlarını yeni listeye aktar
  allArticles.forEach(a => {
    const old = oldData.articles.find(oa => oa.title === a.title);
    if (old && old.notified) {
      a.notified = true;
    }
  });

  // Katman 5: Push Bildirimleri (Haberler analiz edildikten SONRA)
  console.log('\n🚀 Katman 5: Push Bildirim Kontrolü...');
  await sendPushNotifications(allArticles);

  console.log(`\n📊 Toplam benzersiz haber: ${allArticles.length}`);

  // Katman 4: AI Insights
  console.log('\n🤖 Katman 4: AI Insights...');
  const aiInsights = await generateAIInsights(allArticles);
  if (edited.brief && !CONFIG.GEMINI_API_KEY) aiInsights.newsBrief = edited.brief;
  if (hasLoadedTerm(aiInsights.newsBrief)) aiInsights.newsBrief = hasLoadedTerm(edited.brief) || !edited.brief ? 'Berlin gündemi her zaman hareketli.' : edited.brief;

  // JSON'a kaydet
  const output = {
    lastUpdated: new Date().toISOString(),
    count: allArticles.length,
    articles: allArticles,
    insights: aiInsights
  };

  writeFileSync(DATA_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`\n💾 Kaydedildi: ${DATA_PATH}`);

  // The live site reads Firestore `news`; give those docs our Turkish text.
  console.log('\n🔁 Katman 5.5: Firestore Türkçe başlık eşitleme...');
  await syncTurkishToFirestore(allArticles);
  await purgeOldChat();

  // Katman 6: SEO Dosyaları
  generateSitemap();
  generateRSS(allArticles);

  console.log('✅ Tamamlandı!\n');
  process.exit(0);
}

main().catch((err) => {
  console.error('❌ Hata:', err.message);
  process.exit(1);
});
