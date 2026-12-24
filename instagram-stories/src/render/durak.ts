import { readFileSync } from 'node:fs';
import { cues, PLACES, splitValue, type Visual } from '../animasyon.ts';
import { config } from '../config.ts';
import { turkishDate } from '../time.ts';
import { fontFaceCss } from './fonts.ts';
import { FRAMES, ringFitJs, ringParts, type RingData } from './halka.ts';
import { iconSvg } from './hava.ts';
import type { Line, Scene, SceneStory } from './sesli.ts';
import { photoDataUri } from './templates.ts';

/*
 * The narrated edition as a train ride: scenes stand side by side and the camera
 * rolls from stop to stop along one orange line, which is also the progress
 * bar. A story with a `visual` shows its photo first, then the photo dims and
 * the graphic builds up on the words being read; a story without one keeps
 * the full photo. Like videoPage in sesli.ts, the page exposes window.render(t).
 */

export const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const json = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

/** Styles of the graphics below; bulten.ts draws them inside its speech bubbles. */
export const GRAPHIC_CSS = `
.gv{position:absolute;z-index:2;left:0;right:0;top:560px;height:780px;overflow:hidden}
.et{position:absolute;left:72px;right:72px;font-weight:600;font-size:52px;line-height:1.2}
.es{position:absolute;left:72px;top:170px;font-family:'Montserrat';font-weight:700;font-size:92px;line-height:1.1;letter-spacing:-.03em;color:var(--soft);white-space:nowrap}
.es i{position:absolute;left:-8px;top:52%;width:calc(100% + 16px);height:9px;background:var(--or);transform-origin:left}
.ye{position:absolute;left:66px;top:290px;font-family:'Montserrat';font-weight:800;line-height:1.02;letter-spacing:-.05em;white-space:nowrap}
.dk i{position:absolute;left:0;top:0;width:36px;height:36px;border-radius:9px;background:var(--fg)}
.kb{position:absolute;left:72px;right:72px;top:0;bottom:0;display:flex;gap:40px;align-items:flex-end}
.kb div{flex:1;max-width:340px;text-align:center}.kb i{display:block;border-radius:10px 10px 0 0;background:var(--soft)}.kb div:first-child i{background:var(--or)}
.kb b{display:block;margin-bottom:14px;font-family:'Montserrat';font-weight:800;font-size:62px;letter-spacing:-.04em;white-space:nowrap}.kb span{display:block;height:64px;margin-top:16px;font-weight:600;font-size:38px;white-space:nowrap}
.hr{-webkit-mask-image:linear-gradient(180deg,transparent 0,#000 9%,#000 90%,transparent)}
.hr b{position:absolute;left:0;top:0;font-family:'Montserrat';font-weight:800;font-size:48px;letter-spacing:-.02em;white-space:nowrap;text-shadow:0 0 14px var(--bg),0 0 14px var(--bg),0 0 6px var(--bg)}
.li{position:absolute;left:72px;right:72px;top:16px;display:flex;flex-direction:column;gap:20px}
.li div{display:flex;align-items:center;gap:30px;min-height:160px;padding:18px 38px;border-radius:14px;background:var(--fg);color:var(--bg)}
.li b{flex:none;width:330px;font-family:'Montserrat';font-weight:800;font-size:46px;line-height:1.08;letter-spacing:-.03em}
.li span{font-weight:600;font-size:42px;line-height:1.24}
.li em{flex:none;width:44px;height:44px;border:10px solid var(--or);border-radius:50%}
.sz{padding:10px 72px}.sk{position:relative}.sz .cz{width:9px;position:absolute;left:0;top:10px;bottom:4px;background:var(--or);transform-origin:top}
.sz .t2{margin-left:56px;font-family:'Montserrat';font-weight:700;font-size:70px;line-height:1.16;letter-spacing:-.025em}.sz .kim{margin:40px 0 0 56px;font-weight:600;font-size:42px;color:var(--soft)}
`;

