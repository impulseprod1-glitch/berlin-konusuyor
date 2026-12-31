import { config } from '../config.ts';
import { esc, json, STATION_CSS } from './durak.ts';
import { fontFaceCss } from './fonts.ts';
import type { RingData } from './halka.ts';
import type { Line, Scene } from './sesli.ts';
import { photoDataUri } from './templates.ts';
import { WORDS_CSS, WORDS_SCRIPT, wordScenes } from './ufuk.ts';

/*
 * The narrated bulletin over frosted glass: a photo from the pool fills the
 * frame, a neon line crosses it, and below the line the same photo goes on
 * behind frosted glass in the colour of the neon. The words stand on the
 * glass. The line is the voice: loudness rolls along it from right to left.
 * When the story changes, a second line rises out of the first and draws the
 * next photo up behind it.
 *
 * Everything but the words is one WebGL2 canvas. Like the other looks, the
 * page exposes window.render(t), a pure function of the video second.
 */

const CSS = `
.cz{position:absolute;left:0;top:0;width:1080px;height:1920px}
.res{display:none}
${WORDS_CSS}
.pa .blok{top:940px}.pa .blok .t{font-size:122px;line-height:1.0}
.pa .gun{margin-top:22px;font-size:40px}
.pa .hv{gap:24px;margin-top:22px}.pa .hv b{font-size:104px}.pa .hv svg{width:104px;height:104px}.pa .hv p{font-size:44px}
.hb .t{top:1234px;font-size:84px;line-height:1.03}
.pl{top:1230px;font-size:80px;line-height:1.03}.pl small{margin-bottom:4px;font-size:38px}.pl.by{font-size:148px}
.ac{top:968px}

.ust b{text-shadow:0 0 18px rgba(0,0,0,.75),0 0 3px rgba(0,0,0,.5)}
.pa .cap{top:1436px;height:134px}.pa .cap p{align-content:flex-start;font-size:50px}
`;

