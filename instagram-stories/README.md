# Berlin Konuşuyor – Günlük Story Bülteni

Günde iki kez – **08:00 sabah** ve **19:00 akşam** – Berlin, Almanya, Türk
diasporası ve dünya gündeminden 5 haber seçer, Türkçe yazar, sade, editoryal
story görselleri (sabah/akşam Berlin caddeleri arka planlı) üretir ve Instagram'da yayınlar. Yayından önce bülten
Telegram'a gelir; istemediğin şeyi tek mesajla durdurursun.
İçerik ve tasarım planı: [PLAN.md](PLAN.md) · Google Flow görsel prompt'ları: [assets/FLOW_PROMPTS.md](assets/FLOW_PROMPTS.md)

```
07:10 / 18:10  Haberler toplanır (tagesschau, rbb24, Berlin.de, DLF, DW Türkçe, BBC Türkçe, BBC)
               → Claude 5 haber seçer ve Türkçe yazar
               → kapak + 5 story görseli (1080×1920), varsa Google Flow arka planlarıyla
               → Telegram'a önizleme gelir
  … –08:00 / –19:00  Kontrol penceresi: /iptal · /cikar 2 · /devam
08:00 / 19:00  Story'ler sırayla yayınlanır → Telegram'a "✅ Yayında" mesajı
```

## Telegram komutları

| Komut | Etkisi |
| --- | --- |
| `/iptal` | Bugün hiçbir şey yayınlanmaz. |
| `/cikar 2` | 2 numaralı haber çıkarılır. Kapak ve numaralar yeniden üretilir. Birden fazlası için: `/cikar 2 4` |
| `/devam` | O güne kadar verilen bütün komutları geri alır. |

Komutlar o bültenin yayın saatine kadar okunur ve yalnızca o bülteni etkiler. Bir şey ters giderse (kaynak okunamadı, token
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
1. *Actions → Stories: prepare → Run workflow* (bülten: sabah/akşam seç) → Telegram'a önizleme gelmeli.
2. Görseller iyi görünüyorsa: *Actions → Stories: publish → Run workflow*,
   „Publish immediately" işaretli → story'ler yayınlanır.
3. Ertesi gün itibarıyla akış kendiliğinden çalışır.

## Yerelde çalıştırma

```bash
cd instagram-stories
npm ci
npm run preview -- --sample                # örnek verilerle tasarım → out/*.jpg
npm run preview -- --sample --slot aksam   # akşam kapağı
npm run preview                # gerçek haberler + Claude (ANTHROPIC_API_KEY gerekli)
npm run typecheck && npm test
```

Google Chrome kurulu değilse: `CHROME_PATH=/path/to/chrome npm run preview -- --sample`

## Ayarlar

Hepsi `src/config.ts` içinde: bültenler ve saatleri (`SLOTS`), haber sayısı, haber kaynakları, model.
Görsel tasarım `src/render/templates.ts`, arka plan seçimi `src/render/backgrounds.ts` içinde. Editoryal kurallar (seçim,
doğruluk, dil) `src/editor.ts` içindeki sistem promptunda.

Yayın saatini değiştirirsen kök dizindeki `.github/workflows/stories-*.yml` cron saatlerini de
kaydır: hazırlık yayından ~50 dakika önce, publish ~25 dakika önce başlamalı. Her bülten için iki cron satırı var (yaz/kış saati).

## Maliyet

| Kalem | Tahmini |
| --- | --- |
| Claude API (günde 2 çağrı) | ~0,10–0,30 $/gün |
| GitHub Actions | public repoda ücretsiz |
| Firebase Storage | ücretsiz kota içinde (günde ~3–10 MB) |

## Hukuki notlar

- **Görseller:** Haber ajanslarının ve yayın kuruluşlarının fotoğrafları
  kullanılmaz. Arka planlar yalnızca Google Flow ile üretilmiş, gerçek kişi ve
  olay göstermeyen atmosfer görselleridir (kurallar: `assets/FLOW_PROMPTS.md`).
  Instagram'da "Yapay zekâ ile oluşturuldu" etiketini kullan.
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
| Önizleme yayından 30 dk'dan az önce geliyor | GitHub zamanlanmış görevleri bazen 10–20 dakika geç başlatıyor. Yayın yine zamanında çıkar; önizleme geç gelirse kontrol penceresi en az 10 dakika olur. |
| Hiç önizleme gelmedi | *Actions* sekmesinde „Stories: prepare" çalıştı mı? Publish adımı hazır bülten bulamazsa onu kendisi hazırlar ve 10 dakika bekler. |