/** Shared by bulten.ts: palette, opening and closing cards, captions, header. */
export const STATION_CSS = `
*{margin:0;box-sizing:border-box}
:root{--bg:#1C2024;--card:#343B42;--fg:#F3F3F1;--soft:#CDD1D4;--or:#F07838}
html,body{width:1080px;height:1920px;overflow:hidden;background:var(--bg);color:var(--fg);font-family:'Inter',sans-serif;font-variant-numeric:lining-nums tabular-nums}
.kam{position:absolute;inset:0}
.pa{position:absolute;top:0;width:1080px;height:1920px;overflow:hidden}
.f{position:absolute;inset:-2px;background-size:cover;background-position:center}
.g1{position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,32,36,.84) 0,rgba(28,32,36,.42) 26%,rgba(28,32,36,.12) 44%,rgba(28,32,36,.84) 70%,var(--bg) 90%)}
.g2{position:absolute;inset:0;background:rgba(28,32,36,.9)}
.ust{position:absolute;z-index:4;left:72px;top:256px;max-width:790px;white-space:nowrap;display:flex;align-items:center;gap:22px}
.ust b{font-family:'Montserrat';font-weight:700;font-size:27px;letter-spacing:.16em;text-shadow:0 0 16px rgba(0,0,0,.6)}
.ust span{padding:9px 18px 10px;border-radius:7px;background:var(--or);color:var(--bg);font-weight:700;font-size:28px;line-height:1.1;overflow:hidden;text-overflow:ellipsis}.ust b{flex:none}
.t{position:absolute;z-index:3;left:72px;right:72px;top:336px;font-family:'Montserrat';font-weight:800;font-size:84px;letter-spacing:-.034em;line-height:1.05;text-wrap:balance}
.t span,.sz .t2 span{display:inline-block}
.blok{position:absolute;z-index:3;left:72px;right:72px;bottom:580px}
.blok .t{position:static;font-size:112px;text-shadow:0 2px 26px rgba(0,0,0,.4)}
.gun{margin-top:26px;font-weight:600;font-size:42px;color:var(--fg)}
.hv{display:flex;align-items:center;gap:34px;margin-top:40px}
.hv b{font-family:'Montserrat';font-weight:800;font-size:190px;line-height:.9;letter-spacing:-.05em}
.hv p{font-weight:600;font-size:46px}
.cap{position:absolute;z-index:5;left:72px;right:72px;top:1366px;height:150px}
.cap p{position:absolute;inset:0;display:flex;flex-wrap:wrap;align-content:center;gap:4px 13px;font-weight:600;font-size:48px;line-height:1.25;text-shadow:0 2px 14px rgba(0,0,0,.5)}
.cap i{font-style:normal}
.alt{position:absolute;inset:0;z-index:5}
.ray,.ray0{position:absolute;left:0;top:1540px;height:9px;background:var(--or)}.ray0{right:0;background:rgba(255,255,255,.22)}
.dur{position:absolute;top:1534px;width:21px;height:21px;margin-left:-10px;border-radius:50%;background:#767C82}
.ist{position:absolute;top:1524px;width:41px;height:41px;margin-left:-20px;border:9px solid var(--fg);border-radius:50%;background:var(--bg)}
.kay{position:absolute;left:72px;right:72px;top:1578px;font-weight:500;font-size:24px;color:var(--soft)}
.reklam{background-size:cover;background-position:center}
${GRAPHIC_CSS}`;

/* ---------- map ---------- */

const MAP: Record<string, string> = JSON.parse(readFileSync(new URL('../../assets/harita/avrupa.json', import.meta.url), 'utf8'));
const merc = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
/** Same projection as the paths in avrupa.json. */
export const project = (lon: number, lat: number): [number, number] => [(lon + 12) * 40, (merc(68) - merc(lat)) * 40];

