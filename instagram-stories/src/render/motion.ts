import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../config.ts';
import { animationArgs, audioOffsets, trackSeconds } from '../music.ts';
import { fontFaceCss } from './fonts.ts';
import { launchBrowser } from './render.ts';

/*
 * Animated stories. A scene is an HTML page whose elements carry their own
 * timing (data-w = on-screen window, data-ph = photo, data-bar = progress; see below).
 * The page exposes window.render(t); we step t frame by frame, take a JPEG of
 * each frame and pipe it straight into ffmpeg, which adds the brand music.
 * No video framework, no licence: the same Chrome that renders the photo slides.
 */

export interface MotionScene {
  name: string;
  seconds: number;
  /** Full HTML document from motionPage(). */
  html: string;
}

export interface AnimatedSlide {
  name: string;
  seconds: number;
  /** The last frame: Telegram preview and image fallback if Instagram rejects the video. */
  jpeg: Buffer;
  mp4: Buffer;
  /** data-box elements that overlap each other or leave the frame at the end. */
  overflow: string[];
}

/** Instagram draws its own header over the top 250 px and the reply bar over the bottom 340 px. */
export const SAFE_TOP = 250;
export const SAFE_BOTTOM = 340;
/** Top of the progress bars: the lowest thing on screen, just above the reply bar. */
export const BARS_Y = 1548;
/** Where the text block starts, under the photo. */
export const TEXT_Y = 1040;
export const ACCENT = '#FF5A3C';

/*
 * The look: a photo on the top half melting into OLED black, white Inter
 * below – the same family as the photo slides. The photo area is also where
 * a presenter can stand later.
 */
export const MOTION_CSS = `
:root{--accent:${ACCENT};--mute:rgba(255,255,255,.62)}
*{margin:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden}
body{font-family:Inter,sans-serif;color:#fff;background:#000;position:relative}
.n{font-variant-numeric:tabular-nums}
.photo{position:absolute;left:0;top:0;width:1080px;overflow:hidden}
.photo img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;transform-origin:50% 60%;opacity:0}
.shade-top{position:absolute;left:0;right:0;top:0;height:480px;background:linear-gradient(rgba(0,0,0,.78),rgba(0,0,0,.5) 55%,rgba(0,0,0,0))}
.hdr{position:absolute;left:90px;right:90px;top:258px;display:flex;justify-content:space-between;font-size:30px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 2px 18px rgba(0,0,0,.5)}
.hdr .brand{letter-spacing:.16em}
.slot{position:absolute;left:90px;right:90px}
.kick{font-size:36px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--accent)}
.head{font-weight:800;line-height:1.02;letter-spacing:-.025em}
.body{font-size:44px;font-weight:500;line-height:1.3;color:var(--mute)}
.body b{color:#fff;font-weight:700}
.bars{position:absolute;left:90px;right:90px;top:${BARS_Y}px;display:flex;gap:14px}
.bars i{flex:1;height:6px;border-radius:3px;background:rgba(255,255,255,.22);overflow:hidden;display:block}
.bars i b{display:block;height:100%;width:0;background:#fff}
.foot{position:absolute;left:90px;right:90px;top:${BARS_Y - 70}px;display:flex;justify-content:space-between;font-size:30px;font-weight:600;color:var(--mute)}
[data-w]{opacity:0}
`;

/*
 * Three kinds of motion, all driven by window.render(t, D):
 *  data-w="t0,t1"   a window: rises 36 px and sharpens in 0.7 s (expo-out) at t0,
 *                   lifts and fades in 0.35 s before t1. t0 ≤ 0 → fully there on
 *                   frame 0; t1 ≥ D → stays to the end.
 *  data-ph="t0,t1"  a photo: cross-fades in 0.5 s around t0 and drifts 7 % closer
 *                   while it is on screen.
 *  data-bar="t0,t1" a progress bar: its first child fills from t0 to t1.
 */
const MOTION_SCRIPT = `
const cl=v=>Math.max(0,Math.min(1,v)),ex=p=>p>=1?1:1-Math.pow(2,-10*p),io=p=>p<.5?16*p**5:1-Math.pow(-2*p+2,5)/2;
const span=e=>e.split(',').map(Number);
const W=[...document.querySelectorAll('[data-w]')],P=[...document.querySelectorAll('[data-ph]')],B=[...document.querySelectorAll('[data-bar]')];
window.render=(t,D)=>{
 for(const e of W){const [a,b]=span(e.dataset.w),s=e.style;
  const i=a<=0?1:ex(cl((t-a)/0.7)),o=b>=D?0:io(cl((t-b+0.35)/0.35));
  s.opacity=i*(1-o);s.transform='translateY('+(36*(1-i)-24*o)+'px)';s.filter=i<1?'blur('+(8*(1-i))+'px)':'none';}
 for(const e of P){const [a,b]=span(e.dataset.ph),s=e.style;
  s.opacity=a<=0?1:io(cl((t-a+0.25)/0.5));
  s.transform='scale('+(1+0.07*cl((t-Math.max(0,a-0.25))/(b-a+0.5)))+')';}
 for(const e of B){const [a,b]=span(e.dataset.bar);e.firstElementChild.style.width=(100*cl((t-a)/(b-a)))+'%';}
};
/* Boxes that leave the frame, or overlap a box of another group (boxes of one
   data-group take turns in the same place, so they never meet on screen). */
window.__overflow=()=>{
 const boxes=[...document.querySelectorAll('[data-box]')].map(e=>({n:e.dataset.box,g:e.dataset.group,r:e.getBoundingClientRect()}));
 const bad=new Set();
 for(const a of boxes){
  if(a.r.top<${SAFE_TOP}||a.r.left<0||a.r.bottom>${1920 - SAFE_BOTTOM}||a.r.right>1080)bad.add(a.n);
  for(const b of boxes)if(a!==b&&(!a.g||a.g!==b.g)&&a.r.left<b.r.right&&b.r.left<a.r.right&&a.r.top<b.r.bottom&&b.r.top<a.r.bottom)bad.add(a.n);
 }
 return [...bad];
};
`;

