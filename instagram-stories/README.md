# Berlin Konuşuyor – Günlük Story Bülteni

Günde iki kez (sabah ve akşam) Almanya, Berlin ve dünya haberlerinden 5 tanesini
seçer, Türkçe yazar, story görselleri üretir ve Instagram'da onaysız yayınlar.
Yayından önce bülten Telegram'a gelir; istemediğin şeyi tek mesajla durdurursun.

| Bülten | Hafta içi | Hafta sonu |
| --- | --- | --- |
| Sabah („Günün özeti") | 07:30 | 09:30 |
| Akşam („Akşam özeti") | 19:30 | 19:30 |

```
Yayından ~50 dk önce  Haberler toplanır (tagesschau, rbb24, DW Türkçe, BBC)
                      → Claude 5 haber seçer, önceki iki bülteni tekrar etmez
                      → kapak + 5 story görseli (1080×1920) üretilir
                      → Telegram'a önizleme gelir
Kontrol penceresi     /iptal · /cikar 2 · /devam
Yayın saati           Story'ler sırayla yayınlanır → Telegram'a "✅ … yayında"
```

Saatler `src/config.ts` → `editions` içinde. Takipçilerin hangi saatlerde
çevrimiçi olduğunu görmek için *Actions* → „Stories: audience report" çalıştır;
saatleri ara ara bu veriye göre güncelle.

## Zamanlayıcı (cron-job.org)

GitHub'ın kendi zamanlayıcısı (cron) yoğunlukta çalıştırmaları atlıyor, bazı
günler hiç başlatmıyor. Bu yüzden iş akışlarını ücretsiz
[cron-job.org](https://cron-job.org) GitHub API üzerinden tam saatinde başlatıyor.
Workflow dosyalarındaki cron'lar yedek olarak duruyor. Çift çalışma zararsız:
hazır bülten tekrar hazırlanmaz, yayınlanan story tekrar yayınlanmaz.

| İş | Saat (Europe/Berlin, her gün) | Workflow | Gövde |
| --- | --- | --- | --- |
| Stories prepare | 06:40, 08:40, 18:40 | `stories-prepare.yml` | `{"ref":"main","inputs":{"scheduled":"true"}}` |
| Stories publish | 07:05, 09:05, 19:05 | `stories-publish.yml` | `{"ref":"main"}` |

Her saatte kod, Berlin saatine bakıp o an hangi bültenin sırası olduğuna karar
verir; sırası olmayan çalıştırma hemen „skipping" deyip biter. Hafta içi
09:05'teki publish, sabah bülteni bir sebeple çıkmadıysa ikinci denemedir.

İstek ayarları (iki iş için aynı, yalnız URL'deki dosya adı ve gövde değişir):

- URL: `https://api.github.com/repos/impulseprod1-glitch/berlin-konusuyor/actions/workflows/<dosya>/dispatches`
- Yöntem: `POST`
- Başlıklar: `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`,
  `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`
- Başarılı yanıt: `204 No Content`

Token: repo sahibinin hesabında *Settings → Developer settings → Fine-grained
tokens*; yalnız bu repo, izin *Actions: Read and write*. Süresi dolunca yenisini
oluşturup iki işteki `Authorization` başlığını güncelle.

## Telegram komutları

| Komut | Etkisi |
| --- | --- |
| `/iptal` | O bülten yayınlanmaz. |
| `/cikar 2` | 2 numaralı haber çıkarılır. Kapak ve numaralar yeniden üretilir. Birden fazlası için: `/cikar 2 4` |
| `/devam` | O bülten için verilen bütün komutları geri alır. |

Komutlar o bültenin yayın saatine kadar okunur. Bir şey ters giderse (kaynak okunamadı, token
süresi doldu, Instagram hata verdi) Telegram'a ❌ mesajı gelir; GitHub da
başarısız run için e-posta gönderir.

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
`IG_ACCESS_TOKEN` (`FIREBASE_SERVICE_ACCOUNT` zaten var)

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
npm run preview                # gerçek haberler + Claude (ANTHROPIC_API_KEY gerekli)
npm run typecheck && npm test
```

Google Chrome kurulu değilse: `CHROME_PATH=/path/to/chrome npm run preview -- --sample`

## Ayarlar

Hepsi `src/config.ts` içinde: yayın saati, haber sayısı, haber kaynakları, model.
Görsel tasarım `src/render/templates.ts` içinde. Editoryal kurallar (seçim,
doğruluk, dil) `src/editor.ts` içindeki sistem promptunda.

Yayın saatini değiştirirsen cron-job.org'daki saatleri ve yedek olarak kök
dizindeki `.github/workflows/stories-*.yml` cron saatlerini de kaydır: hazırlık
yayından ~50 dakika önce, publish ~25 dakika önce başlamalı.

## Maliyet

| Kalem | Tahmini |
| --- | --- |
| Claude API (günde 1 çağrı) | ~0,05–0,15 $/gün |
| GitHub Actions | public repoda ücretsiz |
| Firebase Storage | ücretsiz kota içinde (günde ~1,5 MB) |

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
| Bülten hiç çıkmadı, Actions'ta çalıştırma yok | Zamanlayıcı tetiklemedi. cron-job.org'da işin geçmişine bak; `401` token'ın süresi dolmuş demektir. |
| Hiç önizleme gelmedi | *Actions* sekmesinde „Stories: prepare" çalıştı mı? Publish adımı hazır bülten bulamazsa onu kendisi hazırlar ve 10 dakika bekler. |