const SHADER = `#version 300 es
precision highp float;out vec4 o;
uniform float v[64],T,L,X,Y,Z0,Z1;uniform vec3 c0,c1,c2,c3,K;uniform sampler2D F,G,FB,GB;
const vec3 W=vec3(1);
float S(float a,float b,float x){return smoothstep(a,b,x);}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float E(float u){float x=clamp(u,0.,1.)*60.+1.;int i=int(x);float t=x-float(i),q=1.-t;return(q*q*q*v[i-1]+(3.*t*t*t-6.*t*t+4.)*v[i]+(-3.*t*t*t+3.*t*t+3.*t+1.)*v[i+1]+t*t*t*v[i+2])/6.;}
vec3 ton(float t){t=clamp(t,0.,1.)*3.;return t<1.?mix(c0,c1,t):t<2.?mix(c1,c2,t-1.):mix(c2,c3,t-2.);}
float lu(vec3 c){return dot(c,vec3(.25,.6,.15));}
// Neon: white-hot core, coloured halo, wide spill.
vec3 neon(float d,vec3 c,float g){d=abs(d);return(mix(c,W,.72)*exp(-pow(d*330.,2.))*2.2+c*exp(-d*85.)*.95+c*exp(-d*22.)*.30+c*exp(-d*6.5)*.075)*g;}
// The voice line, calm at both ends.
float dal(float x){return-.15*(E(x)-.28)*S(0.,.16,x)*S(1.,.84,x)+.013*sin(x*6.+T*1.1)+.007*sin(x*11.-T*.8);}
// The second line, from the voice line to above the frame.
float ust(float x,float y){float k=X*X*(3.-2.*X);return mix(y,-.22,k)+.05*sin(x*4.+T*1.5+1.)*S(0.,.25,X);}
// While the line stands high, the photo moves up with it, so that its middle stays in view.
vec2 zm(vec2 q,float z){vec2 m=vec2(.5,.8);q=(q+vec2(0.,(1.055-Y)*.45)-m)/(1.02+z)+m;q.y/=1.77778;return clamp(q,.002,.998);}
vec3 al(sampler2D s,vec2 q,float z){return pow(textureLod(s,zm(q,z),0.).rgb,vec3(2.2));}
vec3 bul(vec2 q){float m=S(0.,.5,X);return m<=0.?al(FB,q,Z0):m>=1.?al(GB,q,Z1):mix(al(FB,q,Z0),al(GB,q,Z1),m);}
void main(){vec2 p=vec2(gl_FragCoord.x,1920.-gl_FragCoord.y)/1080.;
 float y=Y+dal(p.x),q=(dal(p.x+.005)-dal(p.x-.005))/.01,e=p.y-y;
 // True distance near the line, plain height further off: the wide glow stays free of streaks.
 float d=e/mix(1.,sqrt(1.+q*q),exp(-abs(e)*22.));vec3 c=ton(p.x),f;
 if(d<0.)f=(X>0.&&p.y>ust(p.x,y)?al(G,p,Z1):al(F,p,Z0))*(1.-.62*S(.44,.16,p.y))*(1.-.3*exp(d*7.));
 else{vec3 b=bul(vec2(p.x,p.y-.10*exp(-d*9.)-.05)),k=mix(ton(.5),c,.6);
  // Bright photos are held back, so that white words stay readable on every one.
  b*=min(1.,.14/max(lu(b),.001));
  f=mix(b,lu(b)*k*1.5,.42)*mix(.55,.20,S(0.,.32,d))+k*.022*exp(-d*2.6)+K;f+=mix(W,c,.4)*.10*exp(-d*48.);}
 vec3 i=neon(d,c,.7+.7*L);i+=d<0.?c*exp(d*5.)*(.06+.26*L):c*exp(-d*5.)*(.06+.12*L);
 if(X>0.&&X<1.&&p.y<y)i+=neon((p.y-ust(p.x,y))*.96,ton(1.-p.x),1.1*S(0.,.12,X)*S(1.,.94,X));
 f=1.-(1.-min(f,W))*exp(-i);
 o=vec4(pow(max(f,0.),vec3(1./2.2))+(h(gl_FragCoord.xy)-.5)*.014,1.);}`;

