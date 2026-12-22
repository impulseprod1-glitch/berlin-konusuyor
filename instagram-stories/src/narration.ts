import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from './config.ts';
import type { Story } from './editor.ts';
import { findTrack, MUSIC_DIR, pickNarrationTrack } from './music.ts';
import type { RenderedSlide } from './render/render.ts';
import type { Sponsor } from './sponsor.ts';
import { turkishDate } from './time.ts';
import { deliver } from './tts/delivery.ts';
import { speak, voiceLabel, wavSeconds, type Alignment, type Speech } from './tts.ts';

/*
 * "60 saniyede gündem": the edition's slides as one video, read by a TTS
 * voice (ElevenLabs by default). Each slide stays up for as long as its voice runs (plus a short
 * breath), slides cross-fade into each other with a slow push-in, and the
 * music runs underneath, ducked whenever the voice speaks.
 */

export interface Clip {
  text: string;
  wav: Buffer;
  seconds: number;
  /** Per-character timings from the provider, when it gives them. */
  alignment?: Alignment;
}

/** One spoken clip as placed in the final video: the timing data a presenter's mouth can follow. */
export interface TimelineEntry {
  text: string;
  /** Second, relative to the video, at which the clip starts. */
  start: number;
  seconds: number;
  alignment?: Alignment;
}

export interface NarratedSlide {
  jpeg: Buffer;
  /** Spoken one after the other while the slide is up. */
  clips: Clip[];
}

export interface Narrated {
  mp4: Buffer;
  seconds: number;
  voice: string;
  /** What is said, one line per clip, for the Telegram preview. */
  script: string[];
  /** Stories that were left out to stay under the time limit. */
  dropped: number;
  /** Every clip in the video, in order, with its start and timings. */
  timeline: TimelineEntry[];
}

export type Look = 'sabah' | 'aksam' | 'hafta';

export function introText(look: Look, isoDate: string): string {
  const { date, weekday } = turkishDate(isoDate);
  const day = `${date.replace(/\s+\d{4}$/, '')} ${weekday}`;
  if (look === 'hafta') return 'Berlin Konuşuyor, haftanın özeti. Bu hafta öne çıkanlar.';
  if (look === 'aksam') return `İyi akşamlar Berlin. ${day}, günün özeti bir dakikada.`;
  return `Günaydın Berlin. ${day}, bir dakikada gündem.`;
}

const SIGN_OFF: Record<Look, string> = { sabah: 'İyi günler.', aksam: 'İyi akşamlar.', hafta: 'Sağlıcakla kalın.' };

export function outroText(look: Look, sponsor?: Sponsor): string {
  const thanks = sponsor ? `Bu bülten ${sponsor.marka} katkılarıyla hazırlandı. ` : '';
  return `${thanks}Ayrıntılar Berlin Konuşuyor'da. ${SIGN_OFF[look]}`;
}

/** The clips read before and after clip i, so the provider intones it as part of one edition. */
export function neighbours(texts: string[], i: number): { previousText?: string; nextText?: string } {
  const previousText = texts[i - 1];
  const nextText = texts[i + 1];
  return { ...(previousText ? { previousText } : {}), ...(nextText ? { nextText } : {}) };
}

/** The clips of the fitted video, in order, at the seconds `clipStarts` placed them. */
export function timelineOf(slides: { clips: Clip[] }[], starts: number[]): TimelineEntry[] {
  return slides
    .flatMap((s) => s.clips)
    .map((c, k) => ({ text: c.text, start: starts[k] ?? 0, seconds: c.seconds, ...(c.alignment ? { alignment: c.alignment } : {}) }));
}

/** The text read for a story: the checked narration, else headline and summary. */
export function spokenStory(story: Story): string {
  return story.narration ?? `${story.headline}. ${story.summary}`;
}

export interface Timing {
  /** Slide durations in seconds. */
  durations: number[];
  /** When each slide starts in the final video (cross-fades overlap). */
  starts: number[];
  total: number;
}

/** Each slide shows its clips back to back, then a short tail; cross-fades eat into the next slide. */
export function timing(slides: { clips: { seconds: number }[] }[], o = config.narration): Timing {
  const gap = o.clipGapSeconds;
  const durations = slides.map((s, i) => {
    const voice = s.clips.reduce((sum, c) => sum + c.seconds, 0) + gap * Math.max(0, s.clips.length - 1);
    // The first slide also waits out the fade-in, every other one the fade from the previous slide.
    return Math.max(2, voice + o.tailSeconds + (i === 0 ? 0.3 : o.crossfadeSeconds));
  });
  const starts: number[] = [];
  let t = 0;
  for (const [i, d] of durations.entries()) {
    starts.push(i === 0 ? 0 : t - o.crossfadeSeconds);
    t = (starts[i] ?? 0) + d;
  }
  return { durations, starts, total: t };
}

/** Second, relative to the video, at which every clip starts. */
export function clipStarts(slides: { clips: { seconds: number }[] }[], t: Timing, o = config.narration): number[] {
  const gap = o.clipGapSeconds;
  return slides.flatMap((s, i) => {
    let at = (t.starts[i] ?? 0) + (i === 0 ? 0.3 : o.crossfadeSeconds);
    return s.clips.map((c) => {
      const start = at;
      at += c.seconds + gap;
      return start;
    });
  });
}

