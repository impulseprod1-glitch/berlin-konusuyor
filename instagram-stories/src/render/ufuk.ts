import { cues } from '../animasyon.ts';
import { config } from '../config.ts';
import { signs } from './bulten.ts';
import { captionHtml, cardScene, DRAW_CARDS, esc, HELPERS, isGenerated, json, photo, STATION_CSS, storyCredit, titleSpans } from './durak.ts';
import { fontFaceCss } from './fonts.ts';
import type { RingData } from './halka.ts';
import type { Sky } from './renk.ts';
import type { Line, Scene } from './sesli.ts';

/*
 * The narrated bulletin above one horizon: the edge of the earth with the light
 * behind it, sunrise colours in the morning, dusk in the evening (renk.ts → sky).
 * The horizon never leaves the screen. It stands low under the greeting, rises
 * for the stories and sinks again at the end. Each story's photo fills the sky
 * above it, uncovered; every word stands on the dark below. The light is the
 * voice: loudness runs outwards from the sun along the horizon.
 *
 * Layers, back to front: photos (.gk), light (canvas .is, screen), stars, earth
 * and its bright rim (canvas .yr), text (.pa). Like stationPage in durak.ts, the
 * page exposes window.render(t), a pure function of the video second.
 */

export const WORDS_CSS = `
.pa{left:0;visibility:hidden}
.ust,.kay{z-index:6}
.pa .blok{top:344px;bottom:auto}
.pa .blok .t{font-size:146px;line-height:1.0;letter-spacing:-.045em;text-shadow:none}
.pa .gun{margin-top:34px}
.pa .hv{gap:28px;margin-top:44px}.pa .hv b{font-size:128px}.pa .hv svg{width:120px;height:120px}
.pa .cap p{font-size:54px;line-height:1.22;gap:2px 14px}
.hb .t{top:1096px;font-size:78px;line-height:1.06}
.pl{position:absolute;left:72px;right:72px;top:1092px;font-family:'Montserrat';font-weight:800;font-size:76px;line-height:1.06;letter-spacing:-.035em;text-wrap:balance}
.pl small{display:block;margin-bottom:8px;font-family:'Inter';font-weight:600;font-size:40px;line-height:1.2;letter-spacing:0;color:var(--soft)}
.pl.by{font-size:168px;line-height:1;letter-spacing:-.05em;white-space:nowrap}
/* No fitting photo: the words take the sky themselves. */
.gok .blok .t{font-size:132px;line-height:1.03}
.gok .pl{top:360px;font-size:120px;line-height:1.03}.gok .pl small{font-size:46px;margin-bottom:16px}.gok .pl.by{font-size:250px;line-height:1}
.ac{position:absolute;left:72px;right:72px;top:1112px;font-family:'Montserrat';font-weight:800;font-size:104px;line-height:1.06;letter-spacing:-.045em;text-wrap:balance}
.ac i{font-style:normal}.ac.ug{top:352px;font-size:132px;line-height:1.03}
.rk{position:absolute;inset:0;z-index:9;visibility:hidden}
`;

const CSS = `
.gk,.is,.yr{position:absolute;left:0;top:0;width:1080px;height:1920px}
.gk{overflow:hidden}
.gk>div{position:absolute;inset:0;visibility:hidden}
.gk .fo{position:absolute;left:0;right:0;top:0;height:1150px;overflow:hidden;-webkit-mask-image:linear-gradient(180deg,#000 0,#000 66%,transparent 96%)}
.gk .fo::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(28,32,36,.82) 0,rgba(28,32,36,.66) 24%,rgba(28,32,36,0) 46%)}
.gk .fon{height:1440px;-webkit-mask-image:linear-gradient(180deg,#000 88%,transparent 98%)}
.gk .fon::after{background:linear-gradient(180deg,rgba(28,32,36,.8) 0,rgba(28,32,36,.7) 50%,rgba(28,32,36,.28) 88%)}
.gk .f{transform-origin:50% 45%}
.is{mix-blend-mode:screen}
${WORDS_CSS}`;

