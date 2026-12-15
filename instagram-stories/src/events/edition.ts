import { readFileSync } from 'node:fs';
import { config } from '../config.ts';
import { commandsBetween, linksSince } from '../commands.ts';
import { loadPool, pickImages, POOL_DIR, RECENT_LIMIT, type Pickable, type PoolImage } from '../images.ts';
import { GraphError, publishCarousel, publishStory } from '../instagram.ts';
import { carouselSlides, eventsSlides, weekListHtml } from '../render/etkinlik.ts';
import { renderSlides, type RenderedSlide } from '../render/render.ts';
import * as storage from '../storage.ts';
import * as telegram from '../telegram.ts';
import { addDays, localParts, sleep, turkishDate } from '../time.ts';
import { buildCaption, captionProblems, writeCaptionDraft, type CaptionDraft } from './caption.ts';
import { selectEvents } from './editor.ts';
import { eventKey, filterEvents, loadBlacklist } from './filter.ts';
import { eventsKey, eventsPublishAt, eventsTimeLabel, type EventsEdition } from './schedule.ts';
import { syncSiteEvents } from './site.ts';
import { loadManual } from './sources/manual.ts';
import { fetchOpenData } from './sources/opendata.ts';
import { searchEvents } from './sources/websearch.ts';
import type { EventCategory, EventPick, RawEvent } from './types.ts';

/*
 * The weekly events series, in the same two steps as the news editions
 * (../edition.ts): prepare – sources → filter → Claude → slides → Storage →
 * Telegram preview; publish – read the veto, post the slides, then fill the
 * site's events section. Thursday is the full series plus a feed carousel
 * of the same events (4:5, with a caption), Monday one slide with
 * what is left of Thursday's selection (no new selection).
 */