/** One soft cross-fade everywhere: the push-in already carries the motion, a sideways slide on top was too much. */
const TRANSITION = 'fade';

/**
 * One ffmpeg run: every slide pushes in slowly (zoompan on a 2x upscale, so
 * the motion does not judder), slides cross-fade, the clips are placed with
 * adelay, the music is ducked under them and the whole mix normalised to
 * -16 LUFS, the loudness Instagram plays at.
 */
export function composeArgs(o: {
  images: string[];
  clips: { file: string; start: number }[];
  durations: number[];
  starts: number[];
  total: number;
  track: string | null;
  out: string;
  fps?: number;
  musicVolume?: number;
  crossfade?: number;
  /** Transparent PNGs (subtitles) laid over the slides from `start` to `end`, at height `y`. */
  overlays?: { file: string; start: number; end: number; y: number }[];
}): string[] {
  const fps = o.fps ?? config.narration.fps;
  const x = o.crossfade ?? config.narration.crossfadeSeconds;
  const inputs: string[] = [];
  const f: string[] = [];
  const overlays = o.overlays ?? [];
  o.images.forEach((img) => inputs.push('-i', img));
  overlays.forEach((ov) => inputs.push('-i', ov.file));
  o.images.forEach((_, i) => {
    const frames = Math.ceil((o.durations[i] ?? 0) * fps);
    // Alternate zoom anchors so consecutive slides do not move identically.
    const anchor = i % 2 === 0 ? "x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'" : "x='iw/2-(iw/zoom/2)':y='ih*0.4-(ih/zoom*0.4)'";
    f.push(`[${i}:v]scale=2160:3840,zoompan=z='min(1+0.045*on/${frames},1.045)':${anchor}:d=${frames}:s=1080x1920:fps=${fps},setsar=1,format=yuv420p[v${i}]`);
  });
  let last = 'v0';
  for (let i = 1; i < o.images.length; i++) {
    const label = i === o.images.length - 1 ? (overlays.length ? 'vx0' : 'vx') : `x${i}`;
    f.push(`[${last}][v${i}]xfade=transition=${TRANSITION}:duration=${x}:offset=${(o.starts[i] ?? 0).toFixed(3)}[${label}]`);
    last = label;
  }
  if (o.images.length === 1) f.push(`[v0]null[${overlays.length ? 'vx0' : 'vx'}]`);
  overlays.forEach((ov, k) => {
    const label = k === overlays.length - 1 ? 'vx' : `ov${k}`;
    const from = k === 0 ? 'vx0' : `ov${k - 1}`;
    f.push(`[${from}][${o.images.length + k}:v]overlay=x=0:y=${ov.y}:enable='between(t,${ov.start.toFixed(3)},${ov.end.toFixed(3)})'[${label}]`);
  });
  f.push(`[vx]fade=t=in:st=0:d=0.3,fade=t=out:st=${Math.max(0, o.total - 0.4).toFixed(3)}:d=0.4[vout]`);

  const base = o.images.length + overlays.length;
  o.clips.forEach((c) => inputs.push('-i', c.file));
  o.clips.forEach((c, k) => {
    const ms = Math.round(c.start * 1000);
    f.push(`[${base + k}:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[c${k}]`);
  });
  f.push(`${o.clips.map((_, k) => `[c${k}]`).join('')}amix=inputs=${o.clips.length}:normalize=0:duration=longest,apad[voice]`);

  if (o.track) {
    inputs.push('-stream_loop', '-1', '-i', o.track);
    const m = base + o.clips.length;
    f.push('[voice]asplit=2[vmix][vkey]');
    f.push(
      `[${m}:a]aresample=44100,aformat=channel_layouts=stereo,volume=${o.musicVolume ?? config.narration.musicVolume},` +
        `afade=t=in:st=0:d=0.8,afade=t=out:st=${Math.max(0, o.total - 1.5).toFixed(3)}:d=1.5[music]`,
    );
    f.push('[music][vkey]sidechaincompress=threshold=0.03:ratio=8:attack=15:release=450[bed]');
    f.push('[bed][vmix]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11[aout]');
  } else {
    f.push('[voice]loudnorm=I=-16:TP=-1.5:LRA=11[aout]');
  }

  return [
    '-y', '-loglevel', 'error',
    ...inputs,
    '-filter_complex', f.join(';'),
    '-map', '[vout]', '-map', '[aout]',
    '-t', o.total.toFixed(3),
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(fps),
    '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2',
    '-movflags', '+faststart',
    o.out,
  ];
}

/** A calmer `anlatim.*` track wins for narration; otherwise the edition's music. */
export async function narrationTrack(slot: string): Promise<string | null> {
  return findTrack(slot, MUSIC_DIR, pickNarrationTrack);
}

