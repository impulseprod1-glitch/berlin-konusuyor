import { cues, numbersOf, type Visual } from '../animasyon.ts';
import { config } from '../config.ts';
import type { BulletinLook } from '../gorunum.ts';
import { captionHtml, cardScene, DRAW_CARDS, DRAW_GRAPHICS, esc, graphic, HELPERS, json, photo, STATION_CSS, storyCredit, titleSpans } from './durak.ts';
import { fontFaceCss } from './fonts.ts';
import { FRAMES, ringFitJs, ringParts, type RingData } from './halka.ts';
import { modelScript } from './maket.ts';
import type { Line, Scene, SceneStory } from './sesli.ts';

/*
 * The narrated bulletin in one of three looks (src/gorunum.ts): giant words,
 * speech bubbles, or one flight over the city model.
 *
 * Made to be easy on the eye. No hard cuts: scenes melt into each other for
 * about a second while the picture keeps drifting forward (over the model the
 * camera simply flies on), the old text is gone before the new text comes, and
 * nothing jumps, bounces or flashes. The voice ring never leaves the
 * screen and glides from place to place.
 *
 * Like stationPage in durak.ts, the page exposes window.render(t).
 */

const CSS = `
.pa{left:0;visibility:hidden}
.zm{position:absolute;inset:0;transform-origin:50% 46%}
.ic{position:absolute;inset:0}
.pa .f{inset:-2px}
.ust{z-index:20}.kay{z-index:20}
.bg1{position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,32,36,.72) 0,rgba(28,32,36,.14) 24%,rgba(28,32,36,.1) 52%,rgba(28,32,36,.82) 86%)}
.bn{position:absolute;left:72px;top:0;max-width:880px;padding:36px 46px 42px;border-radius:50px 50px 50px 12px;background:var(--fg);color:var(--bg);font-family:'Montserrat';font-weight:700;font-size:58px;line-height:1.16;letter-spacing:-.03em;transform-origin:0 100%}
.bn i{font-style:normal}
.bn .nk{position:absolute;left:0;bottom:0;width:176px;height:96px;display:flex;align-items:center;justify-content:center;gap:16px}
.nk i{width:18px;height:18px;border-radius:50%;background:var(--bg)}
.gb{position:absolute;left:72px;top:352px;width:880px;overflow:hidden;border-radius:50px;background:var(--bg);box-shadow:0 14px 40px rgba(0,0,0,.24);transform-origin:0 100%}
.gb .gv{top:0;left:0;right:auto;width:1080px;transform:scale(.8148);transform-origin:0 0}
.gb .li{top:34px}
.kg{position:absolute;inset:0;background:linear-gradient(90deg,rgba(28,32,36,.52) 0,rgba(28,32,36,.4) 45%,rgba(28,32,36,0) 88%),linear-gradient(180deg,rgba(28,32,36,.62) 0,rgba(28,32,36,.46) 30%,rgba(28,32,36,.5) 66%,rgba(28,32,36,.86) 88%)}
.kt{position:absolute;left:0;top:0;width:200px;height:200px;margin:-100px;border-radius:50%;background:var(--or)}
.sb{position:absolute;left:72px;top:0;display:flex;flex-direction:column;gap:8px;transform-origin:0 0}
.sb div{white-space:nowrap}
.sb span{display:inline-block;clip-path:inset(-7% -30% -15% -30%);padding-right:.05em;font-family:'Montserrat';font-weight:800;font-size:100px;line-height:1.04;letter-spacing:-.05em}
.sb i{display:inline-block;font-style:normal;will-change:transform}
.sb .vu{padding:0 .13em;margin:0 -.04em 0 -.02em;border-radius:.14em;background:linear-gradient(var(--or),var(--or)) no-repeat 0 60%/0 86%}
.sb:not(.an) i:not(.vu){text-shadow:0 0 22px rgba(28,32,36,.55)}
.sb.an .vu{background-image:linear-gradient(var(--bg),var(--bg))}
.mk,.mf,.mi{position:absolute;inset:0;width:1080px;height:1920px}
.mf{mask-image:linear-gradient(180deg,#000 0,#000 16%,transparent 34%,transparent 60%,#000 82%)}
.mi{mix-blend-mode:screen;opacity:.6}
.mg{position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,32,36,.72) 0,rgba(28,32,36,.52) 22%,rgba(28,32,36,0) 37%,rgba(28,32,36,0) 60%,rgba(28,32,36,.84) 77%)}
.mb{position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,32,36,.6) 0,rgba(28,32,36,.05) 26%,rgba(28,32,36,.1) 36%,rgba(28,32,36,.88) 74%)}
.pl{position:absolute;left:0;top:0;max-width:800px;padding:20px 34px 25px;border-radius:22px;background:var(--fg);color:var(--bg);font-family:'Montserrat';font-weight:800;font-size:54px;line-height:1.08;letter-spacing:-.035em;text-align:center;transform-origin:50% 100%}
.pl::after{content:'';position:absolute;left:50%;bottom:-17px;margin-left:-18px;border:18px solid transparent;border-bottom:0;border-top-color:var(--fg)}
.pl small{display:block;margin-bottom:6px;font-family:'Inter';font-weight:600;font-size:36px;letter-spacing:0}
.pl.by{font-size:112px}
`;

