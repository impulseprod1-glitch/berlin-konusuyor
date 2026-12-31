import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.ts';
import { fontFaceCss } from '../render/fonts.ts';
import { decodePcm, ringParts, voiceBands, type RingData } from '../render/halka.ts';
import { launchBrowser } from '../render/render.ts';
import { mixArgs, renderPage, tmpDir } from '../render/sesli.ts';
import { ffmpeg } from '../narration.ts';
import { speak, wavSeconds, type Alignment, type Speech } from '../tts.ts';
import { wavToMp3 } from '../tts/audio.ts';
import { deliver, pauses, type Delivery } from '../tts/delivery.ts';
import { wordsFromAlignment } from '../tts/elevenlabs.ts';
import type { WordTiming } from '../tts/types.ts';

/*
 * The 2027 New Year greeting: one narrated video, night to sunrise. A one-off
 * next to the bulletins. `--ses` has it read (paid, once), without it the film is
 * made from that read; `--fake` needs no voice, `--stills 1,5,9` writes frames only.
 */

const ASSETS = fileURLToPath(new URL('../../assets/', import.meta.url));

interface Phrase {
  /** "/" breaks the line, "*" before a word makes its line large. */
  text: string;
  scene: number;
  /** scatter: the letters blow away; year: the big 2027 stands for the last word. */
  effect?: 'scatter' | 'year';
}

/** Scenes in order; no photo = the globe. `tint` is the shade behind the text. */
const SCENES: { photo?: string; pos?: string; tint: string }[] = [
  { photo: 'berlin-genel/zafer-aniti-safak.jpg', tint: '10,18,36' },
  { photo: 'ekonomi-fiyatlar/spatkauf-sokagi-aksam.jpg', tint: '10,18,36' },
  { photo: 'hava-cevre/kanal-kis-sabahi.jpg', tint: '12,22,40' },
  { photo: 'kultur-yasam/bookshop-on-snowy-day.jpg', tint: '14,24,42' },
  { tint: '10,18,36' },
  { photo: 'spor/runners-training-along-spree-river.jpg', tint: '18,28,42' },
  { photo: 'berlin-genel/sisli-cadde-safak.jpg', tint: '14,26,42' },
  { photo: 'kultur-yasam/people-chatting-in-tea-house.jpg', tint: '24,22,30' },
  { photo: 'hava-cevre/boots-walking-on-wet-cobblestones.jpg', tint: '16,18,28' },
  { photo: 'ulasim/train-crossing-bridge-over-river.jpg', pos: '50% 20%', tint: '30,26,32' },
];

const PHRASES: Phrase[] = [
  { scene: 0, text: 'Koca bir yılı / daha *geride / bıraktık.' },
  { scene: 0, text: '*Acısıyla, / *tatlısıyla.' },
  { scene: 1, text: '*Yorulduğumuz / günler oldu,' },
  { scene: 1, text: '*güldüğümüz / günler de.' },
  { scene: 1, text: 'Kötüsünden de / bir şey *öğrendik, / iyisinden de.' },
  { scene: 2, text: 'Şimdi / canımızı sıkan / ne varsa', effect: 'scatter' },
  { scene: 2, text: '*eski / *yılda / kalsın.' },
  { scene: 2, text: 'Biz öğrendiklerimizi / alalım yanımıza, / *yeter.' },
  { scene: 3, text: 'Bu yıl kendimize / biraz daha / *iyi / *bakalım.' },
  { scene: 3, text: 'Önce / *ruhumuza:' },
  { scene: 3, text: 'Bir *kitap / okuyalım,' },
  { scene: 3, text: 'eski bir / *dostu / arayalım,' },
  { scene: 4, text: 'hiç görmediğimiz / bir yere / *gidelim.' },
  { scene: 4, text: '*Dünya / *büyük, / gezelim biraz.' },
  { scene: 5, text: 'Sonra / *bedenimize:' },
  { scene: 5, text: 'Güzel uyuyalım, / bol bol / *yürüyelim.' },
  { scene: 6, text: 'Karar verirken / *acele / etmeyelim.' },
  { scene: 6, text: 'Etrafımıza / daha *dikkatli / bakalım,' },
  { scene: 6, text: 'birbirimizi / daha çok / *dinleyelim.' },
  { scene: 7, text: 'Sevdiklerimize de / *vakit / ayıralım.' },
  { scene: 7, text: 'Yıllar geçiyor, / geriye *birlikte / yaşadıklarımız / kalıyor.' },
  { scene: 8, text: 'Güzel bir gelecek / bir günde / *kurulmuyor.' },
  { scene: 8, text: 'Ama *küçük / bir *adımla / başlıyor.' },
  { scene: 9, text: "*Berlin'den / hepinize / sağlıklı, huzurlu / bir yıl diliyorum." },
  { scene: 9, text: '*Hoş *geldin 2027.', effect: 'year' },
];

