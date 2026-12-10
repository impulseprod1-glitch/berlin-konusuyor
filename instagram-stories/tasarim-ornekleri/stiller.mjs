import { page, img, GRAIN } from './ortak.mjs';

const WM = 'BERLİN KONUŞUYOR';
const HANDLE = '@berlin.konusuyor';
const RED = '#D63F27';

/* ---------------------------------------------------------------- 01 */
const sonDakika = () => page(`
.f{background:#000;color:#fff}
.ph{inset:0;background:url('${img('arkaplan/hava-cevre/streets-in-kreuzberg-berlin-winter.jpg')}') center/cover;filter:saturate(.55) contrast(1.08) brightness(.9)}
.sh{inset:0;background:linear-gradient(180deg,rgba(0,0,0,.78) 0%,rgba(0,0,0,.15) 20%,rgba(0,0,0,0) 32%,rgba(0,0,0,.55) 48%,rgba(0,0,0,.93) 64%,#000 100%)}
.gr{inset:0;background-image:${GRAIN(.5)};opacity:.12}
.top{left:72px;right:72px;top:236px;display:flex;justify-content:space-between;align-items:center}
.wm{font-weight:800;font-size:26px;letter-spacing:.28em}
.live{display:flex;align-items:center;gap:14px;font-weight:700;font-size:24px;letter-spacing:.18em}
.live i{width:16px;height:16px;border-radius:50%;background:${RED};box-shadow:0 0 0 7px rgba(214,63,39,.3)}
.flag{left:72px;top:960px;display:flex;align-items:stretch}
.flag b{background:${RED};font-weight:900;font-size:44px;letter-spacing:.06em;padding:16px 26px 14px;line-height:1}
.flag span{background:#fff;color:#000;font-weight:800;font-size:44px;padding:16px 22px 14px;line-height:1;font-variant-numeric:tabular-nums}
.hl{left:72px;right:72px;top:1060px;font-weight:850;font-size:94px;line-height:.98;letter-spacing:-.04em;text-wrap:balance}
.hl em{font-style:normal;color:#FF6B4F}
.dk{left:72px;right:110px;top:1400px;font-weight:450;font-size:36px;line-height:1.36;color:rgba(255,255,255,.86)}
.src{left:72px;right:72px;top:1560px;display:flex;justify-content:space-between;padding-top:20px;border-top:1.5px solid rgba(255,255,255,.25);font-size:23px;font-weight:500;letter-spacing:.03em;color:rgba(255,255,255,.62)}
.src b{color:#fff;font-weight:650}
.tick{left:0;right:0;bottom:150px;height:64px;background:${RED};display:flex;align-items:center;white-space:nowrap;overflow:hidden;font-weight:900;font-size:28px;letter-spacing:.2em}
.tick span{padding:0 28px}
.tick span:nth-child(even){opacity:.55}
.stripe{left:0;right:0;bottom:214px;height:14px;background:repeating-linear-gradient(-45deg,#fff 0 14px,transparent 14px 28px);opacity:.9}
.ai{right:72px;top:1610px;font-size:16px;letter-spacing:.14em;color:rgba(255,255,255,.4)}
`, `<main class="f">
<div class="abs ph"></div><div class="abs sh"></div><div class="abs gr"></div>
<div class="abs top"><span class="wm">${WM}</span><span class="live"><i></i>CANLI</span></div>
<div class="abs flag"><b>SON DAKİKA</b><span>21:40</span></div>
<h1 class="abs hl">Meteoroloji uyardı: Berlin’de gece <em>buzlanma</em> bekleniyor</h1>
<p class="abs dk">DWD’ye göre sıcaklık gece −4 °C’ye düşecek. Köprüler, kaldırımlar ve yan yollar kayganlaşabilir; sabah toplu taşımada gecikme olabilir.</p>
<div class="abs src"><span>Kaynak: <b>DWD · rbb24</b></span><span>10 Aralık 2026</span></div>
<div class="abs stripe"></div>
<div class="abs tick"><span>SON DAKİKA</span><span>●</span><span>BUZLANMA UYARISI</span><span>●</span><span>SON DAKİKA</span><span>●</span><span>BUZLANMA UYARISI</span></div>
</main>`);

