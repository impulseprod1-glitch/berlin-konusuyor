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
 * timing (data-in = start second, data-d = duration, data-k = kind of motion).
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

export const MOTION_CSS = `
:root{--ink:#141413;--ink-soft:#33312C;--paper:#F3EFE6;--paper-deep:#E8E2D5;--mute:#8A8377;--accent:#D63F27;--num:'Big Shoulders Display','Inter',sans-serif}
.n{font-family:var(--num);font-weight:800;letter-spacing:.01em;font-variant-numeric:lining-nums tabular-nums;font-size:1.18em;line-height:1}
*{margin:0;box-sizing:border-box}
html,body{width:1080px;height:1920px;overflow:hidden}
body{transform-origin:50% 40%;font-family:Inter,sans-serif;color:var(--ink);
 background:linear-gradient(180deg,var(--paper) 0%,var(--paper) 58%,#E7E0D2 100%);
 padding:250px 90px 340px;display:flex;flex-direction:column;position:relative}
.top{display:flex;justify-content:space-between;align-items:center;font-size:30px;font-weight:700;letter-spacing:.14em;text-transform:uppercase}
.top .seri{color:var(--accent)}
.top .brand{font-family:Fraunces;letter-spacing:0;text-transform:none;font-size:36px}
.foot{margin-top:auto;display:flex;justify-content:space-between;font-size:30px;color:var(--mute);font-weight:600}
[data-in]{opacity:0}
`;

/*
 * Easing: expo-out for arrivals (fast, then a long soft landing), quint
 * in-out for wipes and lines. Every element also loses an 8px blur as it
 * arrives, and the whole page drifts 1.5 % closer over the scene.
 */
const MOTION_SCRIPT = `
const cl=v=>Math.max(0,Math.min(1,v)),ex=p=>p>=1?1:1-Math.pow(2,-10*p),io=p=>p<.5?16*p**5:1-Math.pow(-2*p+2,5)/2;
const els=[...document.querySelectorAll('[data-in]')];
window.render=(t,D)=>{
 document.body.style.transform='scale('+(1+0.015*cl(t/D))+')';
 for(const e of els){
  const t0=+e.dataset.in,d=+(e.dataset.d||1),k=e.dataset.k,y=+(e.dataset.y||40),r=cl((t-t0)/d),s=e.style;
  if(k==='clip'){const q=io(r);s.opacity=r>0?1:0;s.clipPath='inset(-10% '+(100*(1-q))+'% -10% 0)';}
  else if(k==='line'){s.opacity=r>0?1:0;s.transform='scaleY('+io(r)+')';}
  else if(k==='dot'){const q=ex(r);s.opacity=q;s.transform='scale('+(0.6+0.4*q)+')';s.background=r>0.3?'var(--accent)':'var(--paper)';}
  else if(k==='fade'){s.opacity=(+(e.dataset.o||1))*io(r);}
  else if(k==='pulse'){s.opacity=t<t0?0:0.6+0.4*Math.sin((t-t0)*2.4);}
  else if(k==='word'){const q=io(r);s.opacity=q;s.filter='blur('+(5*(1-q))+'px)';}
  else if(k==='bubble'){const q=ex(r),fl=Math.sin((t-t0)*0.9+t0)*3*cl((t-t0-1.2));
   s.opacity=q;s.transform='translateY('+(40*(1-q)+fl)+'px) scale('+(0.965+0.035*q)+')';s.filter='blur('+(6*(1-q))+'px)';}
  else{const q=ex(r);s.opacity=q;s.transform='translateY('+(y*(1-q))+'px)';s.filter='blur('+(8*(1-q))+'px)';}
 }
};
/* Always-visible elements (data-m): they are on screen from frame 0 and only move.
   float: bobs gently.
   train: rides between stops (data-stops "y1,y2,…" px, data-at "t1,t2,…" s; 0.8 s per ride).
   focus: full strength while it is its turn (data-from…data-to) and after data-end, dimmed otherwise. */
const ms=[...document.querySelectorAll('[data-m]')];
const baseRender=window.render;
window.render=(t,D)=>{
 baseRender(t,D);
 for(const e of ms){
  const s=e.style,m=e.dataset.m;
  if(m==='train'){
   const ys=e.dataset.stops.split(',').map(Number),ts=e.dataset.at.split(',').map(Number);let y=ys[0];
   for(let i=1;i<ys.length;i++){const r=cl((t-ts[i])/0.8);if(r>0)y=ys[i-1]+(ys[i]-ys[i-1])*io(r);}
   s.transform='translateY('+y+'px)';
  }else if(m==='float'){
   s.transform='translateY('+(Math.sin(t*1.6)*10)+'px)';
  }else if(m==='focus'){
   const f=+e.dataset.from,to=+e.dataset.to,up=f<=0?1:cl((t-f)/0.4),down=1-cl((t-to)/0.4);
   s.opacity=0.32+0.68*Math.max(Math.min(up,down),cl((t-(+e.dataset.end))/0.4));
  }
 }
};
window.__overflow=()=>{
 const boxes=[...document.querySelectorAll('[data-box]')].map(e=>({n:e.dataset.box,r:e.getBoundingClientRect()}));
 const bad=new Set();
 for(const a of boxes){
  if(a.r.top<0||a.r.left<0||a.r.bottom>1920||a.r.right>1080)bad.add(a.n);
  for(const b of boxes)if(a!==b&&a.r.left<b.r.right&&b.r.left<a.r.right&&a.r.top<b.r.bottom&&b.r.top<a.r.bottom)bad.add(a.n);
 }
 return [...bad];
};
`;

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
