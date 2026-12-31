import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { config } from './config.ts';
import { NO_IMAGE, resolveImageDraft, type ImageDraft } from './events/images.ts';
import { FALLBACK, fold, pickImages, type Pickable, type PoolImage, type Topic } from './images.ts';

/*
 * Photos of the narrated morning video, which shows each story as one
 * full-screen photo, so the photo has to fit the story. Same order as the
 * event slides (src/events/images.ts):
 *
 * 1. Tag: a pool photo whose @tags all appear in the story ("@charite",
 *    "@bvg") is taken, decided in code.
 * 2. Topic: otherwise Claude picks from the story's topic folders by file
 *    name, or says none fits.
 * 3. None: no photo; the scene falls back to the typographic design.
 *
 * Without the model (no key, an error) the old rule picks (pickImages).
 */

const SYSTEM = `Sabah haber videosunun tam ekran fotoğraflarını seçiyorsun. Her haber için verilen aday dosya adlarından (dosya adı fotoğrafta ne olduğunu anlatır) haberin konusunu en iyi gösteren fotoğrafı seç ve kısa bir Türkçe gerekçe yaz.

- Fotoğraf haberin kendisini göstermeli: S-Bahn arızası → tren, peron ya da istasyon; kira haberi → konut, apartman; grev → grev yapanların işyeri ya da ulaşım aracı; hastane → hastane.
- Haberi doğrudan gösteren aday yoksa haberin yerini ya da kurumunu doğru gösteren genel fotoğraf da uygundur: federal siyaset → Reichstag ya da Başbakanlık; uluslararası haber → bayraklar, basın mensupları; Berlin'de şehir geneli → tanıdık bir Berlin caddesi.
- Yalnızca konuyu andıran ama yanlış bir şey gösteren fotoğrafı seçme. Bütün adaylar yanlış izlenim veriyorsa "YOK" yaz; yanlış fotoğraf hiç fotoğraf olmamasından kötüdür.
- Aynı dosyayı iki habere verme.
- "(yakında kullanıldı)" işaretli adayları eşit uygunlukta başkası varsa seçme.`;

const MAX_CANDIDATES = 40;

const storyText = (s: Pickable) => fold(`${s.kicker} ${s.headline} ${s.summary}`);

/** Step 1: a tagged photo whose every tag the story names; the story's own topic first. */
export function tagImage(story: Pickable, pool: PoolImage[], taken: Set<string>): PoolImage | undefined {
  const text = storyText(story);
  const hits = pool.filter((img) => img.tags.length > 0 && !taken.has(img.path) && img.tags.every((tag) => text.includes(tag)));
  return hits.find((img) => img.topic === story.topic) ?? hits[0];
}

/** Step 2: the files the model may choose from: the story's topic folders, untagged or tagged with something the story names. */
export function storyCandidates(story: Pickable, pool: PoolImage[], taken: Set<string>): string[] {
  const text = storyText(story);
  const topics = [story.topic, ...FALLBACK[story.category]].filter((t): t is Topic => t !== undefined);
  return pool
    .filter((img) => topics.includes(img.topic) && !taken.has(img.path) && img.tags.every((tag) => text.includes(tag)))
    .sort((a, b) => topics.indexOf(a.topic) - topics.indexOf(b.topic))
    .slice(0, MAX_CANDIDATES)
    .map((img) => img.path);
}

export interface StoryImageChoice {
  image?: string;
  note: string;
}

type Pending = { index: number; candidates: string[] }[];

/** Step 1 for every story, and what is left to choose for the others. */
export function imageTasks(stories: Pickable[], pool: PoolImage[]): { chosen: Map<number, StoryImageChoice>; taken: Set<string>; pending: Pending } {
  const taken = new Set<string>();
  const chosen = new Map<number, StoryImageChoice>();
  stories.forEach((s, i) => {
    const hit = tagImage(s, pool, taken);
    if (hit) {
      taken.add(hit.path);
      chosen.set(i, { image: hit.path, note: `etiket eşleşti (@${hit.tags.join(' @')})` });
    }
  });
  const pending = stories.map((s, i) => ({ index: i, candidates: chosen.has(i) ? [] : storyCandidates(s, pool, taken) })).filter((x) => !chosen.has(x.index));
  return { chosen, taken, pending };
}

