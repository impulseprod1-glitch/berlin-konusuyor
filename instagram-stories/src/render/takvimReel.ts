import { showsGerman } from '../reels/plan.ts';
import type { ReelEvent } from '../reels/icerik.ts';
import { buildCalendar, dateLabel } from '../reels/takvim.ts';
import { turkishDate } from '../time.ts';
import { isGenerated } from './durak.ts';
import { fontFaceCss } from './fonts.ts';
import { escapeHtml, photoDataUri } from './templates.ts';

/*
 * The Monday Reel: a month calendar whose taken days fill with colour; each
 * event's day grows into a card and shrinks back; at the end the busy weeks
 * and a list stay. The page exposes window.render(t), a pure function of the
 * time, so the frames can be drawn in any order. Text stays between y=220 and
 * y=1600 (Instagram's own buttons and caption cover the rest).
 */

const COLORS = ['#7BE0AE', '#FF8FC0', '#8FB6FF'];
const LEFT = 54;
const TOP = 750;
const STEP_X = 140;
/** Row height of a month with up to five weeks; six weeks share the same space. */
const STEP_Y = 164;
const MAX_ROWS = 5;
/** Room for the weeks that stay at the end, above the list. */
const CLOSING_HEIGHT = 492;

const INTRO = 3.6;
const CARD = 5.4;
const OUTRO = 4.2;

const fill = (events: number[]) => {
  const c = events.map((i) => COLORS[i]!);
  return c.length === 1 ? c[0]! : `linear-gradient(90deg,${c.map((x, i) => `${x} ${(i * 100) / c.length}% ${((i + 1) * 100) / c.length}%`).join(',')})`;
};

