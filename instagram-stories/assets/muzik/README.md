# Story müziği

Buraya konan ses dosyası, planlı story'lerin arka plan müziği olur. Her slayt
kısa bir sesli videoya çevrilir (kapak 5 sn, haber 7 sn); müzik slayttan
slayta kesintisiz devam eder.

- Şu an: `marka.mp3` ("Good Morning, World", ~2:20) — marka müziği, iki bültende de kullanılır
- `anlatim.mp3` ("Newsletter Groove", Suno, ~2:54): sesli bültenin (60 saniyede gündem) altında çalar, ses konuşurken kısılır
- İsteğe bağlı `sabah.mp3` / `aksam.mp3` eklenirse o bülten için öncelik onlarda olur
- Desteklenen: mp3, m4a, aac, wav, ogg, flac — uzun parçalarda her story farklı bir bölümden devam eder
- Klasörde ses dosyası yoksa story'ler eskisi gibi sessiz resim olarak yayınlanır.

Yalnızca kullanım hakkına sahip olduğunuz müziği koyun (ör. Suno Pro/Premier
aboneliğiyle üretilen parçalar). Ayar: `src/config.ts` → `music`.