export interface Parts {
  cover: NarratedSlide;
  /** Weather slide, read right after the intro; never dropped for time. */
  weather?: NarratedSlide;
  stories: NarratedSlide[];
  /** Sponsor slide; the outro is read over it. Without one, over the last story. */
  sponsor?: Buffer;
  outro: Clip;
}

/** Cover, the first `count` stories, then sponsor slide or outro on the last story. */
export function assemble(p: Parts, count: number): NarratedSlide[] {
  const slides = [p.cover, ...(p.weather ? [p.weather] : []), ...p.stories.slice(0, count)].map((s) => ({ ...s, clips: [...s.clips] }));
  if (p.sponsor) slides.push({ jpeg: p.sponsor, clips: [p.outro] });
  else slides[slides.length - 1]!.clips.push(p.outro);
  return slides;
}

/** As many stories as fit under `maxSeconds`, never fewer than `minStories`. */
export function fit(p: Parts, minStories: number, maxSeconds: number): { slides: NarratedSlide[]; dropped: number } {
  for (let count = p.stories.length; count >= Math.min(minStories, p.stories.length); count--) {
    const slides = assemble(p, count);
    if (timing(slides).total <= maxSeconds) return { slides, dropped: p.stories.length - count };
  }
  throw new Error(`Narrated edition is over ${maxSeconds} s even with ${minStories} stories`);
}

/**
 * Rendered slides in edition order (cover, optional weather, stories,
 * optional sponsor) →
 * narrated MP4. Throws on any failure; the caller keeps the card edition.
 */
export async function narrate(o: {
  rendered: RenderedSlide[];
  stories: Story[];
  look: Look;
  isoDate: string;
  slot: string;
  sponsor?: Sponsor;
  /** What to say over the weather slide; its presence means rendered[1] is that slide. */
  weather?: string;
  speakImpl?: (text: string, ctx: { previousText?: string; nextText?: string }) => Promise<Speech>;
}): Promise<Narrated> {
  const n = config.narration;
  const say = o.speakImpl ?? (async (text, ctx) => (n.provider === 'elevenlabs' ? deliver(await speak(text, ctx), text, n.elevenlabs.delivery) : speak(text, ctx)));
  const [cover, ...afterCover] = o.rendered;
  if (!cover) throw new Error('No slides to narrate');
  const weatherJpeg = o.weather ? afterCover[0] : undefined;
  const rest = o.weather ? afterCover.slice(1) : afterCover;
  const storyJpegs = rest.slice(0, o.stories.length);
  const sponsorJpeg = o.sponsor ? rest[o.stories.length] : undefined;

  // In the order they are heard, so every clip knows what comes before and after it.
  const weatherText = o.weather && weatherJpeg ? o.weather : null;
  const texts = [introText(o.look, o.isoDate), ...(weatherText ? [weatherText] : []), ...o.stories.map(spokenStory), outroText(o.look, o.sponsor)];
  const spoken = await Promise.all(
    texts.map(async (text, i): Promise<Clip> => {
      const { wav, alignment } = await say(text, neighbours(texts, i));
      return { text, wav, seconds: wavSeconds(wav), ...(alignment ? { alignment } : {}) };
    }),
  );
  const intro = spoken[0]!;
  const outro = spoken.at(-1)!;
  const weatherClip = weatherText ? spoken[1]! : null;
  const storyClips = spoken.slice(weatherText ? 2 : 1, -1);
  const parts: Parts = {
    cover: { jpeg: cover.jpeg, clips: [intro] },
    ...(weatherJpeg && weatherClip ? { weather: { jpeg: weatherJpeg.jpeg, clips: [weatherClip] } } : {}),
    stories: storyJpegs.map((sl, i) => ({ jpeg: sl.jpeg, clips: [storyClips[i]!] })),
    ...(sponsorJpeg ? { sponsor: sponsorJpeg.jpeg } : {}),
    outro,
  };
  const fitted = fit(parts, config.minStoryCount, n.maxSeconds);
  const t = timing(fitted.slides);
  const starts = clipStarts(fitted.slides, t);
  const track = await narrationTrack(o.slot);

  const dir = await mkdtemp(join(tmpdir(), 'story-narrated-'));
  try {
    const images: string[] = [];
    const clips: { file: string; start: number }[] = [];
    let k = 0;
    for (const [i, s] of fitted.slides.entries()) {
      const img = join(dir, `s${i}.jpg`);
      await writeFile(img, s.jpeg);
      images.push(img);
      for (const c of s.clips) {
        const file = join(dir, `c${k}.wav`);
        await writeFile(file, c.wav);
        clips.push({ file, start: starts[k] ?? 0 });
        k++;
      }
    }
    const out = join(dir, 'gundem.mp4');
    await ffmpeg(composeArgs({ images, clips, ...t, track, out }));
    return {
      mp4: await readFile(out),
      seconds: t.total,
      voice: voiceLabel(),
      script: fitted.slides.flatMap((s) => s.clips.map((c) => c.text)),
      dropped: fitted.dropped,
      timeline: timelineOf(fitted.slides, starts),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function ffmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d: Buffer) => (err += d.toString()));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.slice(-400)}`))));
  });
}
