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
| `kampanya` | İsteğe bağlı; karede büyük bir teklif kartı: `vurgu` (zorunlu, en fazla 12 karakter, örn. `"5,90 €"` ya da `"%10"`), `ust` (kartın üstündeki kısa satır, örn. `"TÜRKİYE"`), `alt` (altındaki kısa satır), `kod` (indirim kodu, 3–20 büyük harf/rakam/tire), `renk` (kart rengi, `#RRGGBB`; yoksa bültenin vurgu rengi) |
| `kampanyalar` | İsteğe bağlı; `kampanya` yerine **haftalık dönen** liste. Rezervasyonun 1. haftası (`baslangic`'tan itibaren 7 gün) ilk kampanyayı, 2. haftası ikincisini gösterir; liste bitince başa döner. Her kayıt `kampanya` ile aynı alanları alır, ayrıca o haftaya özel `mesaj` (yoksa genel `mesaj`). Fiyatlar sponsorun sitesindekiyle aynı olmalı. |
| `gorsel`, `yer` | Kampanya alanları, isteğe bağlı. `gorsel`: bu klasördeki 1080×1920 bir fotoğraf (.jpg/.png/.webp); verilirse slayt fotoğraflı karta dönüşür (fotoğraf tam ekran, teklif beyaz kartta). `yer`: fotoğrafın çekildiği yer, fotoğrafın üstünde küçük yazılır (en çok 32 karakter). Dosya yoksa rezervasyon kullanılmaz ve kontrol bunu bildirir. Görseli değiştirmek için aynı adla yeni dosya koymak yeterli. |

- Kampanyadaki fiyat ve indirim gerçek olmalı: sponsorun sitesindeki güncel
  fiyatla aynı ve tarih aralığı boyunca geçerli. `kod` yalnızca sponsorun
  sisteminde gerçekten tanımlıysa yazılır; kodla gelen satışlar karenin
  getirisini ölçmenin en kolay yolu.

- Instagram'ın yayın API'si story'ye tıklanabilir link ekleyemez; link isteyen
  sponsor için story uygulamadan elle atılmalı.
- Aynı bültene çakışan iki kayıt ya da logosu eksik bir kayıt kullanılmaz; sorun
  Telegram önizlemesinde ve `npm run check` çıktısında görünür.
- Kendi işletmelerimizin reklamı da aynı etiketle yayınlanır. Medya kitinde ve
  markalara yazışmalarda yalnızca gerçekten ücret ödeyen müşteriler referans
  gösterilir.
