# Sesli bülten ElevenLabs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "60 saniyede gündem" bültenini ElevenLabs `eleven_v4` ve Ömer'in hızlı klonuyla, gerçekçi eslerle ve klip başına zamanlama verisiyle okumak.

**Architecture:** `tts.ts` sağlayıcıya göre Gemini ya da ElevenLabs'i çağırır ve `Speech { wav, alignment? }` döner. `narration.ts` komşu klip metinlerini sağlayıcıya geçirir, esleri ayardan alır, sonuca `timeline` ekler. Bülten seçili sağlayıcının anahtarı varsa açılır.

**Tech Stack:** TypeScript, tsx, vitest, ffmpeg, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-elevenlabs-bulten-design.md`

## Global Constraints

- ElevenLabs uç noktası: `POST https://api.elevenlabs.io/v1/text-to-speech/{voice}/with-timestamps?output_format=pcm_24000`, başlık `xi-api-key`, gövde `{ text, model_id, language_code: 'tr', previous_text?, next_text? }`. Yanıt `{ audio_base64, alignment: { characters, character_start_times_seconds, character_end_times_seconds } }`.
- Ses `unzv5KzHIscG8H1XEqfm` (etiket "Ömer"), model `eleven_v4`, sağlayıcı varsayılanı `'elevenlabs'`.
- Anahtar adı `ELEVENLABS_API_KEY`; hiçbir yerde yazdırılmaz.
- Esler: `tailSeconds: 0.9`, `clipGapSeconds: 0.4`.
- Testler canlı API'ye gitmez (fetch mock).

## Review Focus

