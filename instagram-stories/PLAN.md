# Berlin Konuşuyor – Story Yayın Planı

## Günlük akış

| Saat (Berlin) | Adım |
| --- | --- |
| **07:10** | Sabah: haberler taranır → Claude 5 haber seçer, Türkçe yazar → görseller üretilir → Telegram önizleme |
| 07:10–08:00 | Kontrol: `/iptal` · `/cikar 2` · `/devam` |
| **08:00** | Sabah bülteni yayında (kapak + 5 story) |
| **18:10** | Akşam: aynı akış, sabah bülteniyle tekrar etmeyen haberler |
| 18:10–19:00 | Kontrol penceresi |
| **19:00** | Akşam bülteni yayında |

Neden bu saatler: 08:00 işe/okula giderken (U-Bahn), 19:00 iş dönüşü ve akşam
yemeği öncesi – Instagram story erişiminin en yüksek olduğu iki pencere.
Saatler `src/config.ts → SLOTS` içinde; değişirse `.github/workflows/stories-*.yml` cron'ları da kaydır.

## Bülten yapısı (6 kare)

1. **Kapak** – "SABAH GÜNDEMİ." / "AKŞAM ÖZETİ.", tarih, 5 başlıklık içindekiler
2. **En önemli haber** – çoğunlukla ALMANYA (siyaset/bürokrasi)
3. **BERLİN** – şehir siyaseti, Senato, ulaşım, Bürgeramt/LEA
4. **DİASPORA** – Türkiye–Almanya, vatandaşlık, konsolosluk, ayrımcılık davaları
5. **DÜNYA** – AB, savaş/diplomasi, Almanya'yı etkileyen gelişmeler
6. **Serbest** – günün önem sırasına göre

Sıra kesin değil; editör (Claude) önem sırasına göre dizer, dağılım kuralı sistem promptunda.

## Kategori ve renk sistemi

| Kategori | Yazı rengi | Kapsam |
| --- | --- | --- |
| BERLİN | Osmanlı kırmızısı `#D7262E` | Berlin + Brandenburg |
| ALMANYA | Beyaz `#F5F3EE` | Federal siyaset, yasalar, bürokrasi |
| DİASPORA | Çini turkuazı `#00A19B` | Türk toplumu, Türkiye–Almanya |
| DÜNYA | Beyaz | Uluslararası |

## Tasarım dili

- **Sade ve editoryal:** siyah zemin, kalın kondanse başlık (Archivo 800),
  bol boşluk, karede tek vurgu rengi. Süs yok.
- **Görsel üstte, metin altta:** üst yarıda Berlin caddesi, alt yarı koyu ve sakin;
  başlık, özet ve kaynak orada nefes alır.
- **Sabah görselleri:** gün ışığında Berlin caddeleri · **Akşam görselleri:** gece/mavi saat.
  Google Flow ile önceden üretilir (60 hazır prompt: `assets/FLOW_PROMPTS.md`).
  Klasör boşsa slayt tamamen tipografik çıkar.
- **Türk imzası ölçülü:** logo yanında küçük Selçuklu yıldızı, çini turkuazı
  ve Osmanlı kırmızısı yalnızca vurgu çizgisinde ve kategori adında.
- Metin her zaman y=230–1620 arasında (Instagram arayüzünün altında kalmaz).

## Haber kaynakları

tagesschau (iç, dış, ekonomi) · rbb24 · Berlin.de basın bültenleri ·
Deutschlandfunk · DW Türkçe · BBC Türkçe · BBC News.
Kaynak listesi: `src/config.ts → feeds`. Her story'de kaynak yazılır.

## Haftalık rutin (insan)

- **Her bülten:** Telegram önizlemesine 1 dakika göz at (AB Yapay Zekâ Yasası md. 50 için insan kontrolü budur).
- **Haftada bir:** Instagram Insights → hangi kategori daha çok "ileri" tıklaması alıyor?
- **Ayda bir:** Flow kütüphanesine 5–10 yeni cadde görseli ekle (mevsime uygun).

## Meta / Instagram bağlantısı

Erişim token'ı sohbete veya koda **yazılmaz**. README → *Kurulum → 1. Instagram ve Meta*
adımlarıyla bir sistem kullanıcısı token'ı üret ve GitHub Secrets'a
`IG_ACCESS_TOKEN` olarak ekle; sonra *Actions → Stories: connection check*
çalıştır, `IG_USER_ID`'yi oradan al.