/* ---------------------------------------------------------------- 02 */
const kupur = () => page(`
.f{background:#2a2622;background-image:radial-gradient(120% 80% at 50% 40%,#3b3530 0%,#1d1a17 100%)}
.f::before{content:'';position:absolute;inset:0;background-image:${GRAIN(.8,.6)};opacity:.25}
.paper{left:70px;top:250px;width:940px;height:1330px;background:#F1EBDD;transform:rotate(-1.6deg);
  box-shadow:0 2px 2px rgba(0,0,0,.25),0 30px 60px rgba(0,0,0,.55);padding:44px 52px;color:#16140f;
  clip-path:polygon(0 0.4%,6% 0,14% .5%,23% .1%,31% .6%,42% 0,55% .4%,66% .1%,77% .5%,88% 0,100% .3%,99.6% 25%,100% 52%,99.5% 78%,100% 100%,0 100%,.4% 70%,0 41%,.5% 15%)}
.paper::after{content:'';position:absolute;inset:0;background-image:${GRAIN(.9,.9)};opacity:.16;mix-blend-mode:multiply;pointer-events:none}
.paper::before{content:'';position:absolute;left:0;right:0;top:58%;height:2px;background:linear-gradient(90deg,transparent,rgba(0,0,0,.08) 20%,rgba(255,255,255,.5) 50%,rgba(0,0,0,.08) 80%,transparent)}
.mh{display:flex;justify-content:space-between;align-items:baseline;border-bottom:5px double #16140f;padding-bottom:12px;font-size:19px;letter-spacing:.2em;font-weight:600}
.mh .n{font-family:'Fraunces';font-weight:800;font-size:34px;letter-spacing:.02em;font-variation-settings:'opsz' 144}
.rub{margin-top:26px;font-weight:800;font-size:21px;letter-spacing:.28em;color:${RED}}
.h{margin-top:10px;font-family:'Fraunces';font-weight:760;font-size:78px;line-height:.98;letter-spacing:-.02em;font-variation-settings:'opsz' 144,'SOFT' 0;text-wrap:balance}
.d{margin-top:18px;font-family:'Fraunces';font-style:italic;font-weight:380;font-size:32px;line-height:1.25;color:#3a362e;font-variation-settings:'opsz' 36}
.by{margin-top:18px;padding:10px 0;border-top:1px solid #16140f;border-bottom:1px solid #16140f;font-size:17px;letter-spacing:.16em;font-weight:600;display:flex;justify-content:space-between}
.pic{margin-top:22px;height:470px;position:relative;overflow:hidden;background:url('${img('arkaplan/konut-kira/tree-branches-framing-berlin-facade.jpg')}') center 40%/cover;filter:grayscale(1) contrast(1.35) brightness(1.05)}
.pic::after{content:'';position:absolute;inset:0;background:radial-gradient(circle,#000 0 1.1px,transparent 1.6px) 0 0/5px 5px;mix-blend-mode:screen;opacity:.35}
.cap{margin-top:8px;font-size:16px;color:#5b554a;font-style:italic;font-family:'Fraunces'}
.cols{margin-top:18px;column-count:2;column-gap:34px;column-rule:1px solid rgba(0,0,0,.25);font-family:'Fraunces';font-size:25px;line-height:1.45;text-align:justify;hyphens:auto;font-variation-settings:'opsz' 12;color:#22201a}
.cols p::first-letter{float:left;font-weight:800;font-size:82px;line-height:.82;padding:6px 8px 0 0;font-variation-settings:'opsz' 144}
.tape{width:220px;height:62px;background:rgba(236,226,196,.62);box-shadow:0 1px 3px rgba(0,0,0,.2);backdrop-filter:blur(1px)}
.t1{left:410px;top:222px;transform:rotate(-4deg)}
.t2{left:60px;top:1530px;transform:rotate(38deg)}
.foot{left:80px;right:80px;top:1636px;display:flex;justify-content:space-between;font-size:22px;letter-spacing:.04em;color:rgba(255,255,255,.6);font-weight:500}
.foot b{color:#fff;font-weight:700;letter-spacing:.24em}
`, `<main class="f">
<div class="abs paper">
  <div class="mh"><span>KENT · KİRA</span><span class="n">Berlin Konuşuyor</span><span>10.12.2026</span></div>
  <div class="rub">KONUT PİYASASI</div>
  <h1 class="h">Dahlem’de villa: aylık 18.000 € soğuk kira</h1>
  <p class="d">Almanya’nın en pahalı kiralık konutu Berlin’in güneybatısındaki villa semtinde ilana çıktı.</p>
  <div class="by"><span>HABER MERKEZİ</span><span>KAYNAK: B.Z.</span></div>
  <div class="pic"></div>
  <div class="cap">Dahlem’de tarihî bir konut cephesi (temsilî görsel)</div>
  <div class="cols"><p>Berlin’in yeşil villa semti Dahlem’de bir müstakil ev, aylık 18.000 euro soğuk kira bedeliyle ilana çıktı. B.Z.’nin haberine göre bu, Almanya’da şu anda ilanda olan en pahalı kiralık konut. Isıtma ve yan giderler bu rakama dâhil değil. Kentte kiralar yükselmeye devam ederken ilan, Berlin’deki konut tartışmasına yeni bir başlık ekledi.</p></div>
</div>
<div class="abs tape t1"></div><div class="abs tape t2"></div>
<div class="abs foot"><b>${WM}</b><span>${HANDLE}</span></div>
</main>`);

