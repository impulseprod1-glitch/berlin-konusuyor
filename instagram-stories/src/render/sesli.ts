import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Visual } from '../animasyon.ts';
import { config } from '../config.ts';
import { turkishDate } from '../time.ts';
import type { Place } from '../gorunum.ts';
import type { Icon } from '../weather.ts';
import { fontFaceCss } from './fonts.ts';
import { FRAMES, ringFitJs, ringParts, type RingData } from './halka.ts';
import { degrees, iconSvg } from './hava.ts';
import { launchBrowser } from './render.ts';
import { photoDataUri } from './templates.ts';

/*
 * Sesli sabah bülteni, drawn as one timed page: a full-screen photo per
 * story with a slow Ken Burns move, a large headline, and the sentence being
 * read as the only running text (karaoke: the word being read lights up).
 * The page exposes window.render(t); Chrome takes every frame (as in
 * motion.ts) and ffmpeg lays the voice and the ducked music under it.
 *
 * Look (chosen from three samples): full-bleed photo, dark gradient at the
 * bottom, headline low, subtitle under it.
 */

export interface CardText {
  title: string;
  /** Small label: which edition this is, or when the next one comes. */
  pill: string;
}
export interface SceneOpen extends CardText {
  kind: 'open';
  start: number;
  end: number;
  /** Pool path of a photo; none → dark background. */
  image?: string;
  isoDate: string;
  weather?: { lead: number; icon: Icon; condition: string };
}
export interface SceneStory {
  kind: 'story';
  start: number;
  end: number;
  image?: string;
  /** Without `image`: a calm view for the background (every look but 'maket'). */
  backdrop?: string;
  title: string;
  /** "Berlin · Ulaşım" */
  label: string;
  index: number;
  total: number;
  sources: string[];
  /** Animated graphic; only the animated videos (bulten.ts, durak.ts) draw it. */
  visual?: Visual;
  /** The lead story's one line before the greeting. */
  hook?: boolean;
  /** Stop of the evening flight over the city model (bulten.ts). */
  place?: Place;
}
export interface SceneClose extends CardText {
  kind: 'close';
  start: number;
  end: number;
  /** A rendered sponsor slide (JPEG) shown instead of the brand card. */
  jpeg?: Buffer;
}
export type Scene = SceneOpen | SceneStory | SceneClose;

export interface Line {
  start: number;
  end: number;
  words: { text: string; start: number; end: number }[];
}

/**
 * Typeface pairs for the video: headline (`head`) and subtitle (`body`).
 * `config.sabah.font` picks one. A face outside src/render/fonts.ts needs
 * its @fontsource package added there before it can be chosen.
 */
export interface FontPair {
  head: string;
  body: string;
  weight: number;
  /** Letter spacing of the headline. */
  tracking: string;
  /** Size relative to the Fraunces layout (condensed faces run larger). */
  scale?: number;
  upper?: boolean;
}

export const FONTS: Record<string, FontPair> = {
  fraunces: { head: 'Fraunces', body: 'Inter', weight: 650, tracking: '-.025em' },
  'inter-tight': { head: 'Inter Tight', body: 'Inter', weight: 700, tracking: '-.03em' },
};

