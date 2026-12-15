# Berlin Konuşuyor – Günlük Story Bülteni

Günde iki kez (sabah ve akşam) Almanya, Berlin ve dünya haberlerinden 5 tanesini
seçer, Türkçe yazar, story görselleri üretir ve Instagram'da onaysız yayınlar.
Öğlen 12:30'da da animasyonlu bir video story yayınlanır (aşağıda).
Yayından önce bülten Telegram'a gelir; istemediğin şeyi tek mesajla durdurursun.

| Bülten | Hafta içi | Hafta sonu |
| --- | --- | --- |
| Sabah („Günün özeti") | 07:30 | 09:30 |
| Öğle arası Berlin (animasyon) | 12:30 | 12:30 |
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

## Öğlen: animasyonlu story

- **Öğle arası Berlin** (her gün 12:30): Claude Berlin haberlerinden 3 kısa not
  seçer, her biri semt adıyla konuşma balonunda belirir; altta TV kulesiyle
  Berlin silueti. 13 saniyelik video, marka müziğiyle.
- **Amt Rehberi**: `assets/amt-rehberi/` içinde o günün tarihli (`"yayin"`)
  bir rehber dosyası varsa öğlen story'si yerine rehber yayınlanır (3 sahne:
  kapak, adımlar, hatırlatma). Rehberler insan tarafından yazılır ve kontrol
  edilir; Claude bunlara dokunmaz. Bir sonraki tarihli rehber, son sahnede
  „Gelecek hafta" olarak duyurulur. Haftada bir (ör. pazartesi) için dosya ekle.
- Animasyon: her öğe kendi zamanlamasını taşır (`data-in`, `data-d`, `data-k`),
  Chrome kareleri çeker, ffmpeg müzikle birleştirir (`src/render/motion.ts`).
  Akıcılık için 60 fps (`config.animation.fps`; 30 render süresini yarıya indirir).
- Telegram önizlemesinde son kareler gelir; /iptal ve /cikar aynı şekilde çalışır.
- Öğlen story'sinde sponsor karesi yoktur.

## Zamanlayıcı

GitHub bu repodaki cron çalıştırmalarını saatlerce geç başlatıyor. Bu yüzden
bültenleri **„Stories: scheduler"** workflow'u başlatır: bir sonraki adıma kadar
bekler, ilgili workflow'u dakikasında GitHub API ile tetikler, 5 saat sonra da
kendi yerine yenisini başlatır. Kişisel token ya da dış servis gerekmez; public
repoda Actions dakikaları ücretsizdir.

| Adım | Ne zaman (yayın saatine göre) | Workflow |
| --- | --- | --- |
| Hazırla + Telegram önizlemesi | 55 dk önce (06:35 / hafta sonu 08:35 / 18:35) | `stories-prepare.yml` |
| Yayınla (yayın saatini kendisi bekler) | 20 dk önce | `stories-publish.yml` |
| Yedek yayın denemesi | 30 dk sonra | `stories-publish.yml` |
| Etkinlik: hazırla / yayınla / yedek | perşembe 17:00 / 19:40 / 20:30, pazartesi 17:30 / 17:40 / 18:30 | `events.yml` |

Çift çalışma zararsız: hazır bülten tekrar hazırlanmaz, yayınlanan story tekrar
yayınlanmaz. Prepare başarısız olursa publish bülteni kendisi hazırlar.

- **Başlatmak (bir kez):** *Actions → Stories: scheduler → Run workflow* (alanı boş bırak).
- **Durdurmak:** *Actions → Stories: scheduler → ⋯ → Disable workflow*.
- Zincir bir sebeple koparsa workflow'daki yedek cron onu yeniden başlatır.
- Prepare/publish dosyalarındaki cron'lar da yedek olarak duruyor; sırası
  olmayan çalıştırma „skipping" deyip biter.

## Telegram komutları

| Komut | Etkisi |
| --- | --- |
| `/iptal` | O bülten yayınlanmaz. |
| `/cikar 2` | 2 numaralı haber çıkarılır. Kapak ve numaralar yeniden üretilir. Birden fazlası için: `/cikar 2 4` |
| `/devam` | O bülten için verilen bütün komutları geri alır. |

Komutlar o bültenin yayın saatine kadar okunur. Bir şey ters giderse (kaynak okunamadı, token
süresi doldu, Instagram hata verdi) Telegram'a ❌ mesajı gelir; GitHub da
başarısız run için e-posta gönderir.

## Haftalık etkinlikler: „Bu hafta Berlin'de"

Her perşembe Berlin'deki Türk topluluğuna ve ailelere uygun 5 etkinlik; pazartesi
de haftanın kalanı tek karede. Kod: `src/events/`, kareler: `src/render/etkinlik.ts`.

| Ne zaman (Berlin) | Ne olur |
| --- | --- |
| Perşembe 17:00 | Kaynaklar toplanır, süzülür; Claude 5 etkinlik seçer; kareler Telegram'a önizleme olarak gelir. |
| Perşembe 20:00 | Kapak + 5 etkinlik + kapanış karesi yayınlanır; sitedeki etkinlik bölümü (Firestore `events`) güncellenir. |
| Pazartesi 17:30 / 18:00 | Perşembe seçkisinden bitmemiş olanlar tek „Bu hafta" karesinde; önizleme, sonra yayın. |

