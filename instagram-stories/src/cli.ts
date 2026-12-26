import { checkTask, fetchTask, sendTask, usesSubscription, waitUntil } from './abonelik.ts';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { audienceReport } from './audience.ts';
import { formatReport, permissionReport, storyInsights } from './insights.ts';
import { formatWeek, weekStats } from './weekly.ts';
import { GraphError } from './instagram.ts';
import { preparePoll } from './poll.ts';
import { runConnectionCheck } from './check.ts';
import { prepareEdition, previewAnimated, produce, publishEdition, publishNewsList, lookOf, storyCountOf } from './edition.ts';
import { requireEnv } from './env.ts';
import { loadPool, pickImages } from './images.ts';
import { renderSlides } from './render/render.ts';
import { editionSlides } from './render/templates.ts';
import { SAMPLE_STORIES, SAMPLE_WEATHER } from './sample.ts';
import { editionScript, scriptText } from './sabah.ts';
import { narrateEdition } from './sesli.ts';
import { chooseStoryImages } from './storyImages.ts';
import { fakeVoice, voices as ttsVoices, wordCount } from './tts/index.ts';
import { sendTakes } from './tts/takes.ts';
import * as storage from './storage.ts';
import { sendAudioFile, sendMessage, sendVideoFile } from './telegram.ts';
import { providerKey, speak, voiceLabel } from './tts.ts';
import { narrate } from './narration.ts';
import { config } from './config.ts';
import { duePrepare, duePublish, editionKey, isAnimated, isSlot, nearestEdition, type Edition } from './schedule.ts';
import { runScheduler } from './scheduler.ts';
import { localParts } from './time.ts';
import { prepareEvents, produceMonday, produceSeries, publishEvents } from './events/edition.ts';
import { chooseImages } from './events/images.ts';
import { sampleEventPicks } from './events/sample.ts';
import { dueEventsPrepare, dueEventsPublish, eventsKey, latestEventsEdition, type EventsEdition, type EventsKind } from './events/schedule.ts';
import { buildCaption, fallbackDraft } from './events/caption.ts';
import { carouselSlides, eventsSlides, weekListHtml } from './render/etkinlik.ts';
import { loadCarousels } from './karusel/takvim.ts';
import { isDue, prepareCarousel, publishApproved } from './karusel/yayin.ts';
import { dueReel, latestReel, reelCode } from './reels/plan.ts';
import { prepareReel, publishDueReel } from './reels/yayin.ts';
import { SAMPLE_NEWS } from './reels/haber.ts';
import { finishNews, makeReel } from './reels/uret.ts';
import { runWeatherAlerts } from './alerts.ts';
import { alertStoryHtml, weatherHtml } from './render/hava.ts';
import { fetchAlerts, fetchWeather, relevantAlerts, type Weather } from './weather.ts';
import type { Story } from './editor.ts';
import type { RenderedSlide } from './render/render.ts';
import type { Sponsor } from './sponsor.ts';