/* ---------------------------------------------------------------- 03 */
const dergi = () => page(`
.f{color:#fff;background:#111}
.ph{inset:0;background:url('${img('arkaplan/hava-cevre/snowy-neighborhood-street-with-shop.jpg')}') center/cover;filter:contrast(1.05) saturate(1.05)}
.sh{inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,0) 26%,rgba(0,0,0,0) 50%,rgba(0,0,0,.6) 72%,rgba(0,0,0,.85) 100%)}
.pre{left:66px;right:66px;top:226px;display:flex;justify-content:space-between;font-weight:700;font-size:21px;letter-spacing:.3em}
.mast{left:52px;right:40px;top:250px;font-weight:900;font-size:166px;letter-spacing:-.06em;line-height:1;white-space:nowrap;mix-blend-mode:normal;text-shadow:0 6px 40px rgba(0,0,0,.25)}
.mast span{color:${RED}}
.iss{left:66px;top:440px;font-weight:600;font-size:22px;letter-spacing:.24em;color:rgba(255,255,255,.9)}
.lead{left:66px;top:1040px;width:760px}
.lead .k{font-weight:800;font-size:24px;letter-spacing:.3em;color:#FFD27A}
.lead h1{margin-top:8px;font-family:'Fraunces';font-style:italic;font-weight:600;font-size:150px;line-height:.86;letter-spacing:-.035em;font-variation-settings:'opsz' 144,'SOFT' 100,'WONK' 1}
.lead p{margin-top:20px;font-weight:500;font-size:34px;line-height:1.25;color:rgba(255,255,255,.92)}
.cl{left:66px;right:66px;top:1440px;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:30px}
.cl div{border-top:3px solid #fff;padding-top:14px}
.cl b{display:block;font-weight:900;font-size:44px;letter-spacing:-.03em;line-height:1}
.cl span{display:block;margin-top:8px;font-weight:500;font-size:23px;line-height:1.25;color:rgba(255,255,255,.85)}
.badge{right:70px;top:820px;width:210px;height:210px;border-radius:50%;background:${RED};display:flex;flex-direction:column;align-items:center;justify-content:center;transform:rotate(12deg);box-shadow:0 10px 30px rgba(0,0,0,.35);text-align:center}
.badge b{font-weight:900;font-size:64px;line-height:.9;letter-spacing:-.04em}
.badge span{font-weight:700;font-size:20px;letter-spacing:.14em;margin-top:6px}
.bar{right:66px;top:1622px;display:flex;align-items:flex-end;gap:10px}
.bar .code{height:58px;width:150px;background:#fff;padding:6px 8px;background-clip:content-box;background-image:repeating-linear-gradient(90deg,#111 0 2px,transparent 2px 4px,#111 4px 7px,transparent 7px 9px,#111 9px 10px,transparent 10px 13px);background-color:#fff;border:6px solid #fff}
.bar small{font-size:15px;color:rgba(255,255,255,.7);letter-spacing:.1em;line-height:1.3}
.ai{left:66px;top:1640px;font-size:16px;letter-spacing:.14em;color:rgba(255,255,255,.5)}
`, `<main class="f">
<div class="abs ph"></div><div class="abs sh"></div>
<div class="abs mast">KONUŞUYOR<span>.</span></div>
<div class="abs iss">BERLİN · SAYI 12 · ARALIK 2026 · KIŞ ÖZEL</div>
<div class="abs badge"><b>10</b><span>NOEL<br>PAZARI</span></div>
<div class="abs lead"><div class="k">KAPAK KONUSU</div><h1>Kış Berlin’i</h1><p>Karlı sokaklar, sıcak şarap ve uzun geceler: şehrin en güzel mevsimine rehber.</p></div>
<div class="abs cl">
  <div><b>Sauna</b><span>Almanların kış ritüeli, ilk kez gidenlere</span></div>
  <div><b>60 €</b><span>Kış lastiği cezası ne zaman kesilir?</span></div>
  <div><b>Kiez</b><span>Neukölln’de kışın açık kalan mekânlar</span></div>
</div>
<div class="abs ai">GÖRSEL: TEMSİLÎ</div>
<div class="abs bar"><small>${HANDLE}<br>HER GÜN 07:30</small><div class="code"></div></div>
</main>`);

/* ---------------------------------------------------------------- 04 */
const rakam = () => page(`
.f{background:#EFEAE0;color:#141413}
.f::after{content:'';position:absolute;inset:0;background-image:${GRAIN()};opacity:.08}
.grid{inset:0;background-image:linear-gradient(90deg,rgba(0,0,0,.05) 1px,transparent 1px);background-size:90px 100%;background-position:72px 0}
.mh{left:72px;right:72px;top:236px;display:flex;justify-content:space-between;padding-bottom:22px;border-bottom:2px solid #141413;font-weight:700;font-size:24px;letter-spacing:.26em}
.mh span:last-child{color:${RED}}
.lbl{left:72px;top:340px;font-family:'Fraunces';font-style:italic;font-size:40px;font-weight:400;color:#4a463e}
.big{left:46px;top:330px;font-family:'Fraunces';font-weight:250;font-size:700px;line-height:1;letter-spacing:-.07em;font-variation-settings:'opsz' 144,'SOFT' 30}
.big sup{font-size:.42em;color:${RED};font-weight:400;vertical-align:.95em;margin-left:-.02em}
.what{left:72px;right:72px;top:1050px;font-weight:850;font-size:84px;letter-spacing:-.04em;line-height:.98}
.ctx{left:72px;width:640px;top:1250px;font-family:'Fraunces';font-size:34px;line-height:1.36;color:#33312C;font-variation-settings:'opsz' 24}
.inset{right:72px;top:1180px;width:220px;height:220px;border-radius:50%;background:url('${img('arkaplan/hava-cevre/vintage-streetlamp-with-winter-m.jpg')}') center/cover;filter:saturate(.8);box-shadow:0 0 0 10px #EFEAE0,0 0 0 12px #141413}
.list{left:72px;right:72px;top:1430px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:40px}
.list div{display:flex;justify-content:space-between;align-items:baseline;padding:14px 0;border-top:1.5px solid rgba(20,20,19,.25);font-size:25px;font-weight:600}
.list div span{font-weight:450;color:#8A8377;font-size:21px}
.src{left:72px;right:72px;top:1590px;display:flex;justify-content:space-between;font-size:21px;letter-spacing:.06em;color:#8A8377;font-weight:500}
`, `<main class="f">
<div class="abs grid"></div>
<div class="abs mh"><span>RAKAMLARLA BERLİN</span><span>No. 41</span></div>
<div class="abs big tnum">80<sup>+</sup></div>
<div class="abs what">Noel pazarı kuruldu.</div>
<p class="abs ctx">Berlin bu Aralık’ta 80’den fazla Weihnachtsmarkt ile Almanya’nın en kalabalık Noel pazarı haritasına sahip.</p>
<div class="abs inset"></div>
<div class="abs list">
  <div>Gendarmenmarkt<span>Mitte</span></div>
  <div>Charlottenburg Sarayı<span>Charlott.</span></div>
  <div>Kulturbrauerei<span>Prenzl. Berg</span></div>
  <div>Spandau Altstadt<span>Spandau</span></div>
</div>
<div class="abs src"><span>Kaynak: visitBerlin</span><span>${HANDLE}</span></div>
</main>`);

