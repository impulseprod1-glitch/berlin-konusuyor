import { splitValue } from '../animasyon.ts';
import type { NewsScene } from '../reels/haber.ts';
import { turkishDate } from '../time.ts';
import { isGenerated } from './durak.ts';
import { fontFaceCss } from './fonts.ts';
import { escapeHtml, photoDataUri } from './templates.ts';

/*
 * The Friday news Reel, in the family of the Monday calendar: flat colour,
 * one rounded photo card, very large type. The card never leaves: it travels
 * between the lower and the upper half, uncovers the next text on the way,
 * while the next colour opens out from behind it. The spoken sentence lights
 * up word by word. The page exposes window.render(t), a pure function of the
 * time. Text stays between y=220 and y=1600.
 */

export interface TimedScene extends NewsScene {
  start: number;
  end: number;
  words: { text: string; at: number }[];
}

const COLORS = ['#7BE0AE', '#8FB6FF', '#FF8FC0'];
const CARD = { x: 80, w: 920, h: 640 };
const UPPER = 300;
const LOWER = 930;

export function newsReelHtml(o: { scenes: TimedScene[]; total: number; isoDate: string; german: boolean; sources: string[] }): string {
  const { date, weekday } = turkishDate(o.isoDate);
  // The card changes sides at every photo; a scene without one uses the whole height.
  let side = 1;
  const layout = o.scenes.map((s) => (s.image ? (side = 1 - side) : 2));
  const credit = `Kaynak: ${o.sources.join(', ')}.${o.scenes.some((s) => s.image && isGenerated(s.image)) ? ' Görsel: yapay zekâ' : ''}`;
  const photos = o.scenes.map((s) => `<div class="p"${s.image ? ` style="background-image:url(${photoDataUri(s.image)})"` : ''}></div>`).join('');
  const texts = o.scenes
    .map((s, i) => {
      const last = i === o.scenes.length - 1;
      const big = s.big.split(/\s+/).map((w) => `<span class="m"><b>${escapeHtml(w)}</b></span>`).join(' ');
      const line = s.words.map((w) => `<i>${escapeHtml(w.text)}</i>`).join(' ');
      return `<div class="t l${layout[i]}"><h1>${big}</h1><p>${line}</p>${o.german ? `<small>${escapeHtml(s.de)}</small>` : ''}${last ? `<small class="kay" data-k>${escapeHtml(credit)}</small>` : ''}</div>`;
    })
    .join('');
  const data = {
    total: o.total,
    s: o.scenes.map((s, i) => {
      const n = splitValue(s.big);
      return { a: s.start, b: s.end, l: layout[i], w: s.words.map((w) => w.at), n: i > 0 && n && !/^\d+ \p{L}{3,}/u.test(s.big) ? n : null };
    }),
  };
  return `<!doctype html><html lang="tr"><meta charset="utf-8"><style>${fontFaceCss()}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1920px;overflow:hidden;position:relative;background:${COLORS[0]};color:#1A1440;font-family:Montserrat}
.c,.card,.p,.t,.bar,.ust{position:absolute}
.c{inset:0}
.card{left:${CARD.x}px;width:${CARD.w}px;height:${CARD.h}px;border-radius:70px;overflow:hidden;z-index:2;box-shadow:0 40px 70px rgba(26,20,64,.18)}
.ust{z-index:3}
.p{inset:-30px;background-size:cover;background-position:50% 50%}
.t{left:80px;width:920px;display:flex;flex-direction:column}
.l0{top:985px;height:610px}.l1{top:300px;height:600px;justify-content:flex-end}.l2{top:380px;height:1000px;justify-content:center}
h1{font-size:236px;font-weight:850;letter-spacing:-.055em;line-height:.92;white-space:normal}
.l2 h1{font-size:270px}
.m{display:inline-block;overflow:hidden;padding:.06em .06em .14em 0;margin-bottom:-.14em;vertical-align:top}.m b{display:inline-block;font-weight:850;white-space:nowrap}
p{margin-top:26px;font-size:60px;font-weight:700;letter-spacing:-.02em;line-height:1.18}
.l2 p{font-size:70px;margin-top:44px}
i{font-style:normal}
small{display:block;margin-top:24px;font-size:34px;font-weight:650;line-height:1.25}
.kay{font-size:24px;margin-top:18px;opacity:.7}
.ust{left:80px;right:80px;top:226px;display:flex;justify-content:space-between;font-size:30px;font-weight:800}
</style><body>
${o.scenes.map((_, i) => `<div class="c" style="background:${COLORS[i % COLORS.length]}"></div>`).join('')}
<div class="card">${photos}</div>${texts}
<div class="ust"><span>Berlin Konuşuyor</span><span>${escapeHtml(`${date.replace(/ \d{4}$/, '')} ${weekday}`)}</span></div>
<script>
const D=${JSON.stringify(data)},S=D.s,Y=[${UPPER},${LOWER}],H=${CARD.h},MOVE=.85;
const c=x=>Math.max(0,Math.min(1,x)),io=x=>{x=c(x);return x<.5?8*x**4:1-(-2*x+2)**4/2},o=x=>1-(1-c(x))**4,mx=(a,b,k)=>a+(b-a)*k,$=s=>[...document.querySelectorAll(s)];
const bg=$('.c'),ph=$('.p'),tx=$('.t'),card=$('.card')[0];
const parts=tx.map(t=>({h:t.querySelector('h1'),m:[...t.querySelectorAll('.m b')],i:[...t.querySelectorAll('i')],s:[...t.querySelectorAll('small')]}));
const fmt=n=>n.toLocaleString('tr-TR',{maximumFractionDigits:0});
// Shrinks the big words to the width, then everything to the height of its half.
const fit=()=>tx.forEach((t,k)=>{t.style.display='flex';const {h}=parts[k],p=t.querySelector('p');h.style.fontSize=p.style.fontSize='';
 let a=parseFloat(getComputedStyle(h).fontSize),b=parseFloat(getComputedStyle(p).fontSize);
 const wide=()=>parts[k].m.some(m=>m.offsetWidth>905),tall=()=>[...t.children].reduce((n,x)=>n+x.offsetHeight+parseFloat(getComputedStyle(x).marginTop),0)>t.clientHeight;
 while((wide()||tall())&&a>90){a-=4;h.style.fontSize=a+'px'}
 while(tall()&&b>38){b-=2;p.style.fontSize=b+'px'}});
// Card place in scene k; without a photo it waits below the screen.
const spot=k=>S[k].l===2?{y:2000,r:0}:{y:Y[S[k].l],r:0};
window.render=t=>{
 let k=0;S.forEach((s,i)=>{if(t>=s.a)k=i});
 const s=S[k],q=t-s.a,go=k?io(q/MOVE):1,A=spot(Math.max(0,k-1)),B=spot(k);
 const y=mx(A.y,B.y,go),turn=Math.sin(Math.PI*go)*(B.y<A.y?-5:5);
 card.style.top=y+'px';card.style.transform='rotate('+(k?turn:0)+'deg) scale('+(1-.12*Math.sin(Math.PI*go)*(k?1:0))+')';
 // The new colour opens from the middle of the card.
 bg.forEach((x,i)=>{x.style.display=i===k||i===k-1?'block':'none';x.style.clipPath=i===k&&k?'circle('+2100*io(q/(MOVE+.1))+'px at 540px '+Math.min(1500,A.y+H/2)+'px)':'none'});
 ph.forEach((x,i)=>{const f=S[i],on=f.l!==2&&(i===k||i===k-1);x.style.display=on?'block':'none';if(!on)return;
  x.style.opacity=i===k&&k&&S[k-1].l!==2?c((q-.18)/.4):1;
  x.style.transform='scale('+mx(1.14,1,c((t-f.a)/(f.b-f.a+.8)))+') translateX('+mx(-10,10,c((t-f.a)/(f.b-f.a+.8)))+'px)'});
 tx.forEach((x,i)=>{const f=S[i],e=t-f.a,out=i===S.length-1?0:c((t-f.b+.22)/.22),on=t>=f.a&&t<f.b;x.style.display=on?'flex':'none';if(!on)return;
  const u=parts[i],lag=i?.28:-1;x.style.opacity=1-out;x.style.transform='translateY('+-40*out*out+'px)';
  u.m.forEach((m,n)=>{m.style.transform='translateY('+135*(1-o((e-lag-n*.09)/.6))+'%)'});
  if(f.n&&u.m.length){const v=o((e-lag)/1),z=f.n;if(z.digits===0){const parts2=(z.pre+fmt(Math.round(z.n*v))+z.post).trim().split(/\\s+/);if(v<1&&parts2.length===u.m.length)u.m.forEach((m,n)=>{m.textContent=parts2[n]});else u.m.forEach((m,n)=>{m.textContent=m.dataset.v})}}
  u.i.forEach((w,n)=>{w.style.opacity=mx(i?.3*c((e-.3)/.2):.7,1,c((t-f.w[n]+.06)/.16))});
  u.s.forEach((w,n)=>{w.style.opacity=('k' in w.dataset?.7:1)*c((e-lag-.35-n*.2)/.4)})});
};
parts.forEach(u=>u.m.forEach(m=>{m.dataset.v=m.textContent}));
fit();render(0);document.fonts.ready.then(()=>{fit();render(0)})</script></body></html>`;
}
