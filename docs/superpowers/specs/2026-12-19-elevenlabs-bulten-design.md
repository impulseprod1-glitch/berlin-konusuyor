# Sesli bülten: ElevenLabs'e geçiş (kısa tasarım)

## Amaç
"60 saniyede gündem" bülteni Ömer'in kendi sesiyle, mekanik olmayan, gerçekçi tonlama ve duraklamalarla okunsun.
Bugün GitHub'da `GEMINI_API_KEY` olmadığından bülten fiilen hiç yayınlanmıyor; bu iş onu açıyor.

## Kararlar (kullanıcı)
- Ses: "Ömer (hızlı klon)" `unzv5KzHIscG8H1XEqfm` (profesyonel klon `kur12deh5PREZdEk716F` eğitilmemiş; eğitilirse voice id değişir).
- Model: `eleven_v4` (5 örnek arasından seçildi).
- Yaklaşım A: sağlayıcı ayardan seçilir (`narration.provider`), Gemini kodu yerinde kalır. ElevenLabs hata verirse kart story'leri gider; Gemini'ye otomatik geçiş yok (tek bültende iki ses olmasın).
- Metinler profesyonel, duraklamalar gerçekçi olsun.

## Yaklaşımlar
- A (seçildi): sağlayıcı seçilebilir, Gemini yedek kod olarak kalır.
- B: Gemini'yi tamamen kaldır. Daha sade, ama geri dönüş yolu kapanır.

## Tasarım
- `tts.ts`: `speak()` sağlayıcıya göre Gemini ya da ElevenLabs'i çağırır, `{ wav, alignment? }` döner.
  ElevenLabs: `/v1/text-to-speech/{voice}/with-timestamps?output_format=pcm_24000`, `language_code: 'tr'`, PCM → WAV (`toWav`), 429/5xx'te 3 deneme.
  Komşu kliplerin metni `previous_text`/`next_text` olarak gider: her klip bağımsız bir "başlangıç" gibi değil, bültenin akışı içinde tonlanır.
- Zamanlama: klip başına `alignment` (harf zamanları) `Clip`'te durur; `narrate()` sonucu `timeline` (klip başına başlangıç, süre, metin, alignment) döner. 3D sunucu ağız hareketini buradan alır; genlik WAV'dan hesaplanır.
- Duraklamalar (benim kararım, ölçüme dayalı): v4 cümle içinde 0,3–0,6 sn doğal es veriyor, klip başında sessizlik yok, sonunda ~0,17 sn. Haberler arası es bugün ~0,6 sn; spiker temposu için ~0,9 sn'ye çıkar (`tailSeconds`), aynı slayttaki klipler arası 0,25 → 0,4 sn.
- Metinler (benim kararım): editör istemindeki `narration` kuralı spiker diline göre sıkılaşır (ilk cümle haberin özü, kısa cümleler, parantez/eğik çizgi yok, virgülle nefes yeri). Giriş/kapanış cümleleri tarihle ve spiker kalıbıyla yeniden yazılır.
- `narratedEnabled`: seçili sağlayıcının anahtarı varsa açık.
- Bağlantı kontrolü: ElevenLabs anahtarı ve kalan kredi; bir aylık ihtiyacın (~35 bin) altındaysa uyarı.
- Workflow'lar: prepare, publish, voices'a `ELEVENLABS_API_KEY`. `voices` komutu sağlayıcıya göre örnek üretir.
- Testler fetch mock'lu; README güncellenir.

## Kapsam dışı
- Veto sonrası yeniden okumada klip önbelleği (her veto ~600 kredi).
- Gemini'ye otomatik geçiş.