/** Light of the sky. d = distance above the horizon in screen widths; the rest falls off from there. */
const SHADER = `#version 300 es
precision highp float;out vec4 o;
uniform vec3 w,r0,r1,r2,r3;uniform float hy,sx,foto,guc,v[40];
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float ses(float x){float p=clamp(x,0.,1.)*37.+1.,t=fract(p);int i=int(p);float a=v[i-1],b=v[i],c=v[i+1],d=v[min(i+2,39)],q=1.-t;return(q*q*q*a+(3.*t*t*t-6.*t*t+4.)*b+(-3.*t*t*t+3.*t*t+3.*t+1.)*c+t*t*t*d)/6.;}
void main(){vec2 p=vec2(gl_FragCoord.x,960.-gl_FragCoord.y)/540.;vec2 c=vec2(.5,hy+2.2);float d=length(p-c)-2.2;
 float dx=p.x-sx,g=exp(-dx*dx*4.6),s=ses(abs(dx)),e=.55+1.15*s,k=1.-.9*foto,D=max(d,0.);
 vec3 f=r3*exp(-D*1.9)*(.13+.16*g)*k;
 f+=r2*exp(-D*(4.2-1.5*g))*(.20+.42*g)*(.8+.4*s)*k;
 f+=r1*exp(-D*(9.-3.4*g-2.2*s))*(.20+.72*g)*e*(1.-.45*foto);
 f+=r0*exp(-D*(21.-8.*g-4.*s))*(.12+1.05*g)*e;
 f+=w*exp(-D*(85.-20.*s))*(.12+1.5*g)*e;
 vec2 z=p-(c+normalize(vec2(sx,hy)-c)*2.2);f+=mix(w,r0,.3)*.0042*(.6+.9*s)/(dot(z,z)*1.6+.0032);
 f*=guc;f=max(mix(vec3(dot(f,vec3(.25,.6,.15))),f,1.3),0.);f=f*(1.+f*.12)/(1.+f*.5);f=pow(f,vec3(1./2.2));
 o=vec4(f+(h(gl_FragCoord.xy)-.5)*.014,1.);}`;

/** Every word on screen: yazilar(t, scene progress, position, scene shown, change). Shared with cam.ts. */
export const WORDS_SCRIPT = `${HELPERS}${DRAW_CARDS}
const pan=qa('.pa'),ust=q('.ust'),kay=q('.kay'),son=SC.length-1,ara=(a,b,k)=>a+(b-a)*k,yum=x=>{x=kis(x);return x*x*(3-2*x);};
let hazir=false;
function kur(){hazir=true;basliklar();
 for(const e of qa('.pl,.ac')){const max=e.matches('.ug')?560:e.matches('.ac')?400:e.closest('.gok')?560:232;let z=parseFloat(getComputedStyle(e).fontSize);while((e.offsetHeight>max||e.scrollWidth>e.clientWidth+1)&&z>40){z-=2;e.style.fontSize=z+'px';}}}
function yazilar(t,K,x,ak,kk){
 pan.forEach((p,i)=>{const c=SC[i],cik2=i<son?1-yum(K[i+1]/.42):1,bas=i&&SC[i-1].foto===1&&c.foto<1?.7:.55,gir=i?yum((K[i]-bas)/(1-bas)):1,on=gir>0&&cik2>0;p.style.visibility=on?'visible':'hidden';if(!on)return;p.style.opacity=gir*cik2;
  kart(p,c,i,t);altyazi(p,t);
  // The first frame is the cover: its title stands from the start.
  if(!i)for(const e of qa('.t span',p)){e.style.opacity=1;e.style.transform='none';}
  if(c.haber){const C=c.c||[],P=qa('.pl',p),T=q('.t',p);if(T)T.style.opacity=P.length?1-yum((t-C[0]+.5)/.3):1;
   P.forEach((e,j)=>{const o=yum((t-C[j]+.2)/.4)*(1-yum((t-(C[j+1]??1e9)+.5)/.3));e.style.opacity=o;e.style.transform='translateY('+26*(1-yum((t-C[j]+.2)/.55))+'px)';});}
  // The hook stands from the first frame, dim; each word lights up as it is read.
  for(const w of qa('.ac i',p))w.style.opacity=KAR?.62+.38*yum((t-+w.dataset.a+.1)/.2):1;});
 const go=SC[son].reklam?1-kis(x-son+1):1,et=kk>0&&kk<1?Math.abs(kk-.5)*2:1,e=q('span',ust),c=SC[ak];
 e.textContent=c.pill;kay.textContent=c.kaynak;e.style.opacity=yum(et);kay.style.opacity=yum(et)*go;ust.style.opacity=go;
 const rk=q('.rk');if(rk){rk.style.visibility=go<1?'visible':'hidden';rk.style.opacity=1-go;}
}
`;

