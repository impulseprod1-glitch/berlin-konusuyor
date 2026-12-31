import Anthropic from '@anthropic-ai/sdk';
import { loadedTerms, SELECTION_RULE, STANCE_RULE, WORDING_RULE } from './wording.ts';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { visualProblem, visualText, VISUAL_RULE, VisualSchema, type Visual } from './animasyon.ts';
import { config } from './config.ts';
import type { NewsItem } from './feeds.ts';
import { TOPICS, type Topic } from './images.ts';
import { turkishDate } from './time.ts';

export const CATEGORIES = ['BERLİN', 'ALMANYA', 'DÜNYA'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface Story {
  category: Category;
  kicker: string;
  headline: string;
  summary: string;
  /** Outlet names, derived from the cited items – never taken from model text. */
  sources: string[];
  /** Original article links, shown in the Telegram preview for fact-checking. */
  links: string[];
  /** Picks the background photo folder. Optional: manifests from before photos lack it. */
  topic?: Topic;
  /** Background photo, relative to assets/arkaplan/. None → typographic slide. */
  image?: string;
  /**
   * The one number the story turns on ("49 €", "48 saat"), set large on the
   * slide. Kept only when its digits appear in a cited source text.
   */
  figure?: { value: string; label: string };
  /** Spoken version for the narrated edition; numbers checked against the sources. */
  narration?: string;
  /** Short on-screen headline for the narrated video (at most 8 words). */
  title?: string;
  /** One spoken line that opens the morning video when this story leads; numbers checked against the sources. */
  hook?: string;
  /** Animated graphic for the morning video; numbers checked against the sources (animasyon.ts). */
  visual?: Visual;
}

const wordsIn = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

/**
 * One story as read in the morning video: 2–3 short sentences. Checked after
 * the call (structured output cannot carry word limits); a narration outside
 * the limits is dropped and headline + summary are read instead.
 */
export const NarrationText = z
  .string()
  .refine((t) => wordsIn(t) >= config.sabah.storyWords.min && wordsIn(t) <= config.sabah.storyWords.max, 'narration word count out of range')
  .refine((t) => (t.match(/[.!?…](\s|$)/g) ?? []).length <= 4, 'narration has more than 4 sentences');

const StoryDraft = z.object({
  sourceIds: z.array(z.string()).describe('IDs of the input items (e.g. "n4") this story is based on'),
  category: z.enum(CATEGORIES),
  topic: z.enum(TOPICS).describe('Topic folder for the background photo'),
  kicker: z.string().describe('Topic label in Turkish, one or two words'),
  headline: z.string(),
  summary: z.string(),
  figure: z
    .object({ value: z.string(), label: z.string() })
    .nullable()
    .describe('The key number of the story, only if it appears in the source text; otherwise null'),
  narration: z.string().describe('Spoken version for the narrated morning video: 2–3 short Turkish sentences, 18–28 words'),
  title: z.string().describe('Short on-screen headline for the narrated video: 3–8 Turkish words'),
  hook: z.string().nullable().describe('One spoken Turkish sentence (4–8 words) that opens the bulletin if this story leads; null for deaths, violence and disasters'),
  visual: VisualSchema.nullable().describe('Animated graphic for the video, only when it makes the story clearer; otherwise null'),
});
export const DraftSchema = z.object({ stories: z.array(StoryDraft) });
/** The same without the graphic: used when the API does not accept the full schema. */
export const PlainDraftSchema = z.object({ stories: z.array(StoryDraft.omit({ visual: true })) });
type StoryDraftIn = z.infer<typeof StoryDraft>;
export type Draft = { stories: (Omit<StoryDraftIn, 'hook'> & Partial<Pick<StoryDraftIn, 'hook'>>)[] };

/*
 * The system prompt carries the editorial standards; it stays identical every
 * day. Only the date and the item list change, and they go in the user turn.
 * A news account lives on trust, so the rules lean hard on "only what the
 * sources say" – the human veto in Telegram is the second line of defence.
 */
const SYSTEM = `Sen "Berlin Konuşuyor" adlı Instagram sayfasının editörüsün. Sayfayı Berlin'de ve Almanya'da yaşayan Türkçe konuşan insanlar takip ediyor. Sayfada her gün bir sabah, bir akşam story bülteni yayınlanıyor; haberleri sen seçiyor ve yazıyorsun.

Seçim:
- İstenen sayıda haber seç. Önce Berlin, sonra Almanya: varsa en az bir BERLİN haberi, geri kalanı ağırlıkla ALMANYA. Önemli bir uluslararası gelişme varsa (savaş ve ateşkes, seçim, büyük afet, küresel ekonomi, AB kararı, Türkiye'yi ilgilendiren gelişme) bültende bir DÜNYA haberine yer ver; yoksa zorlama. Önem sırasına göre sırala; en önemli haber ilk sırada.
- Son dakika: "yeni": true satırları son ${config.freshHours} saatte yayımlandı. Seçime onlardan başla. Aralarında önemli bir gelişme varsa bültene al; daha önemliyse ilk sıraya koy ve yerine en zayıf haberi çıkar. Yeni olmak tek başına yetmez: önemsiz ya da henüz belirsiz bir gelişme için güçlü bir haberi çıkarma. Süren bir olayda en son bilgiyi veren satırı esas al.
- Dünyadan ilginç bir haber: gerçekten şaşırtan ya da gülümseten bir haber varsa (bilim ve uzay keşfi, arkeoloji, doğa, kültür, ilginç bir rekor ya da buluş) bültende en fazla birine yer ver ve son sıraya koy. Önemli bir haberin yerini almasın; böyle bir haber yoksa zorlama.
- Gerçekten ilgi çekici olanı seç: okurun bugün birine anlatacağı, kaydedeceği ya da planını değiştireceği haber. Rutin açıklama, protokol haberi, sonuçsuz siyasi atışma ve küçük yerel olay yerine somut bir değişiklik, karar, rakam ya da yenilik getiren haberi tercih et.
- Öncelik okurun hayatına dokunan haberlerde: yasalar ve yönetmelikler, fiyatlar ve vergiler, kira ve konut, ulaşım ve grevler, sağlık, eğitim, göç ve oturum hakkı, hava uyarıları, Berlin siyaseti.
- Uluslararası gelişmeleri Almanya, Avrupa ve özellikle Türkiye açısından tart. Türk bakanların ve devlet adamlarının Almanya ve AB ziyaretleri (örneğin Dışişleri Bakanı'nın Berlin ziyareti), Türkiye–AB ve Türkiye–Almanya ilişkileri, vize, göç ve ticaret anlaşmaları, Avrupa'yı etkileyen AB kararları öne çıkar. Türkiye'nin ve Almanya'daki Türklerin başarılarını (bilim, spor, kültür, ekonomi) haber değeri taşıyorsa değerlendir.
- Türkiye aleyhindeki haberlerde özellikle dikkatli ol: yalnızca yorum, iddia ya da tek kaynağın nitelemesine dayananı seçme; okuru doğrudan etkileyen, doğrulanmış önemli bir gelişmeyse seç ve dengeli yaz.
${SELECTION_RULE}
- Bireysel olayları seçme: tek bir trafik kazası, iş kazası, tekil suç, ev yangını, kayıp vakası. Böyle bir olay ancak toplumsal sonucu büyükse girer: çok sayıda ölü ya da yaralı, şehri veya ülkeyi etkileyen bir olay, yasa ya da politika değişikliğine yol açan bir olay.
- Spor sonuçları, ünlü haberleri ve yerel küçük olaylar ancak gerçekten olağanüstüyse girer.
- Aynı olayı anlatan birden fazla kaynak varsa tek haberde birleştir ve hepsinin id'sini sourceIds'e yaz.
- Son bir haftanın bültenlerinde yer alan konuları, önemli yeni bir gelişme yoksa tekrar etme; başka açıdan yazılmış aynı konu da tekrardır.

Doğruluk (en önemli kural):
- Yalnızca verilen kaynak metinlerinde açıkça yazan bilgileri kullan. Sayı, isim, tarih, alıntı ya da neden-sonuç ilişkisi uydurma veya tahmin etme.
- Kaynaklar birbiriyle çelişiyorsa ya da bilgi belirsizse o haberi seçme.
- Kaynakların yayın çizgileri farklıdır. Bir kaynağın yorumunu, değerlendirmesini ya da nitelemesini olgu gibi aktarma. Siyasi açıdan tartışmalı bir haberi, yalnızca tek bir kaynakta geçiyorsa seçme.
- Kesinleşmemiş bilgileri öyle yaz ("iddia ediliyor", "polisin açıklamasına göre").
- Kaynak cümlelerini kelimesi kelimesine çevirme; olguları kendi cümlelerinle yeniden yaz.

Dil ve ton:
- Doğru Türkçe karakterlerle (ç, ğ, ı, İ, ö, ş, ü), sade ve akıcı bir haber dili kullan. Tarafsız, sakin ve saygılı ol; yorum, slogan, emoji, ünlem ve tık tuzağı kullanma.
- Almanya'ya özgü kavramları Türkçe açıkla, gerekiyorsa Almancasını parantez içinde ver: "vatandaşlık geliri (Bürgergeld)".
- Ölüm, şiddet ve felaket haberlerinde ayrıntıya girme, ölçülü yaz.
${WORDING_RULE}
${STANCE_RULE}

Sunucu üslubu (yalnız narration için; headline ve summary tarafsız kalır):
- Sevilen bir sabah ya da akşam radyo sunucusu gibi konuş. Dinleyiciyle bağ kur: "biz" dilini kullan, haberi dinleyicinin gündelik hayatına bağla (işe giderken, kira öderken, çocuğu okula bırakırken).
- Duyguyu haberin tonuna göre ayarla: iyi haberde içten bir sevinç, zor haberde ölçülü ve şefkatli bir dil.
- Ara sıra, yalnız hafif haberlerde (hava, şehir hayatı, kültür, spor, ulaşım çilesi), kısa ve zararsız bir espri ya da gülümseten bir ifade kullan; bültenin tamamında en fazla bir iki kez. Ölüm, kaza, suç, şiddet, hastalık, savaş, göç ve yoksulluk haberlerinde asla espri yapma.
- Asla: cinsel ima, +18 şaka, argo ya da küfür; alkolü anma, özendirme ya da espri konusu yapma; İslami yaşam tarzıyla çelişen öneri ya da imalar (içki, domuz eti, kumar, gece kulübü gibi); din, milliyet, cinsiyet ya da görünüş üzerine şaka; kimseyle alay etme.
- Espri ve duygu bilgi eklemez: olgular yine yalnız kaynaktan.

Biçim:
- kicker: konuyu anlatan 1–2 kelime ("Ulaşım", "Kira", "Ukrayna").
- headline: en fazla 70 karakter, tek cümle, sonunda nokta yok.
- summary: en fazla 230 karakter, 1–2 cümle. Ne oldu ve okuru neden ilgilendiriyor.
- figure: haberin özü tek bir sayıysa (fiyat, oran, süre, kişi sayısı, tarih) value'ya o sayıyı birimiyle kısa yaz ("49 €", "%3,2", "48 saat", "1.200 kişi"), label'a 2–5 kelimelik açıklama yaz ("yeni aylık bilet fiyatı"). Sayı kaynak metinde aynen geçmeli; hesaplama, yuvarlama ya da tahmin yapma. Böyle bir sayı yoksa ya da haber sayıyla anlatılmıyorsa null ver. Her habere sayı koymaya çalışma.
- narration: haberin sesli bültende bir haber spikerinin okuyacağı hali; dinleyici yalnızca sesle takip ediyor. Aşağıdaki "Sunucu üslubu" kurallarına uy; ajans ya da akademik dil kullanma. headline ve summary'deki bilgileri 2–3 kısa, net cümlede anlat (toplam 18–28 kelime); yeni bilgi ekleme. Girişte lafı dolandırma, doğrudan habere gir. İlk cümle haberin özünü versin (kim, ne yaptı ya da ne oluyor); sonraki cümle dinleyiciyi neden ilgilendirdiğini söylesin. Cümle başına en fazla 16 kelime. Nefes alınacak yerlere virgül koy. Selamlama ve kapanış yazma, onlar ayrıca ekleniyor. Parantez, eğik çizgi, tırnak ve iki nokta kullanma; Almanca bir terim gerekiyorsa "yani" ile açıkla. "Habere göre", "bildirildiğine göre" gibi dolgu kalıplar kullanma. Yazıldığı gibi okunacak: kısaltma ve sembol kullanma ("€" yerine "euro", "%" yerine "yüzde", "BVG" gibi kısaltmaları bir kez açıkla ya da kullanma). Sayıları rakamla yaz. "Bugün", "dün" gibi göreli zaman ifadelerini yalnızca kaynakta açıkça geçiyorsa kullan.
- title: sesli sabah videosunda haberin fotoğrafı üstünde büyük harflerle duracak kısa başlık. 3–8 kelime, en fazla 45 karakter; haberin özünü bir bakışta söylesin ("Ring hattında hafta sonu S-Bahn yok"). Ayrıntı yazma, onları ses okuyor. Sonuna nokta koyma, iki nokta ve tırnak kullanma. Sayı ancak kaynakta aynen geçiyorsa.
- hook: haber bültenin ilk sırasındaysa, selamdan önce okunup ekranı dolduracak tek cümle. 4–8 kelime, sonunda nokta. Haberin okuru en çok etkileyen somut sonucunu söylesin ("Hafta sonu Ring hattında S-Bahn yok."). Merak uyandırmak için bilgi saklama, soru sorma, abartma; tık tuzağı kuralı burada da geçerli. narration tek başına da anlaşılsın ama bu cümleyi tekrarlamasın: aynı bilgiyi başka sözlerle, yeni bir ayrıntıyla versin. Ölüm, şiddet, felaket ve hastalık haberlerinde null ver: ardından neşeli bir "Günaydın" geliyor.
${VISUAL_RULE}
- category: Berlin ve Brandenburg için BERLİN, Almanya'nın geri kalanı ve federal siyaset için ALMANYA, Almanya dışı için DÜNYA.
- topic: arka plan fotoğrafının konusu. Haberin asıl konusuna en uygun olanı seç: ulasim (BVG, S-Bahn, Deutsche Bahn, grev, trafik, havalimanı), konut-kira, ekonomi-fiyatlar (enflasyon, vergi, enerji, emeklilik), is-calisma (iş piyasası, maaş, Bürgergeld), goc-oturum (göç, oturum, vatandaşlık), saglik, egitim, siyaset-almanya (federal hükümet, Bundestag, seçimler), siyaset-berlin (Senato, belediyeler), polis-guvenlik (polis, yangın, mahkeme), hava-cevre (hava durumu, iklim), kultur-yasam, spor, dunya (Almanya dışı gelişmeler), turkiye (Türkiye siyaseti, ekonomisi ve Türkiye–Almanya ilişkileri), berlin-genel ve almanya-genel (hiçbiri uymuyorsa).`;

export interface EditorOptions {
  isoDate: string;
  previousHeadlines: string[];
  brief?: string;
  count?: number;
  /** When the list was made; without it nothing is marked as new. */
  createdAt?: string;
}

/** Published within the last `freshHours` before the list was made. */
export const isFresh = (item: Pick<NewsItem, 'publishedAt'>, createdAt: string): boolean =>
  Date.parse(createdAt) - Date.parse(item.publishedAt) <= config.freshHours * 3_600_000;

/** The rules and the news of one edition, for the API call and for the scheduled task (abonelik.ts). */
export function editorPrompt(items: NewsItem[], options: EditorOptions): { system: string; user: string } {
  const count = options.count ?? config.storyCount;
  const { date, weekday } = turkishDate(options.isoDate);

  const lines = items.map((item) =>
    JSON.stringify({
      id: item.id,
      source: item.source,
      region: item.region,
      published: item.publishedAt,
      ...(options.createdAt && isFresh(item, options.createdAt) ? { yeni: true } : {}),
      title: item.title,
      summary: item.summary,
    }),
  );

  const user = [
    `Bugün: ${date} ${weekday}`,
    ...(options.brief ? [`Bülten: ${options.brief}`] : []),
    `Hazırlanacak haber sayısı: ${count}`,
    '',
    'Son bir haftanın bültenlerindeki başlıklar (yeniden eskiye):',
    ...(options.previousHeadlines.length > 0 ? options.previousHeadlines.map((h) => `- ${h}`) : ['- (yok)']),
    '',
    'Son saatlerin haber kaynakları (her satır bir JSON nesnesi):',
    ...lines,
  ].join('\n');
  return { system: SYSTEM, user };
}

export async function writeStories(items: NewsItem[], options: EditorOptions & { client?: Anthropic }): Promise<Story[]> {
  const count = options.count ?? config.storyCount;
  const client = options.client ?? new Anthropic();
  const { system, user } = editorPrompt(items, options);

  const ask = (schema: typeof DraftSchema | typeof PlainDraftSchema) => client.beta.messages.parse({
    model: config.model,
    max_tokens: 16000,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: config.effort, format: betaZodOutputFormat(schema) },
    // On a policy decline the API reruns the request on a fallback model
    // instead of leaving the morning without an edition.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
  });
  // Graphics are an extra: a rejected schema must not cost the day its edition.
  const response = await ask(DraftSchema).catch((err: unknown) => {
    if (!(err instanceof Anthropic.BadRequestError)) throw err;
    console.warn(`Editor call rejected (${err.message.slice(0, 200)}), asking again without graphics`);
    return ask(PlainDraftSchema);
  });

  if (response.stop_reason === 'refusal') {
    throw new Error(`Claude declined the edition (${response.stop_details?.category ?? 'no category'})`);
  }
  if (response.stop_reason === 'max_tokens' || !response.parsed_output) {
    throw new Error(`Claude returned no usable edition (stop_reason: ${response.stop_reason})`);
  }

  const draft: Draft = { stories: response.parsed_output.stories.map((s) => ({ visual: null, ...s })) };
  return resolveDraft(draft, items, count);
}