function mapHtml(v: Extract<Visual, { tur: 'harita' }>): { html: string; data: object } {
  const lit = new Set(v.yerler.map((y) => PLACES[y]![2]));
  const pts = v.yerler.map((y) => project(PLACES[y]![0], PLACES[y]![1]));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  // Room for the labels: 760 × 440 px of the 1080 × 780 stage; a single city gets its country around it.
  const scale = Math.min(3, 760 / Math.max(w, 1), 440 / Math.max(h, 1));
  const view = { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2, s: scale };
  const px = 1 / scale;
  const land = Object.entries(MAP)
    .map(([name, d]) => `<path d="${d}" fill="${lit.has(name) ? '#59636D' : '#363E46'}"${name === 'diger' ? '' : ` stroke="#1C2024" stroke-width="${2 * px}"`}/>`)
    .join('');
  const d = pts
    .slice(1)
    .map((p, i) => {
      const a = pts[i]!;
      const len = Math.hypot(p[0] - a[0], p[1] - a[1]);
      return `Q${(a[0] + p[0]) / 2},${(a[1] + p[1]) / 2 - len * 0.18} ${p[0]},${p[1]}`;
    })
    .join('');
  const route = v.rota ? `<path class="yl" d="M${pts[0]!.join(',')}${d}" fill="none" stroke="#F07838" stroke-width="${9 * px}" stroke-linecap="round"/>` : '';
  const pins = pts.map(([x, y]) => `<circle class="pn" cx="${x}" cy="${y}" r="${13 * px}" fill="#1C2024" stroke="#F3F3F1" stroke-width="${8 * px}"/>`).join('');
  const train = v.rota ? `<g class="tr"><rect x="${-30 * px}" y="${-11 * px}" width="${60 * px}" height="${22 * px}" rx="${11 * px}" fill="#F3F3F1"/><rect x="${-20 * px}" y="${-4 * px}" width="${34 * px}" height="${8 * px}" rx="${3 * px}" fill="#1C2024"/></g>` : '';
  return {
    html: `<div class="gv hr"><svg viewBox="0 0 1080 780" width="1080" height="780"><g class="km">${land}${route}${pins}${train}</g></svg>${v.yerler.map((y) => `<b>${esc(y)}</b>`).join('')}</div>`,
    data: { pts, view, rota: v.rota },
  };
}

/* ---------- graphics ---------- */

/** Dots instead of a bare count: only small whole numbers can be counted by eye. */
export const countable = (a: number, b: number) => Number.isInteger(a) && Number.isInteger(b) && Math.max(a, b) <= 200 && Math.min(a, b) >= 1 && Math.max(a, b) >= 12 && Math.abs(a - b) / Math.max(a, b) >= 0.1;

export function graphic(v: Visual): { html: string; data: object } {
  switch (v.tur) {
    case 'sayi': {
      const now = splitValue(v.yeni)!;
      const old = v.eski ? splitValue(v.eski)! : null;
      // Dots mean pieces: never for prices or percentages.
      const dots = old && !/[€$%]|ct|cent/i.test(v.yeni) && countable(old.n, now.n) ? Math.max(old.n, now.n) : 0;
      const size = Math.min(236, Math.floor(1420 / Math.max(5, v.yeni.length)));
      return {
        html: `<div class="gv"><p class="et" style="top:${old ? 40 : 110}px">${esc(v.etiket)}</p>${old ? `<div class="es">${esc(v.eski!)}<i></i></div>` : ''}<div class="ye" style="font-size:${dots ? Math.min(150, size) : size}px;${dots ? 'top:276px' : old ? '' : 'top:250px'}"></div>${dots ? `<div class="dk">${'<i></i>'.repeat(dots)}</div>` : ''}</div>`,
        data: { now, old, dots, yeni: v.yeni },
      };
    }
    case 'karsilastir': {
      const s = v.kalemler.map((k) => splitValue(k.deger)!);
      return {
        html: `<div class="gv"><div class="kb">${v.kalemler.map((k) => `<div><b></b><i></i><span>${esc(k.ad)}</span></div>`).join('')}</div></div>`,
        data: { s, max: Math.max(...s.map((x) => x.n)), son: v.kalemler.map((k) => k.deger) },
      };
    }
    case 'harita':
      return mapHtml(v);
    case 'takvim':
      return { html: `<div class="gv"><div class="li">${v.satirlar.map((r) => `<div><b>${esc(r.zaman)}</b><span>${esc(r.olay)}</span></div>`).join('')}</div></div>`, data: {} };
    case 'liste':
      return { html: `<div class="gv"><div class="li">${v.maddeler.map((m) => `<div><em></em><span>${esc(m)}</span></div>`).join('')}</div></div>`, data: {} };
    case 'soz':
      return { html: `<div class="gv sz"><div class="sk"><i class="cz"></i><p class="t2">${v.soz.split(/\s+/).map((w) => `<span>${esc(w)}</span>`).join(' ')}</p><p class="kim">Açıklama: ${esc(v.kim)}</p></div></div>`, data: {} };
  }
}