/* ---------------------------------------------------------------- 05 */
const piyasa = () => {
  const rows = [
    ['Gram altın', '22 ayar · satış', '113,50 €', '≈ 6.305 ₺'],
    ['Çeyrek altın', 'satış', '195,00 €', '≈ 10.832 ₺'],
    ['100 euro', 'kur karşılığı', '5.555 ₺', ''],
  ];
  return page(`
.f{background:#FBEDE0;color:#1a1714}
.f::after{content:'';position:absolute;inset:0;background-image:${GRAIN()};opacity:.07}
.mh{left:72px;right:72px;top:232px;display:flex;justify-content:space-between;align-items:center;padding-bottom:20px;border-bottom:3px solid #1a1714}
.mh .t{font-family:'Fraunces';font-weight:700;font-size:38px;letter-spacing:-.01em;font-variation-settings:'opsz' 72}
.mh .d{font-weight:600;font-size:23px;letter-spacing:.14em}
.sec{left:72px;top:330px;font-weight:800;font-size:22px;letter-spacing:.3em;color:#990F3D}
.pair{left:72px;top:380px;font-family:'Fraunces';font-size:54px;font-weight:450;color:#4b443c;font-variation-settings:'opsz' 72}
.pair b{font-weight:750;color:#1a1714}
.rate{left:60px;top:440px;font-family:'Fraunces';font-weight:300;font-size:330px;letter-spacing:-.06em;line-height:1;font-variation-settings:'opsz' 144}
.rate small{font-size:.38em;font-weight:500;margin-left:12px;color:#990F3D;letter-spacing:-.02em}
.note{left:72px;right:72px;top:820px;font-family:'Fraunces';font-style:italic;font-size:31px;line-height:1.35;color:#4b443c}
.tbl{left:72px;right:72px;top:960px}
.th{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,.9fr);padding-bottom:12px;border-bottom:1.5px solid #1a1714;font-weight:700;font-size:19px;letter-spacing:.2em;color:#6d6459}
.th span:nth-child(n+2){text-align:right}
.tr{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,.9fr);align-items:baseline;padding:40px 0;border-bottom:1px solid rgba(26,23,20,.22)}
.tr b{display:block;font-family:'Fraunces';font-weight:650;font-size:46px;letter-spacing:-.01em;font-variation-settings:'opsz' 72}
.tr small{display:block;margin-top:4px;font-size:21px;color:#6d6459;font-weight:500}
.tr .v{text-align:right;font-weight:750;font-size:50px;letter-spacing:-.03em}
.tr .tl{text-align:right;font-weight:500;font-size:28px;color:#6d6459}
.legal{left:72px;right:72px;top:1520px;padding-top:18px;border-top:3px solid #1a1714;display:flex;justify-content:space-between;gap:30px;font-size:19.5px;line-height:1.4;color:#6d6459;font-weight:500}
.legal b{color:#1a1714;font-weight:800;letter-spacing:.22em;font-size:20px;white-space:nowrap}
`, `<main class="f">
<div class="abs mh"><span class="t">Piyasalar</span><span class="d">PERŞEMBE · 10.12.26</span></div>
<div class="abs sec">GÜNÜN KURU</div>
<div class="abs pair"><b>1 €</b> = Türk lirası</div>
<div class="abs rate tnum">55,55<small>₺</small></div>
<p class="abs note">Altın fiyatları Berlin’deki kuyumcuların satış fiyatıdır; TL karşılıkları günün kuruyla hesaplandı.</p>
<div class="abs tbl tnum">
  <div class="th"><span>ÜRÜN</span><span>EURO</span><span>TL</span></div>
  ${rows.map(([a, b, c, d]) => `<div class="tr"><span><b>${a}</b><small>${b}</small></span><span class="v">${c}</span><span class="tl">${d}</span></div>`).join('')}
</div>
<div class="abs legal"><span>Bilgi amaçlıdır, yatırım tavsiyesi değildir. Fiyatlar gün içinde değişebilir.</span><b>${WM}</b></div>
</main>`);
};