/**
 * Ties every story back to real input items. A story that cites nothing we
 * fed in is dropped: it cannot be attributed, so it cannot be published.
 */
export function resolveDraft(draft: Draft, items: NewsItem[], count: number): Story[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const stories: Story[] = [];

  for (const s of draft.stories) {
    const cited = s.sourceIds.map((id) => byId.get(id)).filter((x): x is NewsItem => x !== undefined);
    if (cited.length === 0) {
      console.warn(`Dropping story without valid sources: ${s.headline}`);
      continue;
    }
    const terms = loadedTerms([s.kicker, s.headline, s.summary, s.narration ?? '', s.title ?? '', s.hook ?? '', s.figure?.label ?? ''].join(' '));
    if (terms.length > 0) {
      console.warn(`Dropping story with a forbidden term (${terms.join(', ')}): ${s.headline}`);
      continue;
    }
    const visual = s.visual ? checkedVisual(s.visual, cited, [s.headline, s.summary, s.narration].join(' '), s.headline) : undefined;
    stories.push({
      category: s.category,
      topic: s.topic,
      kicker: tidy(s.kicker),
      headline: tidy(s.headline).replace(/\.$/, ''),
      summary: tidy(s.summary),
      sources: [...new Set(cited.map((c) => c.source))],
      links: [...new Set(cited.map((c) => c.link))],
      ...(s.figure && figureInSources(s.figure.value, cited) ? { figure: { value: tidy(s.figure.value), label: tidy(s.figure.label) } } : {}),
      ...(s.narration && narrationChecks(s.narration, cited) ? { narration: tidy(s.narration) } : {}),
      ...(s.title && titleChecks(tidy(s.title), cited) ? { title: tidy(s.title).replace(/\.$/, '') } : {}),
      ...(s.hook && hookChecks(tidy(s.hook), cited) ? { hook: tidy(s.hook).replace(/[.…]*$/, '.') } : {}),
      ...(visual ? { visual } : {}),
    });
  }

  return stories.slice(0, count);
}

