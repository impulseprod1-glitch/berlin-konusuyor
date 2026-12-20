# Sesli bülten: ses halkası

Tarih: 20 Aralık 2026 · Durum: onaylandı (Ömer: "Halka tasarımını story videosuna koyalım"), uygulanıyor
Örnek uygulama (spike): `instagram-stories/spike-sunucu/halka.html` + `halka.mjs`, branch `claude/optimistic-volhard-5d89d8`, commit `b9f28af`. Deneme videosu `spike-sunucu/cikti/halka-deneme.mp4` olarak üretilir (git'te değil).

## Amaç ve gerekçe

Sesli sabah bülteninde (Ömer'in klon sesiyle okunan video story) ekranda "biri konuşuyor" hissini veren bir öğe istiyoruz. 3D sunucu karakteri denendi (Meshy modeli, Ömer'in yüzü, Blender'da ağız şekilleri), sonra bırakıldı. Yüz ya da karakter kullanılmayacak. Yerine, sesle hareket eden estetik bir **ses halkası** konacak. Altı ses dalgası tasarımı arasından Ömer bunu seçti.

Ömer'in istekleri:

- Story'lerde başlık dışında metin olmayacak. Sessiz izleyenler için altyazı olacak.
- Halka küçük ve uygun bir yerde duracak; her şey simetrik yerleşecek.
- Konuşurken renkler yumuşakça değişecek.
- Görsel kalitesi yüksek olacak: cam, ışıltı, akıcı hareket.

## Bugünkü durum (`main`)

Bu iki istek `main`'de zaten karşılanıyor; halka bunların üstüne eklenecek:

- `src/render/sesli.ts` sesli videoyu tek bir zamanlı sayfa olarak çiziyor ve `window.render(t)` ile kare kare alıyor.
- Story sahnelerinde tam ekran fotoğraf var, alt blokta (`.block`, `bottom:540px`) yalnız etiket, kısa başlık ve kaynak satırı duruyor. Özet metni yok.
- Altyazı (`.cap`, `top:1440px`, ortalı) okunan cümleyi karaoke biçiminde kelime kelime yakıyor. Kelime zamanları ElevenLabs'in hizalamasından geliyor (`captions()` → `Line[]`).

Eksik olan yalnız sesle hareket eden görsel öğe.

## Hedefler

1. Açılış ve haber sahnelerinde, sesin frekanslarıyla hareket eden bir halka. Halkada şunlar olacak:
   - buzlu cam bir disk,
   - parıltılı ve yumuşak oturan çubuklar,
   - parlak, renk geçişli bir orta disk ve beyaz mikrofon ikonu,
   - bültenin ne kadarının okunduğunu gösteren ince bir yay,
   - vurgulu hecelerde dışa yayılan dalga halkaları.
2. Renkler konuşurken akar. Akış ses yükseldikçe hızlanır, hiç sıçramaz.
3. Yerleşim simetrik olur: halka, altyazı ve başlık bloğu yatayda ortalanır.
4. Video süresi ve sesi değişmez. Render süresi kabul edilebilir kalır (aşağıdaki "Kısıtlar").

## Hedef dışı

- Karakter, yüz, avatar ya da dudak senkronu (denendi, bırakıldı).
- Altyazının yeniden yazılması: `main`'deki karaoke altyazı olduğu gibi kalır. Spike'taki altyazı yalnız denemeydi.
- Kart story'leri (sesli bülten gitmediğinde giden JPEG'ler) değişmez. Halka yalnız sesli videoya girer.

## Kaçınılacaklar

- Halkanın başlığı, altyazıyı ya da Instagram'ın güvenli alanlarına taşması: üst 250 px, alt 340 px.
- Titreyen, sesle ilgisiz kıpırdayan ya da renkleri birden değişen bir görüntü.
- Halkayı ucuz gösteren efektler: neon, kalın gölgeler, keskin renk geçişleri.

## Yaklaşımlar

1. **Mevcut sayfaya canvas katmanı (seçilen).** Halka, `videoPage()`'in ürettiği sayfaya sahnelerin üstünde tek bir `<canvas>` olarak eklenir ve `window.render(t)` içinde çizilir. Frekans verisi Node'da sesten önceden hesaplanıp sayfaya JSON olarak verilir.
   - Artıları: tek render geçişi, sahnelerle aynı saat, fotoğrafa göre çalışan buzlu cam (CSS `backdrop-filter`).
   - Spike tam olarak bu yolla yapıldı ve çalışıyor.
2. **Ayrı render edilen halka videosu, ffmpeg ile bindirme.** Şeffaf arka planlı ayrı bir video (WebM/ProRes alfa) üretilir.
   - Eksileri: iki render geçişi, alfa kodlama derdi, buzlu cam yapılamaz (arka plan görünmez). Reddedildi.
3. **ffmpeg'in hazır ses filtreleri** (`showwaves`, `showfreqs`, `avectorscope`).
   - Ucuz ama görünüm üzerinde denetim yok, bu kalitede bir sonuç çıkmaz. Reddedildi.

## Tasarım

### Yerleşim (1080×1920, hepsi `x = 540` ekseninde)

- **Halka:** tüm sahnelerin üstünde, sahneler arasında yerinden oynamayan tek katman.
  - Merkezi yaklaşık `y = 640`. Burası üst başlık satırı (`.top`, `top:200px`) ile başlık bloğu arasındaki boş fotoğraf alanı.
  - Disk yarıçapı yaklaşık 58 px; çubuklar ve yay dahil dış çapı yaklaşık 300 px.
  - Açılış sahnesinde biraz daha büyük olabilir (ölçek ~1,3). İlk habere geçişte, `crossfade` süresince yumuşakça küçülür (spike: `io()` geçişi).
- **Başlık bloğu:** `.story .block` ve `.open .block` ortalanır (`text-align:center`, etiket çizgisi ortada). Ömer "hepsi simetrik" dedi; bugün sola yaslı.
- **Altyazı:** zaten ortalı (`top:1440px`), değişmez.
- **Kapanış kartı** (krem zemin ya da sponsor): halka kapanış sahnesinin `crossfade`'i boyunca söner. Kapanış kartının kendi düzeni korunur.
- **Sahneye göre yerleşim (sayfada ölçülür):** her sahnede başlık bloğunun üst kenarı ölçülür. Halka, üst güvenli alanın altı (y = 250) ile bloğun üstü arasındaki boşluğun ortasına oturur; iki yanda en az 40 px pay kalır. Boşluk yetmezse halka küçülür (en az %60). Açılış kartının bloğu (Günaydın + hava) uzun olduğu için halka orada daha yukarıda ve küçük durur. Sahne değişirken konum ve boyut, sahne geçişiyle aynı eğriyle kayar.

### Görünüm (spike'taki değerler başlangıç noktasıdır)

- **Buzlu cam:** halkanın arkasında yuvarlak bir `div`.
  - `backdrop-filter: blur(26px) saturate(1.6) brightness(.62)`, hafif koyu dolgu, 1,5 px açık kenar, yumuşak gölge.
  - Açık gökyüzünde de koyu fotoğrafta da halkayı okunur tutar.
- **Çubuklar:** 56 adet, simetrik (sol ve sağ yarı aynı frekansları gösterir).
  - Uzunluk sesin 24 frekans bandından gelir: hızlı yükselir, yavaş iner (yükselişte 0,65, inişte 0,84 yumuşatma).
  - Her çubuk içten dışa renk geçişli ve uca doğru hafif saydam.
- **Işıltı:** çubuklar ayrı bir canvas'a çizilir. Bir kez bulanık ve ekleyerek (`lighter`), bir kez keskin olarak ana canvas'a basılır.
- **Orta disk:** radyal renk geçişi, kenara doğru gölge, üstte ışık yansıması, ince açık kenar ve beyaz mikrofon ikonu.
- **İlerleme yayı:** ince bir halka izi üstünde, bültenin okunan oranı kadar konik renk geçişli bir yay ve ucunda beyaz nokta.
- **Dalga halkaları:** ses, yavaş ortalamasının belirgin üstüne çıktığında (vurgu) 1,3 saniyede sönerek dışa yayılan ince bir halka çıkar.
- **Renk:** kırmızı (#D63F27) → turuncu → sarı → pembe → mor → mavi → turkuaz → kırmızı döngüsü.
  - Renk konumu, sesin şiddetiyle hızlanan bir akışın birikimidir (her kare bir öncekine eklenir). Böylece renk asla sıçramaz.
  - Halkanın çevresinde renk hafifçe kayar.

### Veri akışı

1. `src/sesli.ts`, sesi seslendirmeden sonra elde eder (mp3, `fitSpeech` sonrası).
2. Yeni saf fonksiyon `voiceBands(pcm, sampleRate, fps)`; yeri `src/render/halka.ts` ya da `src/tts/audio.ts`:
   - Sesi 16 kHz mono'ya çözer (`ffmpeg -f f32le`; `tts/audio.ts`'te zaten benzeri var).
   - Her video karesi için 1024 örneklik Hann pencereli FFT alır. 90–6000 Hz arasında logaritmik 24 bant çıkarır.
   - Bantları `log1p`, bant başına 98. yüzdelik ile normalize edip [0,1]'e kırpar.
   - Her kare için RMS'i 95. yüzdelik ile normalize eder.
   - Çıktı: `{ fps, bands: number[][], rms: number[] }`.
   - Spike'ta bu hesap Python ile yapıldı (dalga/veri.json). Üretimde TypeScript'te küçük bir radix-2 FFT yeter, yeni bağımlılık gerekmez.
3. Zaman kayması: ses videoda `leadSeconds` sonra başlar. Halkanın saati `t - leadSeconds` olur.
4. `videoPage()` yeni bir `ring?: { bands, rms, fps, lead, seconds }` alanı alır.
   - Alan varsa halka katmanını, cam `div`'ini ve çizim betiğini ekler.
   - `window.render(t)` sahnelerden sonra halkayı çizer.
5. Ayar: `config.sabah.ring` (açık/kapalı, varsayılan açık).

### Kısıtlar

- **Gemini yedeği:** ElevenLabs düşüp Gemini okuduğunda kelime zamanları gelmez. Halka yalnız sesin kendisinden (frekans ve şiddet) beslendiği için bu durumda da aynen çalışır. Altyazı o durumda tahmini zamanlarla ve karaokesiz gösterilir (bugünkü davranış).
- **Altyazı:** halka altyazı alanının (y = 1440–1620) hep üstünde kalır.

- **Render süresi:** `renderPage()` kare başına ekran görüntüsü alıyor.
  - Spike'ta halka katmanı, kare başına ~0,1 sn'den az ek yük getirdi. 2× çözünürlükle (deviceScaleFactor 2 + lanczos küçültme) bu yaklaşık iki katına çıktı.
  - Üretimde 1× ile başlanır. Kenar kalitesi yetmezse 2× ayar olarak eklenir ve süre ölçülür.
  - Kabul ölçütü: tam bülten render süresi en fazla %25 artar.
- **`backdrop-filter`:** headless Chrome'da çalışıyor (spike'ta doğrulandı). GitHub Actions'taki Chrome'da da doğrulanmalı.
- **Yazı tipi ve renk:** marka kırmızısı (#D63F27) döngünün başı ve sonu. Yazı tipleri değişmez.

## Kodu yazana kalanlar

- Dosya bölünmesi (`src/render/halka.ts` önerilir: çizim betiği ve CSS metni ile `voiceBands`).
- Halkanın başlık bloğuyla çakışmayı nasıl ölçüp kaçacağının ayrıntısı.
- Testler (vitest):
  - `voiceBands`: sessizlik sıfır verir, sinüs sesi doğru banda düşer, kare sayısı `ceil(saniye × fps)` olur.
  - `videoPage`: `ring` verilince katman ve betik sayfada olur, verilmeyince olmaz.
- Kontrol: `npm run preview -- --sample` ile `out/sabah-sesli.mp4` üretilip kare şeridiyle bakılır. Açılış, iki haber ve kapanış sahnesine; açık ve koyu fotoğrafa bakılır.

## Kararlar (konuşmada verilenler)

- Karakter yok, ses halkası var (Ömer, 20 Aralık).
- Story'de başlık dışında metin yok, sessiz izleyenler için altyazı var (Ömer). `main` bunu zaten yapıyor.
- Halka küçük, renkleri konuşurken yumuşakça değişen, her şey simetrik (Ömer).
- Görünüm: spike'taki ikinci sürüm (`b9f28af`); Ömer onayladı.
- Benim kararlarım (düzeltilebilir):
  - Halka sahneler arasında yerinde durur.
  - Kapanış kartında söner.
  - Başlık bloğu ortalanır.
  - Üretim 1× çözünürlükle başlar.