export type Span = [number, number];

/** n back-to-back windows of `step` seconds from `start`; the first one starts at 0 so it is there on frame 0. */
export function windows(n: number, start: number, step: number): Span[] {
  return Array.from({ length: n }, (_, i) => [i === 0 ? 0 : start + i * step, start + (i + 1) * step] as Span);
}

export const spanAttr = ([a, b]: Span) => `${a.toFixed(2)},${b.toFixed(2)}`;

/** The largest size whose length limit the text fits under, else `min`. */
export function fitSize(text: string, steps: [maxLen: number, px: number][], min: number): number {
  return steps.find(([max]) => [...text].length <= max)?.[1] ?? min;
}

/** Photos on the top `height` px, each on screen for its span, melting into black at the bottom. */
export function photoLayer(photos: { src: string; span: Span }[], height = 1180): string {
  const imgs = photos.map((p) => `<img data-ph="${spanAttr(p.span)}" src="${p.src}" alt="">`).join('');
  return `<div class="photo" style="height:${height}px">${imgs}</div><div class="shade-top"></div>` +
    `<div style="position:absolute;left:0;right:0;top:${height - 560}px;height:${562}px;background:linear-gradient(rgba(0,0,0,0),#000 92%)"></div>`;
}

/** Series label left (already escaped HTML), brand right. No rule under the brand. */
export function storyHeader(left: string): string {
  return `<div class="hdr"><span>${left}</span><span class="brand">Berlin Konuşuyor</span></div>`;
}

export function progressBars(spans: Span[]): string {
  return `<div class="bars">${spans.map((s) => `<i data-bar="${spanAttr(s)}"><b></b></i>`).join('')}</div>`;
}

export function motionPage(body: string, css = ''): string {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}${MOTION_CSS}${css}</style></head><body>${body}<script>${MOTION_SCRIPT}</script></body></html>`;
}

/** Renders every scene to an MP4; the music runs on from one scene to the next. */
export async function renderAnimated(scenes: MotionScene[], track: string | null, fps = config.animation.fps): Promise<AnimatedSlide[]> {
  const offsets = track ? audioOffsets(scenes.map((s) => s.seconds), await trackSeconds(track)) : [];
  const browser = await launchBrowser();
  const dir = await mkdtemp(join(tmpdir(), 'story-motion-'));
  try {
    const slides: AnimatedSlide[] = [];
    for (const [i, scene] of scenes.entries()) {
      // A fresh page per scene: the scene script declares its own constants.
      const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
      await page.setContent(scene.html, { waitUntil: 'load' });
      await page.evaluate('document.fonts.ready');
      const out = join(dir, `${i}.mp4`);
      const ffmpeg = spawn('ffmpeg', animationArgs({ fps, duration: scene.seconds, track, offset: offsets[i] ?? 0, out }), {
        stdio: ['pipe', 'ignore', 'pipe'],
      });
      let stderr = '';
      ffmpeg.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
      const done = new Promise<void>((resolve, reject) => {
        ffmpeg.on('error', reject);
        ffmpeg.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}: ${stderr.slice(-300)}`))));
      });
      const frames = Math.round(fps * scene.seconds);
      for (let f = 0; f < frames; f++) {
        await page.evaluate(`window.render(${f / fps}, ${scene.seconds})`);
        const jpeg = await page.screenshot({ type: 'jpeg', quality: 92 });
        if (!ffmpeg.stdin.write(jpeg)) await new Promise((r) => ffmpeg.stdin.once('drain', r));
      }
      ffmpeg.stdin.end();
      await done;
      await page.evaluate(`window.render(${scene.seconds}, ${scene.seconds})`);
      const overflow = (await page.evaluate('window.__overflow()')) as string[];
      const jpeg = await page.screenshot({ type: 'jpeg', quality: 92 });
      await page.close();
      slides.push({ name: scene.name, seconds: scene.seconds, jpeg, mp4: await readFile(out), overflow });
    }
    return slides;
  } finally {
    await browser.close();
    await rm(dir, { recursive: true, force: true });
  }
}