const SCRIPT = `${WORDS_SCRIPT}
const fot=qa('.gk>div');
const cv=q('.is'),gl=cv.getContext('webgl2',{preserveDrawingBuffer:true,antialias:false}),y=q('.yr').getContext('2d'),U={};
if(!gl)throw new Error('WebGL2 yok');
{const pr=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,'#version 300 es\\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}'],[gl.FRAGMENT_SHADER,FS]]){const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));gl.attachShader(pr,x);}
 gl.bindAttribLocation(pr,0,'a');gl.linkProgram(pr);gl.useProgram(pr);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 for(const n of['w','r0','r1','r2','r3','hy','sx','foto','guc','v'])U[n]=gl.getUniformLocation(pr,n);
 const lin=h=>[1,3,5].map(i=>Math.pow(parseInt(h.slice(i,i+2),16)/255,2.2));['w','r0','r1','r2','r3'].forEach((n,i)=>gl.uniform3fv(U[n],lin(GOK.isik[i])));}
// Loudness with a fast rise and a slow fall; without a voice the light only breathes.
const LD=[];{let l=0;for(const r of SES?SES.rms:[]){l=r>l?ara(l,r,.4):ara(l,r,.1);LD.push(l);}}
const ses=t=>{const nefes=.16+.05*Math.sin(t*1.5);if(!SES)return nefes;const p=(t-SES.lead)*SES.fps,i=Math.floor(p);if(i<0||i>=LD.length)return nefes;return Math.max(nefes,ara(LD[i],LD[Math.min(LD.length-1,i+1)],p-i));};
const YD=Array.from({length:70},(_,i)=>{const r=n=>{const x=Math.sin((i+1)*n)*43758.5453;return x-Math.floor(x);};return[r(12.98)*1080,r(78.23)*980,.6+1.1*r(37.7),r(93.9)*6.3];});
const ALCAK=1290,YUKSEK=1000;
const rgba=(h,a)=>'rgba('+[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)).join(',')+','+a+')';
function ufuk(t,hy,sx,foto,guc,s){
 gl.uniform1f(U.hy,hy/1080);gl.uniform1f(U.sx,sx/1080);gl.uniform1f(U.foto,foto);gl.uniform1f(U.guc,guc);
 // The voice travels from the sun to both sides.
 gl.uniform1fv(U.v,Array.from({length:40},(_,i)=>ses(t-i*.016)*(1-.35*i/40)));gl.drawArrays(gl.TRIANGLES,0,3);gl.finish();
 const R=2376,cy=hy+R,W=GOK.isik[0],A=GOK.isik[1],B=GOK.isik[2];y.clearRect(0,0,1080,1920);
 if(GOK.yildiz&&foto<1)for(const[x,Y,r,f]of YD){const a=(1-foto)*.75*kis((hy-Y)/520)*(.6+.4*Math.sin(t*1.3+f));if(a>0){y.fillStyle='rgba(243,243,241,'+a+')';y.beginPath();y.arc(x,Y,r,0,7);y.fill();}}
 const o=sx/1080;
 const cizgi=(w,c,a,yay)=>{const G=y.createLinearGradient(0,0,1080,0);for(const[x,k]of[[-1,.16],[-.45*yay,.3],[-.12*yay,.9],[0,1],[.12*yay,.9],[.45*yay,.3],[1,.16]])G.addColorStop(kis(o+x),rgba(c,a*k));y.strokeStyle=G;y.lineWidth=w;y.beginPath();y.arc(540,cy,R,-Math.PI/2-.26,-Math.PI/2+.26);y.stroke();};
 // Light spilling a little over the edge, strongest under the sun.
 y.beginPath();y.arc(540,cy,R,0,7);y.fillStyle=ZEMIN;y.fill();
 let g=y.createRadialGradient(540,cy,R-230,540,cy,R);g.addColorStop(0,rgba(B,0));g.addColorStop(.72,rgba(B,.05));g.addColorStop(.93,rgba(A,.13));g.addColorStop(1,rgba(A,.34+.2*s));
 y.save();y.beginPath();y.arc(540,cy,R,0,7);y.clip();y.fillStyle=g;y.fillRect(0,hy-4,1080,400);
 g=y.createLinearGradient(0,0,1080,0);const kt=x=>kis(o+x);for(const[x,a]of[[-.75,1],[-.42,.8],[0,0],[.42,.8],[.75,1]])g.addColorStop(kt(x),rgba(ZEMIN,a));y.fillStyle=g;y.fillRect(0,hy-4,1080,400);y.restore();
 cizgi(3+1.5*s,'#FFFFFF',.98,1.35);
}
window.render=t=>{
 if(!hazir)kur();
 // Not before the last word has been read.
 const K=SC.map((s,i)=>i?yum((t-s.a+.35)/.95):1);let x=0,ak=0;K.forEach((k,i)=>{if(i){x+=k;if(k>=.5)ak=i;}});
 const kb=Math.floor(x),kk=x-kb,a=SC[kb],b=SC[Math.min(son,kb+1)],s=ses(t),n=t/TOP;
 const yer=c=>c.foto===1?YUKSEK:ALCAK,foto=ara(a.foto,b.foto,kk);
 // Between two stories the light sinks and rises again: a small sunrise for each.
 const hy=ara(yer(a),yer(b),gc(kk))+(a.foto===1&&b.foto===1?46*Math.sin(Math.PI*kk):0);
 ufuk(t,hy,540+(GOK.yon*(n-.5))*420,foto,ara(GOK.guc[0],GOK.guc[1],n)*(1-.3*Math.sin(Math.PI*kk)),s);
 fot.forEach((e,i)=>{const c=SC[i],k=K[i],on=k>0&&(i===son||K[i+1]<1);e.style.visibility=on?'visible':'hidden';if(!on)return;
  // Gone before the next one is alone: its soft lower edge would let this one shine through.
  e.style.opacity=k*(i<son?1-yum((K[i+1]-.4)/.6):1);const f=q('.f',e);
  if(f){const u=kis((t-c.a+.7)/(c.b-c.a+1));f.style.transform='scale('+(1.05+.08*u)+') translate('+(i%2?-1:1)*(1.6*u-.8)+'%,0)';}});
 yazilar(t,K,x,ak,kk);
};
`;

