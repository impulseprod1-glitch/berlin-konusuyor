import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * Ses halkası: a ring that moves with the voice in the narrated morning video
 * (docs/superpowers/specs/2026-12-20-sesli-bulten-halka-design.md). The voice
 * is analysed once here (24 frequency bands and loudness per video frame);
 * the page draws the ring from that data in window.render(t). It needs no
 * word timings, so it works the same when Gemini reads without them.
 */

export interface VoiceBands {
  fps: number;
  /** Per frame, 24 bands from low to high, each 0–1. */
  bands: number[][];
  /** Per frame loudness, 0–1. */
  rms: number[];
}

export interface RingData extends VoiceBands {
  /** Video second at which the voice starts. */
  lead: number;
  /** Length of the voice. */
  seconds: number;
}

const BANDS = 24;
const N = 1024;

/** In-place radix-2 FFT; re/im of length N (a power of two). */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(a * k), wi = Math.sin(a * k);
        const p = i + k, q = p + len / 2;
        const xr = re[q]! * wr - im[q]! * wi, xi = re[q]! * wi + im[q]! * wr;
        re[q] = re[p]! - xr; im[q] = im[p]! - xi;
        re[p] = re[p]! + xr; im[p] = im[p]! + xi;
      }
    }
  }
}

const percentile = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]! : 0;
};
const round2 = (v: number) => Math.round(v * 100) / 100;

/** Mono PCM → bands and loudness per video frame, normalised to 0–1 (silence stays 0). */
export function voiceBands(pcm: Float32Array, sampleRate: number, fps: number): VoiceBands {
  const frames = Math.ceil((pcm.length / sampleRate) * fps);
  const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
  // Logarithmic band edges, 90–6000 Hz, as FFT bin ranges (at least one bin each).
  const bin = (hz: number) => Math.round((hz * N) / sampleRate);
  const edges = Array.from({ length: BANDS + 1 }, (_, k) => 90 * (6000 / 90) ** (k / BANDS));
  const ranges = edges.slice(0, -1).map((lo, k) => {
    const a = Math.max(1, bin(lo));
    return [a, Math.max(a + 1, bin(edges[k + 1]!))] as const;
  });
  const raw: number[][] = [];
  const loud: number[] = [];
  const re = new Float64Array(N), im = new Float64Array(N);
  for (let f = 0; f < frames; f++) {
    const c = Math.round((f / fps) * sampleRate) - N / 2;
    let sq = 0;
    for (let i = 0; i < N; i++) {
      const v = pcm[c + i] ?? 0;
      sq += v * v;
      re[i] = v * hann[i]!;
      im[i] = 0;
    }
    fft(re, im);
    raw.push(ranges.map(([a, b]) => {
      let sum = 0;
      for (let i = a; i < b; i++) sum += Math.hypot(re[i]!, im[i]!);
      return Math.log1p((sum / (b - a)) * 8);
    }));
    loud.push(Math.sqrt(sq / N));
  }
  // Each band against its own peak, but never against less than a share of the loudest:
  // a band the voice barely touches stays small instead of being blown up to full height.
  const floor = 0.35 * percentile(raw.flat(), 98);
  const top = Array.from({ length: BANDS }, (_, q) => Math.max(floor, percentile(raw.map((r) => r[q]!), 98)));
  const rmsTop = percentile(loud, 95);
  return {
    fps,
    bands: raw.map((r) => r.map((v, q) => (top[q]! > 1e-6 ? round2(Math.min(1, v / top[q]!)) : 0))),
    rms: loud.map((v) => (rmsTop > 1e-6 ? round2(Math.min(1, v / rmsTop)) : 0)),
  };
}

