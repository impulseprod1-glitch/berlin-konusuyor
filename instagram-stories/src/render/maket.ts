import { buildSync } from 'esbuild';
import { fileURLToPath } from 'node:url';
import type { Place } from '../gorunum.ts';

/*
 * Model of Berlin at dusk for the evening bulletin (bulten.ts): television
 * tower, Spree, the S-Bahn ring in the accent colour, an office with columns, a
 * block of flats, warm windows. One unbroken flight for the whole bulletin: high
 * above the city at the greeting, down to one place per story, up again at the
 * end. An impression of the city, not a map: nothing in it is to scale.
 *
 * Drawn with three.js in the page's canvas.mk. Defines window.__maket:
 * ciz(t) draws the video second t, yer(i) says where on the screen the place of
 * scene i is, for the signs pinned over it.
 */

export interface Leg {
  start: number;
  end: number;
  /** None → high above the city (opening and closing card). */
  place?: Place;
}

const SCENE = `
import * as T from 'three';
const YOL=__YOL__,VAR=new Set(YOL.map(x=>x.place)),kis=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),yum=x=>{x=kis(x);return x*x*(3-2*x);},ara=(a,b,k)=>a+(b-a)*k,V=(...a)=>new T.Vector3(...a);
const R=new T.WebGLRenderer({canvas:document.querySelector('canvas.mk'),antialias:true,preserveDrawingBuffer:true});R.setSize(1080,1920,false);R.shadowMap.enabled=true;R.shadowMap.type=T.PCFShadowMap;R.toneMapping=T.NoToneMapping;
const S=new T.Scene();S.background=new T.Color('#39434D');S.fog=new T.Fog('#39434D',34,88);const K=new T.PerspectiveCamera(37,1080/1920,.1,200);
S.add(new T.HemisphereLight('#a9bccd','#3b444c',1.05));const g=new T.DirectionalLight('#ffc99a',1.35);g.castShadow=true;g.shadow.mapSize.set(2048,2048);Object.assign(g.shadow.camera,{left:-26,right:26,top:26,bottom:-26,near:1,far:80});g.shadow.bias=-.0006;g.shadow.radius=5;g.position.set(-18,26,14);S.add(g);
const M=(c,o={})=>new T.MeshStandardMaterial({color:c,roughness:.85,...o}),ak=M('#F3F3F1'),ak2=M('#E2E5E6'),cat=M('#AEB6BC'),tur=M('#F07838',{emissive:'#F07838',emissiveIntensity:.34}),koyu=M('#1C2024'),gri=M('#8C959C'),sar=M('#F07838'),isik=new T.MeshBasicMaterial({color:'#FFD79A'});
const ekle=(geo,m,x,y,z,p=S)=>{const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o;};
// Equal boxes share one instanced mesh per material: hundreds of houses, a handful of draw calls.
const BIRIM=new T.BoxGeometry(1,1,1),yigin=new Map();
const ev=(w,h,d,m,x,y,z)=>{if(!yigin.has(m))yigin.set(m,[]);yigin.get(m).push(new T.Matrix4().compose(V(x,y,z),new T.Quaternion(),V(w,h,d)));};
const kutu=(w,h,d)=>new T.BoxGeometry(w,h,d);
const yer=ekle(new T.PlaneGeometry(200,200),M('#9AA4AC'),0,0,0);yer.rotation.x=-Math.PI/2;yer.castShadow=false;
let s=11;const r=()=>(s=s*16807%2147483647)/2147483647;
const RX=11,RZ=8.4,TAU=Math.PI*2,halka=a=>[Math.cos(a)*RX,Math.sin(a)*RZ],nehir=x=>1.6*Math.sin(x*.33+.6)+.4;
{const sh=new T.Shape();for(let x=-60;x<=60;x++)sh[x===-60?'moveTo':'lineTo'](x,-nehir(x)-.55);for(let x=60;x>=-60;x--)sh.lineTo(x,-nehir(x)+.55);const o=ekle(new T.ShapeGeometry(sh),M('#4C5B67',{roughness:.35}),0,.012,0);o.rotation.x=-Math.PI/2;o.castShadow=false;}
const AMT=[4.2,-4.6],EV=[-5.2,-4.4],TX=-.6;
const dolu=(x,z)=>(x-AMT[0]>-2.3&&x-AMT[0]<3.6&&z>AMT[1]-1.6&&z<AMT[1]+4.6)||(Math.abs(x-AMT[0])<2.1&&z>-1&&z<6.5)||(Math.abs(x-EV[0])<1.9&&z>EV[1]-1.5&&z<EV[1]+3.4)||(z>8&&z<11.2&&Math.abs(x)<7)||(Math.abs(x-TX)<2.5&&z>0&&z<5.4);
for(let i=-13;i<=13;i++)for(let j=-13;j<=13;j++){const x=i*1.75+(j%2)*.25,z=j*1.75,e=Math.hypot(x/RX,z/RZ);if(Math.abs(z-nehir(x))<1.35||Math.abs(e-1)<.15||Math.hypot(x,z+1.9)<1.3||dolu(x,z)||(e>1.05&&r()<.22))continue;
 const h=(e<.5?1:e<1?.8:.55)+r()*.55,w=1.36,k=.36,m=r()<.5?ak:ak2;if(r()<.12&&e<1){ev(.8,h*1.9,.8,m,x,h*.95,z);continue;}
 ev(w,h,k,m,x,h/2,z-w/2+k/2);const h2=h*(.8+r()*.3);ev(w,h2,k,m,x,h2/2,z+w/2-k/2);ev(k,h,w-2*k,m,x-w/2+k/2,h/2,z);if(r()<.8)ev(k,h,w-2*k,m,x+w/2-k/2,h/2,z);
 for(let q=0;q<4;q++)if(r()<.42){const wx=-.48+q*.32,wy=h2*(r()<.5?.32:.68);ev(.13,.17,.03,isik,x+wx,wy,z+w/2+.005);}
 if(r()<.5)ekle(new T.IcosahedronGeometry(.2,1),cat,x,.25,z);}
{const f=new T.Group();f.position.set(0,0,-1.9);S.add(f);ekle(new T.CylinderGeometry(.16,.34,5.2,24),ak,0,2.6,0,f);ekle(new T.SphereGeometry(.56,32,24),VAR.has('kule')?tur:ak,0,5.4,0,f);ekle(new T.CylinderGeometry(.09,.12,1.2,12),ak,0,6.4,0,f);ekle(new T.CylinderGeometry(.04,.05,1.5,8),tur,0,7.6,0,f);}
class Yay extends T.Curve{getPoint(t){const[x,z]=halka(TAU*t);return V(x,.62,z);}}
ekle(new T.TubeGeometry(new Yay(),320,.15,10,true),tur,0,0,0);for(let a=0;a<TAU;a+=.13){const[x,z]=halka(a);ev(.12,.6,.12,ak2,x,.3,z);}
for(const a of[1.16,1.98,3.4,4.7,5.9]){const[x,z]=halka(a);ekle(new T.CylinderGeometry(.42,.42,.16,32),koyu,x,.62,z);ekle(new T.CylinderGeometry(.27,.27,.2,32),ak,x,.62,z);}
const tren=[...Array(5)].map((_,i)=>{const v=new T.Group();S.add(v);ekle(kutu(1.15,.62,.55),i%4?ak:sar,0,.31,0,v);ekle(kutu(.99,.2,.57),koyu,0,.385,0,v);return v;});
const koy=(v,a)=>{const[x,z]=halka(a);v.position.set(x,.77,z);v.rotation.y=-Math.atan2(Math.cos(a)*RZ,-Math.sin(a)*RX);};
{const amt=new T.Group();amt.position.set(AMT[0],0,AMT[1]);S.add(amt);ekle(kutu(3.4,1.7,1.5),ak,0,.85,-.3,amt);ekle(kutu(1.5,.16,.9),ak2,0,.08,.75,amt);for(let i=0;i<4;i++)ekle(new T.CylinderGeometry(.08,.09,1.4,16),ak,-.55+i*.367,.86,.85,amt);const c=new T.Shape();c.moveTo(-.85,0);c.lineTo(.85,0);c.lineTo(0,.5);ekle(new T.ExtrudeGeometry(c,{depth:.6,bevelEnabled:false}),ak,0,1.58,.4,amt);ekle(kutu(.42,.95,.06),tur,0,.6,.47,amt);for(const x of[-1.35,-.98,.98,1.35])for(const y of[.55,1.2])ekle(kutu(.2,.34,.04),isik,x,y,.46,amt);}
{const e=new T.Group();e.position.set(EV[0],0,EV[1]);S.add(e);ekle(kutu(2.6,2.2,1.3),VAR.has('konut')?tur:ak,0,1.1,0,e);const c=new T.Shape();c.moveTo(-.75,0);c.lineTo(.75,0);c.lineTo(0,.62);const o=ekle(new T.ExtrudeGeometry(c,{depth:2.7,bevelEnabled:false}),koyu,-1.35,2.2,0,e);o.rotation.y=Math.PI/2;
 for(let x=0;x<5;x++)for(let y=0;y<4;y++)if(x!==2||y)ekle(kutu(.24,.32,.05),(x*7+y*3)%5<3?isik:koyu,-1+x*.5,.42+y*.5,.66,e);ekle(kutu(.34,.62,.06),koyu,0,.31,.66,e);for(const x of[-1.5,1.5])ekle(new T.IcosahedronGeometry(.3,1),cat,x,.36,1.3,e);}
// A boat on the Spree, the place for stories without one of their own.
const tekne=new T.Group();S.add(tekne);ekle(kutu(1.5,.2,.5),ak,0,.14,0,tekne);ekle(kutu(.9,.22,.38),tur,-.1,.34,0,tekne);ekle(kutu(.92,.09,.4),isik,-.1,.33,0,tekne);
for(const[m,L]of yigin){const o=new T.InstancedMesh(BIRIM,m,L.length);L.forEach((x,i)=>o.setMatrixAt(i,x));o.castShadow=m!==isik;o.receiveShadow=m!==isik;S.add(o);}
/* place: [eye, look-at, where its signs hang] */
const YER={
 ring:[V(-1.5,8.6,28),V(-.3,.5,6),V(0,1.5,8.4)],
 daire:[V(8.6,5.2,7),V(4.2,.95,-3.4),V(4.2,2.4,-4.2)],
 konut:[V(-9.4,5.6,6.6),V(-5.2,1.1,-3.8),V(-5.2,3.1,-4.4)],
 kule:[V(5.5,8,15.5),V(0,3.6,-1.9),V(0,6.3,-1.9)],
 nehir:[V(TX+2.6,5,10.6),V(TX,1,.6),V(TX,1.1,nehir(TX))]};
const GOK=[[V(-3,27,36),V(0,.5,-1)],[V(5,24,37),V(0,.5,-1)]];
/* Keys: the camera reaches a place 1.4 s into its story and leaves 1 s before the next. While there it circles slowly. */
const don=(p,c,a)=>{const d=p.clone().sub(c),k=Math.cos(a),n=Math.sin(a);return V(c.x+d.x*k-d.z*n,p.y,c.z+d.x*n+d.z*k);};
const poz=(l,i,t)=>{const u=(t-(l.start+l.end)/2);if(!l.place){const[g,b]=GOK[i?1:0];return[don(g,b,u*.012),b];}const[g,b]=YER[l.place],yon=i%2?1:-1,y=1-.012*u;return[don(g,b,yon*u*.02).sub(b).multiplyScalar(y).add(b),b];};
window.__maket={ciz(t){
 let i=0;while(i<YOL.length-1&&t>=YOL[i+1].start-1.1)i++;
 let[g1,b1]=poz(YOL[i],i,t);
 if(i){const k=yum((t-YOL[i].start+1.1)/2.6);if(k<1){const[g0,b0]=poz(YOL[i-1],i-1,t),yay=Math.sin(Math.PI*k)*Math.min(5,g0.distanceTo(g1)*.22);g1=g0.lerp(g1,k);g1.y+=yay;b1=b0.clone().lerp(b1,k);}}
 K.position.copy(g1);K.lookAt(b1);K.updateMatrixWorld();
 tren.forEach((v,j)=>koy(v,2.6-(t-(YOL.find(l=>l.place==='ring')?.start??0))*.075-j*.115));
 {const x=TX-1.2+(t-(YOL.find(l=>l.place==='nehir')?.start??0))*.22,e=.05;tekne.position.set(x,Math.sin(t*1.3)*.015,nehir(x));tekne.rotation.y=-Math.atan2(nehir(x+e)-nehir(x-e),2*e);}
 g.target.position.copy(b1);g.target.updateMatrixWorld();g.position.copy(b1).add(V(-22,17,15));R.render(S,K);
},yer(i){const n=YER[YOL[i].place][2].clone().project(K);return{x:(n.x+1)*540,y:(1-n.y)*960};}};
`;

/** The model bundled with three.js as one classic script, for one flight. */
export function modelScript(legs: Leg[]): string {
  const out = buildSync({
    stdin: { contents: SCENE.replace('__YOL__', JSON.stringify(legs)), resolveDir: fileURLToPath(new URL('.', import.meta.url)), loader: 'js' },
    bundle: true, minify: true, format: 'iife', target: 'es2022', write: false, legalComments: 'none',
  });
  return out.outputFiles[0]!.text.replace(/<\/script/gi, '<\\/script');
}