const spoken = (p: Phrase) => p.text.replace(/[*/]/g, ' ').replace(/\s+/g, ' ').trim();

/** A blank line where the scene changes, so the voice breathes there. */
export const SCRIPT = SCENES.map((_, i) => PHRASES.filter((p) => p.scene === i).map(spoken).join(' ')).reduce((all, part) => all + (/[.]$/.test(all) ? '\n\n' : ' ') + part);

/** Warm and unhurried; the bulletin's reading is quicker, with shorter pauses and a harder tone. */
const DELIVERY: Delivery = {
  tag: '[warm, sincere, calm, talking to a friend]',
  settings: { stability: 0.45 },
  /** `breathe` sets the pauses; the read itself runs 4 % above his own rate. */
  maxPause: 1.2,
  pace: 99,
  maxTempo: 1.04,
  tone: 'highpass=f=70,equalizer=f=3200:t=q:w=1.1:g=1.2,acompressor=threshold=0.12:ratio=2:attack=12:release=160',
};

const LEAD = 0.5;
const TAIL = 2.6;

interface Timed { lines: { w: string; big: boolean; at: number; to: number }[][]; scene: number; from: number; to: number; effect: string }

function timed(words: WordTiming[]): Timed[] {
  let k = 0;
  const out = PHRASES.map((p): Timed => {
    const lines = p.text.split('/').map((line) =>
      line.trim().split(/\s+/).map((raw) => {
        const w = words[Math.min(k++, words.length - 1)]!;
        return { w: raw.replace('*', ''), big: raw.startsWith('*'), at: LEAD + w.start, to: LEAD + w.end };
      }),
    );
    const flat = lines.flat();
    return { lines, scene: p.scene, from: flat[0]!.at - 0.12, to: 0, effect: p.effect ?? '' };
  });
  if (k !== words.length) console.warn(`Words on screen ${k}, words read ${words.length}`);
  out.forEach((p, i) => (p.to = out[i + 1]?.from ?? Infinity));
  return out;
}

const dataUri = (file: string) => `data:image/jpeg;base64,${readFileSync(join(ASSETS, 'arkaplan', file)).toString('base64')}`;