/* ---------------------------------------------------------------- 06 */
const alinti = () => page(`
.f{background:#0E1116;color:#F2EEE6}
.ph{inset:0;background:url('${img('arkaplan/berlin-genel/zafer-aniti-safak.jpg')}') center/cover;filter:grayscale(1) contrast(1.1);opacity:.22}
.sh{inset:0;background:linear-gradient(180deg,#0E1116 0%,rgba(14,17,22,.5) 40%,rgba(14,17,22,.85) 75%,#0E1116 100%)}
.f::after{content:'';position:absolute;inset:0;background-image:${GRAIN()};opacity:.1}
.mh{left:80px;right:80px;top:236px;display:flex;justify-content:space-between;font-weight:700;font-size:23px;letter-spacing:.28em;color:rgba(242,238,230,.75)}
.mh span:last-child{color:${RED}}
.q{left:56px;top:330px;font-family:'Fraunces';font-weight:800;font-size:520px;line-height:1;color:${RED};font-variation-settings:'opsz' 144,'SOFT' 100}
.txt{left:80px;right:80px;top:700px;font-family:'Fraunces';font-style:italic;font-weight:500;font-size:142px;line-height:.98;letter-spacing:-.03em;font-variation-settings:'opsz' 144,'SOFT' 50}
.tr{left:84px;right:80px;top:1040px;font-family:'Fraunces';font-weight:350;font-size:46px;color:rgba(242,238,230,.8);font-variation-settings:'opsz' 48}
.who{left:84px;right:80px;top:1240px;display:flex;align-items:center;gap:26px}
.who i{width:90px;height:3px;background:${RED}}
.who b{display:block;font-weight:800;font-size:38px;letter-spacing:-.01em}
.who span{display:block;margin-top:6px;font-weight:450;font-size:26px;color:rgba(242,238,230,.65)}
.ctx{left:84px;right:120px;top:1390px;font-size:28px;line-height:1.45;color:rgba(242,238,230,.75);font-weight:420}
.ft{left:80px;right:80px;top:1600px;display:flex;justify-content:space-between;padding-top:20px;border-top:1px solid rgba(242,238,230,.2);font-size:21px;letter-spacing:.1em;color:rgba(242,238,230,.55)}
`, `<main class="f">
<div class="abs ph"></div><div class="abs sh"></div>
<div class="abs mh"><span>BERLİN’İN SÖZLERİ</span><span>No. 07</span></div>
<div class="abs q">“</div>
<h1 class="abs txt">Ich bin ein Berliner.</h1>
<p class="abs tr">Ben bir Berlinliyim.</p>
<div class="abs who"><i></i><div><b>John F. Kennedy</b><span>Rathaus Schöneberg · 26 Haziran 1963</span></div></div>
<p class="abs ctx">Duvarla bölünmüş şehre dayanışma mesajı. Konuşmayı dinlemek için Schöneberg’deki belediye binasının önünde yüz binlerce kişi toplanmıştı.</p>
<div class="abs ft"><span>${WM}</span><span>${HANDLE}</span></div>
</main>`);

