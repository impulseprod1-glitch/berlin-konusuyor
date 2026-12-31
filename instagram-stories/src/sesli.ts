import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sceneVisual } from './animasyon.ts';
import { config } from './config.ts';
import type { Story } from './editor.ts';
import { flightStops, type VideoLook } from './gorunum.ts';
import { loadPool } from './images.ts';
import { ffmpeg, narrationTrack, type Look } from './narration.ts';
import { decodePcm, voiceBands } from './render/halka.ts';
import { stationPage } from './render/durak.ts';
import { bulletinPage } from './render/bulten.ts';
import { glassPage } from './render/cam.ts';
import { horizonPage } from './render/ufuk.ts';
import { paint, PALETTES, type Palette } from './render/renk.ts';
import { mixArgs, readFile, renderPage, tmpDir, videoPage, type CardText, type Line, type Scene } from './render/sesli.ts';
import { captions, editionScript, fitSpeech, fitStories, ofTheDay, scriptText, scriptWords, sentenceTimes, timeline, type MorningVideo, type Section } from './sabah.ts';
import { timeLabel } from './schedule.ts';
import type { Sponsor } from './sponsor.ts';
import { addDays } from './time.ts';
import { synthesize, type Speech, type Synthesized, type Voice } from './tts/index.ts';
import type { Weather } from './weather.ts';

/*
 * Sesli bülten (morning, evening, Sunday's recap) as a motion video (src/render/sesli.ts): an opening
 * card with the weather, one full-screen photo and short headline per story,
 * a brand card (or the sponsor's slide) at the end, the sentence being read
 * as a karaoke subtitle. One script, one read.
 */

const CATEGORY_NAME = { BERLİN: 'Berlin', ALMANYA: 'Almanya', DÜNYA: 'Dünya' } as const;

/** On-screen headline: the editor's short title when it passed its checks, else the card headline. */
export const screenTitle = (s: Story) => s.title ?? s.headline;

/**
 * The opening card's photo, by turns: the pool's morning photos, or Berlin
 * after dark for the evening. Photos a story already shows are passed over.
 */
export function coverPhoto(look: Look, isoDate: string, used: (string | undefined)[] = [], pool = loadPool()): string | undefined {
  const paths = pool.map((p) => p.path);
  const fits = look === 'sabah' ? paths.filter((p) => /sabah/i.test(p)).sort() : config.sabah.eveningCovers.filter((p) => paths.includes(p));
  const free = fits.filter((p) => !used.includes(p));
  return ofTheDay(free.length ? free : fits, isoDate);
}

/**
 * A calm view from the pool for every story without a photo of its own: of its
 * category, by turns from day to day, and never one the video already shows.
 */
export function backdrops(look: Look, isoDate: string, stories: Pick<Story, 'category' | 'image'>[], used: (string | undefined)[] = [], pool = loadPool()): (string | undefined)[] {
  const paths = new Set(pool.map((p) => p.path));
  const taken = new Set([...used, ...stories.map((s) => s.image)]);
  return stories.map((s) => {
    if (s.image) return undefined;
    const time = look === 'sabah' ? 'sabah' : 'aksam';
    const own = config.sabah.backdrops[s.category][time].filter((p) => paths.has(p));
    const free = [own, config.sabah.backdrops.BERLİN[time].filter((p) => paths.has(p))].map((l) => l.filter((p) => !taken.has(p))).find((l) => l.length > 0);
    const pick = ofTheDay(free ?? own, isoDate);
    if (pick) taken.add(pick);
    return pick;
  });
}

/** Titles and labels of the opening and closing cards. */
export function cardTexts(look: Look, isoDate: string): { open: CardText; close: CardText } {
  const clock = (e: Parameters<typeof timeLabel>[0]) => `${timeLabel(e).replace(':', '.')}’da`;
  if (look === 'sabah') return { open: { title: 'Günaydın Berlin', pill: 'Sabah bülteni' }, close: { title: 'İyi günler Berlin', pill: `Akşam ${clock({ isoDate, slot: 'aksam' })}` } };
  return {
    open: { title: 'İyi akşamlar Berlin', pill: look === 'hafta' ? 'Haftanın özeti' : 'Akşam bülteni' },
    close: { title: 'Yarın görüşürüz', pill: `Yarın ${clock({ isoDate: addDays(isoDate, 1), slot: 'sabah' })}` },
  };
}

/** Shot of the opening line: after the closing card's number, so that the stories keep theirs. */
const hookShot = (stories: Story[]) => stories.length + 2;