function page(phrases: Timed[], ring: RingData, total: number): string {
  const starts = SCENES.map((_, i) => (i === 0 ? 0 : phrases.find((p) => p.scene === i)!.from - 0.35));
  const parts = ringParts(ring, { maxScale: 4, zIndex: 20 });
  const scenes = SCENES.map(
    (s, i) => `<div class="sc" id="s${i}">${s.photo ? `<div class="ph" style="background-image:url(${dataUri(s.photo)});background-position:${s.pos ?? '50% 50%'}"></div>` : '<canvas id="globe" width="1080" height="1920"></canvas>'}<div class="sh" style="background:linear-gradient(180deg,rgba(${s.tint},.42),rgba(${s.tint},.12) 30%,rgba(${s.tint},.36) 52%,rgba(${s.tint},.88) 84%,rgba(${s.tint},.95))"></div></div>`,
  ).join('');
  const texts = phrases
    .map((p, i) => `<div class="p${p.effect === 'year' ? ' yil' : p.effect === 'scatter' ? ' ucan' : ''}" id="p${i}">${p.lines.map((l) => {
      const big = l.some((w) => w.big);
      return `<div class="l${big ? ' big' : ''}">${l.map((w) => `<span class="w">${p.effect === 'scatter' ? [...w.w].map((c) => `<i>${c}</i>`).join('') : w.w}</span>`).join(' ')}</div>`;
    }).join('')}</div>`)
    .join('');
  return `<!doctype html><html lang="tr"><meta charset="utf-8"><style>${fontFaceCss()}${parts.css}
*{margin:0;box-sizing:border-box}body{width:1080px;height:1920px;overflow:hidden;background:#0A1224;font-family:'Montserrat';color:#FFFDF8}
.sc,.ph,.sh,canvas#globe{position:absolute;inset:0;width:1080px;height:1920px}.sc{opacity:0;overflow:hidden}.ph{background-size:cover;transform-origin:50% 45%;will-change:transform}
.br{position:absolute;left:84px;top:266px;z-index:50;font-weight:700;font-size:27px;letter-spacing:.14em;text-shadow:0 1px 14px rgba(10,18,36,.5)}
.ai{position:absolute;left:84px;top:310px;text-shadow:0 1px 10px rgba(10,18,36,.6);z-index:50;font-family:'Inter';font-size:21px;opacity:.72}
.p{position:absolute;left:84px;width:940px;bottom:420px;z-index:40;opacity:0;text-shadow:0 3px 34px rgba(10,18,36,.55)}
.l{font-weight:700;font-size:80px;line-height:1.16;letter-spacing:-.022em;white-space:nowrap;transform-origin:0 100%}.l.big{font-weight:800;font-size:122px;line-height:1.08;letter-spacing:-.035em}
.w,.w i{display:inline-block;font-style:normal}
#yil{position:absolute;left:0;right:0;top:640px;z-index:30;text-align:center;font-weight:800;font-size:330px;line-height:1;letter-spacing:-.055em;text-shadow:0 10px 70px rgba(40,24,20,.5)}#yil span{display:inline-block}.ucan{bottom:800px}.yil{left:0;width:1080px;text-align:center}
</style><body>${scenes}<div class="br">BERLİN KONUŞUYOR</div><div class="ai">Görsel: yapay zekâ</div>${parts.html}<div id="yil">${[...'2027'].map((c) => `<span>${c}</span>`).join('')}</div>${texts}
<script>
const P=${JSON.stringify(phrases.map((p) => ({ ...p, to: Number.isFinite(p.to) ? p.to : 999 })))},S=${JSON.stringify(starts)},TOTAL=${total},LAND=${readFileSync(join(ASSETS, 'harita/dunya.json'), 'utf8')};
const $=(s)=>document.querySelector(s),cl=(x)=>Math.max(0,Math.min(1,x)),io=(x)=>{x=cl(x);return x*x*(3-2*x)},ou=(x)=>1-Math.pow(1-cl(x),3),mix=(a,b,k)=>a+(b-a)*k;
const rnd=(n)=>{const x=Math.sin(n*127.1+31.7)*43758.5453;return x-Math.floor(x)};
document.fonts.ready.then(()=>document.querySelectorAll('.p').forEach(p=>{const d=p.style.display;p.style.display='block';p.querySelectorAll('.l').forEach(l=>{const w=l.scrollWidth;let m=0;for(const s of l.children)m=Math.max(m,s.offsetLeft+s.offsetWidth);if(m>840)l.style.fontSize=(parseFloat(getComputedStyle(l).fontSize)*840/m)+'px';});p.style.display=d}));
const el=P.map((p,i)=>{const e=$('#p'+i);return {e,ws:[...e.querySelectorAll('.w')],fl:p.lines.flat()}});
/* globe */
const gc=$('#globe').getContext('2d'),R=405,GX=540,GY=770,STARS=Array.from({length:150},(_,i)=>[rnd(i)*1080,rnd(i+500)*1920,.8+rnd(i+900)*1.8,.2+rnd(i+1300)*.6]);
const CITY=[['İstanbul',29,41],['Lizbon',-9.1,38.7],['Kahire',31.2,30],['Zanzibar',39.2,-6.2],['Reykjavik',-21.9,64.1],['Delhi',77.2,28.6]];
function globe(t,k){
  const lon0=mix(-6,34,io(k))*Math.PI/180,lat0=mix(46,24,io(k))*Math.PI/180;
  const pr=(lo,la)=>{lo=lo*Math.PI/180-lon0;la=la*Math.PI/180;const x=Math.cos(la)*Math.sin(lo),y=Math.cos(lat0)*Math.sin(la)-Math.sin(lat0)*Math.cos(la)*Math.cos(lo),z=Math.sin(lat0)*Math.sin(la)+Math.cos(lat0)*Math.cos(la)*Math.cos(lo);return [x,y,z]};
  const g=gc;let q=g.createLinearGradient(0,0,0,1920);q.addColorStop(0,'#0A1429');q.addColorStop(1,'#1B3057');g.fillStyle=q;g.fillRect(0,0,1080,1920);
  STARS.forEach(([x,y,r,a],i)=>{g.globalAlpha=a*(.7+.3*Math.sin(t*1.3+i));g.fillStyle='#fff';g.beginPath();g.arc(x,y,r,0,7);g.fill()});g.globalAlpha=1;
  q=g.createRadialGradient(GX,GY,R*.96,GX,GY,R*1.22);q.addColorStop(0,'rgba(160,196,240,.4)');q.addColorStop(1,'rgba(160,196,240,0)');g.fillStyle=q;g.beginPath();g.arc(GX,GY,R*1.22,0,7);g.fill();
  q=g.createRadialGradient(GX-160,GY-190,40,GX,GY,R*1.05);q.addColorStop(0,'#3A679D');q.addColorStop(1,'#132746');g.fillStyle=q;g.beginPath();g.arc(GX,GY,R,0,7);g.fill();
  g.save();g.beginPath();g.arc(GX,GY,R,0,7);g.clip();g.fillStyle='#A9BEDC';
  for(const ring of LAND){const pts=ring.map(([a,b])=>pr(a,b));if(!pts.some(p=>p[2]>0))continue;g.beginPath();pts.forEach(([x,y,z],i)=>{if(z<0){const n=Math.hypot(x,y)||1;x/=n;y/=n}const X=GX+x*R,Y=GY-y*R;i?g.lineTo(X,Y):g.moveTo(X,Y)});g.closePath();g.fill()}
  g.strokeStyle='rgba(255,255,255,.10)';g.lineWidth=1.5;for(let la=-60;la<=60;la+=30){g.beginPath();let on=false;for(let lo=-180;lo<=180;lo+=4){const [x,y,z]=pr(lo,la);if(z<0){on=false;continue}on?g.lineTo(GX+x*R,GY-y*R):g.moveTo(GX+x*R,GY-y*R);on=true}g.stroke()}
  for(let lo=-180;lo<180;lo+=30){g.beginPath();let on=false;for(let la=-88;la<=88;la+=4){const [x,y,z]=pr(lo,la);if(z<0){on=false;continue}on?g.lineTo(GX+x*R,GY-y*R):g.moveTo(GX+x*R,GY-y*R);on=true}g.stroke()}
  q=g.createRadialGradient(GX-150,GY-180,R*.4,GX,GY,R);q.addColorStop(0,'rgba(8,16,32,0)');q.addColorStop(1,'rgba(8,16,32,.5)');g.fillStyle=q;g.fillRect(0,0,1080,1920);g.restore();
  const v=(lo,la)=>{lo*=Math.PI/180;la*=Math.PI/180;return [Math.cos(la)*Math.cos(lo),Math.cos(la)*Math.sin(lo),Math.sin(la)]},B=v(13.4,52.5);
  g.textBaseline='middle';g.lineCap='round';
  CITY.forEach(([n,lo,la],i)=>{const a=io((k-.08-i*.085)/.3);if(a<=0)return;const C=v(lo,la),om=Math.acos(B[0]*C[0]+B[1]*C[1]+B[2]*C[2]);let e;g.beginPath();for(let j=0;j<=40*a;j++){const f=j/40,s1=Math.sin((1-f)*om)/Math.sin(om),s2=Math.sin(f*om)/Math.sin(om),p=[0,1,2].map(q=>B[q]*s1+C[q]*s2),h=1+.16*om*Math.sin(Math.PI*f),[x,y,z]=pr(Math.atan2(p[1],p[0])*180/Math.PI,Math.asin(Math.max(-1,Math.min(1,p[2])))*180/Math.PI);e=[GX+x*R*h,GY-y*R*h];j?g.lineTo(...e):g.moveTo(...e)}
    g.strokeStyle='#ECBA54';g.lineWidth=5;g.stroke();if(e){g.fillStyle='#FFFDF8';g.beginPath();g.arc(e[0],e[1],7+3*Math.sin(Math.PI*a),0,7);g.fill();const o=cl((a-.8)/.2);if(o>0){g.globalAlpha=o;g.font="700 30px Montserrat";g.shadowColor='rgba(8,16,32,.9)';g.shadowBlur=12;const left=n==='Lizbon';g.textAlign=left?'right':'left';g.fillText(n,e[0]+(left?-18:18),e[1]+(n==='Reykjavik'?-22:0));g.shadowBlur=0;g.globalAlpha=1}}});
  const [bx,by]=pr(13.4,52.5);g.fillStyle='#ECBA54';g.beginPath();g.arc(GX+bx*R,GY-by*R,12,0,7);g.fill();g.strokeStyle='rgba(236,186,84,.6)';g.lineWidth=3;g.beginPath();g.arc(GX+bx*R,GY-by*R,16+((t*.7)%1)*26,0,7);g.globalAlpha=1-((t*.7)%1);g.stroke();g.globalAlpha=1;
  g.font="800 36px Montserrat";g.textAlign='right';g.fillStyle='#FFFDF8';g.shadowColor='rgba(8,16,32,.9)';g.shadowBlur=14;g.fillText('Berlin',GX+bx*R-24,GY-by*R-24);g.shadowBlur=0;
}
/* ring: large at the start and at the end, small in the corner in between */
const YEAR=P[P.length-1].from,CORNER={cx:916,cy:318,scale:.52};
const ringAt=(t)=>{const a=io((t-(P[1].to-.5))/1.1),b=ou((t-(YEAR-.5))/1.7),s={cx:540,cy:590,scale:1.35},e={cx:540,cy:800,scale:3.9};const m=(p,q,k)=>({cx:mix(p.cx,q.cx,k),cy:mix(p.cy,q.cy,k),scale:mix(p.scale,q.scale,k)});return {...m(m(s,CORNER,a),e,b),alpha:1}};
${parts.script}
window.render=(t)=>{
  S.forEach((s,i)=>{const e=$('#s'+i),n=S[i+1]??TOTAL+9,o=i===0?1:io((t-s)/.9),on=t>=s&&t<n+1;e.style.display=on?'block':'none';if(!on)return;e.style.opacity=o;const k=(t-s)/((i===S.length-1?TOTAL:n)-s+1);
    const ph=e.querySelector('.ph');if(ph){const z=i%2?1.13-.09*k:1.03+.1*k;ph.style.transform='scale('+z+') translateY('+(i%2?-1:1)*(k-.5)*14+'px)';const night=i===0?.82+.16*io(t/6):1;ph.style.filter='brightness('+night+')'}else globe(t,cl(k));});
  P.forEach((p,i)=>{const {e,ws,fl}=el[i],out=p.effect==='scatter'?1.5:.3,on=t>=p.from-.1&&t<p.to+out;e.style.display=on?'block':'none';if(!on)return;
    if(p.effect==='scatter'){e.style.opacity=1;let q=0;ws.forEach((w,j)=>{const f=fl[j],a=ou((t-f.at+.08)/.4);w.style.opacity=a;w.style.transform='translateY('+(1-a)*26+'px)';[...w.children].forEach(c=>{const d=t-p.to+.12-q*.018,x=cl(d/1.25),y=x*x;q++;c.style.transform='translate('+(y*(380+rnd(q)*560))+'px,'+(-y*(260+rnd(q+50)*620)+Math.sin(x*7+q)*22*x)+'px) rotate('+y*(rnd(q+90)-.3)*320+'deg) scale('+(1-.45*y)+')';c.style.opacity=1-x*x;c.style.filter=x>0?'blur('+x*5+'px)':'none'})});return}
    e.style.opacity=t>p.to-.05?1-io((t-p.to+.05)/.3):1;
    ws.forEach((w,j)=>{if(p.effect==='year'&&j===ws.length-1){w.style.display='none';return}const f=fl[j],a=ou((t-f.at+.08)/.45);w.style.opacity=a;w.style.transform='translateY('+(1-a)*30+'px)';w.style.filter=a<1?'blur('+(1-a)*7+'px)':'none'})});
  const y=P[P.length-1].lines.flat().pop();[...$('#yil').children].forEach((c,i)=>{const a=ou((t-y.at+.12-i*.11)/.9);c.style.opacity=a;c.style.transform='translateY('+(1-a)*90+'px) scale('+(1.12-.12*a)+')'});
  window.${parts.fn}(t,ringAt(t));
};
</script></body></html>`;
}