/**
 * Markup and scene data of every scene. `below`: the words never stand on the
 * photo, whether or not it is the story's own (cam.ts).
 */
export function wordScenes(o: { scenes: Scene[]; lines: Line[]; below?: boolean }): { parts: { photo: string; html: string; data: Record<string, unknown>; image?: string }[]; ad: string } {
  let ad = '';
  const cover = o.scenes.find((s) => s.kind === 'open');
  const view = cover?.kind === 'open' ? cover.image : undefined;
  // A photo of the story is shown clearly (foto 1); a view is only a dark background (.5).
  const calm = (path?: string) => (path ? `<div class="fo fon">${photo(path)}</div>` : '');
  const parts = o.scenes.map((s) => {
    const own = o.lines.filter((l) => l.start >= s.start - 0.01 && l.start < s.end - 0.01);
    const caps = captionHtml(own);
    if (s.kind !== 'story') {
      // The opening photo, darkened, stands behind the opening and closing cards.
      const { image: _photo, ...bare } = { image: undefined, ...s };
      const card = cardScene(bare as typeof s, caps);
      if (s.kind === 'close' && s.jpeg) {
        ad = card.html;
        return { photo: '', html: caps, data: { ...card.data, foto: 0 } };
      }
      return { photo: calm(view), ...(view ? { image: view } : {}), html: card.html.replace('<div class="g1"></div>', ''), data: { ...card.data, foto: view ? 0.5 : 0, kaynak: isGenerated(view) ? 'Görsel: yapay zekâ' : '' } };
    }
    const data = { a: s.start, b: s.end, pill: s.label, kaynak: storyCredit(s.image ? s : { ...s, image: s.backdrop! }), haber: true, foto: s.image ? 1 : s.backdrop ? 0.5 : 0 };
    const picture = s.image ? `<div class="fo">${photo(s.image)}</div>` : calm(s.backdrop);
    const under = o.below || Boolean(s.image);
    const path = s.image ?? s.backdrop;
    const shown = path ? { image: path } : {};
    if (s.hook) return { photo: picture, ...shown, html: `<p class="ac${under ? '' : ' ug'}">${own.flatMap((l) => l.words).map((w) => `<i data-a="${w.start.toFixed(3)}">${esc(w.text)}</i>`).join(' ')}</p>`, data };
    const list = signs(s.visual);
    const title = `<h1 class="t">${titleSpans(s.title)}</h1>`;
    return {
      photo: picture,
      ...shown,
      html: `<div class="${under ? 'hb' : 'gok'}">${under ? title : `<div class="blok">${title}</div>`}${list.map((x) => `<div class="pl${x.big ? ' by' : ''}">${x.small ? `<small>${esc(x.small)}</small>` : ''}${esc(x.text)}</div>`).join('')}</div>${caps}`,
      data: { ...data, ...(s.visual && list.length > 0 ? { c: cues(s.visual, own.flatMap((l) => l.words), s.start, s.end) } : {}) },
    };
  });
  return { parts, ad };
}

export function horizonPage(o: { sky: Sky; scenes: Scene[]; lines: Line[]; karaoke: boolean; ring?: RingData }): string {
  const { parts, ad } = wordScenes(o);
  const voice = o.ring ? { fps: o.ring.fps, rms: o.ring.rms, lead: o.ring.lead } : null;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}${STATION_CSS}${CSS}</style></head><body>
<div class="gk">${parts.map((p) => `<div>${p.photo}</div>`).join('')}</div><canvas class="is" width="540" height="960"></canvas><canvas class="yr" width="1080" height="1920"></canvas>
${parts.map((p) => `<section class="pa">${p.html}</section>`).join('')}
<div class="ust"><b>${esc(config.brand.wordmark.toLocaleUpperCase('tr-TR'))}</b><span></span></div><p class="kay"></p>${ad ? `<div class="rk">${ad}</div>` : ''}
<script>const SC=${json(parts.map((p) => p.data))},KAR=${o.karaoke},TOP=${o.scenes.at(-1)!.end},GOK=${json(o.sky)},ZEMIN='#1C2024',SES=${json(voice)},FS=${json(SHADER)};${SCRIPT}</script></body></html>`;
}