/* ---------------------------------------------------------------- 07 */
const ic = {
  sun: `<circle cx="32" cy="32" r="11"/><path d="M32 7v7M32 50v7M7 32h7M50 32h7M14.3 14.3l5 5M44.7 44.7l5 5M14.3 49.7l5-5M44.7 19.3l5-5"/>`,
  cloud: `<path d="M18 46h28a10 10 0 0 0 0-20 14 14 0 0 0-27-3A11.5 11.5 0 0 0 18 46z"/>`,
  part: `<path d="M24 14v4M11 27h4M14.5 17.5l2.8 2.8M33.5 17.5l-2.8 2.8"/><path d="M17.6 31A8 8 0 0 1 31 23"/><path d="M22 50h24a9 9 0 0 0 0-18 12 12 0 0 0-23-2.5A10 10 0 0 0 22 50z"/>`,
  snow: `<path d="M18 38h28a10 10 0 0 0 0-20 14 14 0 0 0-27-3A11.5 11.5 0 0 0 18 38z"/><path d="M22 47v8M18.5 49l7 4M25.5 49l-7 4M42 47v8M38.5 49l7 4M45.5 49l-7 4"/>`,
  rain: `<path d="M18 38h28a10 10 0 0 0 0-20 14 14 0 0 0-27-3A11.5 11.5 0 0 0 18 38z"/><path d="M22 45l-3 9M32 45l-3 9M42 45l-3 9"/>`,
};
const svg = (k, s = 64) => `<svg width="${s}" height="${s}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${ic[k]}</svg>`;
const hava = () => {
  const days = [['CUM', 'part', 1, -3], ['CMT', 'snow', -1, -5], ['PAZ', 'snow', 0, -4], ['PZT', 'cloud', 3, -1], ['SAL', 'rain', 5, 2]];
  return page(`
.f{color:#fff;background:#0b1626}
.ph{inset:0;background:url('${img('arkaplan/hava-cevre/kanal-kis-sabahi.jpg')}') center/cover;filter:saturate(.7)}
.sh{inset:0;background:linear-gradient(180deg,rgba(8,18,34,.8) 0%,rgba(8,18,34,.25) 30%,rgba(8,18,34,.35) 42%,rgba(8,18,34,.88) 58%,rgba(8,18,34,.97) 100%)}
.mh{left:72px;right:72px;top:236px;display:flex;justify-content:space-between;font-weight:700;font-size:24px;letter-spacing:.26em}
.mh span:last-child{font-weight:500;letter-spacing:.1em;color:rgba(255,255,255,.75)}
.loc{left:72px;top:330px;font-weight:600;font-size:30px;letter-spacing:.04em;color:rgba(255,255,255,.85)}
.tmp{left:52px;top:350px;font-weight:200;font-size:400px;letter-spacing:-.08em;line-height:1;font-variation-settings:'opsz' 32}
.cond{left:72px;top:770px;display:flex;align-items:center;gap:22px;font-weight:650;font-size:48px;letter-spacing:-.02em}
.hl{left:72px;top:850px;font-size:30px;font-weight:500;color:rgba(255,255,255,.8)}
.hl b{color:#fff;font-weight:700}
.warn{left:72px;right:72px;top:1000px;display:flex;gap:24px;align-items:flex-start;padding:28px 30px;border-radius:22px;background:rgba(255,255,255,.1);border:1.5px solid rgba(255,255,255,.18);backdrop-filter:blur(14px)}
.warn i{flex:0 0 auto;font-style:normal;width:58px;height:58px;border-radius:50%;background:#F4B63F;color:#0b1626;display:grid;place-items:center;font-weight:900;font-size:36px}
.warn b{display:block;font-size:30px;font-weight:750;letter-spacing:.02em}
.warn span{display:block;margin-top:6px;font-size:26px;line-height:1.35;color:rgba(255,255,255,.82)}
.days{left:72px;right:72px;top:1220px;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border-top:1.5px solid rgba(255,255,255,.25)}
.days div{display:flex;flex-direction:column;align-items:center;gap:16px;padding-top:28px}
.days div+div{border-left:1px solid rgba(255,255,255,.12)}
.days .n{font-weight:700;font-size:23px;letter-spacing:.2em;color:rgba(255,255,255,.7)}
.days .h{font-weight:700;font-size:40px}
.days .l{font-weight:450;font-size:28px;color:rgba(255,255,255,.6);margin-top:-10px}
.tip{left:72px;right:72px;top:1560px;padding-top:18px;border-top:1.5px solid rgba(255,255,255,.25);display:flex;justify-content:space-between;font-size:22px;color:rgba(255,255,255,.65);font-weight:500}
`, `<main class="f">
<div class="abs ph"></div><div class="abs sh"></div>
<div class="abs mh"><span>HAVA · ${WM}</span><span>07:30</span></div>
<div class="abs loc">Berlin · Perşembe, 10 Aralık</div>
<div class="abs tmp tnum">−2°</div>
<div class="abs cond">${svg('part', 60)} Parçalı bulutlu</div>
<div class="abs hl">En yüksek <b>2°</b> · En düşük <b>−4°</b> · Rüzgâr 14 km/sa</div>
<div class="abs warn"><i>!</i><div><b>Gece buzlanma uyarısı</b><span>Köprüler ve kaldırımlar kaygan olabilir. Bisikletle çıkacaksanız dikkatli olun.</span></div></div>
<div class="abs days tnum">${days.map(([n, k, h, l]) => `<div><span class="n">${n}</span>${svg(k, 70)}<span class="h">${String(h).replace('-', '−')}°</span><span class="l">${String(l).replace('-', '−')}°</span></div>`).join('')}</div>
<div class="abs tip"><span>Kaynak: DWD</span><span>${HANDLE}</span></div>
</main>`);
};

/* ---------------------------------------------------------------- 08 */
const explainer = () => {
  const pts = [
    ['Tarih yok, koşul var', 'Kar, buz, kırağı ya da çamurlu kar varsa kış lastiği zorunlu. Ekim 2024’ten beri yalnızca dağ-kar tanesi (Alp) sembollü lastikler geçerli.'],
    ['Ceza 60 €’dan başlar', 'Yaz lastiğiyle yakalanırsanız 60 € ve Flensburg’da 1 puan. Trafiği engeller ya da kazaya karışırsanız ceza 120 €’ya çıkar.'],
    ['Pratik kural: O’dan O’ya', 'Ekim’den (Oktober) Paskalya’ya (Ostern) kadar kış lastiği. Diş derinliği en az 4 mm olmalı.'],
  ];
  return page(`
.f{background:#F7F5F0;color:#111}
.blk{right:0;top:0;width:430px;height:700px;background:${RED}}
.blk span{position:absolute;left:44px;bottom:40px;font-weight:900;font-size:200px;line-height:.8;color:#F7F5F0;letter-spacing:-.06em}
.mh{left:72px;top:236px;font-weight:800;font-size:24px;letter-spacing:.26em}
.mh small{display:block;margin-top:10px;font-weight:500;font-size:22px;letter-spacing:.12em;color:#777}
.ttl{left:68px;top:360px;width:600px;font-weight:900;font-size:140px;line-height:.9;letter-spacing:-.055em}
.q{left:72px;top:700px;width:880px;font-family:'Fraunces';font-style:italic;font-size:40px;line-height:1.25;color:#444;font-variation-settings:'opsz' 48}
.pts{left:72px;right:72px;top:830px}
.pt{display:grid;grid-template-columns:110px minmax(0,1fr);padding:30px 0;border-top:3px solid #111}
.pt .n{font-weight:900;font-size:64px;line-height:.9;letter-spacing:-.04em;color:${RED}}
.pt b{display:block;font-weight:800;font-size:42px;letter-spacing:-.025em;line-height:1.05}
.pt p{margin-top:12px;font-size:27px;line-height:1.38;color:#3a3a3a;font-weight:430}
.ft{left:72px;right:72px;top:1600px;display:flex;justify-content:space-between;padding-top:16px;border-top:1px solid #bbb;font-size:21px;font-weight:600;letter-spacing:.1em;color:#777}
`, `<main class="f">
<div class="abs blk"><span>3</span></div>
<div class="abs mh">${WM}<small>3 MADDEDE</small></div>
<h1 class="abs ttl">Kış<br>lastiği.</h1>
<p class="abs q">Almanya’da zorunlu mu, ne zaman, cezası ne kadar?</p>
<div class="abs pts">${pts.map(([b, p], i) => `<div class="pt"><span class="n">0${i + 1}</span><div><b>${b}</b><p>${p}</p></div></div>`).join('')}</div>
<div class="abs ft"><span>KAYNAK: StVO · ADAC</span><span>${HANDLE}</span></div>
</main>`);
};