/** Word times without a voice: about his own pace, with a breath after each sentence. */
function guessed(): WordTiming[] {
  let t = 0;
  return SCRIPT.split(/\n\n/).flatMap((par) => {
    const out = par.split(/\s+/).map((word) => {
      const start = t;
      t += 0.12 + word.length * 0.055;
      const end = t;
      t += /[.:]$/.test(word) ? 0.5 : /,$/.test(word) ? 0.25 : 0.03;
      return { word, start, end };
    });
    t += 0.2;
    return out;
  });
}

/** The paid read, kept untouched next to its timings: pace, pauses and tone are applied when the film is made. */
const VOICE = join(ASSETS, 'ozel/yeni-yil-2027/ses.flac');
const TRACK = join(ASSETS, 'ozel/yeni-yil-2027/muzik.mp3');
const TIMES = join(ASSETS, 'ozel/yeni-yil-2027/ses.json');

async function record(): Promise<void> {
  if (existsSync(VOICE)) throw new Error('Already read; delete ses.flac to read (and pay) again');
  const { wav, alignment } = await speak(SCRIPT, { provider: 'elevenlabs', delivery: DELIVERY });
  if (!alignment) throw new Error('No word times from ElevenLabs');
  mkdirSync(dirname(VOICE), { recursive: true });
  await tmpDir(async (dir) => {
    writeFileSync(join(dir, 'ses.wav'), wav);
    await ffmpeg(['-y', '-loglevel', 'error', '-i', join(dir, 'ses.wav'), VOICE]);
  });
  writeFileSync(TIMES, JSON.stringify(alignment));
  console.log(`Read: ${wavSeconds(wav).toFixed(1)} s, ${(SCRIPT.length / wavSeconds(wav)).toFixed(1)} chars/s`);
}

