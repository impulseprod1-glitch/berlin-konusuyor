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
  /** 0–1; 1 draws it dark, for a light background. */
  koyu?: number;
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
 * filled in there. place: {cx, cy, scale, alpha, koyu} in page pixels; koyu
 * (0–1) turns the threads dark for a light background.
 *
 * Silk threads: fine closed lines woven into one ribbon, pearl white with a
 * touch of gold that travels slowly around it. Each thread is a circle bent
 * by sine waves, one per group of voice bands, so the ribbon stays smooth at
 * any loudness and never leaves RING_RADIUS. In silence it only breathes.
 */
const DRAW = String.raw`{

const RD=DATA,BOX=SIZE,HB=BOX/2,cv=document.getElementById(ID),g=cv.getContext('2d'),cam=document.getElementById(ID+'-cam');
const lerp=(a,b,k)=>a+(b-a)*k,INCI='255,253,248',GUMUS='214,220,230',ALTIN='236,186,84',N=36;
// Six voice groups; fast attack, slow release, so shapes settle instead of flickering.
const GR=[],LD=[];{let p=new Array(6).fill(0),l=0;RD.bands.forEach((raw,i)=>{p=p.map((x,q)=>{const v=(raw[q*4]+raw[q*4+1]+raw[q*4+2]+raw[q*4+3])/4;return v>x?lerp(x,v,.45):lerp(x,v,.13);});GR.push(p);const r=RD.rms[i];l=r>l?lerp(l,r,.4):lerp(l,r,.11);LD.push(l);});}
const at=(arr,v,mix,zero)=>{if(v<0||v>=RD.seconds)return zero;const n=arr.length,p=v*RD.fps,i=Math.floor(p);return mix(arr[Math.min(n-1,i)],arr[Math.min(n-1,i+1)],p-i);};
window[NAME]=(t,place)=>{
  const cx=place.cx,cy=place.cy,sc=place.scale,alpha=place.alpha??1,koyu=place.koyu??0,v=t-RD.lead;
  // Fades to stillness over the last moments of the voice instead of stopping dead.
  const end=Math.max(0,Math.min(1,(RD.seconds-v)/.35));
  const gr=at(GR,v,(a,b,k)=>a.map((x,q)=>lerp(x,b[q],k)*end),[0,0,0,0,0,0]),ld=at(LD,v,(a,b,k)=>lerp(a,b,k)*end,0);
  cv.style.left=(cx-HB)+'px';cv.style.top=(cy-HB)+'px';cv.style.opacity=alpha;
  const gs=324*sc;Object.assign(cam.style,{width:gs+'px',height:gs+'px',left:(cx-gs/2)+'px',top:(cy-gs/2)+'px',opacity:alpha});
  g.clearRect(0,0,BOX,BOX);if(alpha<=0)return;
  g.save();g.translate(HB,HB);g.scale(sc,sc);
  // A soft shade keeps the threads clear on a bright photo.
  if(koyu<1){const q=g.createRadialGradient(0,0,0,0,0,160);q.addColorStop(0,'rgba(28,32,36,0)');q.addColorStop(.36,'rgba(28,32,36,.05)');q.addColorStop(.66,'rgba(28,32,36,.34)');q.addColorStop(1,'rgba(28,32,36,0)');g.globalAlpha=1-koyu;g.fillStyle=q;g.beginPath();g.arc(0,0,160,0,7);g.fill();}
  const L=[];
  for(let k=0;k<N;k++){
    const f=k/(N-1),p=new Path2D();
    for(let j=0;j<=200;j++){
      const a=j/200*Math.PI*2;let w=0;
      for(let m=0;m<5;m++)w+=(.17+gr[m]*.95)*[1,.8,.7,.55,.4][m]*Math.sin((m+2)*a+t*(.8+m*.3)*(m%2?-1:1)+f*2.6*(m%2?-1:1.4));
      const r=Math.max(20,Math.min(158,94+ld*12+w*19*(.35+f*.9)+12*(f-.5)*Math.sin(2*a-t*.6)));
      j?p.lineTo(Math.cos(a)*r,Math.sin(a)*r):p.moveTo(Math.cos(a)*r,Math.sin(a)*r);
    }
    p.closePath();L.push(p);
  }
  // Small in the corner, the threads are drawn a little stronger.
  g.lineWidth=1.3*Math.pow(Math.min(1,sc),-.4);
  if(koyu<1){
    // Two soft arcs of gold; every third thread stays pure pearl, so the gold shimmers instead of filling.
    const inci=g.createConicGradient(t*.25,0,0),altin=g.createConicGradient(t*.25,0,0);
    [[0,INCI],[.3,GUMUS],[.55,INCI],[.8,GUMUS],[1,INCI]].forEach(([p,c])=>inci.addColorStop(p,'rgb('+c+')'));
    [[0,INCI],[.06,INCI],[.16,ALTIN],[.24,ALTIN],[.36,INCI],[.58,GUMUS],[.68,ALTIN],[.8,INCI],[1,INCI]].forEach(([p,c])=>altin.addColorStop(p,'rgb('+c+')'));
    g.globalAlpha=(1-koyu)*(.5+.35*ld);
    L.forEach((p,k)=>{g.strokeStyle=k%3===1?inci:altin;g.stroke(p);});
  }
  if(koyu>0){g.globalAlpha=koyu*(.4+.35*ld);g.strokeStyle='#1C2024';L.forEach(p=>g.stroke(p));}
  g.restore();
};
}
`;