/* ---------------------------------------------------------------- 09 */
const ajanda = () => {
  const ev = [
    ['CUMA', '11', [['Gendarmenmarkt', 'Mitte', 'Konzerthaus ile Fransız ve Alman katedralleri arasında, akşam ışıklarıyla.']]],
    ['CUMARTESİ', '12', [['Charlottenburg Sarayı', 'Charlottenburg', 'Barok sarayın önünde, aile ziyaretine en uygun pazar.'], ['Lucia · Kulturbrauerei', 'Prenzlauer Berg', 'İskandinav temalı, eski bira fabrikasının avlusunda.']]],
    ['PAZAR', '13', [['Spandau Eski Şehir', 'Spandau', 'Tarihî sokaklara yayılan, şehrin en büyüklerinden.']]],
  ];
  return page(`
.f{background:#121210;color:#F4F0E6}
.hd{left:0;right:0;top:0;height:640px;background:url('${img('arkaplan/kultur-yasam/philharmonie-aksam@philharmonie.jpg')}') center 62%/cover}
.hd::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(18,18,16,.7) 0%,rgba(18,18,16,.1) 40%,rgba(18,18,16,.4) 70%,#121210 100%)}
.mh{left:72px;right:72px;top:236px;display:flex;justify-content:space-between;font-weight:800;font-size:24px;letter-spacing:.26em}
.mh span:last-child{color:#F2C230}
.ttl{left:68px;top:470px;font-weight:900;font-size:136px;letter-spacing:-.06em;line-height:.86}
.ttl em{font-family:'Fraunces';font-style:italic;font-weight:500;letter-spacing:-.03em;color:#F2C230;font-variation-settings:'opsz' 144,'SOFT' 100}
.sub{left:72px;top:740px;font-size:30px;font-weight:500;color:rgba(244,240,230,.75)}
.list{left:72px;right:72px;top:820px}
.day{display:grid;grid-template-columns:150px minmax(0,1fr);border-top:2px solid rgba(244,240,230,.85);padding:22px 0 8px}
.day .d b{display:block;font-weight:900;font-size:78px;line-height:.9;letter-spacing:-.05em;color:#F2C230}
.day .d span{display:block;margin-top:6px;font-weight:700;font-size:18px;letter-spacing:.22em;color:rgba(244,240,230,.65)}
.it{padding-bottom:18px}
.it+.it{padding-top:16px;border-top:1px solid rgba(244,240,230,.15)}
.it h3{display:flex;justify-content:space-between;align-items:baseline;gap:16px;font-weight:780;font-size:38px;letter-spacing:-.025em}
.it h3 span{flex:0 0 auto;font-weight:600;font-size:18px;letter-spacing:.16em;text-transform:uppercase;color:#121210;background:#F2C230;padding:6px 10px 5px}
.it p{margin-top:6px;font-size:25px;line-height:1.35;color:rgba(244,240,230,.72)}
.ft{left:72px;right:72px;top:1600px;display:flex;justify-content:space-between;padding-top:16px;border-top:1px solid rgba(244,240,230,.25);font-size:21px;color:rgba(244,240,230,.55);font-weight:500}
`, `<main class="f">
<div class="abs hd"></div>
<div class="abs mh"><span>${WM}</span><span>AJANDA</span></div>
<h1 class="abs ttl">Hafta sonu<br><em>Berlin</em></h1>
<p class="abs sub">11–13 Aralık · Bu hafta sonu gidilecek Noel pazarları</p>
<div class="abs list">${ev.map(([d, n, items]) => `<div class="day"><div class="d"><b>${n}</b><span>${d}</span></div><div>${items.map(([h, k, p]) => `<div class="it"><h3>${h}<span>${k}</span></h3><p>${p}</p></div>`).join('')}</div></div>`).join('')}</div>
<div class="abs ft"><span>Saat ve giriş bilgisi için pazarların sayfalarına bakın.</span><span>${HANDLE}</span></div>
</main>`);
};