export async function chooseStoryImages(
  stories: Pickable[],
  /** `draft`: choices already made with the text (abonelik.ts), so no API call. */
  o: { pool: PoolImage[]; recent: string[]; seed: string; client?: Anthropic; model?: boolean; draft?: ImageDraft },
): Promise<{ choices: StoryImageChoice[]; warnings: string[] }> {
  const { chosen, taken, pending } = imageTasks(stories, o.pool);
  const warnings: string[] = [];
  if (pending.length > 0) {
    let resolved: Map<number, StoryImageChoice> | null = o.draft ? resolveImageDraft(o.draft, pending, taken) : null;
    const all = [...new Set(pending.flatMap((x) => x.candidates))];
    if (!resolved && o.model !== false && all.length > 0 && process.env.ANTHROPIC_API_KEY) {
      try {
        resolved = await askModel(stories, pending, all, o.recent, taken, o.client);
      } catch (err) {
        warnings.push(`Haber görselleri Claude'suz seçildi: ${(err as Error).message.slice(0, 120)}`);
      }
    }
    if (!resolved) {
      const rest = pending.map((p) => stories[p.index]!);
      const picked = pickImages(rest, o.pool.filter((img) => !taken.has(img.path)), o.recent, o.seed);
      resolved = new Map(pending.map((p, k) => [p.index, picked[k] ? { image: picked[k], note: 'konu klasöründen (kural)' } : { note: 'uygun görsel yok' }]));
    }
    resolved.forEach((v, k) => chosen.set(k, v));
  }
  const choices = stories.map((_, i) => chosen.get(i) ?? { note: 'uygun görsel yok' });
  choices.forEach((c, i) => {
    if (!c.image) warnings.push(`${i + 1}. haber: uygun görsel yok, tipografik kare kullanılıyor`);
  });
  return { choices, warnings };
}

export function imagePrompt(stories: Pickable[], pending: Pending, recent: string[]): { system: string; user: string } {
  const user = pending
    .map(({ index, candidates }) => {
      const s = stories[index]!;
      const lines = candidates.map((c) => `   - ${c}${recent.includes(c) ? ' (yakında kullanıldı)' : ''}`);
      return [`${index + 1}. [${s.category}${s.kicker ? ` · ${s.kicker}` : ''}] ${s.headline}. ${s.summary}`, '   Adaylar:', ...(lines.length > 0 ? lines : ['   (aday yok → YOK)'])].join('\n');
    })
    .join('\n\n');
  return { system: SYSTEM, user };
}

async function askModel(
  stories: Pickable[],
  pending: Pending,
  all: string[],
  recent: string[],
  taken: Set<string>,
  client = new Anthropic(),
): Promise<Map<number, StoryImageChoice>> {
  const Draft = z.object({
    choices: z.array(
      z.object({
        id: z.number().int().describe('Haber numarası'),
        image: z.enum([NO_IMAGE, ...all] as [string, ...string[]]),
        reason: z.string().describe('En fazla 12 kelime'),
      }),
    ),
  });
  const { system, user } = imagePrompt(stories, pending, recent);
  const response = await client.beta.messages.parse({
    model: config.model,
    max_tokens: 2000,
    system,
    messages: [{ role: 'user', content: user }],
    output_config: { effort: 'low', format: betaZodOutputFormat(Draft) },
  });
  if (!response.parsed_output) throw new Error(`stop_reason ${response.stop_reason}`);
  return resolveImageDraft(response.parsed_output, pending, taken);
}
