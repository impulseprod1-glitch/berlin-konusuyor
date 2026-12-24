/*
 * The living city behind the evening bulletin, drawn with three.js. Bundled into
 * the page by maket.ts, which fills in __YOL__ (the flight) and __HAVA__ (weather
 * icon of the forecast). Everything is a pure function of the video second t:
 * frames are drawn out of order by several browsers.
 */
import * as T from 'three';

const YOL = __YOL__, HAVA = __HAVA__, SON = YOL[YOL.length - 1].end, TAU = Math.PI * 2;
const kis = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), yum = (x) => { x = kis(x); return x * x * (3 - 2 * x); }, cik = (x) => 1 - (1 - kis(x)) ** 3;
const ara = (a, b, k) => a + (b - a) * k, V = (...a) => new T.Vector3(...a);
let tohum = 11;
const r = () => (tohum = (tohum * 16807) % 2147483647) / 2147483647;
const durak = (place) => YOL.find((l) => l.place === place);
/** 0…1: how much the bulletin is at a place right now. */
const orada = (place, t) => Math.max(0, ...YOL.filter((l) => l.place === place).map((l) => yum((t - l.start + 1) / 1.4) * (1 - yum((t - l.end + 0.2) / 1.2))));

const tuval = document.querySelector('canvas.mk'), bulanik = document.querySelector('canvas.mf').getContext('2d'), parlak = document.querySelector('canvas.mi').getContext('2d');
const R = new T.WebGLRenderer({ canvas: tuval, antialias: true, preserveDrawingBuffer: true });
R.setSize(1080, 1920, false);
R.shadowMap.enabled = true;
R.shadowMap.type = T.PCFShadowMap;
const S = new T.Scene(), K = new T.PerspectiveCamera(37, 1080 / 1920, 0.1, 260);
S.add(K);

/* ---------- light: dusk at the greeting, night at the goodbye ---------- */