export function takvimReelHtml(events: ReelEvent[], isoDate: string, checkedOn: string): { html: string; seconds: number; coverAt: number } {
  const cal = buildCalendar(events, isoDate);
  const stepY = Math.min(STEP_Y, (STEP_Y * MAX_ROWS) / cal.rows);
  const cellH = Math.round(stepY - 8);
  const pos = (i: number) => ({ x: LEFT + cal.cells[i]!.column * STEP_X, y: TOP + cal.cells[i]!.row * stepY });
  const keepRows = cal.keep.last - cal.keep.first + 1;
  const pitch = Math.min(stepY, CLOSING_HEIGHT / keepRows);
  const listTop = TOP + pitch * keepRows + 36;
  const lines = (l: [string, string]) => l.map((x) => `<span class="fit" data-w="930">${escapeHtml(x)}</span>`).join('');
  let order = 0;
  const cells = cal.cells
    .map((c, i) => {
      const { x, y } = pos(i);
      const taken = c.events.length > 0;
      return `<div class="g${c.label.length > 2 ? ' uzun' : ''}" data-row="${c.row}" data-n="${taken ? order++ : -1}" data-e="${c.events.join(' ')}" style="left:${x}px;top:${y}px">${taken ? `<div style="background:${fill(c.events)}"></div>` : ''}<b>${c.label}</b></div>`;
    })
    .join('');
  const list = events
    .map((e, i) => `<div class="l" style="top:${listTop + i * 92}px"><div class="hap" style="background:${COLORS[i]}">${dateLabel(e).days}</div><div class="ad"><span class="fit" data-w="680">${escapeHtml(e.title)}</span></div><div class="yer"><span class="fit" data-w="680">${escapeHtml(e.place.split(',')[0]!)}</span></div></div>`)
    .join('');
  const cards = events
    .map((e, i) => {
      const d = dateLabel(e);
      const single = d.days.length <= 2;
      return `<div class="z" style="background:${COLORS[i]}"></div><div class="k"><div class="f" style="background:url(${photoDataUri(e.image)}) ${escapeHtml(e.focus ?? '50% 50%')}/cover"></div>
<div class="gun${single ? ' tek' : ''}"><span class="fit" data-w="${single ? 420 : 820}">${d.days}</span></div><div class="${single ? 'ay' : 'ay ust'}">${escapeHtml(d.month)}</div>
<div class="baslik s"><p data-h="104">${escapeHtml(e.title)}</p></div><div class="cumle s"><span class="fit" data-w="806">${escapeHtml(e.line)}</span><span class="fit" data-w="806">${escapeHtml(e.place)}</span></div></div><div class="de">${showsGerman(isoDate) ? escapeHtml(e.de) : ''}</div>`;
    })
    .join('');
  const credit = `Tarihler: ${turkishDate(checkedOn).date}.${events.some((e) => isGenerated(e.image)) ? ' Görsel: yapay zekâ' : ''}`;
  const seconds = INTRO + events.length * CARD + OUTRO;
  const data = { origins: cal.origins.map(pos), first: cal.keep.first, last: cal.keep.last, pitch, taken: order, count: events.length };

  const html = `<!doctype html><html lang="tr"><meta charset="utf-8"><style>${fontFaceCss()}
*{margin:0;box-sizing:border-box}
body{width:1080px;height:1920px;overflow:hidden;position:relative;background:#fff;color:#1A1440;font-family:Montserrat}
div{position:absolute}span{display:block;width:max-content;white-space:nowrap}
.h{left:80px;top:320px;font-size:132px;font-weight:850;letter-spacing:-.03em;line-height:1}
.hg{top:690px;width:132px;text-align:center;font-size:32px;font-weight:650;opacity:.62}
.g{width:132px;height:${cellH}px;border-radius:26px;background:#F1F0F8;text-align:center;font-size:60px;line-height:${cellH}px;letter-spacing:-.04em;overflow:hidden}
.g div{inset:0;border-radius:26px}.g b{position:relative;font-weight:850}.g.uzun{font-size:36px}
.k{left:0;top:0;width:920px;height:1180px;border-radius:70px;overflow:hidden;background:#fff;transform-origin:0 0}
.f{left:0;top:0;width:920px;height:600px;transform-origin:70% 60%}
.gun{left:46px;top:650px;font-size:232px;font-weight:850;letter-spacing:-.07em;line-height:.9}.gun.tek{top:636px;font-size:270px}
.ay{left:500px;top:770px;font-size:60px;font-weight:850;letter-spacing:-.03em;line-height:1;white-space:nowrap}
.ay.ust{left:auto;right:56px;top:480px;background:#fff;padding:14px 34px 20px;border-radius:44px}
.baslik{left:56px;top:890px;width:812px;height:104px;font-size:90px;font-weight:850;letter-spacing:-.03em;line-height:1}
.cumle{left:58px;top:1000px;font-size:42px;font-weight:650;line-height:1.35}
.de{left:84px;top:1526px;font-size:34px;font-weight:650;white-space:nowrap}
.l{left:${LEFT}px;width:972px;height:80px}.hap{left:0;top:0;width:250px;height:80px;border-radius:22px;text-align:center;font-size:48px;font-weight:850;line-height:78px;letter-spacing:-.04em}
.ad{left:280px;top:3px;font-size:42px;font-weight:850;letter-spacing:-.03em;line-height:1.1}.yer{left:281px;top:50px;font-size:27px;font-weight:650;line-height:1.1}
.not{left:${LEFT}px;top:${listTop + events.length * 92 + 12}px;font-size:24px;font-weight:650;white-space:nowrap}
.marka{left:80px;top:226px;font-size:30px;font-weight:800;white-space:nowrap}
</style><body>
<div class="h bas">${lines(cal.headline)}</div><div class="h son">${lines(cal.closing)}</div>
${['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((g, k) => `<div class="hg" style="left:${LEFT + k * STEP_X}px">${g}</div>`).join('')}
${cells}${list}<div class="not">${escapeHtml(credit)}</div>${cards}<div class="marka">Berlin Konuşuyor</div>
<script>
const C=${JSON.stringify(data)},T0=${INTRO},D=${CARD},B=T0+C.count*D,OPEN=.95,CLOSE=.75;
const c=x=>Math.max(0,Math.min(1,x)),io=x=>{x=c(x);return x<.5?8*x**4:1-(-2*x+2)**4/2},o=x=>1-(1-c(x))**4,mx=(a,b,k)=>a+(b-a)*k,$=s=>[...document.querySelectorAll(s)];
const cells=$('.g'),z=$('.z'),k=$('.k'),f=$('.f'),de=$('.de'),l=$('.l'),bas=$('.bas')[0],son=$('.son')[0],not=$('.not')[0];
// Long texts shrink to their box; measured once the fonts are there.
const fit=()=>{k.forEach(x=>x.style.display='block');$('.fit').forEach(s=>{s.style.fontSize='';const w=s.offsetWidth,m=+s.dataset.w;if(w>m)s.style.fontSize=Math.floor(parseFloat(getComputedStyle(s).fontSize)*m/w)+'px'});
 $('.baslik p').forEach(p=>{let n=90;p.style.fontSize='';while((p.scrollHeight>104||p.scrollWidth>812)&&n>30){n-=2;p.style.fontSize=n+'px'}})};
const gap=Math.min(.135,2.05/C.taken);
window.render=t=>{
 const close=io((t-B)/.9);
 cells.forEach(g=>{const n=+g.dataset.n,r=+g.dataset.row,gone=r<C.first||r>C.last,top=${TOP}+r*${stepY};
  const end=${TOP}+(r-C.first)*C.pitch-(${cellH}-${cellH}*C.pitch/${stepY})/2;
  g.style.top=(gone?top-60*close:mx(top,end,close))+'px';
  let s=gone?1:mx(1,C.pitch/${stepY},close);
  if(n>=0){const u=c((t+.35-n*gap)/.42);g.firstElementChild.style.clipPath='inset('+(100-100*o(u))+'% 0 0 0 round 26px)';s+=.09*Math.sin(Math.PI*u);
   g.dataset.e.split(' ').forEach(e=>{s+=.07*Math.sin(Math.PI*c((t-(T0+e*D)+.5)/.5))})}
  g.lastElementChild.style.opacity=n>=0?mx(.42,1,c((t+.35-n*gap)/.3)):.38;
  g.style.opacity=gone?1-c((t-B)/.35):1;g.style.transform='scale('+s+')'});
 C.origins.forEach((e,i)=>{const q=t-(T0+i*D),a=io(q/OPEN)*(1-io((q-(D-.55-CLOSE))/CLOSE)),on=q>0&&q<D-.55&&a>.0005;
  [z[i],k[i],de[i]].forEach(x=>x.style.display=on?'block':'none');if(!on)return;
  const b=c(a*1.25);Object.assign(z[i].style,{left:mx(e.x,0,b)+'px',top:mx(e.y,0,b)+'px',width:mx(132,1080,b)+'px',height:mx(${cellH},1920,b)+'px',borderRadius:mx(26,0,c(b*3-2))+'px'});
  k[i].style.transform='translate('+mx(e.x,80,a)+'px,'+mx(e.y,320,a)+'px) scale('+mx(132,920,a)/920+')';k[i].style.opacity=c((a-.06)*5);k[i].style.boxShadow='0 40px 70px rgba(26,20,64,'+.18*a+')';
  f[i].style.transform='scale('+mx(1.14,1,o((q-.2)/4.6))+')';
  k[i].querySelectorAll('.s').forEach((x,n)=>{const v=o((q-.62-n*.16)/.6);x.style.opacity=v;x.style.transform='translateY('+30*(1-v)+'px)'});
  de[i].style.opacity=c((q-1.2)/.4)*c((a-.9)*10)});
 bas.style.opacity=1-c((t-B)/.3);const v=o((t-B-.3)/.6);son.style.opacity=v;son.style.transform='translateY('+30*(1-v)+'px)';
 l.forEach((x,i)=>{const v=o((t-B-.75-i*.16)/.6);x.style.opacity=v;x.style.transform='translateX('+-50*(1-v)+'px)'});not.style.opacity=.6*c((t-B-1.5)/.5);
};
// Hidden cards have no size, so fitting shows them and render hides them again.
fit();render(0);document.fonts.ready.then(()=>{fit();render(0)})</script></body></html>`;
  return { html, seconds, coverAt: INTRO - 0.6 };
}