const fontVars = (f: FontPair) =>
  `:root{--head:'${f.head}';--body:'${f.body}';--head-weight:${f.weight};--head-tracking:${f.tracking};--head-scale:${f.scale ?? 1};--head-case:${f.upper ? 'uppercase' : 'none'}}`;

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
:root{--accent:#D63F27;--paper:#F3EFE6;--ink:#141413;--ink-soft:#33312C}
*{margin:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden;background:#0c0c0e;font-family:var(--body),sans-serif;color:#fff}
.scene{position:absolute;inset:0;opacity:0;overflow:hidden}
.photo{position:absolute;inset:-2%;background-size:cover;background-position:center;will-change:transform}
.plain{position:absolute;inset:0;background:radial-gradient(120% 80% at 30% 20%,#2a2622 0%,#121110 60%,#0c0c0e 100%)}
.grad{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,8,10,.55) 0%,rgba(8,8,10,0) 14%,rgba(8,8,10,0) 42%,rgba(8,8,10,.55) 60%,rgba(8,8,10,.92) 76%,rgba(8,8,10,.97) 100%)}
.top{position:absolute;left:90px;right:90px;top:200px;display:flex;justify-content:space-between;align-items:baseline;font-weight:700;font-size:27px;letter-spacing:.16em;text-transform:uppercase;text-shadow:0 1px 14px rgba(0,0,0,.45)}
.top .n{letter-spacing:.04em;font-variant-numeric:tabular-nums}
.credit{margin-top:26px;font-weight:500;font-size:24px;letter-spacing:.01em;color:rgba(255,255,255,.66)}
.open .grad{background:linear-gradient(180deg,rgba(8,8,10,.55) 0%,rgba(8,8,10,.2) 18%,rgba(8,8,10,.35) 38%,rgba(8,8,10,.85) 58%,rgba(8,8,10,.96) 75%,rgba(8,8,10,.98) 100%)}
.open .block{bottom:540px}
.block{position:absolute;left:90px;right:90px;text-align:center}
.label{display:inline-flex;align-items:center;gap:14px;margin-bottom:26px;font-weight:700;font-size:28px;letter-spacing:.12em;text-transform:uppercase;color:rgba(255,255,255,.92)}
.label i{width:44px;height:5px;background:var(--accent)}
.title{font-family:var(--head),serif;font-weight:var(--head-weight);font-size:calc(96px * var(--head-scale));line-height:1.02;letter-spacing:var(--head-tracking);text-wrap:balance;text-transform:var(--head-case);font-variation-settings:'opsz' 96}
.title .dot{color:var(--accent)}
.cap{position:absolute;left:70px;right:70px;top:1440px;height:180px;display:flex;align-items:center;justify-content:center;text-align:center}
.cap .line{position:absolute;max-width:940px;font-weight:650;font-size:50px;line-height:1.25;letter-spacing:-.005em;opacity:0;text-shadow:0 2px 16px rgba(0,0,0,.55)}
.cap .w{color:rgba(255,255,255,.55);transition:none}
.cap .w.on{color:#fff}
.cap .w.now{color:#fff;background:var(--accent);border-radius:8px;box-shadow:0 0 0 6px var(--accent)}
.cap.plainlines .w{color:#fff}
/* opening card */
.open .hello{font-family:var(--head),serif;font-weight:var(--head-weight);font-size:calc(150px * var(--head-scale));line-height:.94;letter-spacing:var(--head-tracking);text-transform:var(--head-case)}
.open .hello .dot{color:var(--accent)}
.open .date{margin-top:40px;font-weight:600;font-size:36px;letter-spacing:.02em;color:rgba(255,255,255,.86)}
.open .date b{color:var(--accent);font-weight:800;letter-spacing:.14em;text-transform:uppercase;margin-right:16px}
.open .wx{display:flex;align-items:center;justify-content:center;gap:30px;margin-top:70px}
.open .temp{font-weight:800;font-size:200px;line-height:.85;letter-spacing:-.06em;font-variant-numeric:tabular-nums}
.open .temp .deg{font-weight:500;font-size:.5em;vertical-align:.75em;letter-spacing:0}
.open .temp .minus{display:inline-block;width:.34em;height:.07em;margin:0 .06em .3em 0;vertical-align:middle;background:currentColor}
.open .cond{font-weight:650;font-size:44px;color:rgba(255,255,255,.9)}
/* closing card */
.close{background:var(--paper);color:var(--ink)}
.close .mark{position:absolute;left:90px;right:90px;top:640px}
.close .bar{width:110px;height:10px;background:var(--accent);margin-bottom:56px}
.close .name{font-family:var(--head),serif;font-weight:var(--head-weight);font-size:calc(132px * var(--head-scale));line-height:.96;letter-spacing:var(--head-tracking);text-transform:var(--head-case)}
.close .handle{margin-top:44px;font-weight:700;font-size:52px;letter-spacing:-.01em;color:var(--accent)}
.close .next{margin-top:26px;font-weight:500;font-size:36px;color:var(--ink-soft)}
.close .sponsor{position:absolute;inset:0;background-size:cover;background-position:center}
.close .cap .line{text-shadow:none}
.close .cap .w{color:rgba(20,20,19,.45)}
.close .cap .w.on,.close .cap.plainlines .w{color:var(--ink)}
.close .cap .w.now{color:#fff}
.story .block{bottom:540px}
`;

/* Ken Burns and cross-fades; words light up as they are read. Kept small: it runs once per frame. */
const SCRIPT = `
const cl=v=>Math.max(0,Math.min(1,v)),io=p=>p<.5?2*p*p:1-Math.pow(-2*p+2,2)/2,ex=p=>p>=1?1:1-Math.pow(2,-9*p);
const X=+document.body.dataset.x;
const scenes=[...document.querySelectorAll('.scene')];
const lines=[...document.querySelectorAll('.cap .line')];
window.render=(t)=>{
 scenes.forEach((s,i)=>{
  const a=+s.dataset.a,b=+s.dataset.b;
  const vis=t<a?0:(i===0?1:io(cl((t-a)/X)));
  s.style.opacity=t>b+X?0:vis;
  s.style.zIndex=i;
  const p=cl((t-a)/(b-a+X));
  const ph=s.querySelector('.photo');
  if(ph){const dir=i%2?1:-1;ph.style.transform='scale('+(1.04+0.07*p)+') translate('+(dir*1.6*p)+'%,'+(-1.2*p)+'%)';}
  const bl=s.querySelector('.block');
  if(bl){const q=ex(cl((t-a-0.15)/0.7));bl.style.opacity=q;bl.style.transform='translateY('+(28*(1-q))+'px)';}
 });
 for(const l of lines){
  const a=+l.dataset.a,b=+l.dataset.b;
  l.style.opacity=t<a-0.08||t>b+0.08?0:Math.min(cl((t-a+0.08)/0.12),cl((b+0.08-t)/0.12));
  for(const w of l.children){const ws=+w.dataset.a,we=+w.dataset.b;w.className='w'+(t>=we?' on':t>=ws?' now':'');}
 }
 if(window.__follow)window.__follow(t,scenes,X,io,cl);
};
`;

const tempHtml = (n: number) => `${n < 0 ? '<span class="minus"></span>' : ''}${Math.abs(Math.round(n))}<span class="deg">°</span>`;

const photo = (image?: string) => (image ? `<div class="photo" style="background-image:url('${photoDataUri(image)}')"></div>` : '<div class="plain"></div>');

function linesHtml(lines: Line[], karaoke: boolean): string {
  return `<div class="cap${karaoke ? '' : ' plainlines'}">${lines
    .map(
      (l) =>
        `<div class="line" data-a="${l.start.toFixed(3)}" data-b="${l.end.toFixed(3)}">${l.words
          .map((w) => `<span class="w" data-a="${(karaoke ? w.start : -1).toFixed(3)}" data-b="${(karaoke ? w.end : -1).toFixed(3)}">${esc(w.text)}</span>`)
          .join(' ')}</div>`,
    )
    .join('')}</div>`;
}

function sceneHtml(s: Scene, lines: Line[], karaoke: boolean): string {
  const own = lines.filter((l) => l.start >= s.start - 0.01 && l.start < s.end);
  const caps = linesHtml(own, karaoke);
  const times = `data-a="${s.start.toFixed(3)}" data-b="${s.end.toFixed(3)}"`;
  if (s.kind === 'open') {
    const { date, weekday } = turkishDate(s.isoDate);
    const wx = s.weather
      ? `<div class="wx"><span class="temp">${tempHtml(s.weather.lead)}</span>${iconSvg(s.weather.icon, 190)}</div><p class="cond">${esc(s.weather.condition)} · Berlin</p>`
      : '';
    return `<section class="scene open" ${times}>${photo(s.image)}<div class="grad"></div>
      <header class="top"><span>${esc(config.brand.wordmark)}</span><span>${esc(s.pill)}</span></header>
      <div class="block"><h1 class="hello">${esc(s.title).replace(/ (?=\S+$)/, '<br>')}<span class="dot">.</span></h1>
      <p class="date"><b>${esc(weekday)}</b>${esc(date)}</p>${wx}</div>${caps}</section>`;
  }
  if (s.kind === 'close') {
    const body = s.jpeg
      ? `<div class="sponsor" style="background-image:url('data:image/jpeg;base64,${s.jpeg.toString('base64')}')"></div>`
      : `<div class="mark"><div class="bar"></div><p class="name">Berlin<br>Konuşuyor<span style="color:var(--accent)">.</span></p><p class="handle">${esc(config.brand.handle)}</p><p class="next">${esc(s.pill)}</p></div>`;
    return `<section class="scene close" ${times}>${body}${caps}</section>`;
  }
  const head = `<header class="top"><span>${esc(config.brand.wordmark)}</span><span class="n">${String(s.index + 1).padStart(2, '0')} / ${String(s.total).padStart(2, '0')}</span></header>
`;
  const credit = `<p class="credit">Kaynak: ${esc(s.sources.join(' · '))} · Yapay zekâ destekli</p>`;
  const block = `<div class="block"><p class="label"><i></i>${esc(s.label)}</p><h2 class="title">${esc(s.title)}</h2>${credit}</div>`;
  return `<section class="scene story" ${times}>${photo(s.image)}<div class="grad"></div>${head}${block}${caps}</section>`;
}

/**
 * The whole video as one page. With `ring`, the voice ring (halka.ts) sits
 * above the scenes, centred between the top safe area and each scene's text.
 */
/**
 * The ring follows the scenes: each scene's text block is measured once and
 * the ring sits between the top safe strip and it (ringFit); it slides with
 * the cross-fade and fades out on the closing card.
 */
function followScript(fn: string): string {
  return `{const FIT=${ringFitJs(FRAMES.story)},lerp=(a,b,k)=>a+(b-a)*k;let place=null;
window.__follow=(t,scenes,X,io,cl)=>{
 if(!place){place=scenes.map(s=>{if(s.classList.contains('close'))return null;const bl=s.querySelector('.block');return {...FIT(bl?bl.offsetTop:1300,s.classList.contains('open')?1.15:1),alpha:1};});
  place=place.map((p,i)=>p||{...(place.slice(0,i).reverse().find(Boolean)||{cy:640,scale:1}),alpha:0});}
 let i=0;scenes.forEach((s,j)=>{if(t>=+s.dataset.a)i=j;});
 const k=i===0?1:io(cl((t-+scenes[i].dataset.a)/X)),P=place[Math.max(0,i-1)],Q=place[i];
 window.${fn}(t,{cx:540,cy:lerp(P.cy,Q.cy,k),scale:lerp(P.scale,Q.scale,k),alpha:lerp(i===0?Q.alpha:P.alpha,Q.alpha,k)});
};}`;
}

export function videoPage(o: { scenes: Scene[]; lines: Line[]; karaoke: boolean; crossfade?: number; font?: FontPair; fontCss?: string; ring?: RingData }): string {
  const x = o.crossfade ?? config.sabah.crossfadeSeconds;
  const font = o.font ?? FONTS[config.sabah.font] ?? FONTS.fraunces!;
  const ring = o.ring ? ringParts(o.ring, { maxScale: 1.15 }) : null;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}${o.fontCss ?? ''}${fontVars(font)}${CSS}${ring?.css ?? ''}</style></head><body data-x="${x}">${o.scenes
    .map((s) => sceneHtml(s, o.lines, o.karaoke))
    .join('')}${ring?.html ?? ''}<script>${ring ? ring.script + followScript(ring.fn) : ''}${SCRIPT}</script></body></html>`;
}

/** Every frame of the page → silent H.264. */
export async function renderPage(html: string, seconds: number, out: string, fps = config.narration.fps): Promise<void> {
  // Drawing keeps one core busy per browser, so several take turns, frame by frame; one core stays for ffmpeg.
  const browsers = await Promise.all(Array.from({ length: Math.min(4, Math.max(1, availableParallelism() - 1)) }, launchBrowser));
  try {
    const pages = await Promise.all(
      browsers.map(async (browser) => {
        const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
        await page.setContent(html, { waitUntil: 'load' });
        await page.evaluate('document.fonts.ready');
        return page;
      }),
    );
    // The rate limit keeps a minute under 40 MB; Telegram takes 50.
    const ff = spawn(
      'ffmpeg',
      ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-maxrate', '5M', '-bufsize', '10M', '-pix_fmt', 'yuv420p', '-r', String(fps), out],
      { stdio: ['pipe', 'ignore', 'pipe'] },
    );
    let err = '';
    ff.stderr.on('data', (d: Buffer) => (err += d.toString()));
    const done = new Promise<void>((resolve, reject) => {
      ff.on('error', reject);
      ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${err.slice(-300)}`))));
    });
    const frames = Math.round(fps * seconds);
    for (let f = 0; f < frames; f += pages.length) {
      const jpegs = await Promise.all(
        pages.slice(0, frames - f).map(async (page, k) => {
          await page.evaluate(`window.render(${(f + k) / fps})`);
          return page.screenshot({ type: 'jpeg', quality: 90 });
        }),
      );
      for (const jpeg of jpegs) if (!ff.stdin.write(jpeg)) await new Promise((r) => ff.stdin.once('drain', r));
    }
    ff.stdin.end();
    await done;
  } finally {
    await Promise.all(browsers.map((b) => b.close()));
  }
}

/** Voice from `lead` seconds, music ducked under it, the mix at −16 LUFS. */
export function mixArgs(o: { video: string; voice: string; lead: number; track: string | null; total: number; out: string; musicVolume?: number }): string[] {
  const ms = Math.round(o.lead * 1000);
  const f = [`[1:a]aresample=44100,aformat=channel_layouts=stereo,adelay=${ms}|${ms},apad[voice]`];
  if (o.track) {
    f.push('[voice]asplit=2[vmix][vkey]');
    f.push(
      `[2:a]aresample=44100,aformat=channel_layouts=stereo,volume=${o.musicVolume ?? config.narration.musicVolume},afade=t=in:st=0:d=0.8,afade=t=out:st=${Math.max(0, o.total - 1.5).toFixed(3)}:d=1.5[music]`,
    );
    f.push('[music][vkey]sidechaincompress=threshold=0.03:ratio=8:attack=15:release=450[bed]');
    f.push('[bed][vmix]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-16:TP=-1.5:LRA=11[aout]');
  } else f.push('[voice]loudnorm=I=-16:TP=-1.5:LRA=11[aout]');
  return [
    '-y', '-loglevel', 'error',
    '-i', o.video, '-i', o.voice,
    ...(o.track ? ['-stream_loop', '-1', '-i', o.track] : []),
    '-filter_complex', f.join(';'),
    '-map', '0:v', '-map', '[aout]',
    '-t', o.total.toFixed(3),
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2',
    '-movflags', '+faststart', o.out,
  ];
}

export async function tmpDir<T>(fn: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'story-sesli-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export { readFile };