const SIS = new T.Color('#39434D'), ZEMIN = new T.Color('#1C2024'), renk = new T.Color(), ust = new T.Color();
S.fog = new T.Fog('#39434D', 30, 90);
const hemi = new T.HemisphereLight('#a9bccd', '#3b444c', 1), g = new T.DirectionalLight('#ffc99a', 1.5);
g.castShadow = true;
g.shadow.mapSize.set(2048, 2048);
Object.assign(g.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 80 });
g.shadow.bias = -0.0008;
g.shadow.normalBias = 0.02;
g.shadow.radius = 4;
S.add(hemi, g);
const gok = new T.Mesh(new T.SphereGeometry(180, 24, 16), new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: renk }, b: { value: ust } },
  vertexShader: 'varying float y;void main(){y=normalize(position).y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'uniform vec3 a;uniform vec3 b;varying float y;void main(){gl_FragColor=vec4(mix(a,b,smoothstep(0.,.42,y)),1.);\n#include <colorspace_fragment>\n}',
}));
S.add(gok);
const yildiz = new T.Points(new T.BufferGeometry().setFromPoints(Array.from({ length: 260 }, () => { const a = r() * TAU, y = 0.05 + r() * 0.7, q = Math.sqrt(1 - y * y); return V(Math.cos(a) * q * 150, y * 150, Math.sin(a) * q * 150); })),
  new T.PointsMaterial({ color: '#F3F3F1', size: 2.4, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
S.add(yildiz);

/* ---------- material and helpers ---------- */

const M = (color, o = {}) => new T.MeshLambertMaterial({ color, ...o });
const ak = M('#F3F3F1'), ak2 = M('#D5DADD'), cat = M('#8C959C'), koyu = M('#1C2024'), tur = M('#F07838', { emissive: '#F07838', emissiveIntensity: 0.3 });
const isik = new T.MeshBasicMaterial({ color: '#FFD79A' }), SICAK = new T.Color('#FFD79A'), CAM = new T.Color('#4a4f5c');
const isilti = (color, o = {}) => new T.MeshBasicMaterial({ color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, ...o });
const kutu = (w, h, d) => new T.BoxGeometry(w, h, d);
const ekle = (geo, m, x, y, z, p = S) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
const grup = (x, y, z) => { const o = new T.Group(); o.position.set(x, y, z); S.add(o); return o; };
const surat = (n, geo, m, golge = true) => { const o = new T.InstancedMesh(geo, m, n); o.castShadow = golge; o.receiveShadow = golge; o.frustumCulled = false; S.add(o); return o; };
const M4 = new T.Matrix4(), Q = new T.Quaternion(), Y = V(0, 1, 0), P = V(), O = V();
const koyul = (o, i, x, y, z, w, h, d, ry = 0) => o.setMatrixAt(i, M4.compose(P.set(x, y, z), Q.setFromAxisAngle(Y, ry), O.set(w, h, d)));

/* ---------- plan of the city ---------- */

const RX = 11, RZ = 8.4, halka = (a) => [Math.cos(a) * RX, Math.sin(a) * RZ], nehir = (x) => 1.6 * Math.sin(x * 0.33 + 0.6) + 0.4;
const AMT = [4.2, -4.6], EV = [-5.2, -4.4], TX = -0.6, KAPI = [3.1, 5.25];
/* place: camera at the start and at the end of the story, what it looks at, where its signs hang */
const YER = {
  ring: { e: [V(-9, 4.6, 24), V(6.5, 7.4, 25)], b: [V(-1.2, 1, 7), V(0.6, 0.8, 7)], n: V(0, 1.9, 8.4) },
  daire: { e: [V(11, 5.2, 5.6), V(2.6, 3.1, 7.4)], b: [V(4.3, 0.9, -3.6), V(4.2, 0.95, -3.6)], n: V(4.2, 2.45, -4.2) },
  konut: { e: [V(-13, 3.5, 4.6), V(-2.8, 5.4, 7.2)], b: [V(-5.2, 1.15, -4), V(-5.2, 1.2, -4)], n: V(-5.2, 3.1, -4.4) },
  kule: { e: [V(8.5, 3.4, 13), V(-5, 8.4, 15)], b: [V(0, 4.2, -1.9), V(0, 3.7, -1.9)], n: V(0, 6.3, -1.9) },
  nehir: { e: [V(TX + 5.5, 2.9, 9.4), V(TX - 2.4, 5.4, 10.4)], b: [V(TX - 0.6, 0.8, 0.8), V(TX + 0.8, 0.8, 0.8)], n: V(TX, 1.25, nehir(TX)) },
};
const ILK = { e: [V(-10, 31, 37), V(2, 20, 33)], b: [V(0, 0.5, -1), V(0, 0.5, 0)] }, SONRA = { e: [V(-2, 17, 31), V(8, 29, 38)], b: [V(0, 0.5, 0), V(0, 0.5, -1)] };
/** Would a house here stand between the camera and its subject? */
const engel = (x, z) => YOL.some((l) => l.place && [0, 0.25, 0.5, 0.75, 1].some((k) => {
  const y = YER[l.place], e = y.e[0].clone().lerp(y.e[1], k), b = y.b[0].clone().lerp(y.b[1], k);
  for (let s = 0; s < 1; s += 0.04) { const p = e.clone().lerp(b, s); if (p.y < 2.5 && Math.hypot(p.x - x, p.z - z) < 1.55 + (1 - s) * 0.3) return true; }
  return false;
}));
const dolu = (x, z) => (Math.abs(x - AMT[0]) < 2.6 && z > AMT[1] - 1.8 && z < AMT[1] + 4.4) || (Math.abs(x - EV[0]) < 2.3 && z > EV[1] - 1.5 && z < EV[1] + 3.2) || (z > 7.6 && z < 10.4 && Math.abs(x) < 7.5) || (Math.abs(x - TX) < 2.6 && z > 0 && z < 4) || (Math.abs(x - KAPI[0]) < 2.2 && Math.abs(z - KAPI[1]) < 1.3) || Math.hypot(x, z + 1.9) < 1.3;

const evler = [], pencere = [], agac = [];
for (let i = -15; i <= 15; i++) for (let j = -14; j <= 12; j++) {
  const x = i * 1.75 + (j % 2) * 0.25, z = j * 1.75, e = Math.hypot(x / RX, z / RZ);
  if (Math.abs(z - nehir(x)) < 1.4 || Math.abs(e - 1) < 0.15) continue;
  if (dolu(x, z) || engel(x, z) || (e > 1.05 && r() < 0.2)) {
    if (!dolu(x, z)) for (let q = 0; q < 3; q++) agac.push([x - 0.6 + r() * 1.2, z - 0.55 + r() * 0.8, 0.16 + r() * 0.13]);
    continue;
  }
  const h = (e < 0.5 ? 1 : e < 1 ? 0.85 : 0.6) + r() * 0.65, w = 1.36, k = 0.36, m = r() < 0.5 ? 0 : 1, uz = Math.hypot(x, z);
  const cam = (wx, wy, wz, ry) => pencere.push({ x: wx, y: wy, z: wz, w: 0.13, h: 0.18, ry, uz, u: r() < 0.6 ? r() : 9 });
  if (r() < 0.12 && e < 1) {
    const H = h * 2.1;
    evler.push({ x, y: H / 2, z, w: 0.86, h: H, d: 0.86, m, uz });
    for (let q = 0; q < 3; q++) for (let y = 0.35; y < H - 0.15; y += 0.36) { cam(x - 0.26 + q * 0.26, y, z + 0.436, 0); cam(x - 0.436, y, z - 0.26 + q * 0.26, -Math.PI / 2); cam(x + 0.436, y, z - 0.26 + q * 0.26, Math.PI / 2); }
    continue;
  }
  const on = h * (0.8 + r() * 0.3);
  evler.push({ x, y: h / 2, z: z - w / 2 + k / 2, w, h, d: k, m, uz }, { x, y: on / 2, z: z + w / 2 - k / 2, w, h: on, d: k, m, uz }, { x: x - w / 2 + k / 2, y: h / 2, z, w: k, h, d: w - 2 * k, m, uz });
  if (r() < 0.8) evler.push({ x: x + w / 2 - k / 2, y: h / 2, z, w: k, h, d: w - 2 * k, m, uz });
  for (let y = 0.34; y < on - 0.12; y += 0.36) for (let q = 0; q < 4; q++) cam(x - 0.48 + q * 0.32, y, z + w / 2 + 0.006, 0);
  if (uz < 13) for (let y = 0.34; y < h - 0.12; y += 0.36) for (let q = 0; q < 2; q++) { cam(x - w / 2 - 0.006, y, z - 0.16 + q * 0.32, -Math.PI / 2); cam(x + w / 2 + 0.006, y, z - 0.16 + q * 0.32, Math.PI / 2); }
  if (r() < 0.45) evler.push({ x: x - 0.4 + r() * 0.8, y: on + 0.07, z: z + w / 2 - k / 2, w: 0.12, h: 0.16, d: 0.12, m: 2, uz });
  if (r() < 0.6) agac.push([x, z, 0.2]);
}
/* Darker at the foot, so that houses stand on the ground instead of floating. */
const BIRIM = kutu(1, 1, 1);
BIRIM.setAttribute('color', new T.Float32BufferAttribute(Array.from(BIRIM.attributes.position.array).filter((_, i) => i % 3 === 1).flatMap((y) => { const c = y > 0 ? 1 : 0.52; return [c, c, c]; }), 3));
const yigin = [M('#F3F3F1', { vertexColors: true }), M('#CDD1D4', { vertexColors: true }), cat].map((m, i) => { const L = evler.filter((e) => e.m === i); return { L, o: surat(L.length, BIRIM, m) }; });
const camlar = surat(pencere.length, new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: '#ffffff' }), false);
{ const o = surat(agac.length, new T.IcosahedronGeometry(1, 1), cat), d = surat(agac.length, new T.CylinderGeometry(0.03, 0.03, 0.3, 5), koyu); agac.forEach(([x, z, b], i) => { koyul(o, i, x, 0.2 + b, z, b, b * 1.25, b); koyul(d, i, x, 0.12, z, 1, 1, 1); }); }

/* ---------- ground: streets, pools of lamplight, the Spree ---------- */

const SOKAK = [-6, -5, -4, -2, 2, 3, 5, 6, 7].map((k) => 0.875 + 1.75 * k), GEN = 56, PX = 2048;
const zemin = (ciz) => { const c = document.createElement('canvas'); c.width = c.height = PX; const x = c.getContext('2d'); x.setTransform(PX / GEN, 0, 0, PX / GEN, PX / 2, PX / 2); ciz(x); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
{
  const yol = zemin((c) => { c.fillStyle = '#ffffff'; c.fillRect(-GEN, -GEN, 2 * GEN, 2 * GEN); c.fillStyle = '#8d9096'; for (const z of SOKAK) c.fillRect(-GEN, z - 0.2, 2 * GEN, 0.4); c.fillStyle = '#d8dade'; for (const z of SOKAK) for (let x = -28; x < 28; x += 0.7) c.fillRect(x, z - 0.012, 0.32, 0.024); });
  const lamba = zemin((c) => { c.fillStyle = '#000'; c.fillRect(-GEN, -GEN, 2 * GEN, 2 * GEN); c.globalCompositeOperation = 'lighter'; for (const z of SOKAK) for (let x = -26 + (z % 2); x < 26; x += 2.6) { const y = z + 0.3, a = c.createRadialGradient(x, y, 0, x, y, 1.15); a.addColorStop(0, 'rgba(255,205,140,.8)'); a.addColorStop(0.35, 'rgba(255,190,120,.24)'); a.addColorStop(1, 'rgba(255,190,120,0)'); c.fillStyle = a; c.fillRect(x - 1.2, y - 1.2, 2.4, 2.4); } });
  var yerM = M('#9AA4AC', { map: yol, emissive: '#ffffff', emissiveMap: lamba });
  const y = ekle(new T.PlaneGeometry(GEN, GEN), yerM, 0, 0, 0), d = ekle(new T.PlaneGeometry(400, 400), M('#9AA4AC'), 0, -0.02, 0);
  for (const o of [y, d]) { o.rotation.x = -Math.PI / 2; o.castShadow = false; }
  const direk = []; for (const z of SOKAK) for (let x = -26 + (z % 2); x < 26; x += 2.6) if (Math.hypot(x, z) < 17) direk.push([x, z + 0.3]);
  const a = surat(direk.length, new T.CylinderGeometry(0.012, 0.018, 0.62, 5), koyu), b = surat(direk.length, new T.SphereGeometry(0.045, 8, 6), isik, false);
  direk.forEach(([x, z], i) => { koyul(a, i, x, 0.31, z, 1, 1, 1); koyul(b, i, x, 0.64, z, 1, 1, 1); });
  const sh = new T.Shape();
  for (let x = -60; x <= 60; x += 0.5) sh[x === -60 ? 'moveTo' : 'lineTo'](x, -nehir(x) - 0.62);
  for (let x = 60; x >= -60; x -= 0.5) sh.lineTo(x, -nehir(x) + 0.62);
  const su = ekle(new T.ShapeGeometry(sh), M('#4C5B67'), 0, 0.014, 0); su.rotation.x = -Math.PI / 2; su.castShadow = false;
  for (const x of [-8.4, 3.4, 9]) { const z = nehir(x), a = -Math.atan2(nehir(x + 0.1) - nehir(x - 0.1), 0.2), k = grup(x, 0, z); k.rotation.y = a; ekle(kutu(0.62, 0.08, 1.7), ak2, 0, 0.3, 0, k); for (const s of [-0.29, 0.29]) ekle(kutu(0.04, 0.14, 1.7), ak, s, 0.4, 0, k); for (const s of [-0.5, 0, 0.5]) ekle(kutu(0.5, 0.3, 0.1), ak2, 0, 0.14, s, k); }
}
/* City lights trembling on the water. */
const PARILTI = Array.from({ length: 150 }, () => { const x = -17 + r() * 34; return { x, z: nehir(x) + (r() - 0.5) * 1.05, w: 0.1 + r() * 0.26, f: r() * TAU, v: 0.7 + r() * 1.5 }; });
const parilti = surat(PARILTI.length, new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), isilti('#FFD79A', { opacity: 0.75 }), false);

/* ---------- landmarks ---------- */

const kuleG = grup(0, 0, -1.9), kureM = M('#F07838', { emissive: '#F07838', emissiveIntensity: 0.4 });
ekle(new T.CylinderGeometry(0.16, 0.34, 5.2, 32), ak, 0, 2.6, 0, kuleG);
ekle(new T.SphereGeometry(0.56, 40, 28), durak('kule') ? kureM : ak, 0, 5.4, 0, kuleG);
ekle(new T.TorusGeometry(0.565, 0.035, 8, 48).rotateX(Math.PI / 2), isik, 0, 5.36, 0, kuleG);
ekle(new T.CylinderGeometry(0.09, 0.12, 1.2, 12), ak, 0, 6.4, 0, kuleG);
ekle(new T.CylinderGeometry(0.04, 0.05, 1.5, 8), tur, 0, 7.6, 0, kuleG);
const tepe = ekle(new T.SphereGeometry(0.09, 12, 8), new T.MeshBasicMaterial({ color: '#F07838' }), 0, 8.4, 0, kuleG);
// Two soft beams turn over the roofs, rings of a broadcast spread from the sphere.
const huzme = [0, 1].map((i) => { const k = new T.Group(), o = new T.Mesh(new T.ConeGeometry(1.05, 11, 40, 10, true).translate(0, -5.5, 0).rotateZ(Math.PI / 2), isilti('#F07838', { vertexColors: true })); { const L = o.geometry.attributes.position; o.geometry.setAttribute('color', new T.Float32BufferAttribute(Array.from({ length: L.count }, (_, n) => { const c = (1 - kis(Math.abs(L.getX(n)) / 11)) ** 1.4; return [c, c, c]; }).flat(), 3)); } k.position.y = 5.4; k.add(o); kuleG.add(k); return { k, o, i }; });
const dalga = [0, 1, 2].map((i) => { const o = new T.Mesh(new T.RingGeometry(0.96, 1, 72).rotateX(-Math.PI / 2), isilti('#F07838')); o.position.y = 5.4; kuleG.add(o); return { o, i }; });

{ // Brandenburg Gate, small
  const k = grup(KAPI[0], 0, KAPI[1]);
  for (let i = 0; i < 6; i++) for (const z of [-0.22, 0.22]) ekle(new T.CylinderGeometry(0.075, 0.085, 0.95, 14), ak, -0.9 + i * 0.36, 0.475, z, k);
  ekle(kutu(2.1, 0.2, 0.68), ak, 0, 1.04, 0, k); ekle(kutu(1.5, 0.17, 0.54), ak, 0, 1.22, 0, k); ekle(kutu(0.42, 0.2, 0.2), cat, 0, 1.4, 0, k); ekle(new T.SphereGeometry(0.09, 10, 8), cat, 0, 1.58, 0, k);
}
class Yay extends T.Curve { getPoint(t) { const [x, z] = halka(TAU * t); return V(x, 0.62, z); } }
ekle(new T.TubeGeometry(new Yay(), 320, 0.13, 8, true), tur, 0, 0, 0);
{ const n = 49, o = surat(n, kutu(0.12, 0.6, 0.12), ak2); for (let i = 0; i < n; i++) { const [x, z] = halka((i / n) * TAU); koyul(o, i, x, 0.3, z, 1, 1, 1); } }
{ // The station at the front of the ring: platform, roof on posts, lit edge.
  { ekle(kutu(6.8, 0.08, 0.7), ak2, 0, 0.6, RZ + 0.76, S); ekle(kutu(6.8, 0.02, 0.04), isik, 0, 0.645, RZ + 0.45, S); for (let i = 0; i < 6; i++) ekle(kutu(0.08, 0.56, 0.08), ak2, -2.75 + i * 1.1, 0.28, RZ + 0.78, S); }
  for (const x of [-2.4, 2.4]) { ekle(kutu(0.05, 0.75, 0.05), koyu, x, 1.14, RZ + 0.9, S); ekle(kutu(1.5, 0.05, 0.62), tur, x, 1.54, RZ + 0.76, S); ekle(kutu(1.3, 0.02, 0.3), isik, x, 1.505, RZ + 0.76, S); }
}
const tren = Array.from({ length: 5 }, (_, i) => { const v = grup(0, 0, 0); ekle(kutu(1.15, 0.56, 0.52), i % 4 ? ak : tur, 0, 0.3, 0, v); ekle(kutu(1.05, 0.06, 0.44), cat, 0, 0.61, 0, v); ekle(kutu(0.99, 0.2, 0.54), i % 4 ? isik : koyu, 0, 0.37, 0, v); for (const x of [-0.3, 0, 0.3]) ekle(kutu(0.05, 0.22, 0.55), ak, x, 0.37, 0, v).visible = Boolean(i % 4); return v; });
const farlar = ekle(new T.SphereGeometry(0.07, 10, 8), isik, 0.6, 0.2, 0, tren[0]);
farlar.castShadow = false;
{ // Office with columns
  const k = grup(AMT[0], 0, AMT[1]);
  ekle(kutu(3.4, 1.7, 1.5), ak, 0, 0.85, -0.3, k); ekle(kutu(3.5, 0.1, 1.6), ak2, 0, 1.72, -0.3, k);
  for (let i = 0; i < 3; i++) ekle(kutu(1.6 + i * 0.16, 0.07, 0.86 + i * 0.22), ak2, 0, 0.175 - i * 0.07, 0.72 + i * 0.05, k);
  for (let i = 0; i < 4; i++) ekle(new T.CylinderGeometry(0.08, 0.095, 1.36, 18), ak, -0.57 + i * 0.38, 0.88, 0.9, k);
  const c = new T.Shape(); c.moveTo(-0.88, 0); c.lineTo(0.88, 0); c.lineTo(0, 0.5); ekle(new T.ExtrudeGeometry(c, { depth: 0.64, bevelEnabled: false }), ak, 0, 1.56, 0.42, k);
  ekle(kutu(0.46, 0.95, 0.06), isik, 0, 0.68, 0.45, k); for (const s of [-0.26, 0.26]) ekle(kutu(0.07, 0.95, 0.08), tur, s, 0.68, 0.47, k);
  for (const x of [-1.4, -1.02, 1.02, 1.4]) for (const y of [0.55, 1.2]) ekle(kutu(0.2, 0.34, 0.04), isik, x, y, 0.46, k);
  ekle(kutu(0.02, 1, 0.02), cat, 1.35, 2.2, -0.3, k); ekle(kutu(0.5, 0.26, 0.02), tur, 1.1, 2.55, -0.3, k);
}
const evPen = [], evG = grup(EV[0], 0, EV[1]);
{ // Block of flats with balconies: its windows come on one after another while the story is read.
  const m = durak('konut') ? M('#F07838', { emissive: '#F07838', emissiveIntensity: 0.12 }) : ak;
  ekle(kutu(2.6, 2.2, 1.3), m, 0, 1.1, 0, evG); ekle(kutu(2.7, 0.07, 1.4), ak, 0, 2.2, 0, evG); ekle(kutu(2.64, 0.05, 1.34), ak, 0, 0.72, 0, evG);
  const c = new T.Shape(); c.moveTo(-0.75, 0); c.lineTo(0.75, 0); c.lineTo(0, 0.62); ekle(new T.ExtrudeGeometry(c, { depth: 2.7, bevelEnabled: false }), koyu, -1.35, 2.23, 0, evG).rotation.y = Math.PI / 2;
  for (const x of [-0.7, 0.55]) ekle(kutu(0.18, 0.4, 0.18), ak, x, 2.78, 0.1, evG);
  const cerceve = (x, y, z, ry) => { const k = new T.Group(); k.position.set(x, y, z); k.rotation.y = ry; evG.add(k); ekle(kutu(0.31, 0.39, 0.04), ak, 0, 0, 0, k); const p = ekle(kutu(0.24, 0.32, 0.05), new T.MeshBasicMaterial({ color: '#4a4f5c' }), 0, 0, 0.012, k); evPen.push({ p, u: r() }); };
  for (let x = 0; x < 5; x++) for (let y = 0; y < 4; y++) if (x !== 2 || y) cerceve(-1 + x * 0.5, 0.42 + y * 0.5, 0.655, 0);
  for (const s of [-1, 1]) for (let y = 0; y < 4; y++) for (const z of [-0.3, 0.3]) cerceve(s * 1.305, 0.42 + y * 0.5, z, (s * Math.PI) / 2);
  for (const y of [1, 2]) for (const x of [-0.75, 0.75]) { ekle(kutu(0.86, 0.04, 0.26), ak, x, 0.2 + y * 0.5, 0.78, evG); ekle(kutu(0.86, 0.14, 0.02), ak2, x, 0.29 + y * 0.5, 0.9, evG); }
  ekle(kutu(0.34, 0.62, 0.06), koyu, 0, 0.31, 0.66, evG); ekle(kutu(0.5, 0.04, 0.24), ak, 0, 0.68, 0.76, evG);
  evPen.sort((a, b) => a.u - b.u);
}
const tekne = grup(0, 0, 0);
{ const sh = new T.Shape(); sh.moveTo(-0.8, -0.26); sh.lineTo(0.5, -0.26); sh.quadraticCurveTo(0.95, -0.12, 1, 0); sh.quadraticCurveTo(0.95, 0.12, 0.5, 0.26); sh.lineTo(-0.8, 0.26); ekle(new T.ExtrudeGeometry(sh, { depth: 0.2, bevelEnabled: false }).rotateX(-Math.PI / 2), ak, 0, 0.04, 0, tekne); ekle(kutu(1, 0.2, 0.36), isik, -0.15, 0.34, 0, tekne); ekle(kutu(1.1, 0.06, 0.44), tur, -0.15, 0.47, 0, tekne); for (let i = 0; i < 5; i++) ekle(kutu(0.05, 0.2, 0.38), ak, -0.62 + i * 0.235, 0.34, 0, tekne); }
const iz = [-1, 1].map((s) => { const o = new T.Mesh(new T.PlaneGeometry(2.4, 0.05).rotateX(-Math.PI / 2), isilti('#F3F3F1', { opacity: 0.35 })); o.position.set(-1.75, 0.03, s * 0.34); o.rotation.y = s * 0.13; tekne.add(o); return o; });

/* ---------- traffic and people ---------- */

const yumusak = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), a = x.createRadialGradient(32, 32, 0, 32, 32, 32); a.addColorStop(0, '#fff'); a.addColorStop(1, '#000'); x.fillStyle = a; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
const ARABA = SOKAK.flatMap((z, k) => Array.from({ length: 7 }, (_, i) => ({ z, yon: (i % 2 ? 1 : -1), x0: i * 6.1 + r() * 3 + k, v: 1.1 + r() * 0.5, m: r() })));
const araba = surat(ARABA.length, kutu(0.36, 0.1, 0.17), M('#ffffff')), tavan = surat(ARABA.length, kutu(0.19, 0.08, 0.15), koyu), far = surat(ARABA.length, new T.PlaneGeometry(1, 0.42).rotateX(-Math.PI / 2), isilti('#FFE3B4', { map: yumusak, opacity: 0.8 }), false), stop = surat(ARABA.length, kutu(0.02, 0.04, 0.15), new T.MeshBasicMaterial({ color: '#ff5a4a' }), false);
ARABA.forEach((a, i) => araba.setColorAt(i, new T.Color(a.m < 0.2 ? '#F07838' : a.m < 0.6 ? '#F3F3F1' : '#8C959C')));
const otobus = grup(0, 0, 9.77);
ekle(kutu(1.25, 0.42, 0.3), tur, 0, 0.29, 0, otobus); ekle(kutu(1.1, 0.14, 0.315), isik, 0, 0.35, 0, otobus); for (let i = 0; i < 5; i++) ekle(kutu(0.04, 0.15, 0.32), tur, -0.42 + i * 0.21, 0.35, 0, otobus);
const KISI = 24, govde = surat(KISI, new T.CapsuleGeometry(0.062, 0.13, 4, 10), M('#ffffff')), bas = surat(KISI, new T.SphereGeometry(0.052, 12, 10), M('#e7c4a4'));
for (let i = 0; i < KISI; i++) govde.setColorAt(i, new T.Color(['#F07838', '#F3F3F1', '#1C2024', '#8C959C'][i % 4]));
const kisi = (i, x, y, z, boy = 1, adim = 0) => { const h = Math.abs(Math.sin(adim * 7 + i)) * 0.022 * (adim ? 1 : 0); koyul(govde, i, x, y + (0.127 + h) * boy, z, boy, boy, boy); koyul(bas, i, x, y + (0.3 + h) * boy, z, boy, boy, boy); };