/* ---------- page ---------- */

/** Easing and DOM helpers of the page scripts. */
export const HELPERS = `
const kis=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),cik=x=>1-Math.pow(1-kis(x),3),gc=x=>{x=kis(x);return x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2};
const q=(s,r=document)=>r.querySelector(s),qa=(s,r=document)=>[...r.querySelectorAll(s)];
`;

/** Draws one graphic: CIZ[tur](panel, data, cues, t, scene start). */
export const DRAW_GRAPHICS = `
const yaz=(v,k)=>v.pre+(v.digits?k.toFixed(v.digits).replace('.',','):Math.round(k).toString().replace(/\\B(?=(\\d{3})+(?!\\d))/g,'.'))+v.post;
const giris=(e,k,y=46)=>{e.style.opacity=k;e.style.transform='translateY('+y*(1-k)+'px)';};
const CIZ={
 sayi(p,d,c,t){const n=q('.ye',p),e=q('.es',p),at=c[c.length-1],k=gc((t-at+.1)/1.1),from=d.old?d.old.n:0,v=from+(d.now.n-from)*k;
  giris(q('.et',p),cik((t-c[0]+.5)/.4));
  if(e){giris(e,cik((t-c[0]+.2)/.4));q('i',e).style.transform='scaleX('+cik((t-at+.25)/.3)+')';}
  n.textContent=k>=1?d.yeni:yaz(d.now,v);giris(n,cik((t-at+.25)/.35));
  if(d.dots){const col=18,a=cik((t-c[0]+.3)/1),off=qa('.dk i',p);off.forEach((o,i)=>{const ka=i<d.old.n?cik((a*1.2-i/d.dots)/.2):0,y=i<d.now.n?(i<d.old.n?1:cik((k*1.2-i/d.dots)/.2)):0,gd=i<d.now.n?0:kis((k*1.25-(d.old.n-i)/Math.max(1,d.old.n-d.now.n))/.25);
   o.style.opacity=(i<d.old.n?ka:y)*(1-gd);o.style.transform='translate('+(72+(i%col)*52)+'px,'+(450+Math.floor(i/col)*(d.dots>108?27:50)+160*gd*gd)+'px) scale('+(d.dots>108?.62:1)+')';});}},
 karsilastir(p,d,c,t){qa('.kb div',p).forEach((e,i)=>{const k=gc((t-c[i]+.25)/1.1),s=d.s[i];q('i',e).style.height=560*s.n/d.max*k+'px';q('b',e).textContent=k>=1?d.son[i]:yaz(s,s.n*k);e.style.opacity=cik(k*8);});},
 harita(p,d,c,t,a){const yl=q('.yl',p),L=yl?yl.getTotalLength():0,h=gc((t-a-.3)/2.4),z=d.view.s*(1+.9*(1-h)),f=d.pts[0],cx=f[0]+(d.view.x-f[0])*h,cy=f[1]+(d.view.y-f[1])*h;
  q('.km',p).setAttribute('transform','translate('+(540-cx*z)+','+(390-cy*z)+') scale('+z+')');
  const n=d.pts.length,k=d.rota?gc((t-c[n-1]+.9)/2.2):1;
  if(yl){yl.style.strokeDasharray=L;yl.style.strokeDashoffset=L*(1-k);yl.style.opacity=k>.001?1:0;const m=yl.getPointAtLength(L*k),o=yl.getPointAtLength(Math.max(0,L*k-2)),r=yl.getPointAtLength(Math.min(L,L*k+2)),T=q('.tr',p);
   T.setAttribute('transform','translate('+m.x+','+m.y+') rotate('+Math.atan2(r.y-o.y,r.x-o.x)*57.2958+')');T.style.opacity=k>.001&&k<1?1:0;}
  const pn=qa('.pn',p),lb=qa('b',p);d.pts.forEach((s,i)=>{const g=i===0?cik((t-a-.5)/.4):d.rota?cik((k-(i/(n-1)-.12))/.12):cik((t-c[i])/.4),X=540+(s[0]-cx)*z,Y=390+(s[1]-cy)*z,w=lb[i].offsetWidth;
   pn[i].style.opacity=g;lb[i].style.opacity=g;lb[i].style.transform='translate('+kis(X-w/2,30,1050-w)+'px,'+(s[1]<=d.view.y?Y-86:Y+26)+'px)';});},
 takvim(p,d,c,t){qa('.li div',p).forEach((e,i)=>giris(e,cik((t-c[i]+.25)/.45),70));},
 liste(p,d,c,t){qa('.li div',p).forEach((e,i)=>{giris(e,cik((t-c[i]+.25)/.45),70);q('em',e).style.background=t>c[i]+.35?'#F07838':'transparent';});},
 soz(p,d,c,t,a){q('.cz',p).style.transform='scaleY('+gc((t-c[0]+.4)/.8)+')';const w=qa('.t2 span',p);w.forEach((e,i)=>giris(e,cik((t-c[0]+.2-i*.07)/.4),30));giris(q('.kim',p),cik((t-c[0]-.2-w.length*.07)/.4),20);}
};
`;