const SCRIPT = `${WORDS_SCRIPT}
const gl=q('.cz').getContext('webgl2',{preserveDrawingBuffer:true,antialias:false}),U={};
if(!gl)throw new Error('WebGL2 yok');
const lin=h=>[1,3,5].map(i=>Math.pow(parseInt(h.slice(i,i+2),16)/255,2.2));
{const pr=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,'#version 300 es\\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}'],[gl.FRAGMENT_SHADER,FS]]){const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(x));gl.attachShader(pr,x);}
 gl.bindAttribLocation(pr,0,'a');gl.linkProgram(pr);gl.useProgram(pr);gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
 for(const n of['v','T','L','X','Y','Z0','Z1','c0','c1','c2','c3','K','F','G','FB','GB'])U[n]=gl.getUniformLocation(pr,n);
 NEON.forEach((c,i)=>gl.uniform3fv(U['c'+i],lin(c)));gl.uniform3fv(U.K,lin(ZEMIN).map(x=>x*.9));['F','G','FB','GB'].forEach((n,i)=>gl.uniform1i(U[n],i));}
// Two textures per photo, sharp and as seen through the glass, made at the first
// frame, once the photos have loaded. Without any photo: the plain background.
let DOKU;
const doku=e=>{const x=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,x);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,e);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);for(const w of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,w,gl.CLAMP_TO_EDGE);return x;};
const dokular=()=>(qa('.res').length?qa('.res'):[null]).map(e=>{const c=document.createElement('canvas'),y=c.getContext('2d');c.width=270;c.height=480;
 if(!e){y.fillStyle=ZEMIN;y.fillRect(0,0,270,480);return[doku(c),doku(c)];}
 y.filter='blur(6px)';y.drawImage(e,-14,-24,298,528);return[doku(e),doku(c)];});
// Loudness, evened out over a quarter of a second; without a voice the line only breathes.
const LD=SES?SES.rms.map((_,i)=>{let s=0,n=0;const r=Math.round(SES.fps*.12);for(let j=i-r;j<=i+r;j++)if(SES.rms[j]!==undefined){s+=SES.rms[j];n++;}return s/n;}):[];
const ses=t=>{const nefes=.16+.05*Math.sin(t*1.5);if(!SES)return nefes;const p=(t-SES.lead)*SES.fps,i=Math.floor(p);if(i<0||i>=LD.length)return nefes;return Math.max(nefes,ara(LD[i],LD[Math.min(LD.length-1,i+1)],p-i));};
const YER=c=>c.kart?.80:1.055;
window.render=t=>{
 if(!hazir){kur();DOKU=dokular();}
 // Not before the last word has been read.
 const K=SC.map((s,i)=>i?yum((t-s.a+.35)/.95):1);let x=0,ak=0;K.forEach((k,i)=>{if(i){x+=k;if(k>=.5)ak=i;}});
 const kb=Math.floor(x),kk=x-kb;
 // The next photo takes a little longer than the words.
 let i0=0,X=0;SC.forEach((s,i)=>{const k=i?kis((t-s.a+.45)/1.2):1;if(k>=1)i0=i;else if(k>0)X=k;});
 const a=SC[i0],b=SC[Math.min(son,i0+1)],yakin=c=>.09*kis((t-c.a+.5)/(c.b-c.a+1.5));
 [DOKU[a.f][0],DOKU[b.f][0],DOKU[a.f][1],DOKU[b.f][1]].forEach((x,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,x);});
 {const h=Array.from({length:72},(_,i)=>ses(t+(i-36)*.045));gl.uniform1fv(U.v,Array.from({length:64},(_,i)=>(h[i+1]+h[i+2]+h[i+4]+h[i+6]+h[i+7])/5));}
 for(const[n,z]of[['T',t],['L',ses(t)],['X',X],['Y',ara(YER(a),YER(b),yum(X))],['Z0',yakin(a)],['Z1',yakin(b)]])gl.uniform1f(U[n],z);
 gl.drawArrays(gl.TRIANGLES,0,3);gl.finish();
 yazilar(t,K,x,ak,kk);
};
`;

export function glassPage(o: { neon: [string, string, string, string]; scenes: Scene[]; lines: Line[]; karaoke: boolean; ring?: RingData }): string {
  const { parts, ad } = wordScenes({ ...o, below: true });
  const photos = [...new Set(parts.flatMap((p) => (p.image ? [p.image] : [])))];
  let last = 0;
  const data = parts.map((p, i) => {
    const s = o.scenes[i]!;
    // A scene without a photo (the sponsor's slide covers its own) keeps the one before it.
    last = p.image ? photos.indexOf(p.image) : last;
    return { ...p.data, f: last, kart: s.kind !== 'story' || Boolean(s.hook) };
  });
  const voice = o.ring ? { fps: o.ring.fps, rms: o.ring.rms, lead: o.ring.lead } : null;
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>${fontFaceCss()}${STATION_CSS}${CSS}</style></head><body>
${photos.map((p) => `<img class="res" src="${photoDataUri(p)}">`).join('')}<canvas class="cz" width="1080" height="1920"></canvas>
${parts.map((p) => `<section class="pa">${p.html}</section>`).join('')}
<div class="ust"><b>${esc(config.brand.wordmark.toLocaleUpperCase('tr-TR'))}</b><span></span></div><p class="kay"></p>${ad ? `<div class="rk">${ad}</div>` : ''}
<script>const SC=${json(data)},KAR=${o.karaoke},TOP=${o.scenes.at(-1)!.end},NEON=${json(o.neon)},ZEMIN='#1C2024',SES=${json(voice)},FS=${json(SHADER)};${SCRIPT}</script></body></html>`;
}
