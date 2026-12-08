# Bülten sponsorları

`sponsorlar.json` dosyasındaki bir kayıt, tarih aralığı boyunca bültenin sonuna
tek bir reklam karesi ekler ("ANZEIGE · REKLAM" etiketli, haber karelerinden ayrı
tasarımda). O gün için kayıt yoksa bülten eskisi gibi çıkar.

| Alan | Açıklama |
|---|---|
| `marka` | Karede görünen ad (en fazla 40 karakter) |
| `mesaj` | Kısa mesaj (en fazla 140 karakter) |
| `logo` | Bu klasördeki logo dosyasının adı (.svg, .png, .jpg, .webp) |
| `adres` | İsteğe bağlı; web adresi ya da @hesap, yalnızca yazı olarak görünür |
| `isimGoster` | İsteğe bağlı; logo marka adını zaten içeriyorsa `false` (varsayılan `true`) |
| `baslangic`, `bitis` | YYYY-MM-DD, iki gün de dahil |
| `bulten` | `sabah`, `aksam` ya da `ikisi` (varsayılan) |
| `dil` | `tr` (varsayılan) ya da `de`: karedeki sabit yazıların dili (Almancada etiket "ANZEIGE"); `mesaj` da bu dilde yazılır |

- Instagram'ın yayın API'si story'ye tıklanabilir link ekleyemez; link isteyen
  sponsor için story uygulamadan elle atılmalı.
- Aynı bültene çakışan iki kayıt ya da logosu eksik bir kayıt kullanılmaz; sorun
  Telegram önizlemesinde ve `npm run check` çıktısında görünür.
- Kendi işletmelerimizin reklamı da aynı etiketle yayınlanır. Medya kitinde ve
  markalara yazışmalarda yalnızca gerçekten ücret ödeyen müşteriler referans
  gösterilir.