/** Title fitting, opening/closing card and captions; needs SC-style scene data and KAR. */
export const DRAW_CARDS = `
function basliklar(){for(const e of qa('.t')){const max=e.closest('.blok')?480:190;let s=parseFloat(getComputedStyle(e).fontSize);while((e.offsetHeight>max||e.scrollWidth>e.clientWidth+1)&&s>44){s-=2;e.style.fontSize=s+'px';}}}
function kart(p,s,i,t){const u=t-s.a;
 qa('.t span',p).forEach((e,j)=>giris(e,i===0&&t<.02?1:cik((u-(i?-.05:0)-.05*j)/.45)));
 if(s.derece!==undefined){const k=cik((u-.25)/1);q('.hv b',p).textContent=(s.derece<0?'−':'')+Math.round(Math.abs(s.derece)*k)+'°';giris(q('.hv',p),cik((u-.15)/.5));}}
function altyazi(p,t){const L=qa('.cap p',p);let c=-1;L.forEach((l,j)=>{if(t>=+l.dataset.a-.06&&t<+l.dataset.b+.1)c=j;});
 L.forEach((l,j)=>{l.style.visibility=j===c?'inherit':'hidden';if(j===c)for(const e of l.children)e.style.color=KAR?'rgba(243,243,241,'+(.45+.55*kis((t-+e.dataset.a+.03)/.12))+')':'';});}
`;

