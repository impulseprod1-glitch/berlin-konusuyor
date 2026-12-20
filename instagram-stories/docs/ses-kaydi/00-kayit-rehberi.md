# Profesyonel ses klonu için kayıt rehberi

Amaç: ElevenLabs'teki profesyonel klonu ("Ömer - Güven Veren - Bariton - Samimi", `kur12deh5PREZdEk716F`) Berlin Konuşuyor sesli bülteninde kullanılacak kadar doğal hale getirmek. Klon, kayıtlardaki sesi, tonu ve odayı aynen öğrenir. O yüzden kayıt ne kadar temiz ve tutarlıysa sonuç o kadar iyi olur.

## Ne kadar kayıt

- Eğitim için en az 30 dakika temiz konuşma gerekiyor. Hedef 1 saat; 2 saate kadar fayda sağlar.
- Bu klasördeki 13 bölüm toplam 65–70 dakika okuma tutar. Bölüm 01–11 haber bülteni, Bölüm 12 sayılar, tarihler ve Almanca yer adları, Bölüm 13 samimi anlatım.
- Hepsini tek günde okumak zorunda değilsin, ama tüm kayıtlar aynı odada, aynı mikrofonla, aynı mesafeden yapılmalı.

## Önce 1 dakikalık deneme

Asıl kayda başlamadan Bölüm 01'in ilk dakikasını kaydet ve Claude'a ver. Gürültü seviyesini, ses yüksekliğini ve yankıyı ölçeriz; sorun varsa ayarı düzeltip öyle devam edersin.

## Oda

- Küçük, eşyalı bir oda seç: halı, perde, yatak, dolu dolap yankıyı yutar. Boş, fayanslı odalar (banyo, mutfak) olmaz.
- Pencereyi kapat. Buzdolabı, klima, fan, aspiratör ve bilgisayar fanı gibi sürekli uğultu yapan şeyleri mümkünse kapat ya da uzak tut.
- Telefonu uçak moduna al. Ev sessizken kaydet.

## Mikrofon

- Tek bir mikrofon kullan ve tüm kayıtlar boyunca değiştirme. USB ya da XLR mikrofon idealdir; telefonla kaydetmen gerekiyorsa her seferinde aynı telefon, aynı konum.
- Ağzınla mikrofon arasında bir karış (15–20 cm) olsun. Mikrofonu ağzının biraz yanına çevir, "p" ve "b" patlamaları azalır; varsa pop filtresi kullan.
- Kayıt boyunca mesafeyi koru. Öne arkaya sallanma, kâğıdı ya da ekranı mikrofona değdirme.

## Kayıt ayarları

- Format: WAV (44,1 ya da 48 kHz, 16 ya da 24 bit). WAV olmuyorsa en az 192 kbps MP3.
- Ses yüksekliği: konuşurken seviye göstergesi çoğunlukla ortalarda (yaklaşık -18 dB), en yüksek noktalar -6 ile -3 dB arasında kalsın. Asla kırmızıya (0 dB) vurmasın.
- Hiçbir efekt kullanma: gürültü giderme, gürültü kapısı (noise gate), kompresör, ekolayzır, yankı, müzik yok. Ham kayıt istiyoruz; gerekirse temizliği biz yaparız.

## Ton

- Bir haber spikeri gibi oku, ama robot gibi değil: sakin, net, güven veren. Haberi karşındaki birine anlatıyormuş gibi düşün.
- Başlıkları biraz vurgulu, ardından gelen özeti doğal bir akışla oku. Virgüllerde kısa, cümle sonlarında normal nefes al.
- Tüm kayıt boyunca aynı enerjiyi koru. Yorulunca sesin düşer; 15–20 dakikada bir mola ver.
- Bölüm 13'te biraz daha sıcak ve sohbet havasında olabilirsin; yine de bağırma ya da abartma.

## Hata yaparsan

- Durma, 2 saniye sus, cümleyi baştan tekrar oku. Bu boşlukları ve hatalı denemeleri sonradan keseriz.
- Küçük takılmalar sorun değil; doğal konuşmanın parçası.

## Sağlık

- Sesin kısık, nezle ya da çok yorgunsan kaydetme.
- Oda sıcaklığında su iç; kayıttan önce süt ürünü ve gazlı içecekten kaçın.
- Mümkünse kayıtları günün aynı saatinde yap (sabah sesi akşamdan farklıdır).

## Dosyalar

- Her bölümü ayrı dosya olarak kaydet: `omer-bolum-01.wav`, `omer-bolum-02.wav` ...
- Hepsini tek klasöre koy ve klasörün yolunu Claude'a söyle. Dosyaları kontrol edip API ile profesyonel klona yükleriz.