/*
 * Usage:
 *   tsx src/cli.ts prepare [--now] [--force] [--edition sabah|ogle|aksam] [--date YYYY-MM-DD]
 *   tsx src/cli.ts publish [--now] [--edition sabah|ogle|aksam] [--date YYYY-MM-DD]
 *   tsx src/cli.ts abonelik-liste [--now] [--edition sabah|aksam]  → the news list for the scheduled task (ABONELIK.md)
 *   tsx src/cli.ts abonelik-al | abonelik-kontrol | abonelik-gonder  → the task's own steps: fetch, check, send
 *   tsx src/cli.ts preview [--sample]        → ./out/*.jpg, nothing uploaded
 *   tsx src/cli.ts check                     → connection check, finds IG_USER_ID
 *   tsx src/cli.ts audience                  → when followers are online, where they live
 *   tsx src/cli.ts poll                      → the week's poll slide and sticker text, sent to Telegram
 *   tsx src/cli.ts insights                  → reach and exits of live stories, sent to Telegram
 *   tsx src/cli.ts weekly                    → the week on the feed: reach, new people, best posts, sent to Telegram
 *   tsx src/cli.ts events-prepare [--now] [--force] [--kind seri|pazartesi] [--date YYYY-MM-DD]
 *   tsx src/cli.ts events-publish [--now] [--kind seri|pazartesi] [--date YYYY-MM-DD]
 *   tsx src/cli.ts events-preview [--sample] [--kind seri|pazartesi]  → ./out/etkinlik-*.jpg
 *   tsx src/cli.ts carousel-prepare --code K05 [--scheduled] [--force]  → a feed post from karuseller/ to Telegram for approval
 *   tsx src/cli.ts carousel-publish --code K05 [--scheduled]            → posts it if /ok05 came back
 *   tsx src/cli.ts reels-prepare [--scheduled] [--force] [--date YYYY-MM-DD]  → the Reel of the day (Mon events, Fri news) to Telegram
 *   tsx src/cli.ts reels-publish [--scheduled] [--date YYYY-MM-DD]            → posts it unless /noR0104 came back
 *   tsx src/cli.ts reels-preview [--date YYYY-MM-DD] [--sample]               → ./out/reels-R0104.mp4, nothing sent
 *   tsx src/cli.ts sabah-preview [--sample] [--fake-voice] [--edition aksam]
 *                                            → the narrated video → ./out/<edition>-sesli.mp4, nothing sent;
 *                                              without voice keys (or with --fake-voice) a silent stand-in voice
 *   tsx src/cli.ts tts-compare [--local]     → the same sample script read by ElevenLabs and Gemini → Telegram (or ./out with --local)
 *   tsx src/cli.ts weather                   → today's weather slide (+ any warning story) → ./out, nothing sent
 *   tsx src/cli.ts weather-alert [--now]     → DWD level 3+ warning → Telegram veto → story
 *   tsx src/cli.ts scheduler [--after ISO] [--hours 5] [--progress FILE]
 *                                            → starts prepare/publish on time (Actions only)
 *
 * Scheduled runs pass no flags and decide from the Berlin clock which edition
 * is due, if any (the cron fires for both UTC offsets). --now skips that
 * check and the veto wait – for manual runs from the Actions tab; without
 * --edition it takes today's edition closest to now.
 */

const [command = 'help', ...args] = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

/** Sends a measurement report, or what to do about it when the token may not read insights. */
async function sendReport(build: () => Promise<string>): Promise<void> {
  let report: string;
  try {
    report = await build();
  } catch (err) {
    if (!(err instanceof GraphError) || !err.isPermission) throw err;
    console.warn(err.message);
    report = permissionReport();
  }
  console.log(report);
  await sendMessage(report);
}

const now = new Date();
const isoDate = option('--date') ?? localParts(now).isoDate;
const immediate = flag('--now');
const slotOption = option('--edition');
if (slotOption !== undefined && !isSlot(slotOption)) throw new Error(`Unknown edition "${slotOption}" (sabah, ogle or aksam)`);
/** The edition a manual run means. */
const manual = (): Edition => ({ isoDate, slot: slotOption ?? nearestEdition(now).slot });

const kindOption = option('--kind');
if (kindOption !== undefined && kindOption !== 'seri' && kindOption !== 'pazartesi') throw new Error(`Unknown events kind "${kindOption}" (seri or pazartesi)`);
/** The events slot a manual run means: --kind on --date, else today's or the latest one. */
const manualEvents = (): EventsEdition => (kindOption ? { isoDate, kind: kindOption as EventsKind } : latestEventsEdition(isoDate));

const ALL_SECRETS = [
  'ANTHROPIC_API_KEY',
  'FIREBASE_SERVICE_ACCOUNT',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'IG_USER_ID',
  'IG_ACCESS_TOKEN',
];

