# Story müziği

Buraya konan ses dosyası, planlı story'lerin arka plan müziği olur. Her slayt
kısa bir sesli videoya çevrilir (kapak 5 sn, haber 7 sn); müzik slayttan
slayta kesintisiz devam eder.

- `sabah.mp3` / `aksam.mp3`: her bülten için ayrı parça (isteğe bağlı)
- Tek bir dosya (ör. `imza.mp3`): iki bülten için de kullanılır
- Desteklenen: mp3, m4a, aac, wav, ogg, flac — ideal uzunluk 30–60 sn
- Klasörde ses dosyası yoksa story'ler eskisi gibi sessiz resim olarak yayınlanır.

Yalnızca kullanım hakkına sahip olduğunuz müziği koyun (ör. Suno Pro/Premier
aboneliğiyle üretilen parçalar). Ayar: `src/config.ts` → `music`.
