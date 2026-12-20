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

/* ---------- placement ---------- */

/** Instagram covers the top 250 px and the bottom 340 px of a story. */
export const SAFE_TOP = 250;
/** Outer radius of the ring at scale 1 (glass edge), and the free space kept around it. */
export const RING_RADIUS = 162;
export const RING_GAP = 40;
export const RING_MIN_SCALE = 0.6;

/**
 * Where the ring sits in a scene, given the top edge of the scene's text
 * block: centred between the safe area and the block, at most `max` scale,
 * smaller when the space is short. Plain JS, also run inside the page.
 */
export function ringFit(blockTop: number, max: number): { cy: number; scale: number } {
  const room = blockTop - SAFE_TOP - 2 * RING_GAP;
  const scale = Math.max(RING_MIN_SCALE, Math.min(max, room / (2 * RING_RADIUS)));
  return { cy: Math.round((SAFE_TOP + blockTop) / 2), scale: Math.round(scale * 1000) / 1000 };
}

/* ---------- page parts ---------- */

export const RING_CSS = `
#halka-cam{position:absolute;z-index:40;border-radius:50%;pointer-events:none;backdrop-filter:blur(26px) saturate(1.6) brightness(.62);-webkit-backdrop-filter:blur(26px) saturate(1.6) brightness(.62);background:rgba(14,10,18,.22);border:1.5px solid rgba(255,255,255,.16);box-shadow:0 24px 70px rgba(0,0,0,.35),inset 0 1px 0 rgba(255,255,255,.12)}
#halka{position:absolute;z-index:41;width:760px;height:760px;pointer-events:none}
`;

export const RING_HTML = '<div id="halka-cam"></div><canvas id="halka" width="760" height="760"></canvas>';

/**
 * The drawing script. Defines window.__halka(t, scenes); render(t) calls it
 * after the scenes. Constants are filled in by ringScript().
 */