/** Decodes audio to mono float PCM with ffmpeg. */
export async function decodePcm(audio: Buffer, sampleRate = 16000, ext = 'mp3'): Promise<Float32Array> {
  const dir = await mkdtemp(join(tmpdir(), 'story-halka-'));
  try {
    const file = join(dir, `a.${ext}`);
    await writeFile(file, audio);
    const out = await new Promise<Buffer>((resolve, reject) => {
      const p = spawn('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(sampleRate), '-f', 'f32le', 'pipe:1'], { stdio: ['ignore', 'pipe', 'pipe'] });
      const chunks: Buffer[] = [];
      let err = '';
      p.stdout.on('data', (d: Buffer) => chunks.push(d));
      p.stderr.on('data', (d: Buffer) => (err += d.toString()));
      p.on('error', reject);
      p.on('close', (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`ffmpeg exited ${code}: ${err.slice(-300)}`))));
    });
    const copy = new Uint8Array(out.length - (out.length % 4));
    copy.set(out.subarray(0, copy.length));
    return new Float32Array(copy.buffer);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/* ---------- formats and placement ---------- */

/** A frame the ring is drawn on, with the strips Instagram covers. */
export interface Frame {
  width: number;
  height: number;
  /** Covered at the top and bottom (profile row, reply bar); 0 for a feed post. */
  safeTop: number;
  safeBottom: number;
}

export const FRAMES = {
  /** 9:16 story / reel. */
  story: { width: 1080, height: 1920, safeTop: 250, safeBottom: 340 },
  /** 4:5 feed post or carousel slide. */
  feed: { width: 1080, height: 1350, safeTop: 0, safeBottom: 0 },
} as const satisfies Record<string, Frame>;

/** Outer radius of the ring at scale 1 (furthest reach of the contours), and the free space kept around it. */
export const RING_RADIUS = 162;
export const RING_GAP = 40;
export const RING_MIN_SCALE = 0.6;
/** Kept for callers that think in story terms. */
export const SAFE_TOP = FRAMES.story.safeTop;

/** Where the ring sits and how big: centre in frame pixels, scale 1 = 324 px across. */
export interface RingPlace {
  cx: number;
  cy: number;
  scale: number;
  /** 0–1; 0 hides it. */
  alpha?: number;
}

/**
 * The ring centred between the frame's top safe strip and `bottom` (usually
 * the top edge of the text below it), at most `max` scale, smaller when the
 * room is short but never below RING_MIN_SCALE.
 */
export function ringFit(bottom: number, max = 1, frame: Frame = FRAMES.story): { cy: number; scale: number } {
  const room = bottom - frame.safeTop - 2 * RING_GAP;
  const scale = Math.max(RING_MIN_SCALE, Math.min(max, room / (2 * RING_RADIUS)));
  return { cy: Math.round((frame.safeTop + bottom) / 2), scale: Math.round(scale * 1000) / 1000 };
}

/** ringFit as page JavaScript `(bottom, max) => {cy, scale}` for a frame. */
export function ringFitJs(frame: Frame = FRAMES.story): string {
  return `((bottom,max)=>{const room=bottom-${frame.safeTop}-${2 * RING_GAP};const scale=Math.max(${RING_MIN_SCALE},Math.min(max,room/${2 * RING_RADIUS}));return {cy:Math.round((${frame.safeTop}+bottom)/2),scale:Math.round(scale*1000)/1000};})`;
}

/* ---------- page parts ---------- */

export interface RingParts {
  css: string;
  html: string;
  /** Defines window[`fn`](t, place); call it from the page's render(t) with the video time. */
  script: string;
  /** Global function name the script defines. */
  fn: string;
}

/**
 * Everything a page needs to draw the ring: CSS, two elements (an empty box
 * with the ring's bounds and a canvas, both positioned absolutely in the page) and the drawing
 * script. `data.lead` is the video second the voice starts at. `maxScale` is
 * the largest scale the caller will ask for (sizes the canvas); `id` lets two
 * rings share a page.
 */
export function ringParts(data: RingData, o: { id?: string; maxScale?: number; zIndex?: number } = {}): RingParts {
  const id = o.id ?? 'halka';
  const size = Math.ceil(2 * RING_RADIUS * (o.maxScale ?? 1.2)) + 8;
  const z = o.zIndex ?? 40;
  const fn = `__${id.replace(/\W/g, '_')}`;
  const css = `
#${id}-cam{position:absolute;box-sizing:border-box;z-index:${z};border-radius:50%;pointer-events:none}
#${id}{position:absolute;z-index:${z + 1};width:${size}px;height:${size}px;pointer-events:none}
`;
  const html = `<div id="${id}-cam"></div><canvas id="${id}" width="${size}" height="${size}"></canvas>`;
  const script = DRAW.replace('DATA', JSON.stringify(data)).replace('SIZE', String(size)).replace('getElementById(ID)', `getElementById(${JSON.stringify(id)})`).replace("getElementById(ID+'-cam')", `getElementById(${JSON.stringify(id + '-cam')})`).replace('window[NAME]', `window.${fn}`);
  return { css, html, script, fn };
}

/**
 * Drawing code, one ring per call of ringParts. DATA, SIZE, ID and NAME are
 * filled in there. place: {cx, cy, scale, alpha} in page pixels.
 *
 * One colour (the profile orange), no gloss: a flat core with five bars that
 * speak, and fine strands weaving around it. Each strand is a circle bent by
 * six sine waves, one per group of voice bands, so it stays smooth at any
 * loudness and never leaves RING_RADIUS.
 */
const DRAW = String.raw`{

const RD=DATA,BOX=SIZE,HB=BOX/2,cv=document.getElementById(ID),g=cv.getContext('2d'),cam=document.getElementById(ID+'-cam');
const lerp=(a,b,k)=>a+(b-a)*k,OR='240,120,56',INK='#1C2024';
// Six voice groups; fast attack, slow release, so shapes settle instead of flickering.
const GR=[],LD=[];{let p=new Array(6).fill(0),l=0;RD.bands.forEach((raw,i)=>{p=p.map((x,q)=>{const v=(raw[q*4]+raw[q*4+1]+raw[q*4+2]+raw[q*4+3])/4;return v>x?lerp(x,v,.5):lerp(x,v,.14);});GR.push(p);const r=RD.rms[i];l=r>l?lerp(l,r,.45):lerp(l,r,.12);LD.push(l);});}
const at=(arr,v,mix,zero)=>{if(v<0||v>=RD.seconds)return zero;const n=arr.length,p=v*RD.fps,i=Math.floor(p);return mix(arr[Math.min(n-1,i)],arr[Math.min(n-1,i+1)],p-i);};
window[NAME]=(t,place)=>{
  const cx=place.cx,cy=place.cy,sc=place.scale,alpha=place.alpha??1,v=t-RD.lead;
  // Fades to stillness over the last moments of the voice instead of stopping dead.
  const end=Math.max(0,Math.min(1,(RD.seconds-v)/.35));
  const gr=at(GR,v,(a,b,k)=>a.map((x,q)=>lerp(x,b[q],k)*end),[0,0,0,0,0,0]),ld=at(LD,v,(a,b,k)=>lerp(a,b,k)*end,0);
  cv.style.left=(cx-HB)+'px';cv.style.top=(cy-HB)+'px';cv.style.opacity=alpha;
  const gs=324*sc;Object.assign(cam.style,{width:gs+'px',height:gs+'px',left:(cx-gs/2)+'px',top:(cy-gs/2)+'px',opacity:alpha});
  g.clearRect(0,0,BOX,BOX);if(alpha<=0)return;
  g.save();g.translate(HB,HB);g.scale(sc,sc);
  const core=60+ld*3,breath=Math.sin(t*1.7)*1.5;
  // One closed voice line: a circle of radius base bent by the six groups.
  const line=(base,amp,ph,dir)=>{
    g.beginPath();
    for(let j=0;j<=240;j++){
      const a=j/240*Math.PI*2;let w=0;
      for(let m=0;m<6;m++)w+=gr[m]*[.55,.8,1,1,.85,.7][m]*Math.sin((m+3)*a+dir*t*(1.1+m*.3)*(m%2?-1:1)+ph*(m+1));
      const r=Math.min(158,Math.max(core+2,base+amp*w));
      j?g.lineTo(Math.cos(a)*r,Math.sin(a)*r):g.moveTo(Math.cos(a)*r,Math.sin(a)*r);
    }
    g.closePath();
  };
  // soft body, then fine strands that weave through each other
  const base=core+16+ld*17+breath;
  g.fillStyle='rgba('+OR+',.20)';line(base+5,7,0,1);g.fill();
  g.fillStyle='rgba('+OR+',.32)';line(base-5,5,.9,-1);g.fill();
  g.lineJoin='round';
  [[13,.8,1,1.6,.30],[11,1.7,-1,1.8,.45],[9,0,1,2.4,.85]].forEach(([amp,ph,dir,w,al],k)=>{line(base+9-k*2,amp,ph,dir);g.lineWidth=w;g.strokeStyle='rgba(243,243,241,'+al*(.35+.65*Math.min(1,ld*1.6))+')';g.stroke();});
  // core
  g.beginPath();g.arc(0,0,core,0,7);g.fillStyle='rgb('+OR+')';g.fill();
  // five bars, tallest in the middle
  g.fillStyle=INK;
  [3,1,0,2,4].forEach((q,i)=>{const h=11+[24,42,60,42,24][i]*Math.min(1,gr[q]*1.25);g.beginPath();g.roundRect((i-2)*15-4.5,-h/2,9,h,4.5);g.fill();});
  g.restore();
};
}
`;