/* ---------- the forecast falls over the greeting ---------- */

const KAR = HAVA === 'snow', YAG = KAR || /rain|drizzle|thunder|storm/.test(HAVA), DAMLA = YAG ? Array.from({ length: KAR ? 420 : 520 }, () => [(r() - 0.5) * 9, r(), -(5 + r() * 13), 0.7 + r() * 0.6]) : [];
const damla = YAG ? new T.InstancedMesh(KAR ? new T.CircleGeometry(0.022, 8) : new T.PlaneGeometry(0.008, 0.34), new T.MeshBasicMaterial({ color: '#F3F3F1', transparent: true, fog: false, depthWrite: false }), DAMLA.length) : null;
if (damla) { damla.frustumCulled = false; K.add(damla); }

/* ---------- camera ---------- */

/** One slow, unbroken drift per scene; it goes on a little before and after, so that two scenes can melt together. */
const poz = (i, t) => {
  const l = YOL[i], y = l.place ? YER[l.place] : i ? SONRA : ILK, k = (t - l.start + 0.4) / (l.end - l.start), u = ara(k, yum(k), 0.55) + Math.min(0, k) * 0.5 + Math.max(0, k - 1) * 0.5;
  return [y.e[0].clone().lerp(y.e[1], u), y.b[0].clone().lerp(y.b[1], u)];
};
const kamera = (t) => {
  let i = 0;
  while (i < YOL.length - 1 && t >= YOL[i + 1].start - 1.2) i++;
  let [e, b] = poz(i, t);
  if (i) {
    const x = kis((t - YOL[i].start + 1.2) / 2.8), k = x * x * x * (x * (6 * x - 15) + 10);
    if (k < 1) { const [e0, b0] = poz(i - 1, t), yay = Math.sin(Math.PI * k) * Math.min(5.5, e0.distanceTo(e) * 0.24); e = e0.lerp(e, k); e.y += yay; b = b0.lerp(b, k); }
  }
  return [e, b];
};