async function recorded(): Promise<Speech> {
  return tmpDir(async (dir) => {
    await ffmpeg(['-y', '-loglevel', 'error', '-i', VOICE, '-map_metadata', '-1', '-bitexact', '-c:a', 'pcm_s16le', join(dir, 'ses.wav')]);
    return { wav: readFileSync(join(dir, 'ses.wav')), alignment: JSON.parse(readFileSync(TIMES, 'utf8')) as Alignment };
  });
}

/** Pause wanted after a word, by how it ends; the longest where the scene changes. */
const breath = (word: string, sceneEnds: boolean) => (/[.]$/.test(word) ? (sceneEnds ? 0.82 : 0.6) : /[,:]$/.test(word) ? 0.36 : 0);

/** Lengthens the pauses at the ends of sentences: silence goes into the middle of the pause the voice made itself. */
function breathe(speech: Speech): Speech {
  const { wav, alignment: a } = speech;
  const rate = wav.readUInt32LE(24);
  const silent = pauses(wav);
  const words = wordsFromAlignment(a!);
  const lastWords = new Set<number>();
  let count = 0;
  PHRASES.forEach((p, i) => {
    count += spoken(p).split(' ').length;
    if (PHRASES[i + 1]?.scene !== p.scene) lastWords.add(count - 1);
  });
  const extra: { at: number; add: number; from: number }[] = [];
  words.slice(0, -1).forEach((w, i) => {
    const want = breath(w.word, lastWords.has(i));
    const next = words[i + 1]!.start;
    const gap = silent.filter(([x, y]) => y > w.end - 0.35 && x < next + 0.35).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0];
    if (gap && want > gap[1] - gap[0]) extra.push({ at: (gap[0] + gap[1]) / 2, add: want - (gap[1] - gap[0]), from: next });
  });
  const head = wav.indexOf('data', 12, 'ascii') + 8;
  const parts: Buffer[] = [];
  let at = head;
  for (const e of extra) {
    const cut = head + Math.round(e.at * rate) * 2;
    parts.push(wav.subarray(at, cut), Buffer.alloc(Math.round(e.add * rate) * 2));
    at = cut;
  }
  const body = Buffer.concat([...parts, wav.subarray(at)]);
  const start = Buffer.from(wav.subarray(0, head));
  start.writeUInt32LE(head - 8 + body.length, 4);
  start.writeUInt32LE(body.length, head - 4);
  const move = (from: number) => (t: number) => t + extra.reduce((sum, e) => sum + (from >= e.from - 0.001 ? e.add : 0), 0);
  return { wav: Buffer.concat([start, body]), alignment: { characters: a!.characters, starts: a!.starts.map((t) => move(t)(t)), ends: a!.ends.map((t, i) => move(a!.starts[i]!)(t)) } };
}