const SCRIPT = `${HELPERS}${DRAW_GRAPHICS}${DRAW_CARDS}
const pan=qa('.pa'),kam=q('.kam'),alt=q('.alt'),ust=q('.ust'),son=SC.length-1;
let hazir=false;
function kur(){hazir=true;basliklar();}
window.render=t=>{
 if(!hazir)kur();
 let x=0,ak=0;SC.forEach((s,i)=>{if(i){x+=gc((t-s.a+.1)/.6);if(t>=s.a+.2)ak=i;}});
 kam.style.transform='translateX('+(-1080*x)+'px)';
 const w=1080*t/TOP;q('.ray').style.width=w+'px';q('.ist').style.left=kis(w,20,1060)+'px';qa('.dur').forEach((e,i)=>e.style.background=t>=SC[i+1].a?'#F07838':'#767C82');
 q('span',ust).textContent=SC[ak].pill;q('.kay').textContent=SC[ak].kaynak;
 const go=SC[son].reklam?1-kis(x-son+1):1;alt.style.opacity=go;ust.style.opacity=go;
 pan.forEach((p,i)=>{const on=Math.abs(i-x)<1;p.style.visibility=on?'visible':'hidden';if(!on)return;const s=SC[i],u=t-s.a,f=q('.f',p),g=q('.g2',p);
  if(f)f.style.transform='translateX('+(x-i)*300+'px) scale('+(1.05+.08*kis((u+.4)/(s.b-s.a+.8)))+')';
  if(g)g.style.opacity=s.v?.10+.70*gc((u-.6)/.9):0;
  kart(p,s,i,t);altyazi(p,t);
  if(s.v)CIZ[s.v](p,s.d,s.c,t,s.a);});
 if(window.__yer)window.__yer(t,x);
};
`;

/**
 * Large above the title on the opening and closing cards; during the stories
 * it moves to the header corner, so the photo and the graphic stay free and
 * the voice still has a face.
 */
const ringScript = (fn: string) => `{const FIT=${ringFitJs(FRAMES.story)},KOSE={cx:952,cy:281,scale:.46};let yer=null;
const ara=(a,b,k)=>a+(b-a)*k;
window.__yer=(t,x)=>{if(!yer)yer=pan.map((p,i)=>{const b=q('.blok',p);return SC[i].buyuk&&b?{cx:540,...FIT(b.offsetTop,1.25)}:KOSE;});
 const i=Math.floor(x),k=x-i,a=yer[i],b=yer[Math.min(i+1,son)];
 window.${fn}(t,{cx:ara(a.cx,b.cx,b===KOSE?1-(1-k)**2:k*k),cy:ara(a.cy,b.cy,b===KOSE?1-(1-k)**3:k**3),scale:ara(a.scale,b.scale,k),alpha:SC[son].reklam?1-kis(x-son+1):1});};}`;

export const titleSpans = (t: string) => t.split(/\s+/).map((w) => `<span>${esc(w)}</span>`).join(' ');

export function captionHtml(lines: Line[]): string {
  return `<div class="cap">${lines
    .map((l) => `<p data-a="${l.start.toFixed(3)}" data-b="${l.end.toFixed(3)}">${l.words.map((w) => `<i data-a="${w.start.toFixed(3)}">${esc(w.text)}</i>`).join('')}</p>`)
    .join('')}</div>`;
}

export const photo = (image?: string) => (image ? `<div class="f" style="background-image:url('${photoDataUri(image)}')"></div>` : '');
/** Pool photos named `.foto.` are real; the others are generated and say so. */
export const isGenerated = (image?: string) => Boolean(image) && !/\.foto\./.test(image!);

export function storyCredit(s: SceneStory): string {
  return [`Kaynak: ${s.sources.join(', ')}`, isGenerated(s.image) ? 'Görsel: yapay zekâ' : ''].filter(Boolean).join('. ');
}