let buyudu = false;
window.__maket = {
  ciz(t) {
    const gece = yum((t + 2) / (SON * 0.8 + 2)), [e, b] = kamera(t), uzak = e.distanceTo(b);
    K.position.copy(e); K.lookAt(b); K.updateMatrixWorld();
    renk.copy(SIS).multiplyScalar(ara(1.5, 0.62, gece)); ust.copy(SIS).lerp(ZEMIN, ara(0.35, 1, gece)).multiplyScalar(ara(1, 0.6, gece));
    S.fog.color.copy(renk); S.fog.near = uzak * 0.85; S.fog.far = uzak * 0.85 + 46; gok.position.copy(e);
    yildiz.position.copy(e); yildiz.material.opacity = yum((gece - 0.35) / 0.5) * 0.8;
    hemi.intensity = ara(1.5, 0.78, gece); g.intensity = ara(3.3, 0.85, gece); yerM.emissiveIntensity = ara(0.12, 1.05, gece);
    g.target.position.copy(b); g.target.updateMatrixWorld(); g.position.copy(b).add(V(-22, ara(12, 20, gece), 13));

    // The city rises out of the ground during the greeting, from the middle outwards.
    const boy = (uz) => ara(0.06, 1, cik((t - 0.15 - uz * 0.055) / 1.5));
    if (t < 4 || !buyudu) {
      buyudu = t >= 4;
      for (const { L, o } of yigin) { L.forEach((h, i) => { const k = boy(h.uz); koyul(o, i, h.x, h.y * k, h.z, h.w, h.h * k, h.d); }); o.instanceMatrix.needsUpdate = true; }
      pencere.forEach((p, i) => { const k = boy(p.uz); koyul(camlar, i, p.x, p.y * k, p.z, p.w, p.h * k, 1, p.ry); }); camlar.instanceMatrix.needsUpdate = true;
      for (const o of [kuleG, evG]) o.scale.y = boy(3);
    }
    pencere.forEach((p, i) => camlar.setColorAt(i, O2.copy(CAM).lerp(SICAK, yum((gece * 1.15 + 0.08 - p.u) / 0.03)))); camlar.instanceColor.needsUpdate = true;
    { const l = durak('konut'), n = evPen.length; evPen.forEach(({ p, u }, i) => p.material.color.copy(CAM).lerp(SICAK, l ? yum((t - l.start - 0.6 - (i / n) * (l.end - l.start - 2.6)) / 0.35) * (i % 9 === 8 ? 0 : 1) : yum((gece - u) / 0.05))); }

    // Train: comes in with its story, waits at the platform, leaves. Otherwise it just goes round.
    { const l = durak('ring'), u = l ? t - l.start : t, d = l ? Math.max(3, l.end - l.start) : 1;
      const a = l ? 1.34 + (u < d * 0.36 ? 0.115 * (d * 0.36 - u) ** 2 / (d * 0.18) * 1.1 : u > d * 0.66 ? -0.06 * (u - d * 0.66) ** 1.7 : 0) : 2.6 - u * 0.12;
      tren.forEach((v, j) => { const q = a + j * 0.115, [x, z] = halka(q); v.position.set(x, 0.73, z); v.rotation.y = -Math.atan2(-Math.cos(q) * RZ, Math.sin(q) * RX); });
      // Passengers cross the platform and get on.
      for (let i = 0; i < 8; i++) { const k = l ? yum((u - d * 0.36 - 0.25 - i * 0.16) / 1.1) : 0; kisi(i, -2.6 + i * 0.72 + (i % 2) * 0.12, 0.64, RZ + 0.92 - (i % 3) * 0.09 - k * 0.6, k >= 1 ? 0 : 1.35, k > 0 && k < 1 ? t : 0); }
      otobus.position.x = l ? -9 + (u + 1) * 1.15 : -40; }
    // Queue at the office: every 1.7 s one goes in and the others move up.
    { const l = durak('daire'), u = l ? Math.max(0, t - l.start - 0.6) / 1.7 : 0;
      for (let i = 0; i < 9; i++) { const s = i - (Math.floor(u) + yum((u % 1) / 0.45)), yuru = u % 1 < 0.45 && u > 0 ? t : 0, x = AMT[0] + Math.max(0, s - 1.6) * 0.36, z = AMT[1] + 0.95 + Math.min(1.6, s) * 0.42; kisi(8 + i, x, z < AMT[1] + 1.2 ? 0.21 : z < AMT[1] + 1.4 ? 0.1 : 0, z, s < -0.98 ? 0 : 1.35, yuru); } }
    // Neighbours on the pavement in front of the flats.
    for (let i = 0; i < 7; i++) { const y = i % 2 ? 1 : -1, x = ((((i * 2.3 + t * (0.32 + i * 0.03)) % 9) + 9) % 9) - 4.5; kisi(17 + i, EV[0] + x * y, 0, EV[1] + 1.18 + (i % 3) * 0.14, 1.35, t); }
    govde.instanceMatrix.needsUpdate = bas.instanceMatrix.needsUpdate = true;

    ARABA.forEach((a, i) => { const x = ((a.x0 + a.v * t) % 44) - 22, X = x * a.yon, z = a.z + a.yon * 0.09, k = boy(6) < 0.5 ? 0 : 1; koyul(araba, i, X, 0.09, z, k, k, k); koyul(tavan, i, X - 0.02 * a.yon, 0.17, z, k, k, k); koyul(far, i, X + 0.58 * a.yon, 0.025, z, k * gece, 1, k); koyul(stop, i, X - 0.185 * a.yon, 0.1, z, k, k, k); });
    for (const o of [araba, tavan, far, stop]) o.instanceMatrix.needsUpdate = true;
    PARILTI.forEach((p, i) => { const s = 0.5 + 0.5 * Math.sin(t * p.v + p.f); koyul(parilti, i, p.x + 0.05 * Math.sin(t * 0.6 + p.f), 0.022, p.z, p.w * (0.4 + s), 1, 0.022 * s * ara(0.4, 1, gece)); }); parilti.instanceMatrix.needsUpdate = true;
    { const l = durak('nehir'), x = TX - 1.6 + (t - (l ? l.start : 0)) * 0.28, d = 0.05; tekne.visible = x < 18; tekne.position.set(x, Math.sin(t * 1.3) * 0.012, nehir(x)); tekne.rotation.y = -Math.atan2(nehir(x + d) - nehir(x - d), 2 * d); iz.forEach((o, i) => (o.scale.z = 1 + 0.4 * Math.sin(t * 2 + i))); YER.nehir.n.set(l ? x : TX, 1.2, nehir(x)); }

    { const k = orada('kule', t), sakin = kis(k + 0.35 * gece);
      huzme.forEach(({ k: o, o: m, i }) => { o.rotation.y = t * 0.42 + i * Math.PI; o.rotation.z = -0.05; m.material.opacity = 0.3 * sakin; });
      dalga.forEach(({ o, i }) => { const f = (t * 0.32 + i / 3) % 1; o.scale.setScalar(0.7 + f * 4.6); o.material.opacity = 0.5 * k * (1 - f) * yum(f / 0.12); });
      kureM.emissiveIntensity = 0.32 + 0.3 * k * (0.5 + 0.5 * Math.sin(t * 1.6)); tepe.scale.setScalar(0.7 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.4))); }

    if (damla) { const k = 1 - yum((t - YOL[0].end + 1.4) / 1.2); damla.visible = k > 0; damla.material.opacity = (KAR ? 0.85 : 0.34) * k * yum(t / 0.8); DAMLA.forEach(([x, y, z, v], i) => { const h = -z * 0.75; koyul(damla, i, x * (-z / 9) * 0.5 + (KAR ? 0.12 * Math.sin(t * v + i) : 0), (((y - t * v * (KAR ? 0.07 : 0.85)) % 1) + 1) % 1 * h - h / 2, z, 1, 1, 1); }); damla.instanceMatrix.needsUpdate = true; }
    R.render(S, K);

    // Miniature look: top and bottom out of focus. Glow: only what is brighter than the lit walls.
    bulanik.filter = 'blur(5px)'; bulanik.drawImage(tuval, 0, 0, 540, 960);
    parlak.globalCompositeOperation = 'copy'; parlak.filter = 'brightness(.74) contrast(3.4) blur(6px)'; parlak.drawImage(tuval, 0, 0, 270, 480);
  },
  yer(i) { const n = YER[YOL[i].place].n.clone().project(K); return { x: (n.x + 1) * 540, y: (1 - n.y) * 960 }; },
};
const O2 = new T.Color();