async function main(): Promise<void> {
  if (process.argv.includes('--ses')) return record();
  const opt = (n: string) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : undefined);
  const fake = process.argv.includes('--fake');
  const fps = config.narration.fps;
  let words: WordTiming[];
  let seconds: number;
  let mp3: Buffer | undefined;
  let ring: RingData;
  if (fake) {
    words = guessed();
    seconds = words.at(-1)!.end + 0.2;
    const n = Math.ceil(seconds * fps);
    const loud = Array.from({ length: n }, (_, i) => (words.some((w) => i / fps >= w.start && i / fps <= w.end) ? 0.45 + 0.35 * Math.abs(Math.sin(i * 0.41)) : 0));
    ring = { fps, bands: loud.map((v, i) => Array.from({ length: 24 }, (_, q) => v * (0.5 + 0.5 * Math.abs(Math.sin(i * 0.13 + q))))), rms: loud, lead: LEAD, seconds };
  } else {
    const speech = await deliver(breathe(await recorded()), SCRIPT, DELIVERY);
    words = wordsFromAlignment(speech.alignment!);
    seconds = wavSeconds(speech.wav);
    mp3 = await wavToMp3(speech.wav);
    ring = { ...voiceBands(await decodePcm(mp3), 16000, fps), lead: LEAD, seconds };
    console.log(`Voice ${seconds.toFixed(1)} s, tempo ${speech.tempo.toFixed(3)}, ${(SCRIPT.length / seconds).toFixed(1)} chars/s`);
  }
  const total = LEAD + seconds + TAIL;
  const html = page(timed(words), ring, total);
  mkdirSync('out', { recursive: true });
  if (opt('--stills')) {
    const browser = await launchBrowser();
    const p = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    p.on('pageerror', (e) => console.error(e.message));
    await p.setContent(html, { waitUntil: 'load' });
    await p.evaluate('document.fonts.ready');
    for (const [i, t] of (opt('--stills') === 'auto' ? timed(words).map((x) => Math.min(x.to === Infinity ? total - 1 : x.to - 0.12)) : opt('--stills')!.split(',').map(Number)).entries()) {
      await p.evaluate(`window.render(${t})`);
      await p.screenshot({ path: `out/yy-${String(i).padStart(2, '0')}.jpg`, type: 'jpeg', quality: 80 });
    }
    await browser.close();
    console.log(`total ${total.toFixed(1)} s · ${timed(words).map((x) => x.from.toFixed(1)).join(' ')}`);
    return;
  }
  const silent = 'out/yeni-yil-2027-sessiz.mp4';
  if (!process.argv.includes('--yalniz-ses')) await renderPage(html, total, silent);
  if (!mp3) return;
  // Several tracks (comma-separated) give one film each, to compare by ear.
  const tracks = (opt('--muzik') ?? TRACK).split(',');
  for (const [i, track] of tracks.entries()) {
    const out = `out/yeni-yil-2027${tracks.length > 1 ? `-${i + 1}` : ''}.mp4`;
    writeFileSync('out/yeni-yil-2027.mp3', mp3);
    await ffmpeg(mixArgs({ video: silent, voice: 'out/yeni-yil-2027.mp3', lead: LEAD, track, total, out, musicVolume: 0.34 }));
    console.log(`${out}  ${(readFileSync(out).length / 1e6).toFixed(1)} MB, ${total.toFixed(1)} s`);
  }
}

await main();