/** Sections with a shot each: the lead story's opening line (morning), opening (greeting + weather), one per story, then the closing card. */
export function motionSections(o: { stories: Story[]; isoDate: string; look?: Look; weather?: Weather; sponsor?: Sponsor }): Section[] {
  const sections = editionScript({ ...o, hasWeatherSlide: false }).map((s) => (s.kind === 'closing' ? { ...s, slide: o.stories.length + 1 } : s));
  const hook = config.sabah.hookLooks.includes(o.look ?? 'sabah') ? o.stories[0]?.hook : undefined;
  return hook ? [{ kind: 'hook', text: hook, slide: hookShot(o.stories) }, ...sections] : sections;
}

export function motionScenes(o: {
  sections: Section[];
  speech: Pick<Speech, 'seconds' | 'words'>;
  stories: Story[];
  isoDate: string;
  look?: Look;
  weather?: Weather;
  coverImage?: string;
  sponsorJpeg?: Buffer;
}): { scenes: Scene[]; lines: Line[]; total: number } {
  const lead = config.sabah.leadSeconds;
  const cards = cardTexts(o.look ?? 'sabah', o.isoDate);
  const sentences = sentenceTimes(o.sections, o.speech.seconds, o.speech.words);
  const t = timeline(o.sections, sentences, o.speech.seconds);
  const stops = flightStops(o.stories);
  const calm = backdrops(o.look ?? 'sabah', o.isoDate, o.stories, [o.coverImage]);
  const scenes: Scene[] = t.shots.map((shot, i) => {
    const start = t.starts[i]!;
    const end = t.starts[i + 1] ?? t.total;
    if (shot === 0)
      return {
        kind: 'open',
        start,
        end,
        ...cards.open,
        isoDate: o.isoDate,
        ...(o.coverImage ? { image: o.coverImage } : {}),
        ...(o.weather ? { weather: { lead: o.weather.when === 'yarın' ? o.weather.high : o.weather.lead, icon: o.weather.icon, condition: o.weather.when === 'yarın' ? `Yarın ${o.weather.condition.toLocaleLowerCase('tr-TR')}` : o.weather.condition } } : {}),
      };
    if (shot === hookShot(o.stories)) {
      const lead = o.stories[0]!;
      return { kind: 'story', hook: true, start, end, ...(lead.image ? { image: lead.image } : calm[0] ? { backdrop: calm[0] } : {}), title: screenTitle(lead), label: 'Günün haberi', index: 0, total: o.stories.length, sources: lead.sources, place: stops[0]! };
    }
    const story = o.stories[shot - 1];
    if (!story) return { kind: 'close', start, end, ...cards.close, ...(o.sponsorJpeg ? { jpeg: o.sponsorJpeg } : {}) };
    const visual = sceneVisual(story);
    return {
      kind: 'story',
      start,
      end,
      ...(story.image ? { image: story.image } : calm[shot - 1] ? { backdrop: calm[shot - 1]! } : {}),
      title: screenTitle(story),
      label: story.kicker ? `${CATEGORY_NAME[story.category]} · ${story.kicker}` : CATEGORY_NAME[story.category],
      index: shot - 1,
      total: o.stories.length,
      sources: story.sources,
      ...(visual ? { visual } : {}),
      place: stops[shot - 1]!,
    };
  });
  // The opening line stays in one piece: it fills the screen by itself.
  const cut = captions(sentences);
  const opening = cut.filter((c) => o.sections[c.section]!.kind === 'hook');
  const whole = opening.length > 1 ? [{ ...opening[0]!, end: opening.at(-1)!.end, words: opening.flatMap((c) => c.words) }, ...cut.slice(opening.length)] : cut;
  const lines = whole.map((c) => ({
    start: lead + c.start,
    end: lead + c.end,
    words: c.words.map((w) => ({ text: w.text, start: lead + w.start, end: lead + w.end })),
  }));
  return { scenes, lines, total: t.total };
}