1. 200 dönen ama `audio_base64` olmayan yanıt: anlaşılır hata ("ElevenLabs TTS: no audio in response"), çökme yok.
2. 401 (geçersiz anahtar ya da `quota_exceeded`): tekrar denenmez, hata mesajı ElevenLabs'in `detail.message`'ını taşır (Telegram'daki "neden" satırına gider).
3. Türkçe karakterli ve kesme işaretli metin (`Konuşuyor'da`): gövdede bozulmadan gider.
4. Kredi azaldığında bağlantı kontrolü uyarır; anahtar yoksa bülten kapalıdır ama kontrol "fail" vermez (kartlar yine gider).
5. Süre sınırı için düşen haberler `timeline`'da yer almaz; `timeline` girdileri ile videodaki klip başlangıçları aynıdır.

---

### Task 1: Sağlayıcı bağımsız `speak` ve ElevenLabs

**Files:**
- Modify: `instagram-stories/src/tts.ts`, `instagram-stories/src/config.ts`
- Test: `instagram-stories/test/tts.test.ts`

**Interfaces:**
- Produces (tts.ts):
  - `type Provider = 'elevenlabs' | 'gemini'`
  - `interface Alignment { characters: string[]; starts: number[]; ends: number[] }`
  - `interface Speech { wav: Buffer; alignment?: Alignment }`
  - `interface SpeakOptions { provider?: Provider; voice?: string; model?: string; style?: string; previousText?: string; nextText?: string; fetchImpl?: typeof fetch }`
  - `speak(text: string, opts?: SpeakOptions): Promise<Speech>` (sağlayıcı: `opts.provider ?? config.narration.provider`)
  - `providerKey(p: Provider): 'ELEVENLABS_API_KEY' | 'GEMINI_API_KEY'`
  - `voiceLabel(p?: Provider): string` → `'Ömer · eleven_v4'` / `'Charon · gemini-3.8-flash-tts'`
- Produces (config.narration): `provider: 'elevenlabs' as Provider`, `elevenlabs: { voice: 'unzv5KzHIscG8H1XEqfm', label: 'Ömer', model: 'eleven_v4' }`, `gemini: { model, voice: 'Charon', style }` (mevcut değerler taşınır), `tailSeconds: 0.9`, `clipGapSeconds: 0.4`. Düz `model/voice/style` alanları kalkar.

- [ ] **Step 1: Failing tests** (`describe('speak · elevenlabs')`):
  - `sends text, voice, model and neighbours, returns WAV and alignment`: mock 200 `{ audio_base64: pcm(0.5) base64, alignment: { characters: ['a'], character_start_times_seconds: [0], character_end_times_seconds: [0.1] } }`; `speak("Konuşuyor'da", { provider: 'elevenlabs', previousText: 'önce', nextText: 'sonra', fetchImpl })` → `wavSeconds(wav)≈0.5`, `alignment` `{ characters: ['a'], starts: [0], ends: [0.1] }`; URL `/v1/text-to-speech/unzv5KzHIscG8H1XEqfm/with-timestamps?output_format=pcm_24000`; gövde `model_id: 'eleven_v4'`, `language_code: 'tr'`, `text: "Konuşuyor'da"`, `previous_text: 'önce'`, `next_text: 'sonra'`; başlık `xi-api-key` = stub.
  - `retries 429/5xx, not 401, and says why`: 503 sonra 200 → 2 çağrı; 401 `{ detail: { message: 'quota_exceeded' } }` → `rejects.toThrow('quota_exceeded')`, 1 çağrı.
  - `fails clearly when the reply has no audio`: 200 `{}` → `rejects.toThrow('no audio in response')`.
  - Mevcut Gemini testleri `provider: 'gemini'` ve `(await speak(...)).wav` ile güncellenir.
  - `providerKey`/`voiceLabel` için tek satırlık beklentiler.
- [ ] **Step 2:** `npx vitest run test/tts.test.ts` → FAIL.
- [ ] **Step 3:** Uygula. Gemini gövdesi `speakGemini`'ye taşınır (davranış aynı, `{ wav }` döner). `speakElevenLabs`: `toWav(pcm, 'audio/L16;rate=24000')`; retry kuralı Gemini'yle aynı (429 ve ≥500, `attempt*2000` ms). `previous_text`/`next_text` yalnız doluysa gövdeye girer.
- [ ] **Step 4:** `npx vitest run test/tts.test.ts` → PASS.
- [ ] **Step 5:** Commit `tts: ElevenLabs provider with timestamps`.

### Task 2: Bülten: komşu metin, esler, timeline, giriş/kapanış

**Files:**
- Modify: `instagram-stories/src/narration.ts`, `instagram-stories/src/edition.ts`, `instagram-stories/src/cli.ts`
- Test: `instagram-stories/test/narration.test.ts`

**Interfaces:**
- Consumes: Task 1 `speak`, `Speech`, `Alignment`, `providerKey`, `voiceLabel`.
- Produces:
  - `Clip { text; wav; seconds; alignment?: Alignment }`
  - `interface TimelineEntry { text: string; start: number; seconds: number; alignment?: Alignment }`
  - `Narrated.timeline: TimelineEntry[]`; `Narrated.voice = voiceLabel()`
  - `narrate({ ..., speakImpl?: (text: string, ctx: { previousText?: string; nextText?: string }) => Promise<Speech> })`
  - `outroText(look: Look, sponsor?: Sponsor): string`
  - `wantsNarration(edition, env)`: `env[providerKey(config.narration.provider)]` varsa.

- [ ] **Step 1: Failing tests:**
  - `timing`/`clipStarts`: aynı slayttaki klipler arası `clipGapSeconds` (0.4) kullanılır (mevcut testlerdeki 0.25 beklentileri 0.4'e).
  - `script`: `introText('sabah','2026-12-15')` = `'Günaydın Berlin. 15 Aralık Salı, bir dakikada gündem.'`; `introText('aksam','2026-12-15')` = `'İyi akşamlar Berlin. 15 Aralık Salı, günün özeti bir dakikada.'`; hafta değişmez. `outroText('sabah')` = `"Ayrıntılar Berlin Konuşuyor'da. İyi günler."`, `outroText('aksam')` sonu `'İyi akşamlar.'`, `outroText('hafta')` sonu `'Sağlıcakla kalın.'`; sponsorlu sürüm `/^Bu bülten eSIMurg katkılarıyla hazırlandı\. Ayrıntılar/`.
  - `neighbours`: export edilen `neighbours(texts: string[], i: number): { previousText?: string; nextText?: string }` ilk öğede yalnız `nextText`, sonda yalnız `previousText` verir.
  - `timelineOf(slides, starts): TimelineEntry[]` (export) fitted klip sırasını ve `clipStarts` değerlerini aynen taşır; düşen haber yer almaz (2 haberli `fit` sonucu ile).
  - `wantsNarration`: `{ ELEVENLABS_API_KEY: 'k' }` → true; yalnız `{ GEMINI_API_KEY: 'k' }` → false (sağlayıcı elevenlabs).
- [ ] **Step 2:** `npx vitest run test/narration.test.ts` → FAIL.
- [ ] **Step 3:** Uygula. `narrate` önce okunacak metin listesini kurar (sıra: giriş, hava, haberler, kapanış), her klibi `neighbours` ile çağırır; varsayılan `speakImpl` = `(t, ctx) => speak(t, ctx)`. `gap` sabiti yerine `o.clipGapSeconds`. edition.ts'te `outroText` çağrısı yok (narrate içinde), `wantsNarration` güncellenir ve yorumu "seçili sağlayıcının anahtarı". cli.ts `voices`: `requireEnv(providerKey(config.narration.provider), ...)`, varsayılan `--voices` = seçili sağlayıcının sesi, `(await speak(line, { voice })).wav`, `speakImpl: (t, ctx) => speak(t, { ...ctx, voice })`, son mesajda `voiceLabel()`.
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5:** Commit `narration: neighbours, timing data and anchor pauses`.

### Task 3: Spiker dili

**Files:**
- Modify: `instagram-stories/src/editor.ts` (istemdeki `narration:` maddesi)

- [ ] **Step 1:** `narration` maddesini şu kurallarla yeniden yaz (mevcut kısaltma/sembol/rakam/göreli zaman kuralları kalır): spiker gibi; ilk cümle haberin özünü verir (kim, ne); ikinci cümle dinleyiciyi neden ilgilendirdiğini söyler; cümle başına en fazla 16 kelime; parantez, eğik çizgi, tırnak ve iki nokta yok, Almanca terim gerekiyorsa "yani" ile açıklanır; nefes yerlerinde virgül; "habere göre", "bildirildi ki" gibi dolgu yok; en fazla 32 kelime.
- [ ] **Step 2:** `npx vitest run test/editor.test.ts && npx tsc --noEmit` → PASS.
- [ ] **Step 3:** Commit `editor: anchor-style narration rules`.

### Task 4: Bağlantı kontrolü, workflow'lar, README

**Files:**
- Modify: `instagram-stories/src/check.ts`, `.github/workflows/stories-{prepare,publish,voices,check}.yml`, `instagram-stories/README.md`
- Test: `instagram-stories/test/check.test.ts`

**Interfaces:**
- Produces: `narrationRow(env?: NodeJS.ProcessEnv, fetchImpl?: typeof fetch): Promise<Row>`; sabit `MONTHLY_CREDITS = 35000`.

- [ ] **Step 1: Failing tests:** anahtar yok → `{ status: 'warn', item: 'Sesli bülten' }` ve detayda `ELEVENLABS_API_KEY`; subscription `{ character_count: 100000, character_limit: 129632 }` → `warn` ve detayda `29.632`; `{ character_count: 2767, ... }` → `ok`, detayda `Ömer · eleven_v4`; HTTP 401 → `warn`, detayda "anahtar geçersiz".
- [ ] **Step 2:** `npx vitest run test/check.test.ts` → FAIL.
- [ ] **Step 3:** Uygula: `GET https://api.elevenlabs.io/v1/user/subscription`; kalan = limit − count, `tr-TR` biçimli; `runConnectionCheck` satırı Claude API'den sonra ekler. Sağlayıcı gemini ise satır yalnız anahtar varlığını söyler. Workflow env'lerine `ELEVENLABS_API_KEY: ${{ secrets.ELEVENLABS_API_KEY }}`; voices workflow'unun açıklaması ve `voices` varsayılanı boş (= config). README'deki Gemini/sesli bülten bölümü: sağlayıcı, ses, model, secret adı, maliyet (~600 kredi/bülten, ~35 bin/ay), profesyonel klon notu.
- [ ] **Step 4:** `npx vitest run && npx tsc --noEmit` → PASS.
- [ ] **Step 5:** Commit `check, workflows, README: ElevenLabs narration`.

### Task 5: Örnek bülten ve PR

- [ ] **Step 1:** Yerelde örnek haberlerle tam bülten: renderSlides + `narrate` (cli `voices` akışının Telegram'sız hali, scratchpad betiği); mp4 ve timeline özeti kullanıcıya gönderilir. ~600 kredi.
- [ ] **Step 2:** Kullanıcı onayından sonra push, PR (`gh pr create`), PR açıklamasında `ELEVENLABS_API_KEY` secret'ını kullanıcının eklemesi gerektiği.
