# Animasyonlu story'lerin yeni görünümü (kısa tasarım)

## Amaç
Animasyonlu story'ler (Öğle arası Berlin, Amt Rehberi) fotoğraflı haber story'lerinden ayrı, küçük yazılı bir krem "dergi" dilindeydi.
Yeni görünüm: üstte fotoğraf, altta OLED siyah, beyaz kalın Inter. İlk saniyede okunur, telefonda büyük yazı, tek marka hissi.
İleride üst yarıya 3D konuşan sunucu yerleşebilmeli (fotoğraf alanı = sunucu alanı).

## Hedefler / hedef dışı
- Hedef: Öğle arası, Amt Rehberi'nin üç sahnesi ve sesli bültenin geçişleri aynı dilde.
- Hedef dışı: hava ve etkinlik story'leri (bunlar animasyonlu değil, tek kare JPEG); fotoğraflı haber karelerinin kendisi; ses/müzik.
- Anti-hedef: ilk karede boş ekran veya okunmayan yazı; Instagram'ın üst 250 px / alt 340 px alanına yazı; BERLİN KONUŞUYOR altında çizgi.

## Yaklaşımlar (kullanıcı A'yı seçti)
- **A: yumuşak geçiş, Inter** ✔ – fotoğraf aşağıda siyaha erir, içerik sırayla gelir (her birinin kendi fotoğrafı), altta ilerleme çubukları. En büyük yazı, fotoğraflı story'lerle aynı aile.
- B: keskin kesim + Fraunces serif – daha dergi, fotoğraflı story'lerden uzak.
- C: tek fotoğraf + tüm notlar liste – hepsi ilk saniyede okunur ama yazı küçük.

## Tasarım
**Motor (`motion.ts`)**: siyah zemin, Inter; yeni ortak parçalar:
- `data-w="t0,t1"`: pencere – t0'da yükselip netleşerek gelir (t0 ≤ 0 ise ilk karede tam görünür), t1'de yukarı kayıp söner.
- `data-ph="t0,t1"`: fotoğraf – yumuşak çapraz geçiş + yavaş yaklaşma (%7).
- `data-bar="t0,t1"`: ilerleme çubuğu dolar.
- Ortak HTML yardımcıları: üst fotoğraf + siyaha eriyen gradyan, üst bilgi satırı (seri adı · saat | BERLİN KONUŞUYOR, y≈258), ilerleme çubukları (y≈1548).
- Taşma denetimi: aynı `data-group` içindeki kutular (sırayla gelen, üst üste duran notlar) birbirleriyle çakışma sayılmaz; çerçeve dışı yine sayılır. Uzun metinde başlık yazı boyu küçülür.
- Eski krem/Fraunces kuralları ve kullanılmayan hareket türleri kalkar.

**Öğle arası Berlin**: 12 sn, 3 not × 4 sn. Her not: kendi fotoğrafı (havuzdan `pickImages`, son günlerde kullanılanlar hariç), kırmızı büyük harf semt, 96 px Inter 800 beyaz başlık. İlk not ilk karede okunur.

**Amt Rehberi** (aynı dil, fotoğraf `goc-oturum/burgeramt-giris.jpg` gibi Amt fotoğrafı; rehber JSON'una isteğe bağlı `foto` alanı):
- Kapak (8 sn): "Anmeldung / nasıl yapılır?" büyük beyaz, giriş cümlesi, "Kaydet, lazım olacak". Emoji kalkar.
- Adımlar: her adım ~3 sn sırayla, "Adım 1 / 4" kırmızı etiket, büyük başlık, açıklama; adım sayısı kadar ilerleme çubuğu; kaynak satırı.
- Hatırlatma (10 sn): "Unutma" etiketi, başlık + kırmızı vurgu, ipucu, "Gelecek hafta: …" kutusu.

**Sesli bülten (`narration.ts`)**: geçişler tek tip yumuşak çapraz geçiş (smoothleft kayması kalkar), yavaş yaklaşma kalır.

## Builder'a kalanlar
Kesin piksel değerleri, gradyan yüksekliği, uzun metin için boyut basamakları, test ayrıntıları.
