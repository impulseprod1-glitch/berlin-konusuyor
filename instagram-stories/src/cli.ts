import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { audienceReport } from './audience.ts';
import { formatReport, storyInsights } from './insights.ts';
import { preparePoll } from './poll.ts';
import { runConnectionCheck } from './check.ts';
import { prepareEdition, previewAnimated, produce, publishEdition, videoSlides } from './edition.ts';
import { requireEnv } from './env.ts';
import { loadPool, pickImages } from './images.ts';
import { renderSlides } from './render/render.ts';
import { editionSlides } from './render/templates.ts';
import { SAMPLE_STORIES, SAMPLE_WEATHER } from './sample.ts';
import { forVideo, morningScript, narrateMorning, scriptText, splitSentences } from './sabah.ts';
import { motionSections, renderMotion } from './sesli.ts';
import { VARIANTS, type Variant } from './render/sesli.ts';
import { fakeVoice, voices as ttsVoices, wordCount } from './tts/index.ts';
import * as storage from './storage.ts';
import { sendAudioFile, sendMessage, sendVideoFile } from './telegram.ts';
import { elevenVoice, elevenVoices, speakEleven, speakGemini } from './tts.ts';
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
 *   tsx src/cli.ts preview [--sample]        → ./out/*.jpg, nothing uploaded
 *   tsx src/cli.ts check                     → connection check, finds IG_USER_ID
 *   tsx src/cli.ts audience                  → when followers are online, where they live
 *   tsx src/cli.ts poll                      → the week's poll slide and sticker text, sent to Telegram
 *   tsx src/cli.ts insights                  → reach and exits of live stories, sent to Telegram
 *   tsx src/cli.ts events-prepare [--now] [--force] [--kind seri|pazartesi] [--date YYYY-MM-DD]
 *   tsx src/cli.ts events-publish [--now] [--kind seri|pazartesi] [--date YYYY-MM-DD]
 *   tsx src/cli.ts events-preview [--sample] [--kind seri|pazartesi]  → ./out/etkinlik-*.jpg
 *   tsx src/cli.ts sabah-preview [--sample] [--fake-voice]
 *                                            → the narrated morning video → ./out/sabah-sesli.mp4 (+ frame strip), nothing sent;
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
      await prepareEdition(edition, now);
      return;
    }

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
      const report = formatReport(await storyInsights());
      console.log(report);
      await sendMessage(report);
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
      // With ELEVENLABS_API_KEY: the account's voices (or --voices ids), else Gemini's.
      const eleven = Boolean(process.env.ELEVENLABS_API_KEY);
      requireEnv(eleven ? 'ELEVENLABS_API_KEY' : 'GEMINI_API_KEY', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID');
      const line = 'Günaydın Berlin. Bir dakikada gündem: BVG grevi yarın sabah başlıyor, kiracılar için yeni kurallar yolda.';
      const asked = option('--voices')?.split(',').map((v) => v.trim()).filter(Boolean);
      const voices: { id: string; name: string }[] = eleven
        ? asked?.length
          ? asked.map((id) => ({ id, name: id }))
          : (await elevenVoices()).slice(0, 8)
        : (asked?.length ? asked : ['Charon', 'Orus', 'Alnilam', 'Kore', 'Aoede', 'Sulafat']).map((id) => ({ id, name: id }));
      const sayWith = eleven ? speakEleven : speakGemini;
      for (const v of voices) {
        try {
          await sendAudioFile(await sayWith(line, { voice: v.id }), `${v.name}.wav`, eleven ? `Ses: ${v.name} · id: ${v.id}` : `Ses: ${v.name}`);
        } catch (err) {
          await sendMessage(`Ses ${v.name}: ${(err as Error).message.slice(0, 200)}`);
        }
      }
      const current = eleven ? elevenVoice() : config.narration.voice;
      const voice = option('--voice') ?? (current || voices[0]?.id);
      if (!voice) throw new Error('ElevenLabs hesabında ses yok: Voice Library\'den Türkçe bir sesi "My Voices"a ekle.');
      const pool = loadPool();
      const picked = pickImages(SAMPLE_STORIES, pool, [], isoDate);
      const stories = SAMPLE_STORIES.map((st, i) => (picked[i] ? { ...st, image: picked[i] } : st)).slice(0, config.storyCount);
      const rendered = await renderSlides(editionSlides(stories, isoDate, 'Sabah Bülteni'));
      const out = await narrate({ rendered, stories, look: 'sabah', isoDate, slot: 'sabah', speakImpl: (text, o) => sayWith(text, { ...o, voice }) });
      await sendVideoFile(out.mp4, 'ornek-gundem.mp4', `Örnek sesli bülten · ${out.seconds.toFixed(1)} sn · ses: ${voice}`);
      await sendMessage(
        eleven
          ? `Ses seçimi: beğendiğin sesin <b>id</b>'sini GitHub'da <code>ELEVENLABS_VOICE_ID</code> değişkeni olarak kaydet (Settings → Variables). Şu an: <b>${current || 'yok'}</b>`
          : `Ses seçimi: beğendiğin sesin adını yaz, config'te <code>narration.voice</code> olarak ayarlayayım. Şu an: <b>${config.narration.voice}</b>`,
      );
      return;
    }

    case 'sabah-preview': {
      const sample = flag('--sample');
      let stories: Story[];
      let rendered: RenderedSlide[];
      let weather: Weather | undefined;
      let sponsor: Sponsor | undefined;
      if (sample) {
        const pool = loadPool();
        const picked = pickImages(SAMPLE_STORIES, pool, [], isoDate);
        stories = SAMPLE_STORIES.map((st, i) => (picked[i] ? { ...st, image: picked[i] } : st)).slice(0, config.storyCount);
        weather = { ...SAMPLE_WEATHER, isoDate };
        rendered = await renderSlides(forVideo(editionSlides(stories, isoDate, 'Tasarım Örneği', undefined, 'Günün özeti', undefined, weatherHtml(weather, '07:30'))));
      } else {
        requireEnv('ANTHROPIC_API_KEY');
        const edition: Edition = { isoDate, slot: 'sabah' };
        const p = await produce(edition, now);
        ({ stories, weather, sponsor } = p);
        rendered = await videoSlides(stories, edition, p.coverImage, sponsor, weather);
      }
      const fake = flag('--fake-voice') || !ttsVoices().some((v) => v.available());
      if (fake) console.log('No voice key (or --fake-voice): silent stand-in voice, subtitles placed by estimate');
      const out = await narrateMorning({ rendered, stories, isoDate, slot: 'sabah', ...(weather ? { weather } : {}), ...(sponsor ? { sponsor } : {}), ...(fake ? { voices: [fakeVoice()] } : {}) });
      mkdirSync('out', { recursive: true });
      writeFileSync('out/sabah-sesli.mp4', out.mp4);
      writeFileSync('out/sabah-sesli.txt', `${out.script.join('\n')}\n\n${out.captions.map((c) => `${c.start.toFixed(2)}–${c.end.toFixed(2)}  ${c.text}`).join('\n')}\n`);
      console.log(`out/sabah-sesli.mp4  ${out.seconds.toFixed(1)} s · ${out.words} words · ${out.provider} (${out.voice})${out.dropped ? ` · ${out.dropped} stories left out` : ''}`);
      return;
    }

    case 'sesli-varyant': {
      // Look samples for the motion video: about 15 s each (opening, one story, closing), silent stand-in voice with estimated word times.
      const which = option('--variant') ?? 'all';
      const variants = (which === 'all' ? VARIANTS : [which]) as Variant[];
      const pool = loadPool();
      const n = Number(option('--stories') ?? 1);
      const picked = pickImages(SAMPLE_STORIES, pool, [], isoDate);
      const stories = SAMPLE_STORIES.slice(0, n).map((st, i) => ({
        ...(picked[i] ? { ...st, image: picked[i] } : st),
        // Two sentences keep the sample near 15 s.
        ...(n === 1 && st.narration ? { narration: splitSentences(st.narration).slice(1, 3).join(' ') } : {}),
      }));
      const weather = { ...SAMPLE_WEATHER, isoDate };
      const sections = motionSections({ stories, isoDate, weather });
      const speech = await fakeVoice({ timed: true }).synthesize(scriptText(sections));
      mkdirSync('out', { recursive: true });
      for (const variant of variants) {
        const started = Date.now();
        const out = await renderMotion({ variant, sections, speech, stories, isoDate, weather });
        writeFileSync(`out/varyant-${variant}.mp4`, out.mp4);
        console.log(`out/varyant-${variant}.mp4  ${out.seconds.toFixed(1)} s  (render ${((Date.now() - started) / 1000).toFixed(0)} s)`);
      }
      return;
    }

    case 'tts-compare': {
      // The same sample script through both voices, so the editor can pick config.tts.primary by ear.
      const local = flag('--local') || !process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID;
      const text = option('--text') ?? scriptText(morningScript({ stories: SAMPLE_STORIES.slice(0, config.storyCount), isoDate, weather: SAMPLE_WEATHER }));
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
      console.log('Usage: tsx src/cli.ts <prepare|publish|preview|sabah-preview|tts-compare|events-prepare|events-publish|events-preview|check|audience|insights|poll|voices|weather|weather-alert|scheduler> [--now] [--force] [--sample] [--edition sabah|ogle|aksam] [--date YYYY-MM-DD]');
      process.exitCode = command === 'help' ? 0 : 1;
  }
}

main().catch(async (err: Error) => {
  console.error(err);
  process.exitCode = 1;
  // The editor should hear about a failed morning from Telegram, not from silence.
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID && command !== 'preview' && command !== 'events-preview' && command !== 'voices' && command !== 'tts-compare' && command !== 'sabah-preview' && command !== 'check' && command !== 'audience') {
    await sendMessage(`❌ <b>${command}</b> başarısız (${isoDate}):\n${escapeText(err.message)}`).catch(() => {});
  }
});

function escapeText(text: string): string {
  return text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
}
