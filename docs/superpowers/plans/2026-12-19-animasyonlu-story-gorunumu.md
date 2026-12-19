# Animasyonlu story görünümü – uygulama planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Öğle arası Berlin ve Amt Rehberi'ni "üstte fotoğraf, altta OLED siyah, beyaz Inter" diline geçirmek; sesli bülten geçişlerini tek tip yumuşak yapmak.

**Architecture:** `motion.ts` ortak parçaları (pencere/fotoğraf/çubuk hareketleri + HTML yardımcıları) sağlar; şablonlar yalnız içerik dizer. Fotoğraflar havuzdan (`assets/arkaplan/`) data URI olarak gömülür.

**Tech Stack:** TypeScript, tsx, vitest, Playwright (Chrome), ffmpeg.

**Spec:** `docs/superpowers/specs/2026-12-19-animasyonlu-story-gorunumu-design.md`

## Global Constraints
- 1080×1920; yazı y 250–1580 arasında (Instagram üst 250 px, alt 340 px).
- İlk karede ilk içerik tam görünür (t0 ≤ 0 olan pencere giriş animasyonu oynatmaz).
- Zemin `#000`, yazı beyaz Inter; vurgu `#FF5A3C`. BERLİN KONUŞUYOR altında çizgi yok.

## Review Focus
- 60 karakterlik not / 24+90 karakterlik adım → yazı küçülür, çubuklara (y 1548) taşmaz.
- Fotoğraf bulunamayan not → varsayılan Berlin fotoğrafı, boş kare yok.
- Sırayla gelen kutular taşma uyarısı üretmez (aynı `data-group`), çerçeve dışına çıkan yine üretir.
- 2 adımlı ve 4 adımlı rehber; `foto` alanı olmayan eski rehber JSON'u.
- Gelecek hafta rehberi yoksa teaser kutusu yok.

---

### Task 1: Motor (`src/render/motion.ts`)
**Interfaces – Produces:**
- `MOTION_CSS` siyah/Inter; `motionPage(body, css)` aynı imza.
- Hareketler: `data-w="t0,t1"` (giriş 0.7 s expo yükselme+netleşme, çıkış 0.35 s; t1 ≥ D ise çıkmaz), `data-ph="t0,t1"` (0.5 s çapraz geçiş, %7 yaklaşma), `data-bar="t0,t1"` (ilk çocuğun genişliği dolar). Eski `data-in` türleri (`fade`, `clip`, `line`) ve `data-m` `focus`/`float` kalır sadece kullanılanlar; `train`, `bubble`, `dot`, `pulse` kalkar.
- `__overflow`: aynı `data-group` değerli kutular arası çakışma sayılmaz.
- `windows(n: number, start: number, step: number): [number, number][]`
- `photoLayer(photos: { src: string; w: [number, number] }[], height = 1180): string` (gradyanlar dahil)
- `storyHeader(left: string): string` (sol seri · saat, sağ "Berlin Konuşuyor")
- `progressBars(ws: [number, number][]): string`
- `fitSize(text: string, steps: [maxLen: number, px: number][], min: number): number`
- [ ] Test: `windows(3,0,4)` → `[[0,4],[4,8],[8,12]]`; `fitSize` basamakları; `progressBars` n adet `data-bar`; `motionPage` çıktısında `#000` ve `data-w` işleyicisi.
- [ ] Uygula, `npm test` geçer, commit.

### Task 2: Öğle arası (`src/render/ogle-arasi.ts`, `src/ogle.ts`, `src/edition.ts`)
- `Bubble` += `photo?: string` (havuza göre yol); `toBubbles` `s.image`'ı taşır. `edition.ts` `produceAnimated`/`previewAnimated` notlara `pickImages` ile fotoğraf atar (son kullanılanlar hariç) ve `recentImages`'ı günceller.
- Sahne: 12 s, 3 × 4 s; not başına `data-box`, `data-group="not"`, `data-w`; semt 36 px büyük harf kırmızı, başlık `fitSize(text, [[34,96],[48,84]], 74)` px Inter 800; foto yoksa `berlin-genel/karl-marx-allee-sabah.jpg`.
- [ ] Test güncelle: kutu sayısı, ilk `data-w` "0.00,", kaçış, `data-ph` sayısı = not sayısı, 60 karakterde 74 px.
- [ ] Uygula, test, commit.

### Task 3: Amt Rehberi (`src/render/amt-rehberi.ts`, `src/amt.ts`)
- `GuideSchema` += `foto: z.string().default('goc-oturum/burgeramt-giris.jpg')`; `emoji` alanı şemada kalır (eski dosyalar), görünümde kullanılmaz.
- Kapak 8 s, adımlar `STEP_START + STEP_GAP*n + 1.5` (1.8 / 3.0 aynı), hatırlatma 10 s; adımlar `data-group="adim"`, adım sayısı kadar çubuk.
- [ ] Test: süre formülü aynı, `<b>14 gün</b>`, teaser yokken "Gelecek hafta" yok, 2 adımda 2 `data-bar`.
- [ ] Uygula, test, commit.

### Task 4: Sesli bülten geçişleri (`src/narration.ts`)
- `TRANSITIONS` → hep `fade`. Test beklentisi `xfade=transition=fade`.
- [ ] Uygula, test, commit.

### Task 5: Örnek videolar ve PR
- [ ] Öğle arası + Amt örnek videoları render, kare şeridi kullanıcıya; onay.
- [ ] `npm run typecheck && npm test`; PR.