Saatler, adet ve pencere `src/config.ts` → `events` içinde. Zamanlayıcı bu adımları
`events.yml` ile başlatır; elle: *Actions → Stories: events → Run workflow*
(`prepare`, sonra `publish` + `now`).

**Kaynaklar**

- **Açık veri:** daten.berlin.de Noel pazarları ve sokak/halk festivalleri (CC BY; karede „Kaynak: Senatsverwaltung WEB").
  berlin.de zaman zaman bot korumasıyla JSON yerine doğrulama sayfası döndürüyor; o hafta bu kaynak „okunamadı" olarak geçer.
- **Ticketmaster:** Berlin'in müzik ve sahne etkinlikleri, ayrıca `assets/etkinlik/sanatcilar.json`
  listesindeki her sanatçı için ayrı arama. Club/Dance/Electronic hariç. Secret: `TICKETMASTER_API_KEY`
  (developer.ticketmaster.com, ücretsiz). Yoksa seri diğer kaynaklarla çalışır.
- **Elle liste:** `assets/etkinlik/elle.json` (alanlar dosyanın başında anlatılıyor).
- **Claude web taraması:** haftada en fazla 8 arama; Türk konserleri, DİTİB/IGMG cami etkinlikleri,
  Türkçe tiyatro ve film. Her öneri gördüğü bir URL ve sayfadan tarihi içeren bir alıntıyla gelmeli; yoksa atılır.
  Önizlemede 🔎 ile işaretlenir. berlin.de, visitberlin.de ve berlindeyiz.de hiç açılmaz (kullanım şartları).

**Süzgeç:** party, club, rave, techno, afterwork, DJ, disco, bar gibi kelimeler ve
`assets/etkinlik/kara-liste.json` içindeki mekânlar kodla, modelden önce elenir. Geçmiş ya da 10 günden
uzak tarihler, aynı etkinliğin kopyaları ve son 2 haftada paylaşılanlar da çıkar. Claude en fazla 2 konser
seçer; tarih, saat, mekân, fiyat ve link her zaman kaynaktan gelir, model yalnız Türkçe başlık ve tek cümle yazar.

**Link:** Graph API story'ye link sticker ekleyemiyor. Bilet linkleri sitede
(`berlinkonusuyor.com/#etkinlikler`), karelerde kısa adres yazıyor.

**Telegram:** haber bültenleriyle karışmasın diye etkinlik komutlarının başında `etkinlik` var:

| Komut | Etkisi |
| --- | --- |
| `/etkinlik iptal` | O hafta (ya da pazartesi karesi) yayınlanmaz. |
| `/etkinlik cikar 2` | 2 numaralı etkinlik çıkarılır; kapak ve numaralar yeniden üretilir. |
| `/etkinlik devam` | Etkinlik için verilen komutları geri alır. |
| `/ekle <link> [not]` | Bağlantı bir sonraki perşembe seçiminde okunur ve değerlendirilir. |

Telegram her mesajı bir kez verdiği için okunan komutlar Storage'da
(`stories/telegram/commands.json`, 10 gün) tutulur; haber ve etkinlik vetoları oradan okur.

**Yerelde:** `npm run events-preview -- --sample` (örnek kareler, API yok) ya da
`npm run events-preview` (gerçek kaynaklar + Claude; `ANTHROPIC_API_KEY`, isteğe bağlı
`TICKETMASTER_API_KEY`). Çıktı `out/etkinlik-*.jpg`. Maliyet: haftada bir seçim ve en fazla
8 web araması, tahminen hafta başına 0,3–0,6 $.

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
`IG_ACCESS_TOKEN` (`FIREBASE_SERVICE_ACCOUNT` zaten var); etkinlik serisi için
isteğe bağlı `TICKETMASTER_API_KEY`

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
npm run preview -- --sample --edition ogle                     # Öğle arası Berlin → out/*.mp4
npm run preview -- --sample --edition ogle --date 2026-12-14   # o günün Amt Rehberi
npm run preview                # gerçek haberler + Claude (ANTHROPIC_API_KEY gerekli)
npm run typecheck && npm test
```

Google Chrome kurulu değilse: `CHROME_PATH=/path/to/chrome npm run preview -- --sample`

## Ayarlar

Hepsi `src/config.ts` içinde: yayın saati, haber sayısı, haber kaynakları, model.
Görsel tasarım `src/render/templates.ts` içinde. Editoryal kurallar (seçim,
doğruluk, dil) `src/editor.ts` içindeki sistem promptunda.

Yayın saatini değiştirirsen zamanlayıcı yeni saate kendiliğinden uyar. Yedek
olarak kök dizindeki `.github/workflows/stories-prepare.yml` ve
`stories-publish.yml` cron saatlerini de kaydır: hazırlık yayından ~50 dakika
önce, publish ~25 dakika önce.

## Maliyet

| Kalem | Tahmini |
| --- | --- |
| Claude API (günde 3 çağrı) | ~0,10–0,20 $/gün |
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
| Bülten hiç çıkmadı, Actions'ta çalıştırma yok | Zamanlayıcı çalışmıyor. *Actions → Stories: scheduler*: çalışan bir run yoksa *Run workflow* ile yeniden başlat; workflow devre dışıysa etkinleştir. |
| Hiç önizleme gelmedi | *Actions* sekmesinde „Stories: prepare" çalıştı mı? Publish adımı hazır bülten bulamazsa onu kendisi hazırlar ve 10 dakika bekler. |