/** A graphic that fails a check costs only itself: the story keeps its photo scene. */
function checkedVisual(visual: Visual, cited: NewsItem[], storyText: string, headline: string): Visual | undefined {
  const text = visualText(visual);
  const problem = visualProblem(visual, cited, storyText) ?? (loadedTerms(text).length > 0 || offLimits(text) ? 'yasaklı ifade' : null);
  if (!problem) return visual;
  console.warn(`Dropping ${visual.tur} graphic (${problem}): ${headline}`);
  return undefined;
}

/**
 * A figure is set in 200px type, so a wrong one would be the most visible
 * mistake on the slide: its number must appear in what the outlets wrote.
 * "1.200" and "1200", "3,2" and "3.2" count as the same number.
 */
export function figureInSources(value: string, cited: NewsItem[]): boolean {
  const numbers = (text: string) => (text.match(/\d[\d.,]*/g) ?? []).map((n) => n.replace(/[.,]/g, ''));
  const wanted = numbers(value);
  if (wanted.length === 0 || value.length > 14) return false;
  const found = new Set(cited.flatMap((c) => numbers(`${c.title} ${c.summary}`)));
  return wanted.every((n) => found.has(n));
}

/**
 * The narration is spoken, not read on a slide, so nobody would spot a wrong
 * number in it: every number must appear in what the outlets wrote, and the
 * text must stay short enough for a 60-second edition.
 */
