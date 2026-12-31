# Berlin Konuşuyor – Günlük Story Bülteni

Günde iki kez (sabah ve akşam) Almanya, Berlin ve dünya haberlerinden 5 tanesini
seçer, Türkçe yazar, story görselleri üretir ve Instagram'da onaysız yayınlar.
Öğlen 12:30'daki animasyonlu bülten API maliyeti için duraklatıldı (aşağıda).
Yayından önce bülten Telegram'a gelir; istemediğin şeyi tek mesajla durdurursun.

| Bülten | Hafta içi | Hafta sonu |
| --- | --- | --- |
| Sabah („Günün özeti") | 07:30 | 09:30 |
| Öğle arası Berlin (animasyon) | duraklatıldı | duraklatıldı |
| Akşam („Akşam özeti") | 19:30 | 19:30 |

```
Yayından ~50 dk önce  Haberler toplanır (tagesschau, rbb24, DW Türkçe, BBC)
                      → Claude (abonelikteki zamanlanmış görev) haberleri seçer, önceki iki bülteni tekrar etmez
                      → kapak + 5 story görseli (1080×1920) üretilir
                      → Telegram'a önizleme gelir
Kontrol penceresi     /iptal · /cikar 2 · /devam
Yayın saati           Story'ler sırayla yayınlanır → Telegram'a "✅ … yayında"
```

Saatler `src/config.ts` → `editions` içinde. Takipçilerin hangi saatlerde
çevrimiçi olduğunu görmek için *Actions* → „Stories: audience report" çalıştır;
saatleri ara ara bu veriye göre güncelle.

## Ölçüm

| Rapor | Ne zaman | İş akışı |
|---|---|---|
| Story'ler: erişim, çıkış, en çok terk edilen kart | her sabah | `stories-insights.yml` |
| Hafta: erişim, takipçi olmayanlar, en çok kaydedilen ve paylaşılan gönderi | pazartesi sabahı | `stories-weekly.yml` |
| Takipçiler: çevrimiçi saatler, şehir, yaş | elle | `stories-audience.yml` |

Üçü de token'da **`instagram_manage_insights`** izni ister (Instagram Login
token'larında `instagram_business_manage_insights`). İzin yoksa rapor yerine
Telegram'a ne yapılacağını söyleyen tek bir mesaj gelir; paylaşımlar etkilenmez.
*Stories: connection check* bunu „Ölçüm izni" satırında gösterir.

## Sesli sabah bülteni

Sabah bülteni (07:30, hafta sonu 09:30), kart story'lerin yerine **tek bir
sesli video story** olarak yayınlanır (en fazla 58 saniye, 9:16):

- **Metin:** Bir sunucu sesi bülteni baştan sona tek seferde okur. Önce günün
  en çarpıcı haberi tek cümleyle ekranı doldurur (`hook`, 3–9 kelime; sayıları
  kaynakla karşılaştırılır; ölüm, şiddet ve felaket haberinde ya da kontrolden
  geçmezse bülten selamla açılır). Sonra selam ve hava: „Günaydın Berlin! Bugün hava 3 derece, öğleden sonra yağmur bekleniyor,
  şemsiyenizi unutmayın." Ardından sabah 3
  (`config.editions.sabah.storyCount`), akşam 4 haber gelir, her biri 2–3 kısa cümle.
  Kapanış: „İyi günler, akşam görüşürüz. Berlin Konuşuyor." Hedef 130–150
  kelime, sınır 155.
  - Haber cümlelerini Claude, haberi yazarken aynı çağrıda yazar
    (`narration`, 10–48 kelime, zod ile doğrulanır). Metindeki her sayı
    kaynakta geçmek zorunda. Geçmeyen ya da sınır dışı kalan metin atılır,
    yerine başlık ve özet okunur.
  - Haber seçimi (`SELECTION_RULE`, `src/wording.ts`): klişe haber yok, varsa
    bir „bunu bilmiyordum" haberi, trafik yalnız çok kişiyi etkiliyorsa. Motor
    son bir haftanın başlıklarını görür ve konuyu tekrarlamaz.
  - Hava cümlesini model yazmaz. DWD sayılarından kurallarla kurulur
    (`src/sabah.ts` → `weatherLine`).
- **Her bültenin kendi görünümü** (`config.sabah.looks`, `src/gorunum.ts`,
  `src/render/bulten.ts`): Bir bülten baştan sona tek görünümde kalır; izleyici
  hangi bülten olduğunu ilk saniyede tanır.
  - Kullanıma hazır `cam` (`src/render/cam.ts`): görsel ekranı doldurur, üstünden
    neon bir çizgi geçer. Çizgi sesin kendisidir, konuşmayla dalgalanır. Altında
    aynı görsel buzlu camın arkasında sürer; bütün yazılar camın üstündedir,
    görselin üstüne yazı gelmez. Haber değişirken çizgiden ikinci bir çizgi
    yükselir ve yeni görseli açar. Sabah buz mavisi, akşam elektrik mavisi
    (`renk.ts` → `neon`). Konuyu gösteren fotoğraf yoksa haberin kategorisine ve
    günün saatine uygun genel bir manzara gelir (`config.sabah.backdrops`).
  - Kullanıma hazır `ufuk` (`src/render/ufuk.ts`): dünyanın kenarı ve ardındaki
    ışık, sabah gün doğumu, akşam alacakaranlık ve yıldızlar (`renk.ts` → `sky`).
    Ufuk hiç kaybolmaz; selamda alçak durur, fotoğraflı haberde yükselir.
    Haberin fotoğrafı ufkun üstünü doldurur, üstüne yazı gelmez; başlık, altyazı
    ve kaynak aşağıdaki koyu alandadır. Konuyu gösteren fotoğraf yoksa
    arkada havuzdan karartılmış, sakin bir manzara durur (`config.sabah.backdrops`,
    haberin kategorisine ve günün saatine göre) ve başlık onun üstünde büyük
    yazılır. Selam ve vedanın arkasında açılış fotoğrafı vardır; boş gökyüzü kalmaz. Haberin sayısı okunurken başlığın yerini alır. Işık sesle
    parlar, bu görünümde ayrıca ses halkası yoktur.
  - Sabah (yeşil) ve akşam (gece mavisi, inci) `kelime`: okunan satır ekranı doldurur, sessiz de izlenir.
    Arkada her haberde görsel vardır; konuyu gösteren fotoğraf yoksa genel bir manzara
    gelir (`config.sabah.backdrops`). Satır soluk
    gelir, kelimeler okundukça parlar; biten satır küçülüp bir satır boyu üstte
    kalır. Haberin
    sayısı okunurken (yoksa bir haberin son cümlesinde) vurgu rengi, bültende bir
    kez, ekranı kaplar; görsel arkasından hafifçe görünür. Satırdaki sayı ya da tek kelimelik ad vurgu şeridi alır.
  - Kullanıma hazır `maket`: alacakaranlıkta Berlin maketi üzerinde kesintisiz tek uçuş,
    her haberde bir durak (`src/render/maket.ts`, sahne `src/render/sahne.js`,
    three.js). Bülten boyunca hava kararır, pencereler yanar; her durakta bir
    hareket vardır (tren istasyona girer, kuyruk ilerler, tekne geçer). Fotoğraf yok;
    grafiğin değerleri durağın üstünde tabela olur. Maket izlenimdir, ölçekli
    harita değildir. En uzun render budur.
  - Pazar özeti `balon`: üç noktalı küçük balon cümleye açılır ve yükselir, haberin
    grafiği kendi balonunda canlanır.
  - Sert kesme yok: sahneler yaklaşık bir saniyede birbirine erir, eski metin
    gitmeden yenisi gelmez, sesin ışığı ya da halkası hep ekranda kalır.
  - Renkler: `config.sabah.colors`, bülten başına bir palet (`src/render/renk.ts`).
  - Değiştirmek için `looks` satırına `cam`, `ufuk`, `kelime`, `balon`, `maket`, `durak` ya da
    `foto` yaz. Üretilemeyen görünümün yerine önce `durak`, sonra `foto` geçer.
- **Tren yolculuğu görünümü, birinci yedek** (`durak`, `src/render/durak.ts`):
  Sahneler yan yana durur, kamera turuncu hat boyunca duraktan durağa kayar;
  hat aynı zamanda ilerleme çubuğudur. Haberin grafiği varsa önce fotoğraf
  görünür, sonra kararır ve grafik okunan kelimeyle birlikte canlanır.
  - Ses halkası (`src/render/halka.ts`): ipek gibi örülü 36 ince tel, inci beyazı,
    üstünde yavaşça dolaşan hafif altın. Okuyanın sesiyle dalgalanır, sessizlikte
    yalnızca nefes alır; renkli zeminde koyulaşır. Açılış ve kapanışta büyük,
    haberlerde sağ üst köşeye küçülür. Rengi her bültende aynıdır.
  - Türler (`src/animasyon.ts`): sayı (eski → yeni), karşılaştırma, harita,
    takvim, liste, açıklama. Türü ve içeriği haberi yazan aynı Claude çağrısı
    seçer (`visual`); ek çağrı ve ek ses karakteri yoktur.
  - Kontroller: grafikteki her sayı kaynakta aynı değerle, haritadaki her
    şehir haber metninde geçmek zorunda; birimler aynı, metinler kısa olmalı.
    Geçmeyen grafik atılır, haber fotoğraflı sahneyle çıkar. Yanlış ama
    kaynakta geçen bir sayıyı kod ayırt edemez: Telegram önizlemesine bak.
  - Harita yerel dosyadan çizilir (`assets/harita/avrupa.json`, Natural Earth,
    kamu malı); yeni şehir `PLACES` listesine koordinatıyla eklenir.
  - Animasyon render edilemezse video aşağıdaki sade düzende üretilir.
- **Sade görüntü, ikinci yedek** (`foto`, `src/sesli.ts`, `src/render/sesli.ts`): Ekranda yalnız
  görsel, kısa başlık ve altyazı var; ayrıntıyı ses anlatır.
  - Açılış: „Günaydın Berlin" kartı. Sabah fotoğraflarından biri, gün ve
    tarih, büyük sıcaklık ve hava ikonu; sunucu bu sırada havayı okur.
  - Her haber: tam ekran fotoğraf, yavaş Ken Burns yakınlaşması, altta koyu
    gradyan, üstünde kategori ve büyük başlık (Inter Tight). Başlık Claude'un
    yazdığı kısa `title`; 8 kelimeyi aşarsa ya da kaynakta olmayan bir sayı
    içerirse kart başlığı gösterilir.
  - Altyazı: okunan cümle, 1–2 satır, Inter; okunan kelime `#D63F27` zeminle
    vurgulanır (karaoke). Kelime zamanı yoksa vurgu yapılmaz, satırlar
    tahmini sürede değişir. Instagram arayüzünün altındaki alanın üstünde durur.
  - Kapanış: marka kartı ve `@berlin.konusuyor`; sponsorlu bültende sponsor karesi.
  - Geçişler: 0,4 sn sade çapraz geçiş.
  - Yazı tipi: `config.sabah.font` (`src/render/sesli.ts` → `FONTS`; şu an Inter Tight başlık + Inter altyazı).
- **Haber görseli** (`src/storyImages.ts`): Önce dosya adındaki `@etiket`
  haberde geçen bir fotoğraf, yoksa Claude haberin konu klasörlerinden dosya
  adına bakarak seçer (uymayan fotoğraf yerine „YOK" der), o da yoksa
  tipografik sahne. Sorunlar Telegram önizlemesinde „Görsel:" diye yazar.
- **Ses:** Müzik (`assets/muzik/`, varsa `anlatim.mp3`) sesin altında çok
  düşük seviyede çalar ve ses girince kısılır (ducking).
- **Altyazı zamanlaması:** ElevenLabs kelime zamanlarını verir; altyazı
  kelimesi kelimesine oturur. Gemini vermez; her cümle uzunluğuyla orantılı
  süre alır.
- **Süre:** Okuma 58 saniyeyi aşarsa önce en fazla %6 hızlandırılır. Yine de
  sığmazsa son haber çıkarılır ve metin yeniden okunur (en az 2 haber kalır).
- **Ses servisi:** `src/tts/` ortak arayüz: `synthesize(text)` → MP3 + kelime
  zamanları. Ana servis `src/config.ts` → `tts.primary` (`elevenlabs` ya da
  `gemini`). Ana servis hata verirse ya da anahtarı yoksa diğeri okur;
  Telegram önizlemesi bunu sebebiyle yazar.
- **Okuma tarzı** (`src/tts/delivery.ts`, `config.narration.elevenlabs.delivery`): Uzun duraklamalar kısalır, okuma hedef
  hıza (`pace`, saniyedeki karakter) çıkar, ses tonu biraz sertleşir; altyazı birlikte kayar. Farklı tarzları dinlemek için
  *Actions → Stories: TTS compare → takes*.
- **Telegram önizlemesi:** Video ve okunan metnin tamamı gelir; video gitmezse (en çok iki dakika beklenir) bir kez daha gönderilir. `/iptal` ve
  `/cikar N` aynen çalışır; `/cikar` sonrası metin ve ses yeniden üretilir.
- **Ses yoksa:** Hiç anahtar yoksa, iki servis de hata verirse ya da Instagram
  videoyu reddederse kart story'ler eskisi gibi yayınlanır; sebep Telegram'da
  yazar.
- **Akşam bülteni ve pazar özeti** aynı animasyonla gelir: akşam fotoğrafı, yarının havası, akşam selamı.
- **Kapanış cümleleri** `config.sabah.closings`: her gün sırayla değişir; hafta günlerinin ve özel günlerin (31 Aralık) kendi cümlesi olabilir.

### Ses servisini seçmek

1. Secret'ları ekle (değerleri kimseyle paylaşma): `ELEVENLABS_API_KEY` ve
   yedek ses için `GEMINI_API_KEY`. ElevenLabs sesi config'te:
   `narration.elevenlabs.voice` (Ömer'in profesyonel klonu).
2. *Actions → Stories: connection check*: „Sesli bülten" satırı ✅ olmalı (kalan ElevenLabs kredisini de gösterir).
3. *Actions → Stories: TTS compare → Run*: Aynı örnek metni iki servis de
   okur, iki MP3 Telegram'a gelir. Yerelde: `npm run tts-compare -- --local`
   → `out/tts-*.mp3`.
4. Beğenilen servis `config.tts.primary` olur; diğeri yedek kalır.

Yerel önizleme: `npm run preview:sabah -- --sample --fake-voice` → `out/sabah-sesli.mp4` (akşam için `--edition aksam`)
ve altyazı zamanlarıyla `out/sabah-sesli.txt`. Anahtar yoksa (ya da
`--fake-voice` ile) sessiz bir yer tutucu sesle üretilir; altyazılar
tahminle yerleşir. Hiçbir şey gönderilmez.

### Ses ayarları

- Okunan metni Claude, haberi yazarken aynı çağrıda üretir (18–28
  kelime). Metindeki her sayı kaynakta geçmek zorunda; geçmeyen metin atılır,
  yerine başlık ve özet okunur.
- Video 58 saniyeyi aşarsa son haber videodan çıkarılır (en az 2 haber kalır).
- Telegram önizlemesine video ve okunan metnin tamamı gelir; veto ve
  `sil N` komutları aynen çalışır (`sil` sonrası metin yeniden seslendirilir).
- Ses: ElevenLabs, model `eleven_v4`, ses "Ömer - Güven Veren - Bariton - Samimi" (profesyonel klon)
  (`src/config.ts` → `narration.elevenlabs`).
- Bülteni Ömer'in profesyonel klonu (`kur12deh5PREZdEk716F`) okuyor; yaklaşık
  16 dakikalık kayıtla eğitildi. ElevenLabs'te klona yeni kayıt eklenirse eğitim
  sıfırlanır ve yeniden eğitilene kadar ses üretilemez; bu arada
  `narration.elevenlabs.voice` hızlı klona (`unzv5KzHIscG8H1XEqfm`) çevrilebilir.
  Yeni kayıt için okuma metinleri ve rehber: `docs/ses-kaydi/`.
- Gemini yedek olarak duruyor: `narration.provider: 'gemini'` ve
  `GEMINI_API_KEY` ile eski ses (Charon) geri gelir.
- `ELEVENLABS_API_KEY` yoksa, ses üretilemezse ya da Instagram videoyu
  reddederse kart story'ler eskisi gibi yayınlanır; sebep Telegram'da yazar.
  Bağlantı testi kalan krediyi gösterir, bir aylık ihtiyacın altına düşünce
  uyarır.
- Ses denemesi: Actions → *Stories: voice samples* → Run (boş bırakılırsa
  config'teki ses). Ses örnekleri ve tam bir örnek bülten Telegram'a gelir.
- Arka plan için daha sakin bir parça istenirse `assets/muzik/anlatim.mp3`
  koyulur; yoksa bültenin kendi müziği kullanılır.

## Hava durumu ve DWD uyarıları

Veri: Deutscher Wetterdienst, [Bright Sky](https://brightsky.dev) üzerinden (ücretsiz, anahtar gerekmez). Hava metinleri model yazmaz; sayılardan kurallarla üretilir.

- **Hava karesi**: sabah bülteninde bugünün, akşam bülteninde yarının havası kapaktan hemen sonra gelir. Büyük sıcaklık, saatlik şerit (09–21), en yüksek/en düşük/rüzgâr/yağış ihtimali ve önümüzdeki günlerin sıcaklık aralığı. Bir DWD uyarısı varsa saatlik şeridin yerine uyarı kartı çıkar (renk DWD seviyesine göre: sarı, turuncu, kırmızı, mor). Sesli bültende hava tek cümleyle okunur ("en düşük eksi 4 derece"). Veri alınamazsa kare atlanır, bülten aynen çıkar. Haber numaraları (`/cikar 2`) değişmez.
- **Uyarı story'si**: DWD seviye 3 ve üstü (şiddetli, aşırı) bir uyarı, gündüz (06–22) iki saatte bir kontrol edilir ve ayrı bir story olur. Önce Telegram'a gelir, 15 dakika içinde `/uyari_iptal` yazılmazsa yayınlanır. Aynı türde uyarı günde bir kez. İş akışı: **Stories: weather warning** (elle "hemen yayınla" seçeneğiyle de çalışır).
- Önizleme: `npx tsx src/cli.ts weather` → `out/hava.jpg` (+ varsa `out/uyari.jpg`), hiçbir şey gönderilmez.
- Fotoğraflar `assets/arkaplan/hava-cevre/` klasöründen havaya göre seçilir (kar, yağmur, sis…). Sıcak günler için kışsız fotoğraf yoksa koyu degrade zemin kullanılır; yaz fotoğrafı eklemek yeterli.
- Ayarlar: `config.weather` (konum, hangi bülten, uyarı eşiği, veto süresi).

## Öğlen: animasyonlu story (duraklatıldı)

Geri açmak için `src/config.ts` → `editions.ogle` içindeki `paused: true` satırını
sil; zamanlayıcı 12:30'u kendisi başlatır. Duraklatılmışken de *Actions* üzerinden
elle (`ogle`) çalışır. Amt Rehberi de bu saatte yayınlandığı için durur.

- **Öğle arası Berlin** (her gün 12:30): Claude Berlin haberlerinden 3 kısa not
  seçer, her biri semt adıyla konuşma balonunda belirir; altta TV kulesiyle
  Berlin silueti. 13 saniyelik video, marka müziğiyle.
- **Amt Rehberi**: `assets/amt-rehberi/` içinde o günün tarihli (`"yayin"`)
  bir rehber dosyası varsa öğlen story'si yerine rehber yayınlanır (3 sahne:
  kapak, adımlar, hatırlatma). Rehberler insan tarafından yazılır ve kontrol
  edilir; Claude bunlara dokunmaz. Bir sonraki tarihli rehber, son sahnede
  „Gelecek hafta" olarak duyurulur. Haftada bir (ör. pazartesi) için dosya ekle.
- Animasyon: her öğe kendi zamanlamasını taşır (`data-in`, `data-d`, `data-k`),
  Chrome kareleri çeker, ffmpeg müzikle birleştirir (`src/render/motion.ts`).
  Akıcılık için 60 fps (`config.animation.fps`; 30 render süresini yarıya indirir).
- Telegram önizlemesinde son kareler gelir; /iptal ve /cikar aynı şekilde çalışır.
- Öğlen story'sinde sponsor karesi yoktur.

## Zamanlayıcı

GitHub bu repodaki cron çalıştırmalarını saatlerce geç başlatıyor. Bu yüzden
bültenleri **„Stories: scheduler"** workflow'u başlatır: bir sonraki adıma kadar
bekler, ilgili workflow'u dakikasında GitHub API ile tetikler, 5 saat sonra da
kendi yerine yenisini başlatır. Kişisel token ya da dış servis gerekmez; public
repoda Actions dakikaları ücretsizdir.

| Adım | Ne zaman (yayın saatine göre) | Workflow |
| --- | --- | --- |
| Hazırla + Telegram önizlemesi | 55 dk önce (06:35 / hafta sonu 08:35 / 18:35) | `stories-prepare.yml` |
| Yayınla (yayın saatini kendisi bekler) | 20 dk önce | `stories-publish.yml` |
| Yedek yayın denemesi | 30 dk sonra | `stories-publish.yml` |
| Etkinlik: hazırla / yayınla / yedek | perşembe 17:00 / 19:40 / 20:30, pazartesi 17:30 / 17:40 / 18:30 | `events.yml` |

Çift çalışma zararsız: hazır bülten tekrar hazırlanmaz, yayınlanan story tekrar
yayınlanmaz. Prepare başarısız olursa publish bülteni kendisi hazırlar.

- **Başlatmak (bir kez):** *Actions → Stories: scheduler → Run workflow* (alanı boş bırak).
- **Durdurmak:** *Actions → Stories: scheduler → ⋯ → Disable workflow*.
- Zincir bir sebeple koparsa workflow'daki yedek cron onu yeniden başlatır.
- Prepare/publish dosyalarındaki cron'lar da yedek olarak duruyor; sırası
  olmayan çalıştırma „skipping" deyip biter.

## Telegram komutları

| Komut | Etkisi |
| --- | --- |
| `/iptal` | O bülten yayınlanmaz. |
| `/cikar 2` | 2 numaralı haber çıkarılır. Kapak ve numaralar yeniden üretilir. Birden fazlası için: `/cikar 2 4` |
| `/devam` | O bülten için verilen bütün komutları geri alır. |
| `/uyari_iptal` | Bekleyen DWD uyarı story'si yayınlanmaz (bültenleri etkilemez). |

Komutlar o bültenin yayın saatine kadar okunur. Bir şey ters giderse (kaynak okunamadı, token
süresi doldu, Instagram hata verdi) Telegram'a ❌ mesajı gelir; GitHub da
başarısız run için e-posta gönderir.

## Haftalık etkinlikler: „Bu hafta Berlin'de"

**Kapalı (31 Aralık 2026'dan beri):** Haftalık web taraması API faturasının en büyük kalemiydi. `src/config.ts` → `events.enabled: true`
ile yeniden açılır. Kapalıyken perşembe serisi, pazartesi karesi ve sitedeki etkinlik bölümünün güncellemesi durur; pazartesi Reels'i
yalnızca o tarih için `assets/etkinlik/reels/<tarih>.json` varsa hazırlanır. Actions'tan elle çalıştırma açıktır ve tarama ücretini yazar.

Her perşembe Berlin'deki Türk topluluğuna ve ailelere uygun 5 etkinlik; pazartesi
de haftanın kalanı tek karede. Kod: `src/events/`, kareler: `src/render/etkinlik.ts`.

| Ne zaman (Berlin) | Ne olur |
| --- | --- |
| Perşembe 17:00 | Kaynaklar toplanır, süzülür; Claude 5 etkinlik seçer; story kareleri, karusel kareleri ve karusel açıklaması Telegram'a önizleme olarak gelir. |
| Perşembe 20:00 | Kapak + 5 etkinlik + kapanış story'si ve profilde kalıcı bir karusel gönderi (kapak + etkinlik başına bir 4:5 kare) yayınlanır; sitedeki etkinlik bölümü (Firestore `events`) güncellenir. |
| Pazartesi 17:30 / 18:00 | Perşembe seçkisinden bitmemiş olanlar tek „Bu hafta" karesinde; önizleme, sonra yayın. |

Saatler, adet ve pencere `src/config.ts` → `events` içinde. Zamanlayıcı bu adımları
`events.yml` ile başlatır; elle: *Actions → Stories: events → Run workflow*
(`prepare`, sonra `publish` + `now`).

**Kaynaklar**

- **Açık veri:** daten.berlin.de Noel pazarları ve sokak/halk festivalleri (CC BY; karede „Kaynak: Senatsverwaltung WEB").
  berlin.de zaman zaman bot korumasıyla JSON yerine doğrulama sayfası döndürüyor; o hafta bu kaynak „okunamadı" olarak geçer.
- **Elle liste:** `assets/etkinlik/elle.json` (alanlar dosyanın başında anlatılıyor).
- **Claude web taraması:** haftada en fazla 12 arama. Önce `assets/etkinlik/sanatcilar.json` listesindeki
  Türk sanatçıların Berlin tarihleri, 9 isim bir sorguda (`"A" OR "B" … Berlin Konzert 2026`, 45 isim ≈ 5 arama);
  kalanlar DİTİB/IGMG cami etkinlikleri, Türkçe tiyatro ve film. Her öneri aramada gerçekten görülmüş bir URL ve
  tarihi içeren bir alıntıyla gelmeli; yoksa atılır. Önizlemede 🔎 ile işaretlenir.
  berlin.de, visitberlin.de ve berlindeyiz.de hiç açılmaz (kullanım şartları). Eventim, Tempodrom, Huxleys,
  Columbiahalle ve Uber Eats Music Hall yalnız arama sonucu ve kaynak linki olur, sayfaları açılmaz
  (`config.events.searchOnlyDomains`); tarih alıntısı arama sonucunun metninden gelir.
  **Neden 12:** Ticketmaster çıkınca konserler de web aramasıyla bulunuyor; sanatçı grupları ~5 arama tutuyor,
  eski 8'lik bütçe diğer konulara 3 arama bırakırdı. 12 arama haftada 0,12 $ ($10 / 1000 arama).

**Süzgeç:** party, club, rave, techno, afterwork, DJ, disco, bar gibi kelimeler ve
`assets/etkinlik/kara-liste.json` içindeki mekânlar kodla, modelden önce elenir. Geçmiş ya da 10 günden
uzak tarihler, aynı etkinliğin kopyaları ve son 2 haftada paylaşılanlar da çıkar. Claude en fazla 2 konser
seçer; tarih, saat, mekân, fiyat ve link her zaman kaynaktan gelir, model yalnız Türkçe başlık ve tek cümle yazar.

**Link:** Graph API story'ye link sticker ekleyemiyor. Site adresi `config.events.siteUrl`'den okunur ve
şimdilik boştur (alan adı yok): boşken hiçbir karede ya da açıklamada adres görünmez, metin "etkinlik adını arat,
kaydet" der. Alan adı alınınca yalnız bu ayar doldurulur (örn. `berlinkonusuyor.com/#etkinlikler`); eski metin ve adres döner.

**Görseller:** her karenin fotoğrafı o etkinliğin metnine uymalı (story ve karusel). Sıra (`src/events/images.ts`):

1. **Mekân:** dosya adındaki `@etiket` (`@philharmonie`, `@volksbühne`, `@kino-international` …) etkinliğin
   mekân adıyla kodda eşleşirse o fotoğraf.
2. **Konu:** yoksa Claude, kategorinin klasörlerinden (müzik, sahne, film → `kultur-yasam`; topluluk ve pazar →
   ayrıca `ekonomi-fiyatlar`, `berlin-genel`; çocuk → `kultur-yasam`, `egitim`) aday dosyalardan birini seçip kısa
   gerekçe yazar. Şema yalnız var olan dosya adlarını kabul eder; spor, sağlık vb. klasörler hiç aday olmaz.
   Noel pazarı ve cami etkinliği yalnız adında `noel`/`weihnacht` ya da `cami` geçen dosyayı alabilir.
3. **Atmosfer:** konuya uygun görsel yoksa `berlin-genel/` klasöründen kullanılmamış bir Berlin fotoğrafı
   gelir (karede „Görsel temsili"); Telegram önizlemesi bunu uyarı olarak yazar.
4. **Yok:** o klasör de boşsa tipografik kare çıkar. Aynı hafta bir fotoğraf iki karede kullanılmaz.

**Gerçek fotoğraflar** `.foto.jpg` ile biter (örn. `konser-salon-tarihi-tiyatro.foto.jpg`): karede
„Görsel: yapay zekâ" yerine yalnızca „Görsel temsili" yazar. Sokak/açık hava fotoğrafları (`sokak`, `street`)
yalnızca etkinlik bu ortamı anıyorsa seçilir.

Havuzda **eksik konular**: cami / topluluk buluşması, Noel pazarı, çocuk / aile
etkinliği, genel sinema salonu, genel tiyatro sahnesi. Bu konular için 9:16 ve 4:5 Flow promptları
`assets/FLOW_PROMPTS.md` içinde.

**Karusel:** perşembe story'lerine ek olarak aynı etkinlikler profilde kalıcı bir karusel olur
(1080×1350, kapak + etkinlik başına bir kare, en fazla 10). Graph API akışı: her kare için
`is_carousel_item=true` ile bir container, sonra `media_type=CAROUSEL` + `children`, sonra
`media_publish`; ek izin gerekmez (`instagram_content_publish` yeter). Açıklamanın giriş cümlelerini ve
en fazla 5 hashtag'i Claude yazar; etkinlik satırları (tarih · başlık · mekân), „Tüm linkler profildeki
bağlantıda / sitede" notu ve açık veri kullanıldıysa CC BY atfı koddan gelir (en fazla 2200 karakter, 30 hashtag).
Story'ler ve karusel ayrı yayınlanır: biri başarısız olursa diğeri yine çıkar ve Telegram'a ❌ gider; yeniden
deneme yalnız eksik olanı yayınlar. Karusel manifest'te (`state-carousel`) işaretlenir, iki kez çıkmaz.

**Telegram:** haber bültenleriyle karışmasın diye etkinlik komutlarının başında `etkinlik` var:

| Komut | Etkisi |
| --- | --- |
| `/etkinlik iptal` | O hafta (story'ler ve karusel; ya da pazartesi karesi) yayınlanmaz. |
| `/etkinlik cikar 2` | 2 numaralı etkinlik story'lerden, karuselden ve açıklamadan çıkarılır; kapaklar ve numaralar yeniden üretilir. |
| `/etkinlik devam` | Etkinlik için verilen komutları geri alır. |
| `/ekle <link> [not]` | Bağlantı bir sonraki perşembe seçiminde okunur ve değerlendirilir. |

Telegram her mesajı bir kez verdiği için okunan komutlar Storage'da
(`stories/telegram/commands.json`, 10 gün) tutulur; haber ve etkinlik vetoları oradan okur.

**Yerelde:** `npm run events-preview -- --sample` (örnek kareler, API yok) ya da
`npm run events-preview` (gerçek kaynaklar + Claude; `ANTHROPIC_API_KEY`). Çıktı: story kareleri
`out/etkinlik-NN-*.jpg`, karusel kareleri `out/etkinlik-kNN-*.jpg`, açıklama `out/etkinlik-karusel-aciklama.txt`.
Maliyet: haftada bir seçim, bir kısa açıklama çağrısı ve en fazla 12 web araması, tahminen hafta başına 0,3–0,7 $.

## Karusel takvimi

Hazır profil gönderileri `karuseller/` klasöründen, **yalnızca Telegram onayıyla** çıkar.
Bültenlerin tersine burada sessizlik „hayır" demektir. Kod: `src/karusel/`.

| Ne zaman | Ne olur |
| --- | --- |
| Paylaşımdan 24 saat önce | Kareler, açıklama ve varsa kontrol notu Telegram'a gelir. |
| Paylaşım saatinde, sonra 40, 100 ve 190 dakika sonra | Bot onaya bakar. Onay varsa yayınlar, yoksa bir kez hatırlatır. |

| Komut | Etkisi |
| --- | --- |
| `/ok05` | K05 yayınlanır. |
| `/no05` | K05 yayınlanmaz. Son yazılan komut geçerlidir. |

Eski `/karusel_onay_K05` ve `/karusel_iptal_K05` de çalışır.

Onay yalnızca görülen sürüm için geçerlidir: gönderi sonradan değişirse önizleme yeniden gelir ve yeniden
onay gerekir. Bağlantı yayın anında koparsa bot kendiliğinden tekrar denemez, profile bakmanı ister.

**Gönderi eklemek:** `karuseller/K05-kisa-ad/` klasörü; içinde `01.jpg` … en fazla `10.jpg` (1080×1350) ve `karusel.json`:

```json
{
  "baslik": "Etkinlik düellosu",
  "tarih": "2026-12-26",
  "saat": "11:00",
  "aciklama": "Açıklama metni ve #etiketler",
  "yorum": "Elle sabitlenecek yorum (isteğe bağlı)",
  "kontrol": "Onaydan önce bakılacak şey (isteğe bağlı)",
  "muzik": { "parca": "syncopated-social", "kesimler": [2.22, 9.08, 15.93] }
}
```

**Müzik (isteğe bağlı):** API karusele şarkı ekleyemez, ama her kart video olabilir. `muzik` varsa her kart,
parçanın kendi bölümünü çalan kısa bir videoya çevrilir. `kesimler` saniyedir ve kare sayısından bir fazladır:
1. kart ilk iki kesimin arasını çalar, 2. kart kaldığı yerden sürer. Kesimler ölçü başına gelirse kart kendini
tekrar ederken ritim bozulmaz. Her bölüm 3–60 saniye olmalı. Parçalar `assets/karusel-muzik/` ve `assets/muzik/`
klasöründen gelir. ffmpeg yoksa ya da Instagram videoları kabul etmezse karusel resim olarak çıkar ve bot bunu yazar.

Tek kare varsa normal fotoğraf gönderisi olur. `tarih` ve `saat` yoksa gönderi yalnızca elle çıkar:
*Actions → Stories: carousel → prepare*, Telegram'da onay, sonra *publish*. Hatalı klasörü CI testi yakalar.
Depo herkese açık: buraya eklenen kareler paylaşım gününden önce de GitHub'da görülebilir.

## Reels: pazartesi takvim, cuma haber

4 Ocak 2027'den itibaren haftada iki Reels, ikisi de yayın gününde ve kendiliğinden hazırlanır. Kod: `src/reels/`.
**Durdurulmazsa yayınlanır**; Telegram'a gelen ön izlemede saat ve durdurma komutu yazar.

| Gün | Hazırlık | Ne |
| --- | --- | --- |
| Pazartesi | 12:00 | Etkinlik takvimi (`src/render/takvimReel.ts`) |
| Cuma | 16:00 | Günün haberi, aynı gün araştırılır (`src/render/haberReel.ts`) |

Yayın 18:30'da; olmazsa 40, 100 ve 190 dakika sonra yeniden denenir. `/noR0108` 8 Ocak'ın Reels'ini durdurur. Ön izleme en az
20 dakika Telegram'da durmadan yayın yapılmaz. İki durumda bot `/okR…` bekler: elle yazılan haftada `kontrol` notu varsa ya da
Instagram bağlantısı yarıda koptuysa.

**Cuma haberi:** Claude son 24 saatin haber kaynaklarından bir haber seçer, web'de araştırır ve 4–5 sahnelik metni yazar. Kod şunları
denetler: en az iki yayın organı, her sayının kaynakta ya da açılan sayfadaki birebir alıntıda bulunması, dil ve seçim kuralları.
Geçmeyen taslak iki kez düzeltilir; yine olmazsa o deneme biter, bot nedenini yazar ve yayın saatlerinde yeniden dener. Bültenin sesi okur;
ses servisi çalışmazsa video müzik ve yazıyla çıkar. Seçim arada bir isabetsiz olabilir: ön izlemeye bakmakta yarar var.

**Pazartesi takvimi:** Etkinlikler perşembe seçkisinden kalanlardır; iki haftadan uzun sürenler alınmaz. Üçten azsa önümüzdeki
21 gün için bir kez arama yapılır, ikiden azsa o hafta Reels yoktur ve bot bunu yazar. Kart cümleleri bilgi verir, davet etmez.

**Açıklama metni:** İlk satır insanların aradığı kelimeleri taşır ("Berlin'de Ocak 2027 etkinlikleri: …"), devamı düz ve somut
cümlelerdir. Kalıp cümleler ("unutulmaz", "sizi bekliyor" gibi) koddan geçmez. Kurallar: `src/reels/aciklama.ts`.
**Almanca altyazı** deneme için iki haftada bir görünür (`showsGerman`, ilk hafta açık).

**Bir haftayı elle yazmak:** `assets/etkinlik/reels/2027-01-04.json` (o pazartesinin tarihi) seçimin yerine geçer.
**Deneme:** `npx tsx src/cli.ts reels-preview --date 2027-01-04` → `out/reels-R0104.mp4`, hiçbir yere gönderilmez. Cuma düzenine
anahtarsız bakmak için `--date 2027-01-08 --sample`.
**Hazır Reels:** Elle yapılmış bir video `reels-hazir/2026-12-29/` klasörüne konur: `reel.mp4`, `kapak.jpg` (1080×1920) ve
`reel.json` (`baslik`, `saat`, `aciklama`, isteğe bağlı `kontrol`). O gün otomatik Reels varsa onun yerine geçer. Bir gün önce aynı
saatte Telegram'a gelir ve **`/okR1229` yazılmadan yayınlanmaz**. Depo herkese açık: video yayından önce de görülebilir.
**Yeniden hazırlamak:** *Actions → Stories: reels → prepare*, `force` işaretli; önceki karar geçersiz olur.

## Kurulum (bir kerelik)

### 1. Instagram ve Meta

Instagram API'si sadece **profesyonel hesaplarla** (İşletme veya İçerik Üreticisi)
çalışır.

1. Instagram'da: *Ayarlar → Hesap türü → Profesyonel hesaba geç*. Ardından hesabı
   bir **Facebook Sayfasına** bağla.
2. [developers.facebook.com](https://developers.facebook.com) → *Uygulama oluştur*
   → tür: **Business**. Uygulamaya *Instagram* ürününü ekle.
   Sadece kendi hesabına paylaşım yapacağın için Meta'nın App Review sürecine
   gerek yok; uygulamada rolün olması yeterli.
3. **Süresiz token (önerilen):** business.facebook.com → *Ayarlar → Sistem
   kullanıcıları* → Admin rolünde bir sistem kullanıcısı oluştur → ona Facebook
   Sayfasını, Instagram hesabını ve uygulamayı ata → *Token oluştur*. Şu izinleri
   seç: `instagram_basic`, `instagram_content_publish`, `pages_show_list`,
   `pages_read_engagement`, `business_management`. Bu token'ın süresi dolmaz →
   **IG_ACCESS_TOKEN**
4. **IG_USER_ID:** Önce sadece `IG_ACCESS_TOKEN` secret'ını ekle ve
   *Actions → Stories: connection check → Run workflow* çalıştır. Test,
   token'ın gördüğü Instagram hesabını ve ID'sini sonuç tablosunda gösterir;
   o değeri `IG_USER_ID` olarak ekle.

> Alternatif olarak "Instagram Login" kullanılabilir (Facebook Sayfası gerekmez).
> O zaman `IG_GRAPH_BASE` değişkenine `https://graph.instagram.com/v26.0`
> yazılır. Ancak bu yolda token 60 günde bir yenilenmeli.

### 2. Telegram botu

1. Telegram'da **@BotFather** → `/newbot` → verilen token → **TELEGRAM_BOT_TOKEN**
2. Yeni bota herhangi bir mesaj yaz.
3. Tarayıcıda `https://api.telegram.org/bot<TOKEN>/getUpdates` adresini aç.
   `message.chat.id` değeri → **TELEGRAM_CHAT_ID**. Bot yalnızca bu sohbetten
   gelen komutları dinler.

### 3. Görsel depolama (Firebase Storage)

Instagram görselleri sadece herkese açık bir URL'den alıyor. Görseller sitenin
kendi Firebase Storage alanında `stories/` klasörüne yükleniyor; ayrı bir hesap
gerekmez. Repoda haber botu için zaten bulunan **FIREBASE_SERVICE_ACCOUNT**
secret'ı kullanılır. Bu servis hesabının Google Cloud'da *Storage Object Admin*
rolü olmalı (Firebase Admin SDK hesabında varsayılan olarak vardır). 14 günden
eski story dosyaları otomatik silinir.

### 4. Claude API

[console.anthropic.com](https://console.anthropic.com) → *API Keys* → **ANTHROPIC_API_KEY**

### 5. GitHub Secrets

Repo → *Settings → Secrets and variables → Actions → New repository secret*:

`ANTHROPIC_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `IG_USER_ID`,
`IG_ACCESS_TOKEN`, `ELEVENLABS_API_KEY` (sesli bülten; elevenlabs.io →
Profile → API Keys) (`FIREBASE_SERVICE_ACCOUNT` zaten var).
Sabahın yedek sesi için `GEMINI_API_KEY` (bkz. „Ses servisini seçmek").

İsteğe bağlı olarak *Variables* sekmesine: `BRAND_HANDLE` (görsellerde yazan
kullanıcı adı, varsayılanı `@berlin.konusuyor`) ve `IG_GRAPH_BASE`.

Bir secret eksikse run en başta açık bir hata mesajıyla durur. Hiçbir adım
sessizce atlanmaz.

### 6. İlk test

0. *Actions → Stories: connection check → Run workflow*: Her bağlantıyı tek
   tabloda kontrol eder, eksik secret'ları gösterir ve Telegram'a bir test
   mesajı yollar. Tüm satırlar ✅ olunca devam et.
1. *Actions → Stories: prepare → Run workflow* → Telegram'a önizleme gelmeli.
2. Görseller iyi görünüyorsa: *Actions → Stories: publish → Run workflow*,
   „Publish immediately" işaretli → story'ler yayınlanır.
3. Ertesi gün itibarıyla akış kendiliğinden çalışır.

## Yerelde çalıştırma

```bash
cd instagram-stories
npm ci
npm run preview -- --sample    # örnek verilerle tasarım → out/*.jpg
npm run preview -- --sample --edition ogle                     # Öğle arası Berlin → out/*.mp4
npm run preview -- --sample --edition ogle --date 2026-12-14   # o günün Amt Rehberi
npm run preview                # gerçek haberler + Claude (ANTHROPIC_API_KEY gerekli)
npm run typecheck && npm test
```

Google Chrome kurulu değilse: `CHROME_PATH=/path/to/chrome npm run preview -- --sample`

## Ayarlar

Hepsi `src/config.ts` içinde: yayın saati, haber sayısı, haber kaynakları, model.
Görsel tasarım `src/render/templates.ts` içinde. Editoryal kurallar (seçim,
doğruluk, dil) `src/editor.ts` içindeki sistem promptunda.

Yayın saatini değiştirirsen zamanlayıcı yeni saate kendiliğinden uyar. Yedek
olarak kök dizindeki `.github/workflows/stories-prepare.yml` ve
`stories-publish.yml` cron saatlerini de kaydır: hazırlık yayından ~50 dakika
önce, publish ~25 dakika önce.

## Maliyet

| Kalem | Tahmini |
| --- | --- |
| Sabah ve akşam bülteninin metni | Claude aboneliğinin kullanım hakkı ([ABONELIK.md](ABONELIK.md)); API yalnız yedek |
| Claude API (Sonnet 5.5: etkinlik, Reels, site haberleri, yedek) | gerçek tutar: Claude Console → Usage |
| Sesli sabah bülteni | aşağıda |
| ElevenLabs akşam bülteni (~600 kredi/bülten) | ~18 bin kredi/ay |
| GitHub Actions | public repoda ücretsiz |
| Firebase Storage | ücretsiz kota içinde (günde ~2 MB) |

**Sesli sabah bülteni.** Varsayım: bülten başına ~900 karakter (~150
kelime, ~60 sn ses), ayda 30 bülten = 27.000 karakter. Yeniden üretim payı
(`/cikar`, süre aşımı, deneme) ×1,5. Fiyatlar 17.12.2026'da resmî
sayfalardan okundu:
[elevenlabs.io/pricing/api](https://elevenlabs.io/pricing/api),
[ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing).

| Servis | Birim fiyat | Bülten başına | Ay başına |
| --- | --- | --- | --- |
| ElevenLabs (Ömer, `eleven_v4`) | liste fiyatı 0,08 $ / 1.000 karakter (v4'ün kredi oranı ayrıca doğrulanmadı) | ~0,07 $ (payla 0,11 $) | ~2,2 $ kullanım (payla 3,2 $). Pratikte abonelik: Starter 6 $/ay (30 bin kredi) payla sınırda, Creator 22 $/ay (121 bin) rahat |
| Gemini 3.8 Flash TTS | girdi 0,50 $, ses çıktısı 9 $ / 1M token (25 token/sn) | ~0,014 $ | ~0,41 $ (payla 0,61 $) |
| Gemini, 1 Ocak 2027'den | fiyatlar iki katına çıkıyor | ~0,027 $ | ~0,82 $ (payla 1,23 $) |

- ElevenLabs'in ücretsiz planı ticari kullanıma izin vermiyor ve API'den
  Voice Library seslerini açmıyor; bu iş için en az Starter gerekir.
  Fiyat sayfası ile API fiyat sayfası Starter'ın karakter sayısını farklı
  veriyor (30 bin / 75 bin): hesabın *Subscription* sayfasında kontrol et.
- Gemini'nin ücretsiz katmanı da var, ama orada gönderilen metin Google'ın
  ürün geliştirmesinde kullanılır; ücretli katmanda kullanılmaz.
- Bir *TTS compare* çalıştırması ≈ bir bülten: ElevenLabs ~0,06 $, Gemini ~0,01 $.
- Yedek servis yalnız ana servis hata verince çalışır; normal günde tek servis ücretlenir.

## Hukuki notlar

- **Görseller:** Haber ajanslarının ve yayın kuruluşlarının fotoğrafları
  kullanılmaz. Tasarım bilinçli olarak tamamen tipografik.
- **Metinler:** Claude haberleri kaynak cümlelerini çevirmeden, kendi cümleleriyle
  özetler; her story'de kaynak belirtilir. Kaynakların RSS kullanım koşullarını
  kontrol et. Örneğin rbb24, RSS akışının ticari kullanımına izin vermiyor.
  Hesaptan gelir elde etmeye başlarsan bu kaynağı `config.ts`'den çıkar.
- **Yapay zekâ beyanı (AB Yapay Zekâ Yasası, md. 50):** Yapay zekâyla yazılmış
  haber metinleri için beyan zorunlu. Metin insan kontrolünden geçmiş ve
  editoryal sorumluluğu biri üstlenmişse bu zorunluluk kalkar. Telegram
  önizlemesi tam olarak bu kontrol adımıdır, bu yüzden her sabah gerçekten göz at.
- **Impressum:** Almanya'da ticari ve gazetecilik içerikli sosyal medya
  hesaplarının bir Impressum'u (§ 5 DDG) ve içerikten sorumlu bir kişisi
  (§ 18 MStV, V.i.S.d.P.) olmalı. Profil bağlantısında bir Impressum sayfası olsun.

## Sorun giderme

| Belirti | Neden / Çözüm |
| --- | --- |
| ❌ „Instagram token geçersiz" | Token iptal edilmiş ya da süresi dolmuş → yeni token oluştur, `IG_ACCESS_TOKEN`'ı güncelle. |
| ⚠️ „Okunamayan kaynak: …" | Bir RSS akışı geçici olarak yanıt vermiyor. Diğer kaynaklarla devam edilir. Kalıcıysa URL'yi `config.ts`'de düzelt. |
| Önizleme geç geliyor | GitHub zamanlanmış görevleri bazen 10–20 dakika geç başlatıyor. Yayın yine zamanında çıkar; önizleme geç gelirse kontrol penceresi en az 10 dakika olur. |
| Bülten hiç çıkmadı, Actions'ta çalıştırma yok | Zamanlayıcı çalışmıyor. *Actions → Stories: scheduler*: çalışan bir run yoksa *Run workflow* ile yeniden başlat; workflow devre dışıysa etkinleştir. |
| Hiç önizleme gelmedi | *Actions* sekmesinde „Stories: prepare" çalıştı mı? Publish adımı hazır bülten bulamazsa onu kendisi hazırlar ve 10 dakika bekler. |