const DRAW = String.raw`
const RD=window.__RING,BOX=760,HB=BOX/2,cv=document.getElementById('halka'),g=cv.getContext('2d'),cam=document.getElementById('halka-cam');
const off=document.createElement('canvas');off.width=BOX;off.height=BOX;const o=off.getContext('2d');
const lerp=(a,b,k)=>a+(b-a)*k;
// Colour loop: brand red through warm and cool tones and back.
const PAL=['#D63F27','#F2783A','#F2B84B','#E8557A','#9B5CE0','#3E8EE8','#2BB5A8'].map(h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)));
const col=(p,a=1)=>{const n=PAL.length,x=((p%1)+1)%1*n,i=Math.floor(x),f=x-i,s=f*f*(3-2*f),A=PAL[i],B=PAL[(i+1)%n];return 'rgba('+A.map((v,j)=>Math.round(lerp(v,B[j],s))).join(',')+','+a+')';};
// Fast attack, slow release: bars settle instead of flickering.
const SM=[];{let prev=new Array(24).fill(0);for(const raw of RD.bands){prev=raw.map((v,q)=>v>prev[q]?lerp(prev[q],v,.65):prev[q]*.84+v*.16);SM.push(prev);}}
// Colour phase drifts and speeds up with the voice; integrated, so it never jumps.
const PH=[0];for(let i=1;i<RD.rms.length;i++)PH.push(PH[i-1]+(.012+RD.rms[i]*.05)/RD.fps*6);
// Stressed syllables (loudness well above its slow average) send out ripples.
const PEAKS=[];{let slow=0,last=-9;RD.rms.forEach((v,i)=>{slow=slow*.9+v*.1;const t=i/RD.fps;if(v-slow>.22&&t-last>.45){PEAKS.push(t);last=t;}});}
const at=(arr,v)=>{const n=arr.length,p=v*RD.fps,i=Math.floor(p),k=p-i,a=arr[Math.max(0,Math.min(n-1,i))],b=arr[Math.max(0,Math.min(n-1,i+1))];return [a,b,k];};
function state(v){
  const on=v>=0&&v<RD.seconds;
  const [a,b,k]=at(SM,v),bands=on?a.map((x,q)=>lerp(x,b[q],k)):new Array(24).fill(0);
  const [ra,rb,rk]=at(RD.rms,v),rms=on?lerp(ra,rb,rk):0;
  const [pa,pb,pk]=at(PH,Math.max(0,v));const ph=lerp(pa,pb,pk)+(v>RD.seconds?(v-RD.seconds)*.07:0);
  return {bands,rms,ph};
}
// Per scene: where the ring sits (measured once from the text block) and whether it shows.
const FIT=${'${FIT}'};
let place=null;
function measure(scenes){
  place=scenes.map(s=>{
    if(s.classList.contains('close'))return {cy:null,scale:null,alpha:0};
    const bl=s.querySelector('.block');
    const top=bl?bl.offsetTop:1300;
    const f=FIT(top,s.classList.contains('open')?1.15:1);
    return {cy:f.cy,scale:f.scale,alpha:1};
  });
  // the closing card keeps the last position while the ring fades
  place.forEach((p,i)=>{if(p.cy===null){const q=place[i-1]||{cy:640,scale:1};p.cy=q.cy;p.scale=q.scale;}});
}
window.__halka=(t,scenes,X,io,cl)=>{
  if(!place)measure(scenes);
  let i=0;scenes.forEach((s,j)=>{if(t>=+s.dataset.a)i=j;});
  const k=i===0?1:io(cl((t-+scenes[i].dataset.a)/X)),P=place[Math.max(0,i-1)],Q=place[i];
  const cy=lerp(P.cy,Q.cy,k),sc=lerp(P.scale,Q.scale,k),alpha=lerp(i===0?Q.alpha:P.alpha,Q.alpha,k);
  const v=t-RD.lead,s=state(v),cx=540;
  cv.style.left=(cx-HB)+'px';cv.style.top=(cy-HB)+'px';cv.style.opacity=alpha;
  const r=58*sc,R0=r+16*sc,RG=R0+70*sc,gs=(RG+18*sc)*2;
  Object.assign(cam.style,{width:gs+'px',height:gs+'px',left:(cx-gs/2)+'px',top:(cy-gs/2)+'px',opacity:alpha});
  g.clearRect(0,0,BOX,BOX);if(alpha<=0)return;
  const x0=HB,y0=HB,bv=u=>{const p=Math.max(0,Math.min(1,u))*23,j=Math.floor(p);return lerp(s.bands[j],s.bands[Math.min(23,j+1)],p-j);};
  const halo=g.createRadialGradient(x0,y0,r,x0,y0,RG*(1.9+s.rms*.5));
  halo.addColorStop(0,col(s.ph+.15,.30+s.rms*.25));halo.addColorStop(1,col(s.ph+.35,0));
  g.fillStyle=halo;g.fillRect(0,0,BOX,BOX);
  // bars and ripples on their own layer: drawn blurred (glow), then sharp
  o.clearRect(0,0,BOX,BOX);o.lineCap='round';o.lineWidth=7.5*sc;
  const n=56;
  for(let j=0;j<n;j++){
    const a=j/n*Math.PI*2-Math.PI/2,u=1-Math.abs(j/n*2-1),len=(4+bv(u*.9+.05)*52)*sc;
    const ax=x0+Math.cos(a)*R0,ay=y0+Math.sin(a)*R0,bx=x0+Math.cos(a)*(R0+len),by=y0+Math.sin(a)*(R0+len);
    const lg=o.createLinearGradient(ax,ay,bx,by);lg.addColorStop(0,col(s.ph+u*.3,1));lg.addColorStop(1,col(s.ph+u*.3+.12,.55));
    o.strokeStyle=lg;o.beginPath();o.moveTo(ax,ay);o.lineTo(bx,by);o.stroke();
  }
  for(const tp of PEAKS){const d=v-tp;if(d<0||d>1.3)continue;o.strokeStyle=col(s.ph+.2,Math.pow(1-d/1.3,2)*.55);o.lineWidth=2.5*sc;o.beginPath();o.arc(x0,y0,r+d*95*sc,0,7);o.stroke();}
  g.save();g.globalCompositeOperation='lighter';g.filter='blur('+(12*sc)+'px)';g.globalAlpha=.75+s.rms*.25;g.drawImage(off,0,0);g.restore();
  g.drawImage(off,0,0);
  // progress of the bulletin
  g.lineWidth=3*sc;g.lineCap='round';g.strokeStyle='rgba(255,255,255,.14)';g.beginPath();g.arc(x0,y0,RG,0,7);g.stroke();
  const pr=Math.max(0,Math.min(1,v/RD.seconds));
  if(pr>0){const cg=g.createConicGradient(-Math.PI/2,x0,y0);cg.addColorStop(0,col(s.ph));cg.addColorStop(.5,col(s.ph+.25));cg.addColorStop(1,col(s.ph+.5));
    g.strokeStyle=cg;g.beginPath();g.arc(x0,y0,RG,-Math.PI/2,-Math.PI/2+pr*Math.PI*2);g.stroke();
    const ea=-Math.PI/2+pr*Math.PI*2;g.fillStyle='#fff';g.beginPath();g.arc(x0+Math.cos(ea)*RG,y0+Math.sin(ea)*RG,4.5*sc,0,7);g.fill();}
  // glossy disc
  const rr=r*(1+s.rms*.035);
  g.save();g.shadowColor=col(s.ph,.6);g.shadowBlur=30*sc;
  const dg=g.createRadialGradient(x0-rr*.35,y0-rr*.4,rr*.1,x0,y0,rr);dg.addColorStop(0,col(s.ph+.06));dg.addColorStop(.55,col(s.ph+.14));dg.addColorStop(1,col(s.ph+.24));
  g.beginPath();g.arc(x0,y0,rr,0,7);g.fillStyle=dg;g.fill();g.restore();
  const sh=g.createRadialGradient(x0,y0,rr*.55,x0,y0,rr);sh.addColorStop(0,'rgba(0,0,0,0)');sh.addColorStop(1,'rgba(0,0,0,.28)');
  g.fillStyle=sh;g.beginPath();g.arc(x0,y0,rr,0,7);g.fill();
  const sp=g.createLinearGradient(x0,y0-rr,x0,y0);sp.addColorStop(0,'rgba(255,255,255,.42)');sp.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=sp;g.beginPath();g.ellipse(x0,y0-rr*.45,rr*.68,rr*.42,0,0,7);g.fill();
  g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=1.5*sc;g.beginPath();g.arc(x0,y0,rr-.75*sc,0,7);g.stroke();
  // microphone
  g.save();g.shadowColor='rgba(0,0,0,.25)';g.shadowBlur=6*sc;g.shadowOffsetY=2*sc;g.fillStyle='#fff';
  g.beginPath();g.roundRect(x0-11*sc,y0-30*sc,22*sc,37*sc,11*sc);g.fill();
  g.strokeStyle='#fff';g.lineWidth=4.5*sc;g.lineCap='round';
  g.beginPath();g.arc(x0,y0-5*sc,20*sc,.12*Math.PI,.88*Math.PI);g.stroke();
  g.beginPath();g.moveTo(x0,y0+15*sc);g.lineTo(x0,y0+27*sc);g.moveTo(x0-9*sc,y0+27*sc);g.lineTo(x0+9*sc,y0+27*sc);g.stroke();
  g.restore();
};
`;

/** The ring's data and drawing code for the page. */
export function ringScript(data: RingData): string {
  const fit = `(blockTop,max)=>{const room=blockTop-${SAFE_TOP}-${2 * RING_GAP};const scale=Math.max(${RING_MIN_SCALE},Math.min(max,room/${2 * RING_RADIUS}));return {cy:Math.round((${SAFE_TOP}+blockTop)/2),scale:Math.round(scale*1000)/1000};}`;
  return `window.__RING=${JSON.stringify(data)};${DRAW.replace('${FIT}', fit)}`;
}