export interface EventsManifest {
  isoDate: string;
  kind: EventsEdition['kind'];
  preparedAt: string;
  /** First and last day of the window. */
  from: string;
  until: string;
  picks: EventPick[];
  /** Cover, one slide per event, closing slide (Monday: the one list slide). */
  imageUrls: string[];
  /** Thursday only: feed carousel, cover and one 4:5 slide per event. */
  carouselUrls?: string[];
  /** Claude's caption intro and hashtags; the caption itself is built from them and the picks. */
  captionDraft?: CaptionDraft;
  /** Background photo per pick, uploaded for the site's cards. */
  siteImages?: (string | null)[];
  failedSources: string[];
  /** Problems worth a line in the preview: broken elle.json rows, unverified web finds, variety. */
  warnings: string[];
  recentImages?: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Photos whose file name fits the category (assets/arkaplan/ names say what they show). */
const PHOTO: Record<EventCategory, RegExp> = {
  MÜZİK: /concert|konzert|music|musician|philharmon|vinyl|opera|konser/i,
  SAHNE: /theat|volksbühne|opera|stage|sahne/i,
  FİLM: /cinema|sinema|kino/i,
  TOPLULUK: /tea-house|cay|aile|kiez|people-chatting|festival/i,
  ÇOCUK: /aile|park|festival/i,
  'PAZAR/FESTİVAL': /pazar|market|markt|festival|bazaar/i,
};

/**
 * Background photos from our own pool, by category; photos naming a venue
 * (@tags) only for that venue. Never the same photo twice in one series.
 */
export function withImages(picks: EventPick[], recent: string[], seed: string, pool: PoolImage[] = loadPool()): EventPick[] {
  const taken: string[] = [];
  return picks.map((p, i) => {
    const story: Pickable = { category: 'BERLİN', topic: 'kultur-yasam', kicker: p.category, headline: `${p.title} ${p.event.title} ${p.event.venue}`, summary: p.why };
    const fitting = pool.filter((img) => PHOTO[p.category].test(img.path) && !taken.includes(img.path)).map((img) => ({ ...img, topic: 'kultur-yasam' as const }));
    const rest = pool.filter((img) => img.topic === 'kultur-yasam' && !taken.includes(img.path));
    const [image] = pickImages([story], fitting.length > 0 ? fitting : rest, recent, `${seed}:${i}`);
    const [fallback] = image ? [image] : pickImages([story], rest, recent, `${seed}:${i}`);
    if (fallback) taken.push(fallback);
    return fallback ? { ...p, image: fallback } : p;
  });
}

/** Keys of events published in the last weeks' series. */
async function publishedKeys(isoDate: string): Promise<{ keys: string[]; recentImages: string[] }> {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return { keys: [], recentImages: [] };
  const weeks = Math.ceil(config.events.repeatDays / 7);
  const found = await Promise.all(
    Array.from({ length: weeks }, (_, i) => storage.loadJson<EventsManifest>(eventsKey({ isoDate: addDays(isoDate, -7 * (i + 1)), kind: 'seri' }), 'manifest').catch(() => null)),
  );
  const manifests = found.filter((m): m is EventsManifest => m !== null);
  return { keys: manifests.flatMap((m) => m.picks.map((p) => eventKey(p.event))), recentImages: manifests[0]?.recentImages ?? [] };
}

export interface Gathered {
  events: RawEvent[];
  failed: string[];
  warnings: string[];
  links: number;
}

/** All three sources; any one failing only costs its events. */
export async function gatherEvents(now: Date, from: string, until: string, opts: { web: boolean }): Promise<Gathered> {
  const manual = loadManual();
  const open = await fetchOpenData();
  const failed = [...open.failed];
  const warnings = [...manual.problems];
  const events = [...manual.events, ...open.events];
  let links: { url: string; note?: string }[] = [];
  if (opts.web) {
    if (process.env.FIREBASE_SERVICE_ACCOUNT && process.env.TELEGRAM_BOT_TOKEN) {
      links = await linksSince(new Date(now.getTime() - 8 * 86_400_000)).catch((err: Error) => {
        warnings.push(`/ekle bağlantıları okunamadı: ${err.message}`);
        return [];
      });
    }
    try {
      const web = await searchEvents({ isoDate: from, until, links });
      events.push(...web.events);
      console.log(`Web: ${web.events.length} events from ${web.searches} searches, ${web.dropped.length} dropped`);
      warnings.push(...web.dropped.slice(0, 6).map((d) => `Web önerisi atıldı: ${d}`));
    } catch (err) {
      console.warn(`Web search: ${(err as Error).message}`);
      failed.push('Web taraması');
    }
  }
  console.log(`${events.length} raw events (elle ${manual.events.length}, açık veri ${open.events.length})`);
  return { events, failed, warnings, links: links.length };
}

export interface EventsProduction {
  picks: EventPick[];
  rendered: RenderedSlide[];
  carousel?: RenderedSlide[];
  captionDraft?: CaptionDraft;
  from: string;
  until: string;
  failedSources: string[];
  warnings: string[];
  recentImages: string[];
}

/** Sources in, rendered series out. No side effects besides API calls. */
export async function produceSeries(edition: EventsEdition, now: Date): Promise<EventsProduction> {
  const from = edition.isoDate;
  const until = addDays(from, config.events.windowDays);
  const previous = await publishedKeys(edition.isoDate);
  const gathered = await gatherEvents(now, from, until, { web: true });
  const { events, dropped } = filterEvents(gathered.events, { from, until, published: previous.keys, blacklist: loadBlacklist() });
  dropped.forEach((d) => console.log(`Dropped: ${d}`));
  console.log(`${events.length} events after the filter`);
  if (events.length < 3) throw new Error(`Only ${events.length} usable events – sources may be down (${gathered.failed.join(', ') || 'none failed'})`);

  const selection = await selectEvents(events, { isoDate: from, until });
  if (selection.picks.length < 3) throw new Error(`Only ${selection.picks.length} events selected – not enough for a series`);
  const picks = withImages(selection.picks, previous.recentImages, eventsKey(edition));
  const used = picks.map((p) => p.image).filter((x): x is string => !!x);
  const recentImages = [...previous.recentImages.filter((x) => !used.includes(x)), ...used].slice(-RECENT_LIMIT);
  const rendered = await renderSlides(eventsSlides(picks, from));
  const carousel = await renderSlides(carouselSlides(picks, from));
  const caption = await writeCaptionDraft(picks, { from });
  const nightlife = dropped.filter((d) => d.includes('gece hayatı')).length;
  return {
    picks,
    rendered,
    carousel,
    captionDraft: caption.draft,
    from,
    until,
    failedSources: gathered.failed,
    warnings: [
      ...gathered.warnings,
      ...selection.warnings,
      ...(caption.warning ? [caption.warning] : []),
      ...(nightlife > 0 ? [`${nightlife} gece hayatı etkinliği kara listeden elendi`] : []),
      ...(gathered.links > 0 ? [`/ekle ile gelen ${gathered.links} bağlantı değerlendirildi`] : []),
    ],
    recentImages,
  };
}

/** Monday: Thursday's picks that are not over yet, as one list slide. */
export async function produceMonday(edition: EventsEdition): Promise<EventsProduction> {
  const series = await storage.loadJson<EventsManifest>(eventsKey({ isoDate: addDays(edition.isoDate, -4), kind: 'seri' }), 'manifest');
  if (!series) throw new Error('Perşembe etkinlik serisi bulunamadı – pazartesi listesi yok');
  const done = await storage.loadJson<{ status: string }>(eventsKey({ isoDate: addDays(edition.isoDate, -4), kind: 'seri' }), 'state-done');
  if (done?.status === 'cancelled') throw new Error('Perşembe serisi iptal edilmişti – pazartesi listesi yok');
  const picks = series.picks.filter((p) => (p.event.endDate ?? p.event.date) >= edition.isoDate);
  if (picks.length === 0) throw new Error('Perşembe seçkisinden bu haftaya etkinlik kalmadı');
  const rendered = await renderSlides([{ name: '00-bu-hafta', html: weekListHtml(picks, edition.isoDate) }]);
  return { picks, rendered, from: edition.isoDate, until: series.until, failedSources: [], warnings: [], recentImages: series.recentImages ?? [] };
}

const DAY = (iso: string) => new Intl.DateTimeFormat('tr-TR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

export function eventsPreviewText(opts: { edition: EventsEdition; picks: EventPick[]; from: string; failed: string[]; warnings: string[] }): string {
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const { date, weekday } = turkishDate(opts.edition.isoDate);
  const list = opts.picks
    .map((p, i) => {
      const e = p.event;
      const when = `${DAY(e.date < opts.from ? opts.from : e.date)}${e.time ? ` ${e.time}` : ''}${e.endDate ? ` (→ ${DAY(e.endDate)})` : ''}`;
      const facts = [when, e.venue, p.priceLabel, p.badges.join(', ')].filter(Boolean).join(' · ');
      return `<b>${i + 1}.</b> [${esc(p.category)}] ${esc(p.title)}${e.source === 'web' ? ' 🔎' : ''}\n    ${esc(facts)} · ${esc(e.source)} <a href="${esc(e.url)}">link</a>`;
    })
    .join('\n');
  const monday = opts.edition.kind === 'pazartesi';
  const notes = [...opts.failed.map((f) => `⚠️ Okunamayan kaynak: ${esc(f)}`), ...opts.warnings.map((w) => `⚠️ ${esc(w)}`)];
  return [
    `<b>Berlin Konuşuyor · ${monday ? 'Bu hafta (pazartesi listesi)' : "Bu hafta Berlin'de"} · ${esc(date)} ${esc(weekday)}</b>`,
    monday
      ? `Bu story <b>${eventsTimeLabel(opts.edition)}</b>'da otomatik yayınlanacak.`
      : `Story'ler ve profil karuseli <b>${eventsTimeLabel(opts.edition)}</b>'da otomatik yayınlanacak.`,
    '',
    list,
    ...(notes.length > 0 ? ['', ...notes] : []),
    '',
    '🔎 = web taramasından; tarih ve saati linkten kontrol et.',
    `Durdurmak için: /etkinlik iptal${monday ? '' : " (story'ler ve karusel)"}`,
    ...(monday ? [] : ["Bir etkinliği çıkarmak için: /etkinlik cikar 2 (story'den ve karuselden)"]),
    'Kararı geri almak için: /etkinlik devam',
    'Gelecek hafta için etkinlik önermek: /ekle &lt;link&gt; [not]',
  ].join('\n');
}

export function carouselPreviewText(caption: string): string {
  const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  return `<b>Profil karuseli · açıklama</b> (yukarıdaki 4:5 kareler)\n\n${esc(caption)}`;
}

async function uploadAll(key: string, rendered: RenderedSlide[]): Promise<string[]> {
  return Promise.all(rendered.map((s) => storage.uploadImage(key, s.name, s.jpeg)));
}

/** The pool photos behind the picks, as public URLs for the site's cards. */
async function uploadSiteImages(key: string, picks: EventPick[]): Promise<(string | null)[]> {
  return Promise.all(
    picks.map((p, i) =>
      p.image ? storage.uploadImage(key, `site-${pad(i + 1)}`, readFileSync(POOL_DIR + p.image)).catch(() => null) : Promise.resolve(null),
    ),
  );
}

export async function prepareEvents(edition: EventsEdition, now: Date): Promise<EventsManifest> {
  const key = eventsKey(edition);
  const out = edition.kind === 'seri' ? await produceSeries(edition, now) : await produceMonday(edition);
  const imageUrls = await uploadAll(key, out.rendered);
  const carouselUrls = out.carousel ? await uploadAll(key, out.carousel) : undefined;
  const siteImages = edition.kind === 'seri' ? await uploadSiteImages(key, out.picks) : undefined;
  const warnings = [...out.warnings, ...[...out.rendered, ...(out.carousel ?? [])].filter((r) => r.overflow.length > 0).map((r) => `${r.name}: metin kutuya sığmadı`)];
  const caption = out.captionDraft ? buildCaption(out.captionDraft, out.picks, out.from) : undefined;
  if (caption) warnings.push(...captionProblems(caption).map((p) => `Karusel: ${p}`));
  const manifest: EventsManifest = {
    isoDate: edition.isoDate,
    kind: edition.kind,
    preparedAt: new Date().toISOString(),
    from: out.from,
    until: out.until,
    picks: out.picks,
    imageUrls,
    ...(carouselUrls ? { carouselUrls } : {}),
    ...(out.captionDraft ? { captionDraft: out.captionDraft } : {}),
    ...(siteImages ? { siteImages } : {}),
    failedSources: out.failedSources,
    warnings,
    recentImages: out.recentImages,
  };
  await storage.saveJson(key, 'manifest', manifest);
  await telegram.sendAlbum(imageUrls);
  if (carouselUrls && caption) {
    await telegram.sendAlbum(carouselUrls);
    await telegram.sendMessage(carouselPreviewText(caption));
  }
  await telegram.sendMessage(eventsPreviewText({ edition, picks: out.picks, from: out.from, failed: out.failedSources, warnings }));
  console.log(`Prepared ${out.picks.length} events for ${key}`);
  return manifest;
}

export async function publishEvents(edition: EventsEdition, opts: { immediate: boolean }): Promise<void> {
  const key = eventsKey(edition);
  const label = edition.kind === 'seri' ? "Bu hafta Berlin'de" : 'Bu hafta (pazartesi)';
  if (await storage.exists(key, 'state-done')) {
    console.log(`Events ${key} already finished – nothing to do`);
    return;
  }
  let manifest = await storage.loadJson<EventsManifest>(key, 'manifest');
  if (!manifest) {
    console.warn('No prepared events found – preparing now');
    manifest = await prepareEvents(edition, new Date());
  }

  let decision = await storage.loadJson<telegram.Decision>(key, 'state-decision');
  if (!decision) {
    const preparedAt = new Date(manifest.preparedAt);
    const deadline = opts.immediate ? new Date() : new Date(Math.max(eventsPublishAt(edition).getTime(), preparedAt.getTime() + config.minVetoMinutes * 60_000));
    const wait = deadline.getTime() - Date.now();
    if (wait > 0) {
      console.log(`Waiting ${Math.round(wait / 1000)} s for the veto window to close`);
      await sleep(wait);
    }
    const count = edition.kind === 'seri' ? manifest.picks.length : 1;
    decision = telegram.applyCommands(await commandsBetween(preparedAt, deadline), count, 'events');
    await storage.saveJson(key, 'state-decision', decision);
  }

  if (decision.cancelled) {
    await storage.saveJson(key, 'state-done', { status: 'cancelled', at: new Date().toISOString() });
    await telegram.sendMessage(`⏸️ ${label} iptal edildi. Instagram'da hiçbir şey yayınlanmadı.`);
    return;
  }

  let { imageUrls, picks } = manifest;
  let carouselUrls = manifest.carouselUrls ?? [];
  let siteImages = manifest.siteImages ?? [];
  if (decision.removed.length > 0 && edition.kind === 'seri') {
    // Removing an event changes the cover list and every "02 / 05" counter, in the stories and the carousel.
    const keep = (_: unknown, i: number) => !decision.removed.includes(i + 1);
    picks = manifest.picks.filter(keep);
    siteImages = siteImages.filter(keep);
    imageUrls = await uploadAll(key, await renderSlides(eventsSlides(picks, manifest.from)));
    if (carouselUrls.length > 0) carouselUrls = await uploadAll(key, await renderSlides(carouselSlides(picks, manifest.from)));
    console.log(`Re-rendered without events ${decision.removed.join(', ')}`);
  }

  // Stories and the carousel fail separately: one going wrong never holds back the other.
  const failures: string[] = [];
  const done: string[] = [];
  const authHint = (err: unknown) =>
    err instanceof GraphError && err.isAuth ? `Instagram token geçersiz veya süresi dolmuş (README → Token). Detay: ${err.message}` : (err as Error).message;

  let storiesOk = false;
  try {
    const fresh = await publishStorySlides(key, imageUrls);
    storiesOk = true;
    if (fresh) done.push(`${imageUrls.length} story${edition.kind === 'seri' ? ` (kapak + ${picks.length} etkinlik + kapanış)` : ''}`);
  } catch (err) {
    failures.push(`Story'ler: ${authHint(err)}`);
  }

  const caption = manifest.captionDraft && carouselUrls.length > 0 && picks.length > 0 ? buildCaption(manifest.captionDraft, picks, manifest.from) : null;
  if (edition.kind === 'seri' && caption && !(await storage.exists(key, 'state-carousel'))) {
    try {
      const problems = captionProblems(caption);
      if (problems.length > 0) throw new Error(`Açıklama Instagram sınırlarını aşıyor: ${problems.join('; ')}`);
      const mediaId = await publishCarousel(carouselUrls, caption);
      // Saved right away: a later failure must never post the same carousel twice.
      await storage.saveJson(key, 'state-carousel', { mediaId, count: carouselUrls.length, at: new Date().toISOString() });
      console.log(`Published carousel: ${mediaId}`);
      done.push(`profilde ${carouselUrls.length} kareli karusel`);
    } catch (err) {
      failures.push(`Karusel: ${authHint(err)}`);
    }
  }

  let site = '';
  if (edition.kind === 'seri' && storiesOk) {
    try {
      const r = await syncSiteEvents(picks, siteImages.map((x) => x ?? undefined), manifest.from, localParts(new Date()).isoDate);
      site = `\n🌐 Sitede ${r.written} etkinlik güncellendi${r.deleted > 0 ? `, ${r.deleted} geçmiş etkinlik silindi` : ''}.`;
    } catch (err) {
      site = `\n⚠️ Site güncellenemedi: ${(err as Error).message}`;
    }
  }
  if (done.length > 0) {
    await telegram.sendMessage(
      `✅ ${label} yayında: ${done.join(' ve ')}.${site}${storiesOk ? "\n📌 İstersen story'leri <b>Öne çıkanlar → Etkinlik</b>'e ekle (API bunu yapamıyor)." : ''}`,
    );
  }
  if (failures.length > 0) {
    // The CLI turns this into a ❌ message; the retry run picks up only what is missing.
    throw new Error(`${label}: ${failures.join(' · ')}`);
  }
  await storage.saveJson(key, 'state-done', { status: 'published', count: imageUrls.length, carousel: caption !== null, at: new Date().toISOString() });
}

/** Posts the story slides in order; returns false when all of them were already out. */
async function publishStorySlides(key: string, imageUrls: string[]): Promise<boolean> {
  let fresh = false;
  for (const [i, url] of imageUrls.entries()) {
    const marker = `state-published-${pad(i)}`;
    if (await storage.exists(key, marker)) continue;
    try {
      const mediaId = await publishStory({ image: url });
      await storage.saveJson(key, marker, { mediaId, at: new Date().toISOString() });
      fresh = true;
      console.log(`Published slide ${i + 1}/${imageUrls.length}: ${mediaId}`);
    } catch (err) {
      if (err instanceof GraphError && err.isAuth) throw err;
      throw new Error(`Slide ${i + 1}/${imageUrls.length} could not be published: ${(err as Error).message}`);
    }
  }
  return fresh;
}
