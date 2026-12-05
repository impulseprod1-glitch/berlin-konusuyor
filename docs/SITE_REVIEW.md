# Site İncelemesi – Aralık 2026

Masaüstü (1440 px) ve mobil (390 px) üzerinde canlı derleme incelendi.
Öncelik: **P0** hemen · **P1** bu ay · **P2** sonra.

## Bu PR'da düzeltilenler

| | Sorun | Çözüm |
| --- | --- | --- |
| P0 | Hero başlığının ikinci satırı ("Sizin Sesiniz.") hiç görünmüyordu: kelime animasyonu gradyanlı metni ayrı parçalara bölüyor, gradyan onlara boyanmıyordu. | Gradyan her kelimeye ayrı uygulanıyor (`src/styles/layout.css`). |
| P0 | Menüdeki "Röportajlar", hero'daki "İzle" ve "Tüm Videolar" var olmayan `#roportajlar` bölümüne gidiyordu. | Video kutusu `#roportajlar` oldu, "Tüm Videolar" YouTube kanalına gidiyor. |

## Açık bulgular

### İçerik ve konumlandırma
- **P0 – Dil tutarsızlığı:** Haber kartları ve "Son Dakika" bandı Almanca başlıklarla geliyor ("Jüdisches Lichterfest…"). Türkçe konuşan kitle için en büyük güven kaybı. Story botundaki Türkçe yazım adımı (Claude) site haberleri için de kullanılmalı (`scripts/fetch-news.mjs`).
- **P0 – Süresi geçmiş etkinlik:** Sayfanın en üstündeki "Teknoloji ve Yetkinlik Buluşmaları" 18–19 Nisan 2026 tarihli, hâlâ "Hemen kayıt ol" diyor (`index.html` ~234). Kaldır ya da tarihi geçince kendiliğinden gizlenen dinamik bir bloğa çevir.
- **P1 – "Haftalık Analiz & Görüşler" analiz içermiyor:** Aynı RSS haberlerini tekrar gösteriyor. Ya gerçek köşe yazıları/analiz ekle ya da bölümü kaldır.
- **P1 – İstatistikler:** "150.000+ aylık erişim, 45.000+ abone" gibi rakamlar sabit yazılmış. Gerçek değilse Almanya'da yanıltıcı reklam (UWG § 5) riski taşır; gerçekse kaynağını göster ya da otomatik güncelle.
- **P1 – Boş bölümler:** Anket ("aktif anket yok"), iş ilanları ve sohbet boş göründüğünde sayfayı "terk edilmiş" gösteriyor. Boşken gizle.

### Yapı ve akış
- **P1 – Çok uzun sayfa:** 11 bölüm, masaüstünde ~10.000 px, mobilde ~13.700 px. Önerilen sıra:
  1. Hero (görselli) · 2. Son Haberler · 3. Sabah/Akşam bülteni (Instagram story'lerinin web hali) · 4. Video/Röportaj · 5. Rehber (bürokrasi, ev, iş) · 6. Etkinlikler · 7. Bülten aboneliği · Footer.
  Anket, sohbet, iş ilanları ayrı sayfalara/sekmelere taşınabilir.
- **P1 – Hero amacı belirsiz:** "Keşfet / İzle" yerine net bir eylem: **"Bugünün bülteni"** (haberlere) + **"Instagram'da takip et"**.
- **P2 – Görünmeyen içerik:** Bölümler kaydırılana kadar `opacity:0` (reveal animasyonu). JS yavaşsa veya ekran görüntüsü/önizleme araçlarında sayfa boş görünüyor. Animasyonu yalnızca `prefers-reduced-motion` kapalıyken ve içerik önceden görünür kalacak şekilde uygula.

### Tasarım
- **P1 – Hero boş:** Koyu kart, görsel yok; marka hissi zayıf. Aşağıdaki Flow görseliyle tam ekran Berlin sahnesi önerilir.
- **P2 – Tipografi:** Playfair (serif) + Inter + farklı ağırlıklar karışık. Story'lerde kullanılan dil (Archivo kondanse başlık + Inter) siteye taşınırsa Instagram ile site aynı marka gibi görünür.
- **P2 – Dil seçici:** TR/DE/EN için üç büyük hap buton menüyü kalabalıklaştırıyor; tek bir açılır seçici yeterli.
- **P2 – Mobil:** Sohbet robotu butonu "İzle" ve alt menünün üzerine biniyor.

### Teknik
- **P1 – Firestore hatası:** Konsolda `failed-precondition` (eksik bileşik indeks). Hangi sorgu olduğu Firebase konsolundaki hata linkinden görülür; `firestore.indexes.json`'a eklenmeli.
- **P2 – Lint:** 27 uyarı (hata yok).

## Hero görseli – Google Flow prompt'ları

Masaüstü için **16:9 (min. 2560×1440)**, mobil için **9:16 (min. 1080×1920)** üret.
Metin ortada duracağı için merkez sakin, kenarlar zengin olsun.

```
Berlin skyline at blue hour seen from across the Spree, Fernsehturm and Oberbaum bridge silhouettes, city lights just switched on, calm dark water in the foreground, cinematic wide shot, 35mm anamorphic, deep blacks with warm red and orange accents, quiet empty center for headline text, no text, no logos, no faces, photorealistic, editorial
```
```
Kottbusser Tor at dusk from a low angle under the elevated U-Bahn viaduct, warm shop lights, a U1 train passing as a light streak, wet asphalt reflections, cinematic, deep shadows, red and orange highlights, space in the center for text, no readable signs, no faces
```
```
Aerial view over Berlin rooftops at sunrise, Altbau courtyards, Fernsehturm on the horizon in soft haze, warm orange light, dark foreground, cinematic drone shot, calm center, no text, no logos
```

Sitenin vurgu rengi kırmızı–turuncu (`#E50914 → #FF8C00`); prompt'lardaki "red and orange accents" bu yüzden.
Görsel hazır olunca `src/assets/hero/hero-desktop.webp` ve `hero-mobile.webp` olarak ekle (WebP, ≤ 300 KB);
hero arka planına bağlarım.
