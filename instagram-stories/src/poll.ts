import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config } from './config.ts';
import type { Manifest } from './edition.ts';
import { renderSlides } from './render/render.ts';
import { pollHtml } from './render/templates.ts';
import { editionKey, SLOTS } from './schedule.ts';
import * as storage from './storage.ts';
import { sendMessage, sendPhotoFile } from './telegram.ts';
import { addDays } from './time.ts';

/*
 * Haftanın sorusu: once a week Claude turns the week's headlines into one
 * poll question. Instagram's API cannot add a poll sticker, so the slide and
 * the sticker text go to Telegram and the editor posts it from the phone.
 */

const PollSchema = z.object({
  question: z.string().describe('At most 80 characters, ends with a question mark'),
  options: z.array(z.string()).describe('Exactly two answers, each at most 24 characters'),
  context: z.string().describe('One sentence, at most 140 characters: which news of the week the question comes from'),
});
export type Poll = z.infer<typeof PollSchema>;

const SYSTEM = `Sen "Berlin Konuşuyor" Instagram sayfasının editörüsün. Takipçiler Berlin'de ve Almanya'da yaşayan Türkçe konuşan insanlar. Bu haftanın story başlıklarından yola çıkarak haftanın anket sorusunu yaz.

Kurallar:
- Soru, okurun kendi gündelik hayatıyla ilgili olsun: ulaşım, kira, fiyatlar, Amt işleri, şehir hayatı. Okurun deneyimini ya da tercihini sorsun ("Sen de etkilendin mi?", "Hangisini tercih edersin?").
- Siyasi parti, din, etnik köken, göç politikası ya da bir kişi hakkında taraf tutmaya çağıran soru sorma. Kimseyi suçlayan, yönlendiren ya da alay eden ifade kullanma.
- Haberde olmayan bir bilgiyi olgu gibi yazma.
- question en fazla 80 karakter ve soru işaretiyle bitsin. options tam iki kısa cevap (en fazla 24 karakter). context tek cümle: sorunun hangi haberden çıktığı.
- Doğru Türkçe karakterler kullan; emoji kullanma.`;

/** Headlines of every edition in the seven days up to `isoDate`. */
export async function weekHeadlines(isoDate: string): Promise<string[]> {
  const keys = Array.from({ length: 7 }, (_, i) => addDays(isoDate, -i)).flatMap((d) => SLOTS.map((slot) => editionKey({ isoDate: d, slot })));
  const manifests = await Promise.all(keys.map((k) => storage.loadJson<Manifest>(k, 'manifest').catch(() => null)));
  return [...new Set(manifests.flatMap((m) => m?.stories.map((s) => s.headline) ?? []))];
}

export function checkPoll(poll: Poll): Poll {
  const question = poll.question.trim();
  const options = poll.options.map((o) => o.trim()).filter(Boolean);
  if (options.length !== 2) throw new Error(`Anket iki seçenek yerine ${options.length} seçenekle geldi`);
  if (question.length > 100 || !question.endsWith('?')) throw new Error(`Anket sorusu kullanılamaz: ${question}`);
  return { question, options: options.map((o) => o.slice(0, 24)), context: poll.context.trim() };
}

export async function writePoll(headlines: string[], client = new Anthropic()): Promise<Poll> {
  const response = await client.beta.messages.parse({
    model: config.model,
    max_tokens: 4000,
    system: SYSTEM,
    messages: [{ role: 'user', content: ['Bu haftanın başlıkları:', ...headlines.map((h) => `- ${h}`)].join('\n') }],
    output_config: { effort: config.effort, format: betaZodOutputFormat(PollSchema) },
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) {
    throw new Error(`Claude anket sorusu yazmadı (stop_reason: ${response.stop_reason})`);
  }
  return checkPoll(response.parsed_output);
}

export async function preparePoll(isoDate: string): Promise<Poll> {
  const headlines = await weekHeadlines(isoDate);
  if (headlines.length < 3) throw new Error(`Bu hafta yalnızca ${headlines.length} başlık bulundu – anket hazırlanmadı`);
  const poll = await writePoll(headlines);
  const [slide] = await renderSlides([{ name: 'poll', html: pollHtml(poll.question, poll.context, isoDate) }]);
  if (slide!.overflow.length > 0) console.warn(`Taşan metin: ${slide!.overflow.join(', ')}`);
  await sendPhotoFile(slide!.jpeg, 'haftanin-sorusu.jpg');
  await sendMessage(pollInstructions(poll));
  return poll;
}

export function pollInstructions(poll: Poll): string {
  const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  return [
    '🗳 <b>Haftanın sorusu hazır</b>',
    '',
    'Yukarıdaki görseli story olarak paylaş, ortadaki boşluğa <b>Anket</b> çıkartması ekle:',
    '',
    `Soru: <code>${esc(poll.question)}</code>`,
    `1: <code>${esc(poll.options[0]!)}</code>`,
    `2: <code>${esc(poll.options[1]!)}</code>`,
    '',
    'Metinlere dokununca kopyalanır. Uygun değilse paylaşma; otomatik yayın yok.',
  ].join('\n');
}