/* ---------------------------------------------------------------- 10 */
const sponsor = () => page(`
.f{background:#C60C30;color:#fff}
.ph{left:0;right:0;top:0;height:1000px;background:url('${img('arkaplan/ulasim/havalimani-terminal@istanbul.jpg')}') center 40%/cover}
.ph::after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(80,0,15,.75) 0%,rgba(198,12,48,.15) 30%,rgba(198,12,48,.55) 70%,#C60C30 100%)}
.f::after{content:'';position:absolute;inset:0;background-image:${GRAIN()};opacity:.08}
.mh{left:72px;right:72px;top:236px;display:flex;justify-content:space-between;font-weight:800;font-size:23px;letter-spacing:.26em}
.mh span:last-child{background:#fff;color:#C60C30;padding:8px 14px 7px}
.hl{left:68px;right:72px;top:520px;font-weight:900;font-size:118px;line-height:.9;letter-spacing:-.055em;text-shadow:0 4px 30px rgba(80,0,15,.35)}
.hl em{font-family:'Fraunces';font-style:italic;font-weight:500;letter-spacing:-.03em;font-variation-settings:'opsz' 144,'SOFT' 100}
.pass{left:60px;right:60px;top:830px;height:640px;background:#FFFDF9;color:#1a1414;border-radius:34px;box-shadow:0 30px 70px rgba(60,0,10,.45);display:grid;grid-template-columns:minmax(0,1fr) 230px;grid-template-rows:640px;overflow:hidden}
.pass .l{padding:40px 44px;display:flex;flex-direction:column}
.pass .r{position:relative;padding:40px 30px;border-left:4px dashed #e3d9d0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;background:#FBF3EC}
.pass .r::before,.pass .r::after{content:'';position:absolute;left:-26px;width:48px;height:48px;border-radius:50%;background:#C60C30}
.pass .r::before{top:-24px}.pass .r::after{bottom:-24px}
.logo{height:72px;align-self:flex-start}
.route{margin-top:34px;display:flex;align-items:center;justify-content:space-between}
.route b{display:block;font-weight:900;font-size:86px;letter-spacing:-.04em;line-height:.9}
.route small{display:block;margin-top:6px;font-size:20px;font-weight:600;letter-spacing:.14em;color:#8a7f78}
.route .pl{flex:1;margin:0 22px;height:2px;background:repeating-linear-gradient(90deg,#c9bdb4 0 10px,transparent 10px 18px);position:relative}
.route .pl::after{content:'✈';position:absolute;left:50%;top:50%;transform:translate(-50%,-55%);font-size:38px;color:#C60C30;background:#FFFDF9;padding:0 8px}
.feat{margin-top:34px;display:grid;grid-template-columns:1fr 1fr;border-top:2px dashed #e3d9d0;padding-top:22px;gap:10px}
.feat small{display:block;font-weight:700;font-size:17px;letter-spacing:.2em;color:#8a7f78}
.feat b{display:block;margin-top:4px;font-weight:800;font-size:34px;letter-spacing:-.02em}
.price{margin-top:auto;display:flex;align-items:flex-end;gap:16px}
.price b{font-weight:900;font-size:128px;letter-spacing:-.06em;line-height:.85;color:#C60C30}
.price span{font-weight:600;font-size:26px;line-height:1.25;color:#5a4f49;padding-bottom:10px}
.r .k{font-weight:800;font-size:18px;letter-spacing:.24em;color:#8a7f78;text-align:center}
.r .code{writing-mode:vertical-rl;transform:rotate(180deg);font-weight:900;font-size:36px;letter-spacing:.06em;color:#1a1414}
.r .bc{width:150px;height:56px;background:repeating-linear-gradient(90deg,#1a1414 0 3px,transparent 3px 5px,#1a1414 5px 6px,transparent 6px 10px,#1a1414 10px 14px,transparent 14px 16px)}
.msg{left:72px;right:72px;top:1500px;font-size:29px;line-height:1.35;font-weight:500;color:rgba(255,255,255,.92)}
.msg b{font-weight:800;color:#fff}
.ad{left:72px;right:72px;top:1600px;display:flex;justify-content:space-between;font-size:19px;letter-spacing:.06em;color:rgba(255,255,255,.75);font-weight:500}
`, `<main class="f">
<div class="abs ph"></div>
<div class="abs mh"><span>${WM}</span><span>ANZEIGE · REKLAM</span></div>
<h1 class="abs hl">Türkiye’ye inince<br><em>hemen</em> online.</h1>
<div class="abs pass">
  <div class="l">
    <img class="logo" src="${img('sponsor/esimurg.svg')}" alt="eSIMurg">
    <div class="route"><div><b>BER</b><small>BERLİN</small></div><div class="pl"></div><div style="text-align:right"><b>IST</b><small>TÜRKİYE</small></div></div>
    <div class="feat"><div><small>SÖZLEŞME</small><b>Yok</b></div><div><small>ROAMING ÜCRETİ</small><b>Yok</b></div></div>
    <div class="price"><b>5,90 €</b><span>’dan başlayan<br>seyahat eSIM’i</span></div>
  </div>
  <div class="r"><span class="k">İNDİRİM<br>KODU</span><span class="code">BERLINKONUSUYOR10</span><div class="bc"></div></div>
</div>
<p class="abs msg">Kodu ödeme sayfasında girin: <b>esimurg.com</b></p>
<div class="abs ad"><span>Reklam içeriğidir. Haberlerimiz sponsordan bağımsızdır.</span><span>Görsel: temsilî</span></div>
</main>`);

export const STILLER = [
  ['01-son-dakika', sonDakika],
  ['02-gazete-kupuru', kupur],
  ['03-dergi-kapagi', dergi],
  ['04-rakamlarla-berlin', rakam],
  ['05-piyasalar', piyasa],
  ['06-alinti', alinti],
  ['07-hava-durumu', hava],
  ['08-3-maddede', explainer],
  ['09-ajanda', ajanda],
  ['10-sponsor', sponsor],
];