/** Speech + script → finished MP4. */
export async function renderMotion(o: {
  sections: Section[];
  speech: Pick<Speech, 'mp3' | 'seconds' | 'words'>;
  stories: Story[];
  isoDate: string;
  look?: Look;
  weather?: Weather;
  slot?: string;
  sponsorJpeg?: Buffer;
}): Promise<{ mp4: Buffer; seconds: number; lines: Line[] }> {
  const coverImage = coverPhoto(o.look ?? 'sabah', o.isoDate, o.stories.map((s) => s.image));
  const { scenes, lines, total } = motionScenes({ ...o, ...(coverImage ? { coverImage } : {}) });
  if (total > config.sabah.maxSeconds + 0.01) throw new Error(`Video ${total.toFixed(1)} s, sınır ${config.sabah.maxSeconds} s`);
  // The ring follows the voice itself, so it needs no word timings (Gemini reads without them).
  const ring = config.sabah.ring ? { ...voiceBands(await decodePcm(o.speech.mp3), 16000, config.narration.fps), lead: config.sabah.leadSeconds, seconds: o.speech.seconds } : undefined;
  const pageInput = { scenes, lines, karaoke: Boolean(o.speech.words), ...(ring ? { ring } : {}) };
  const track = await narrationTrack(o.slot ?? 'sabah');
  return tmpDir(async (dir) => {
    const silent = join(dir, 'v.mp4');
    const voice = join(dir, 'ses.mp3');
    const out = join(dir, 'bulten.mp4');
    await writeFile(voice, o.speech.mp3);
    // The voice is already paid for: if a look fails to render, keep the edition in a plainer one.
    const first = config.sabah.looks[o.look ?? 'sabah'];
    const palette: Palette = PALETTES[config.sabah.colors[o.look ?? 'sabah']];
    const tries = [first, 'durak', 'foto'].slice(first === 'foto' ? 2 : 0).filter((l, k, all) => all.indexOf(l) === k) as VideoLook[];
    for (const [i, look] of tries.entries()) {
      try {
        const page = look === 'foto' ? videoPage(pageInput) : look === 'durak' ? stationPage(pageInput) : look === 'cam' ? glassPage({ ...pageInput, neon: palette.neon ?? PALETTES.buz.neon }) : look === 'ufuk' ? horizonPage({ ...pageInput, sky: palette.sky ?? PALETTES.safak.sky }) : bulletinPage({ ...pageInput, look });
        await renderPage(paint(page, palette), total, silent);
        break;
      } catch (err) {
        if (i === tries.length - 1) throw err;
        console.warn(`Look "${look}" failed, trying "${tries[i + 1]}": ${(err as Error).message}`);
      }
    }
    await ffmpeg(mixArgs({ video: silent, voice, lead: config.sabah.leadSeconds, track, total, out }));
    return { mp4: await readFile(out), seconds: total, lines };
  });
}

/**
 * The whole video: fit the script, read it (primary voice, else the
 * fallback), keep it under 60 s, render. Throws on any failure; the caller
 * keeps the card edition.
 */
export async function narrateEdition(o: {
  stories: Story[];
  isoDate: string;
  slot: string;
  look?: Look;
  sponsor?: Sponsor;
  /** The sponsor's rendered slide, shown as the closing card. */
  sponsorJpeg?: Buffer;
  weather?: Weather;
  voices?: Voice[];
}): Promise<MorningVideo> {
  const build = (stories: Story[]) => motionSections({ stories, isoDate: o.isoDate, ...(o.look ? { look: o.look } : {}), ...(o.weather ? { weather: o.weather } : {}), ...(o.sponsor ? { sponsor: o.sponsor } : {}) });
  let { stories, sections } = fitStories(o.stories, build);
  let speech: Synthesized | null = null;
  // A read still too long after the speed-up costs one story and one more call.
  for (;;) {
    speech = await fitSpeech(await synthesize(scriptText(sections), o.voices));
    if (speech || stories.length <= Math.min(config.minStoryCount, o.stories.length)) break;
    stories = stories.slice(0, -1);
    sections = build(stories);
  }
  if (!speech) throw new Error(`Sesli bülten ${config.sabah.maxSeconds} saniyeyi aşıyor`);
  const out = await renderMotion({
    sections,
    speech,
    stories,
    isoDate: o.isoDate,
    slot: o.slot,
    ...(o.look ? { look: o.look } : {}),
    ...(o.weather ? { weather: o.weather } : {}),
    ...(o.sponsor && o.sponsorJpeg ? { sponsorJpeg: o.sponsorJpeg } : {}),
  });
  return {
    mp4: out.mp4,
    seconds: out.seconds,
    provider: speech.provider,
    voice: speech.voice,
    script: sections.map((s) => s.text),
    dropped: o.stories.length - stories.length,
    failed: speech.failed,
    captions: captions(sentenceTimes(sections, speech.seconds, speech.words)),
    words: scriptWords(sections),
  };
}