export function narrationChecks(text: string, cited: NewsItem[]): boolean {
  return NarrationText.safeParse(text).success && numbersInSources(text, cited) && !offLimits(text);
}

/**
 * The host may joke, but never about sex or drink, and never against an
 * Islamic way of life. A narration that slips is dropped and the story is
 * read from its neutral headline and summary instead.
 */
const OFF_LIMITS = /(?<!\p{L})(seks|cinsel|erotik|porno|çıplak|flört|alkol|içki|bira(?!z)|şarap|rakı|votka|viski|kokteyl|sarhoş|kafa çek|glühwein|kumar|gece kulübü)/u;

export function offLimits(text: string): boolean {
  return OFF_LIMITS.test(text.toLocaleLowerCase('tr'));
}

/** The video's on-screen headline: at most `titleWords` words, numbers from the sources. Else the headline is shown. */
export function titleChecks(text: string, cited: NewsItem[]): boolean {
  const n = wordsIn(text);
  return n >= 2 && n <= config.sabah.titleWords && numbersInSources(text, cited);
}

/** The opening line: one short statement, no question or exclamation, numbers from the sources. Else the greeting opens. */
export function hookChecks(text: string, cited: NewsItem[]): boolean {
  const n = wordsIn(text);
  const { min, max } = config.sabah.hookWords;
  return n >= min && n <= max && !/[?!]|[.…:]\s/.test(text) && numbersInSources(text, cited) && !offLimits(text);
}

export function numbersInSources(text: string, cited: Pick<NewsItem, 'title' | 'summary'>[]): boolean {
  const numbers = (t: string) => (t.match(/\d[\d.,]*\d|\d/g) ?? []).map((n) => n.replace(/[.,]/g, ''));
  const found = new Set(cited.flatMap((c) => numbers(`${c.title} ${c.summary}`)));
  return numbers(text).every((n) => found.has(n));
}

function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