async function main(): Promise<void> {
  switch (command) {
    case 'prepare': {
      requireEnv(...ALL_SECRETS);
      const edition = immediate ? manual() : duePrepare(now);
      if (!edition) {
        console.log(`No edition due for prepare at Berlin ${localParts(now).hour}:${localParts(now).minute} – skipping (other DST slot)`);
        return;
      }
      if (!flag('--force') && (await storage.exists(editionKey(edition), 'manifest'))) {
        console.log(`Edition ${editionKey(edition)} is already prepared – skipping (use --force to redo)`);
        return;
      }
      await prepareEdition(edition, now, immediate ? undefined : waitUntil(edition));
      return;
    }

    case 'abonelik-liste': {
      requireEnv('FIREBASE_SERVICE_ACCOUNT');
      const edition = immediate ? manual() : duePrepare(now, config.abonelik.listLeadMinutes + 15);
      if (!edition || !usesSubscription(edition)) {
        console.log('No edition due for a news list now – skipping');
        return;
      }
      if (await storage.exists(editionKey(edition), 'manifest')) {
        console.log(`Edition ${editionKey(edition)} is already prepared – no list needed`);
        return;
      }
      await publishNewsList(edition, now);
      return;
    }

    case 'abonelik-al':
      await fetchTask();
      return;

    case 'abonelik-kontrol':
      if (!checkTask()) process.exitCode = 1;
      return;

    case 'abonelik-gonder':
      await sendTask();
      return;

    case 'publish': {
      requireEnv(...ALL_SECRETS);
      const edition = immediate ? manual() : duePublish(now);
      if (!edition) {
        console.log('No edition inside its publish window – skipping');
        return;
      }
      await publishEdition(edition, { immediate });
      return;
    }

    case 'events-prepare': {
      requireEnv(...ALL_SECRETS);
      const edition = immediate ? manualEvents() : dueEventsPrepare(now);
      if (!edition) {
        console.log('No events slot due for prepare now – skipping');
        return;
      }
      if (!flag('--force') && (await storage.exists(eventsKey(edition), 'manifest'))) {
        console.log(`Events ${eventsKey(edition)} already prepared – skipping (use --force to redo)`);
        return;
      }
      await prepareEvents(edition, now);
      return;
    }

    case 'events-publish': {
      requireEnv(...ALL_SECRETS);
      const edition = immediate ? manualEvents() : dueEventsPublish(now);
      if (!edition) {
        console.log('No events slot inside its publish window – skipping');
        return;
      }
      await publishEvents(edition, { immediate });
      return;
    }

    case 'reels-prepare':
    case 'reels-publish': {
      requireEnv(...ALL_SECRETS);
      const step = command === 'reels-prepare' ? 'prepare' : 'publish';
      const edition = flag('--scheduled') ? dueReel(step, now, isoDate) : latestReel(isoDate);
      if (!edition) {
        console.log(`No Reel due for ${step} now – skipping`);
        return;
      }
      if (step === 'prepare') await prepareReel(edition, now, { force: flag('--force') });
      else await publishDueReel(edition, now);
      return;
    }

    case 'reels-preview': {
      const edition = latestReel(isoDate);
      if (!edition) throw new Error('Bu tarihte Reels yok');
      // --sample: the news layout with an invented story and no voice, no API call.
      const reel = flag('--sample') ? await finishNews(SAMPLE_NEWS, edition.isoDate, [fakeVoice({ timed: true })]) : await makeReel(edition, now);
      const file = `out/reels-${reelCode(edition)}`;
      mkdirSync('out', { recursive: true });
      writeFileSync(`${file}.mp4`, reel.mp4);
      writeFileSync(`${file}.jpg`, reel.cover);
      writeFileSync(`${file}.txt`, reel.caption);
      [...reel.warnings, ...(reel.hold ? [reel.hold] : [])].forEach((w) => console.warn(`⚠ ${w}`));
      console.log(`${file}.mp4`);
      return;
    }

    case 'carousel-prepare':
    case 'carousel-publish': {
      requireEnv('FIREBASE_SERVICE_ACCOUNT', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'IG_USER_ID', 'IG_ACCESS_TOKEN');
      const code = (option('--code') ?? '').trim().toUpperCase();
      const { posts, problems } = loadCarousels();
      const post = posts.find((p) => p.code === code);
      if (!post) throw new Error(`Karusel "${code}" bulunamadı. Takvimdekiler: ${posts.map((p) => p.code).join(', ') || 'yok'}${problems.length > 0 ? `. Hatalı klasör: ${problems.join(' | ')}` : ''}`);
      const step = command === 'carousel-prepare' ? 'prepare' : 'publish';
      if (flag('--scheduled') && !isDue(post, step, now)) {
        console.log(`${code} is not due for ${step} now – skipping (its date was changed)`);
        return;
      }
      if (step === 'prepare') await prepareCarousel(post, now, { force: flag('--force') });
      else await publishApproved(post, now);
      return;
    }

    case 'events-preview': {
      // --sample: layout fixtures, no API call. Without it: real sources and Claude, nothing uploaded or sent.
      const kind: EventsKind = (kindOption as EventsKind | undefined) ?? 'seri';
      const edition: EventsEdition = { isoDate, kind };
      let rendered;
      let caption: string | undefined;
      if (flag('--sample')) {
        // Offline: venue tags and file-name keywords only, no Claude call.
        const { picks, warnings } = await chooseImages(sampleEventPicks(isoDate), { model: false });
        warnings.forEach((w) => console.warn(`⚠ ${w}`));
        rendered = await renderSlides(
          kind === 'seri' ? [...eventsSlides(picks, isoDate), ...carouselSlides(picks, isoDate)] : [{ name: '00-bu-hafta', html: weekListHtml(picks, isoDate) }],
        );
        if (kind === 'seri') caption = buildCaption(fallbackDraft(), picks, isoDate);
      } else if (kind === 'seri') {
        requireEnv('ANTHROPIC_API_KEY');
        const out = await produceSeries(edition, now);
        out.warnings.forEach((w) => console.warn(`⚠ ${w}`));
        out.failedSources.forEach((f) => console.warn(`⚠ okunamadı: ${f}`));
        for (const [i, p] of out.picks.entries()) console.log(`${i + 1}. [${p.category}] ${p.title} – ${p.event.date} ${p.event.time ?? ''} ${p.event.venue} (${p.event.source}) ${p.event.url}`);
        rendered = [...out.rendered, ...(out.carousel ?? [])];
        if (out.captionDraft) caption = buildCaption(out.captionDraft, out.picks, out.from);
      } else {
        requireEnv('FIREBASE_SERVICE_ACCOUNT');
        rendered = (await produceMonday(edition)).rendered;
      }
      mkdirSync('out', { recursive: true });
      for (const slide of rendered) {
        writeFileSync(`out/etkinlik-${slide.name}.jpg`, slide.jpeg);
        console.log(`out/etkinlik-${slide.name}.jpg${slide.overflow.length > 0 ? `  ⚠ overflow: ${slide.overflow.join(', ')}` : ''}`);
      }
      if (caption) {
        writeFileSync('out/etkinlik-karusel-aciklama.txt', caption);
        console.log(`out/etkinlik-karusel-aciklama.txt (${[...caption].length} karakter)`);
      }
      return;
    }

    case 'scheduler': {
      requireEnv('GITHUB_TOKEN', 'GITHUB_REPOSITORY');
      const after = option('--after');
      await runScheduler({
        repo: process.env.GITHUB_REPOSITORY!,
        token: process.env.GITHUB_TOKEN!,
        ref: process.env.DISPATCH_REF || 'main',
        hours: Number(option('--hours') ?? 5),
        after: after && !Number.isNaN(Date.parse(after)) ? new Date(after) : undefined,
        progressFile: option('--progress'),
      });
      return;
    }

    case 'check': {
      // Reports every missing piece at once instead of stopping at the first.
      if (!(await runConnectionCheck())) process.exitCode = 1;
      return;
    }

    case 'audience': {
      requireEnv('IG_USER_ID', 'IG_ACCESS_TOKEN');
      const report = await audienceReport();
      console.log(report);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}
`);
      return;
    }

    case 'poll': {
      requireEnv('ANTHROPIC_API_KEY', 'FIREBASE_SERVICE_ACCOUNT', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID');
      const poll = await preparePoll(isoDate);
      console.log(`Haftanın sorusu: ${poll.question} [${poll.options.join(' / ')}]`);
      return;
    }

    case 'insights': {
      requireEnv('IG_USER_ID', 'IG_ACCESS_TOKEN', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID');
      await sendReport(async () => formatReport(await storyInsights()));
      return;
    }

    case 'weekly': {
      requireEnv('IG_USER_ID', 'IG_ACCESS_TOKEN', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID');
      await sendReport(async () => formatWeek(await weekStats(now)));
      return;
    }

    case 'weather': {
      const weather = await fetchWeather({ isoDate, when: 'bugün', from: now, leadHour: localParts(now).hour });
      const all = relevantAlerts(await fetchAlerts(), isoDate, now);
      const time = `${String(localParts(now).hour).padStart(2, '0')}:${String(localParts(now).minute).padStart(2, '0')}`;
      const rendered = await renderSlides([
        { name: 'hava', html: weatherHtml(weather, time) },
        ...all.slice(0, 1).map((a) => ({ name: 'uyari', html: alertStoryHtml(a, isoDate, time) })),
      ]);
      mkdirSync('out', { recursive: true });
      for (const slide of rendered) writeFileSync(`out/${slide.name}.jpg`, slide.jpeg);
      console.log(`${weather.condition}, ${weather.low}…${weather.high} °C; warnings: ${all.map((a) => `${a.title} (${a.level})`).join(', ') || 'none'}`);
      return;
    }

    case 'weather-alert': {
      requireEnv('FIREBASE_SERVICE_ACCOUNT', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'IG_USER_ID', 'IG_ACCESS_TOKEN');
      await runWeatherAlerts(now, { immediate });
      return;
    }

    case 'voices': {
      // Voice samples to Telegram, then a full sample edition read by --voice (default: config).
      const provider = config.narration.provider;
      requireEnv(providerKey(provider), 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID');
      const line = 'Günaydın Berlin. Bir dakikada gündem: BVG grevi yarın sabah başlıyor, kiracılar için yeni kurallar yolda.';
      const configured = provider === 'elevenlabs' ? config.narration.elevenlabs.voice : config.narration.gemini.voice;
      const voices = (option('--voices') || configured).split(',').map((v) => v.trim()).filter(Boolean);
      for (const voice of voices) {
        try {
          await sendAudioFile((await speak(line, { voice })).wav, `${voice}.wav`, `Ses: ${voice}`);
        } catch (err) {
          await sendMessage(`Ses ${voice}: ${(err as Error).message.slice(0, 200)}`);
        }
      }
      const voice = option('--voice') || configured;
      const pool = loadPool();
      const picked = pickImages(SAMPLE_STORIES, pool, [], isoDate);
      const stories = SAMPLE_STORIES.map((st, i) => (picked[i] ? { ...st, image: picked[i] } : st)).slice(0, config.storyCount);
      const rendered = await renderSlides(editionSlides(stories, isoDate, 'Sabah Bülteni'));
      const out = await narrate({ rendered, stories, look: 'sabah', isoDate, slot: 'sabah', speakImpl: (text, ctx) => speak(text, { ...ctx, voice }) });
      await sendVideoFile(out.mp4, 'ornek-gundem.mp4', `Örnek sesli bülten · ${out.seconds.toFixed(1)} sn · ses: ${voice}`);
      await sendMessage(`Ses seçimi: beğendiğin sesin kimliğini yaz, config'te <code>narration.${provider}.voice</code> olarak ayarlayayım. Şu an: <b>${voiceLabel()}</b>`);
      return;
    }

    case 'sabah-preview': {
      // The narrated video locally (--edition aksam for the evening); --sample needs no key, --fake-voice reads silently (word times estimated).
      const sample = flag('--sample');
      const edition: Edition = { isoDate, slot: slotOption === 'aksam' ? 'aksam' : 'sabah' };
      const file = `out/${edition.slot}-sesli`;
      let stories: Story[];
      let weather: Weather | undefined;
      let sponsor: Sponsor | undefined;
      let sponsorJpeg: Buffer | undefined;
      if (sample) {
        const samples = SAMPLE_STORIES.slice(0, storyCountOf(edition.slot));
        const chosen = await chooseStoryImages(samples, { pool: loadPool(), recent: [], seed: isoDate, model: false });
        stories = samples.map((st, i) => (chosen.choices[i]?.image ? { ...st, image: chosen.choices[i]!.image } : st));
        chosen.warnings.forEach((w) => console.warn(w));
        weather = { ...SAMPLE_WEATHER, isoDate, when: config.weather.slots[edition.slot] ?? 'bugün' };
      } else {
        requireEnv('ANTHROPIC_API_KEY');
        const p = await produce(edition, now);
        ({ stories, weather, sponsor } = p);
        sponsorJpeg = p.rendered.find((r) => r.name.endsWith('-sponsor'))?.jpeg;
        p.imageWarnings?.forEach((w) => console.warn(w));
      }
      const fake = flag('--fake-voice') || !ttsVoices().some((v) => v.available());
      if (fake) console.log('No voice key (or --fake-voice): silent stand-in voice, word times estimated');
      const started = Date.now();
      const out = await narrateEdition({
        stories,
        isoDate,
        slot: edition.slot,
        look: lookOf(edition),
        ...(weather ? { weather } : {}),
        ...(sponsor ? { sponsor } : {}),
        ...(sponsorJpeg ? { sponsorJpeg } : {}),
        ...(fake ? { voices: [fakeVoice({ timed: true })] } : {}),
      });
      mkdirSync('out', { recursive: true });
      writeFileSync(`${file}.mp4`, out.mp4);
      writeFileSync(`${file}.txt`, `${out.script.join('\n')}\n\n${out.captions.map((c) => `${c.start.toFixed(2)}–${c.end.toFixed(2)}  ${c.text}`).join('\n')}\n`);
      console.log(`${file}.mp4  ${out.seconds.toFixed(1)} s · ${out.words} words · ${out.provider} (${out.voice})${out.dropped ? ` · ${out.dropped} stories left out` : ''} · render ${((Date.now() - started) / 1000).toFixed(0)} s`);
      return;
    }

    case 'tts-compare': {
      if (flag('--takes')) return sendTakes(option('--text') ?? scriptText(editionScript({ stories: SAMPLE_STORIES.slice(0, 4), isoDate, weather: SAMPLE_WEATHER })), sendAudioFile);
      // The same sample script through both voices, so the editor can pick config.tts.primary by ear.
      const local = flag('--local') || !process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID;
      const text = option('--text') ?? scriptText(editionScript({ stories: SAMPLE_STORIES.slice(0, config.storyCount), isoDate, weather: SAMPLE_WEATHER }));
      const lines: string[] = [`🎧 <b>Ses karşılaştırması</b> · ${wordCount(text)} kelime, ${text.length} karakter · ana servis şu an: <b>${config.tts.primary}</b>`];
      if (local) mkdirSync('out', { recursive: true });
      for (const voice of ttsVoices()) {
        if (!voice.available()) {
          lines.push(`• ${voice.name}: anahtar yok, atlandı`);
          continue;
        }
        try {
          const speech = await voice.synthesize(text);
          const file = `tts-${voice.name}.mp3`;
          const caption = `${voice.name} · ${speech.voice} · ${speech.seconds.toFixed(1)} sn${speech.words ? ' · kelime zamanlaması var' : ' · kelime zamanlaması yok (altyazı tahminle)'}`;
          if (local) writeFileSync(`out/${file}`, speech.mp3);
          else await sendAudioFile(speech.mp3, file, caption);
          lines.push(`• ${caption}${local ? ` → out/${file}` : ''}`);
        } catch (err) {
          lines.push(`• ${voice.name}: ${(err as Error).message.slice(0, 200)}`);
        }
      }
      lines.push('', 'Beğendiğin servisi <code>config.tts.primary</code> olarak ayarla; diğeri yedek kalır.');
      if (local) console.log(lines.join('\n').replace(/<[^>]+>/g, ''));
      else await sendMessage(lines.join('\n'));
      return;
    }

    case 'preview': {
      // Photo slides unless an edition is named, so the result does not depend on the clock.
      const edition: Edition = { isoDate, slot: slotOption && isSlot(slotOption) ? slotOption : 'sabah' };
      if (isAnimated(edition.slot)) {
        // --sample: sample Berlin notes (or the day's Amt Rehberi), no API call.
        const out = flag('--sample') ? await previewAnimated(edition) : await produce(edition, now);
        mkdirSync('out', { recursive: true });
        for (const [i, slide] of out.rendered.entries()) {
          writeFileSync(`out/${slide.name}.jpg`, slide.jpeg);
          const video = out.videos?.[i];
          if (video) writeFileSync(`out/${video.name}.mp4`, video.mp4);
          console.log(`out/${slide.name}.mp4${slide.overflow.length > 0 ? `  ⚠ overlap/overflow: ${slide.overflow.join(', ')}` : ''}`);
        }
        return;
      }
      const pool = loadPool();
      const sample = pickImages(SAMPLE_STORIES, pool, [], isoDate);
      const stories = flag('--sample') ? SAMPLE_STORIES.map((s, i) => (sample[i] ? { ...s, image: sample[i] } : s)) : null;
      const rendered = stories
        ? await renderSlides(editionSlides(stories, isoDate, 'Tasarım Örneği', pickImages([{ category: 'BERLİN', topic: 'berlin-genel', kicker: '', headline: '', summary: '' }], pool, sample.filter((x): x is string => !!x), `${isoDate}:cover`)[0]))
        : (requireEnv('ANTHROPIC_API_KEY'), (await produce(manual(), now)).rendered);
      mkdirSync('out', { recursive: true });
      for (const slide of rendered) {
        writeFileSync(`out/${slide.name}.jpg`, slide.jpeg);
        console.log(`out/${slide.name}.jpg${slide.overflow.length > 0 ? `  ⚠ overflow: ${slide.overflow.join(', ')}` : ''}`);
      }
      return;
    }

    default:
      console.log('Usage: tsx src/cli.ts <prepare|publish|preview|sabah-preview|tts-compare|events-prepare|events-publish|events-preview|carousel-prepare|carousel-publish|reels-prepare|reels-publish|reels-preview|check|audience|insights|weekly|poll|voices|weather|weather-alert|scheduler> [--now] [--force] [--sample] [--edition sabah|ogle|aksam] [--date YYYY-MM-DD]');
      process.exitCode = command === 'help' ? 0 : 1;
  }
}

main().catch(async (err: Error) => {
  console.error(err);
  process.exitCode = 1;
  // The editor should hear about a failed morning from Telegram, not from silence.
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID && command !== 'preview' && command !== 'events-preview' && command !== 'reels-preview' && command !== 'voices' && command !== 'tts-compare' && command !== 'sabah-preview' && command !== 'check' && command !== 'audience') {
    await sendMessage(`❌ <b>${command}</b> başarısız (${isoDate}):\n${escapeText(err.message)}`).catch(() => {});
  }
});

function escapeText(text: string): string {
  return text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
}