/* ---------- speech bubbles ---------- */

const words = (ws: Line['words'], stress?: Line['words'][number]) => ws.map((w) => `<i${w === stress ? ' class="vu"' : ''} data-a="${w.start.toFixed(3)}">${esc(w.text)}</i>`).join(' ');

/** Subtitle lines joined back into sentences, one bubble each; a long one is split where a line ends. */
export function bubbles(lines: Line[], maxWords = 15): Line['words'][] {
  const out: Line['words'][] = [];
  let open = false;
  for (const l of lines) {
    const last = out.at(-1);
    if (open && last && last.length + l.words.length <= maxWords) last.push(...l.words);
    else out.push([...l.words]);
    open = !/[.!?…]["”’]?$/.test(l.words.at(-1)?.text ?? '');
  }
  return out;
}

/** Height of a graphic on its 1080 px wide stage: the empty rest is cut off. */
function graphicHeight(v: Visual, dots: boolean): number {
  switch (v.tur) {
    case 'sayi': return dots ? 780 : v.eski ? 590 : 540;
    case 'takvim': return 50 + v.satirlar.length * 180;
    case 'liste': return 50 + v.maddeler.length * 180;
    default: return 780;
  }
}

function bubbleScene(s: SceneStory, own: Line[]): { html: string; data: object } {
  // A quote would only repeat the bubbles.
  const v = s.visual && s.visual.tur !== 'soz' ? s.visual : undefined;
  const g = v ? graphic(v) : undefined;
  const h = v && g ? graphicHeight(v, Boolean((g.data as { dots?: number }).dots)) : 0;
  return {
    html: `<div class="zm">${photo(s.image)}<div class="bg1"></div></div><div class="ic">${bubbles(own).map((ws) => `<p class="bn" data-a="${ws[0]!.start.toFixed(3)}"><span class="mt">${words(ws)}</span><span class="nk"><i></i><i></i><i></i></span></p>`).join('')}${g ? `<div class="gb" style="height:${Math.round(h * 0.8148)}px">${g.html}</div>` : ''}</div>`,
    data: v && g ? { v: v.tur, d: g.data, c: cues(v, own.flatMap((l) => l.words), s.start, s.end) } : {},
  };
}

/* ---------- giant words ---------- */

/** Rows of about equal length, so that each fills the width at a large size. */
export function wordRows<T extends { text: string }>(ws: T[], target = 11): T[][] {
  const rows: T[][] = [];
  let len = 0;
  for (const w of ws) {
    if (rows.length > 0 && len + 1 + w.text.length <= target) {
      rows.at(-1)!.push(w);
      len += 1 + w.text.length;
    } else {
      rows.push([w]);
      len = w.text.length;
    }
  }
  // A short leftover would be blown up to the largest size.
  const last = rows.at(-1);
  if (rows.length > 1 && last!.length === 1 && last![0]!.text.length <= 4) rows.at(-2)!.push(...rows.pop()!);
  return rows;
}

const NAME = /^\p{Lu}/u;

/** The one word of a line worth a marker: its first number, else a one-word name inside the sentence. */
export function stressed(ws: Line['words']): Line['words'][number] | undefined {
  return ws.find((w) => /\d/.test(w.text)) ?? ws.find((w, i) => i > 0 && NAME.test(w.text) && !NAME.test(ws[i - 1]!.text) && !NAME.test(ws[i + 1]?.text ?? '') && !/[.!?…:]$/.test(ws[i - 1]!.text));
}

const hasNumber = (l: Line) => l.words.some((w) => numbersOf(w.text).length > 0);

/** Line from which the accent colour fills the screen, once per edition: the first number, else the story's last sentence. */
export function accentLine(own: Line[]): number {
  const number = own.findIndex(hasNumber);
  if (number >= 0) return number;
  let i = own.length - 1;
  while (i > 0 && !/[.!?…]$/.test(own[i - 1]!.words.at(-1)?.text ?? '')) i--;
  return i;
}

function wordScene(s: SceneStory, own: Line[], accent: boolean): { html: string; data: object } {
  const key = accent ? accentLine(own) : -1;
  return {
    html: `<div class="zm">${photo(s.image)}<div class="kg"></div></div><i class="kt"></i><div class="ic">${own
      .map((l, i) => `<div class="sb${key >= 0 && i >= key ? ' an' : ''}" data-a="${l.start.toFixed(3)}">${wordRows(l.words).map((r) => `<div><span>${words(r, stressed(l.words))}</span></div>`).join('')}</div>`)
      .join('')}</div>`,
    data: key >= 0 ? { tur: own[key]!.start } : {},
  };
}

/* ---------- city model ---------- */

/** Signs pinned over the model, one at a time: what the story's graphic would say. */
export function signs(v?: Visual): { text: string; small?: string; big?: boolean }[] {
  switch (v?.tur) {
    case 'sayi': return [...(v.eski ? [{ text: v.eski, small: 'Önce' }] : []), { text: v.yeni, small: v.etiket, big: true }];
    case 'karsilastir': return v.kalemler.map((k) => ({ text: k.deger, small: k.ad, big: true }));
    case 'takvim': return v.satirlar.map((r) => ({ text: r.olay, small: r.zaman }));
    case 'liste': return v.maddeler.map((m) => ({ text: m }));
    case 'harita': return v.yerler.map((y) => ({ text: y }));
    default: return [];
  }
}

function modelScene(s: SceneStory, own: Line[], caps: string): { html: string; data: object } {
  const list = signs(s.visual);
  return {
    html: `<div class="mg"></div><div class="ic"><h1 class="t">${titleSpans(s.title)}</h1>${list.map((x) => `<div class="pl${x.big ? ' by' : ''}">${x.small ? `<small>${esc(x.small)}</small>` : ''}${esc(x.text)}</div>`).join('')}${caps}</div>`,
    data: { c: s.visual && list.length > 0 ? cues(s.visual, own.flatMap((l) => l.words), s.start, s.end) : [] },
  };
}

/* ---------- page ---------- */

const SCRIPT = `${HELPERS}${DRAW_GRAPHICS}${DRAW_CARDS}
const pan=qa('.pa'),ust=q('.ust'),kay=q('.kay'),son=SC.length-1,ara=(a,b,k)=>a+(b-a)*k,yum=x=>{x=kis(x);return x*x*(3-2*x);};
const renk=k=>'rgb('+[243,243,241].map((a,i)=>Math.round(ara(a,[28,32,36][i],k))).join(',')+')';
let hazir=false,YER;const KUCUK=.46;
function kur(){hazir=true;basliklar();
 for(const e of qa('.sb')){const R=qa('span',e);let h=0;const Z=R.map(r=>{const z=Math.min(250,100*930/r.offsetWidth);h+=z*1.04+8;return z;}),k=Math.min(1,690/h);R.forEach((r,i)=>r.style.fontSize=Z[i]*k+'px');}
 pan.forEach((p,i)=>{const B=qa('.bn',p),g=q('.gb',p),room=g?1370-376-g.offsetHeight:980;for(const e of B){let z=58;while(e.offsetHeight>room&&z>38){z-=2;e.style.fontSize=z+'px';}}SC[i].bh=B.map(e=>e.offsetHeight);SC[i].gh=g?g.offsetHeight:0;});
 pan.forEach((p,i)=>SC[i].sh=qa('.sb',p).map(e=>e.offsetHeight));
 YER=pan.map((p,i)=>{const b=q('.blok',p);return SC[i].buyuk&&b?{cx:540,...FIT(b.offsetTop,1.25)}:SC[i].gor==='balon'?{cx:150,cy:1478,scale:.5}:{cx:952,cy:281,scale:.46};});
}
const okunan=(p,t,az)=>qa('i[data-a]',p).forEach(e=>e.style.opacity=az+(1-az)*yum((t-+e.dataset.a+.1)/.22));
const GOR={
 balon(p,s,t){const B=qa('.bn',p),A=B.map(e=>+e.dataset.a-.1),g=q('.gb',p),k=g?yum((t-s.c[0]+.75)/.8):0,tavan=352+k*(s.gh+24);
  B.forEach((e,i)=>{const nokta=i||A[0]-s.a>.7,pk=nokta?cik((t-A[i]+.62)/.34):1,o=yum((t-A[i]+.06)/.5);let y=0;
   // The older ones make room before the new one appears.
   for(let j=i+1;j<B.length;j++)y+=yum((t-A[j]+1.05)/.75)*(s.bh[j]+24);const top=1370-y-s.bh[i];
   e.style.opacity=(nokta?kis(pk*2):o)*yum((top-tavan+70)/70);e.style.transform='translateY('+top+'px) scale('+(nokta?.5+.5*pk:.94+.06*o)+')';
   // It starts as a small bubble with three waiting dots and opens to the size of the sentence.
   const w=e.offsetWidth,h=s.bh[i];e.style.clipPath=o<1&&nokta?'inset('+(h-96)*(1-o)+'px '+(w-176)*(1-o)+'px 0 0 round 50px 50px 50px 12px)':'';
   q('.mt',e).style.opacity=nokta?yum((o-.35)/.5):1;const n=q('.nk',e);n.style.opacity=nokta?1-yum(o/.35):0;
   if(o<1)qa('i',n).forEach((d,j)=>d.style.transform='translateY('+-7*Math.max(0,Math.sin((t-A[i])*9-j*.8))+'px)');});
  if(KAR)okunan(p,t,.38);
  if(g){g.style.opacity=k;g.style.transform='translateY('+50*(1-k)+'px)';CIZ[s.v](p,s.d,s.c,t,s.a);}},
 kelime(p,s,t){const S=qa('.sb',p),A=S.map(e=>+e.dataset.a),d=q('.kt',p),k=s.tur?gc((t-s.tur+.55)/1):0;s.acik=k;
  d.style.transform='translate(952px,281px) scale('+20*k+')';d.style.opacity=k>0?.84:0;
  // A read line is not taken away: it shrinks to the top and stays there until the next one is read too.
  const ust=i=>380+(i?(1130-s.sh[i-1]*KUCUK-44-s.sh[i])/2+s.sh[i-1]*KUCUK+44:(1130-s.sh[i])/2);
  S.forEach((e,i)=>{const n=A[i+1]??1e9,n2=A[i+2]??1e9,bas=i?A[i]+.02:s.a?A[i]+.1:-1,on=t>bas-.02&&t<n2-.02;e.style.visibility=on?'inherit':'hidden';if(!on)return;
   const m=gc((t-n+.36)/.44),x=yum((t-n2+.36)/.3),y=ara(ust(i),i+1<S.length?ust(i+1)-44-s.sh[i]*KUCUK:0,m)-50*x;
   e.style.transform='translateY('+y+'px) scale('+ara(1,KUCUK,m)+')';e.style.opacity=ara(1,.62,m)*(1-x);e.style.color=renk(k);
   // The whole line rises at once, still dim (the opening line stands from the first frame); each word lights up as it is spoken.
   qa('i',e).forEach((w,j)=>{const a=+w.dataset.a,o=cik((t-bas-j*.045)/.42),l=KAR?yum((t-a+.12)/.2):1;w.style.opacity=kis(o*2.5)*(.48+.52*l);w.style.transform='translateY('+1.08*(1-o)+'em) rotate('+3.5*(1-o)+'deg)';
    if(w.classList.contains('vu')){const v=gc((t-Math.max(a,bas+.2)-.02)/.45);w.style.backgroundSize=100*v+'% 86%';w.style.color=renk(e.classList.contains('an')?1-yum((v-.2)/.5):Math.max(k,yum((v-.2)/.5)));}});});},
 maket(p,s,t,i){kart(p,s,1,t);altyazi(p,t);const n=window.__maket.yer(i);
  qa('.pl',p).forEach((e,i)=>{const o=yum((t-s.c[i]+.15)/.45)*(1-yum((t-(s.c[i+1]??1e9)+.4)/.3)),w=e.offsetWidth/2,X=kis(n.x,w+72,1008-w),Y=kis(n.y-e.offsetHeight-26,570,1330-e.offsetHeight);
   e.style.opacity=o;e.style.transform='translate('+(X-w)+'px,'+(Y+24*(1-o))+'px)';});}
};
window.render=t=>{
 if(!hazir)kur();
 if(window.__maket)window.__maket.ciz(t);
 // Not before the last word has been read.
 const K=SC.map((s,i)=>i?yum((t-s.a+.35)/.95):1);
 let x=0,ak=0;K.forEach((k,i)=>{if(i){x+=k;if(k>=.5)ak=i;}});
 pan.forEach((p,i)=>{const s=SC[i],n=i<son?K[i+1]:0,on=K[i]>0&&n<1;p.style.visibility=on?'visible':'hidden';if(!on)return;
  p.style.opacity=K[i];
  // A new picture is uncovered by a wide soft edge: upwards for the words, from the side for the bubbles.
  if(s.gor==='kelime'||s.gor==='balon'){const m=K[i]<1?'linear-gradient('+(s.gor==='kelime'?0:270)+'deg,#000 '+(-45+145*K[i])+'%,transparent '+145*K[i]+'%)':'none';p.style.opacity=kis(K[i]*2.5);p.style.maskImage=m;}
  // The picture never stops drifting forward, also through the change of scene.
  const u=kis((t-s.a+.7)/(s.b-s.a+1)),z=(s.gor?1.1:1.02)+.07*u+.05*n;for(const e of qa('.zm,.f',p))if(!e.closest('.zm .f'))e.style.transform='scale('+z+')'+(s.gor?' translate('+(i%2?-1:1)*(3.2*u-1.6)+'%,'+(1.4-2.8*u)+'%)':'');
  const yazi=1-yum(n/.45);
  for(const e of qa('.ic,.blok,.cap',p))if(!e.parentElement.closest('.ic'))e.style.opacity=yazi;
  if(s.gor)GOR[s.gor](p,s,t,i);else{kart(p,s,i,t);altyazi(p,t);}});
 const kb=Math.floor(x),kk=x-kb,a=SC[kb],b=SC[Math.min(son,kb+1)],go=SC[son].reklam?1-kis(x-son+1):1;
 const ac=ara(a.acik||0,b.acik||0,kk);q('b',ust).style.color=renk(ac);kay.style.color=ac>.02?renk(ac):'';q('b',ust).style.textShadow=ac>.5?'none':'';
 // Label and source change while nobody can read them.
 const et=kk>0&&kk<1?Math.abs(kk-.5)*2:1,e=q('span',ust),c=SC[ak];e.textContent=c.pill;kay.textContent=c.kaynak;e.style.opacity=yum(et);kay.style.opacity=yum(et)*go;ust.style.opacity=go;
 if(window.__yer)window.__yer(t,yum(kk),YER[kb],YER[Math.min(son,kb+1)],go,ac);
};
`;

export function bulletinPage(o: { look: BulletinLook; scenes: Scene[]; lines: Line[]; karaoke: boolean; ring?: RingData }): string {
  const flying = o.look === 'maket';
  const cover = o.scenes.find((s) => s.kind === 'open');
  const stories = o.scenes.filter((s) => s.kind === 'story' && !s.hook) as SceneStory[];
  const read = (s: Scene) => o.lines.filter((l) => l.start >= s.start - 0.01 && l.start < s.end - 0.01);
  const accent = stories.find((s) => s.visual?.tur === 'sayi' && read(s).some(hasNumber)) ?? stories.find((s) => read(s).some(hasNumber)) ?? stories.find((s) => s.visual?.tur === 'sayi') ?? stories[0];
  const parts = o.scenes.map((scene) => {
    // A story without a photo of its own stands on a general view (config.sabah.backdrops); the model needs none.
    const view = scene.kind === 'story' && !flying ? (scene.image ?? scene.backdrop) : undefined;
    const s = view ? { ...(scene as SceneStory), image: view } : scene;
    const own = read(s);
    const caps = captionHtml(own);
    if (s.kind !== 'story') {
      if (!flying || (s.kind === 'close' && s.jpeg)) return cardScene(s, caps, cover?.kind === 'open' ? cover.image : undefined);
      // The model itself is the picture of the opening and closing cards.
      const { image: _photo, ...bare } = { image: undefined, ...s };
      const card = cardScene(bare as typeof s, caps);
      return { ...card, html: card.html.replace('<div class="g1"></div>', '<div class="mb"></div>') };
    }
    const body = flying ? modelScene(s, own, caps) : o.look === 'kelime' ? wordScene(s, own, scene === accent) : bubbleScene(s, own);
    return { html: body.html, data: { a: s.start, b: s.end, pill: s.label, kaynak: storyCredit(flying ? { ...s, image: undefined } : s), gor: o.look, ...body.data } };
  });
  const ring = o.ring ? ringParts(o.ring, { maxScale: 1.25 }) : null;
  const glide = ring ? `window.__yer=(t,k,a,b,go,koyu)=>window.${ring.fn}(t,{cx:ara(a.cx,b.cx,k),cy:ara(a.cy,b.cy,k),scale:ara(a.scale,b.scale,k),alpha:go,koyu});` : '';
  const flight = flying ? modelScript(o.scenes.map((s) => ({ start: s.start, end: s.end, ...(s.kind === 'story' ? { place: s.place ?? 'kule' } : {}) })), cover?.kind === 'open' ? cover.weather?.icon : undefined) : '';
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}${STATION_CSS}${CSS}${ring?.css ?? ''}</style></head><body>${flying ? '<canvas class="mk" width="1080" height="1920"></canvas><canvas class="mf" width="540" height="960"></canvas><canvas class="mi" width="270" height="480"></canvas>' : ''}${parts.map((p) => `<section class="pa">${p.html}</section>`).join('')}${ring?.html ?? ''}
<div class="ust"><b>${esc(config.brand.wordmark.toLocaleUpperCase('tr-TR'))}</b><span></span></div><p class="kay"></p>
<script>const SC=${json(parts.map((p) => p.data))},KAR=${o.karaoke},FIT=${ringFitJs(FRAMES.story)};${SCRIPT}${ring ? ring.script + glide : ''}</script>${flight ? `<script>${flight}</script>` : ''}</body></html>`;
}