/** Opening card (greeting, date, weather) or closing card: inner markup and scene data. */
export function cardScene(s: Exclude<Scene, SceneStory>, caps: string, coverImage?: string): { html: string; data: Record<string, unknown> } {
  const base = { a: s.start, b: s.end };
  if (s.kind === 'open') {
    const { date, weekday } = turkishDate(s.isoDate);
    const wx = s.weather ? `<div class="hv"><b></b>${iconSvg(s.weather.icon, 170)}<p>${esc(s.weather.condition)}</p></div>` : '';
    return {
      html: `${photo(s.image)}<div class="g1"></div><div class="blok"><h1 class="t">${titleSpans(s.title)}</h1><p class="gun">${esc(weekday)}, ${esc(date)}</p>${wx}</div>${caps}`,
      data: { ...base, buyuk: true, pill: s.pill, kaynak: isGenerated(s.image) ? 'Görsel: yapay zekâ' : '', ...(s.weather ? { derece: Math.round(s.weather.lead) } : {}) },
    };
  }
  // The sponsor's slide carries its own text and label: nothing is laid over it.
  if (s.jpeg) return { html: `<div class="reklam" style="position:absolute;inset:0;background-image:url('data:image/jpeg;base64,${s.jpeg.toString('base64')}')"></div>`, data: { ...base, pill: 'Reklam', kaynak: '', reklam: true } };
  return {
    html: `${photo(coverImage)}<div class="g1"></div><div class="blok"><h1 class="t">${titleSpans(s.title)}</h1><p class="gun">${esc(config.brand.handle)}</p></div>${caps}`,
    data: { ...base, buyuk: true, pill: s.pill, kaynak: isGenerated(coverImage) ? 'Görsel: yapay zekâ' : '' },
  };
}

export function stationPage(o: { scenes: Scene[]; lines: Line[]; karaoke: boolean; ring?: RingData }): string {
  const total = o.scenes.at(-1)!.end;
  const cover = o.scenes.find((s) => s.kind === 'open');
  const parts = o.scenes.map((s, i) => {
    const own = o.lines.filter((l) => l.start >= s.start - 0.01 && l.start < s.end - 0.01);
    const caps = captionHtml(own);
    const base = { a: s.start, b: s.end };
    const pane = (inner: string, cls = '') => `<section class="pa${cls}" style="left:${i * 1080}px">${inner}</section>`;
    if (s.kind !== 'story') {
      const card = cardScene(s, caps, cover?.kind === 'open' ? cover.image : undefined);
      return { html: pane(card.html), data: card.data };
    }
    const data = { ...base, pill: s.label, kaynak: storyCredit(s) };
    if (!s.visual) return { html: pane(`${photo(s.image)}<div class="g1"></div><div class="blok"><h1 class="t">${titleSpans(s.title)}</h1></div>${caps}`), data };
    const g = graphic(s.visual);
    const words = own.flatMap((l) => l.words);
    return {
      html: pane(`${photo(s.image)}<div class="g1"></div><div class="g2"></div><h1 class="t">${titleSpans(s.title)}</h1>${g.html}${caps}`),
      data: { ...data, v: s.visual.tur, d: g.data, c: cues(s.visual, words, s.start, s.end) },
    };
  });
  const ring = o.ring ? ringParts(o.ring, { maxScale: 1.25 }) : null;
  const stops = o.scenes.slice(1).map((s) => `<i class="dur" style="left:${((s.start / total) * 1080).toFixed(1)}px"></i>`).join('');
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}${STATION_CSS}${ring?.css ?? ''}</style></head><body><div class="kam">${parts.map((p) => p.html).join('')}</div>${ring?.html ?? ''}
<div class="ust"><b>${esc(config.brand.wordmark.toLocaleUpperCase('tr-TR'))}</b><span></span></div><div class="alt"><div class="ray0"></div>${stops}<div class="ray"></div><i class="ist"></i><p class="kay"></p></div>
<script>const SC=${json(parts.map((p) => p.data))},TOP=${total},KAR=${o.karaoke};${SCRIPT}${ring ? ring.script + ringScript(ring.fn) : ''}</script></body></html>`;
}
