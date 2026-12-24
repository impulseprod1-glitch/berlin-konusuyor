import { captionProblems } from '../events/caption.ts';
import type { ReelContent, ReelEvent } from './icerik.ts';
import { dateLabel, isThisWeek } from './takvim.ts';

/*
 * Captions under the Reels. Instagram's search reads them, so the first line
 * names what people type (Berlin, the month or week, the events) and the rest
 * names venues and dates in plain sentences. No keyword lists, no filler.
 */

/** Rules for every model-written caption sentence, for any kind of Reel. */
export const CAPTION_STYLE = `- Bir Berlinlinin arkadaşına anlatacağı gibi yaz: kısa, düz, somut cümleler. Etkinliğin ne olduğunu ve bilmeye değer bir ayrıntıyı söyle.
- İnsanların aramada yazacağı adları doğal biçimde kullan (tür, sanatçı, etkinliğin bilinen adı). Anahtar kelime sıralama.
- Yapay zekâ kalıbı yok: "unutulmaz", "eşsiz", "büyüleyici", "adeta", "sadece … değil, aynı zamanda", "bir araya geliyor", "kapılarını açıyor", "damga vuruyor", "dolu dolu", "sizleri bekliyor", "… tutkunları için", "keyifli".
- Üçlü sıfat dizisi, soru, ünlem, emoji, uzun çizgi ve iki noktadan sonra slogan yok.`;

const CLICHES =
  /unutulmaz|eşsiz|benzersiz|büyüle|muhteşem|harika|adeta|sadece[^.]*değil|yalnızca[^.]*değil|bir araya gel|kapılarını (?:aç|arala)|damga vur|dolu dolu|(?:seni|sizi|sizleri) bekliyor|tutkun|severler|keyifli|renkli bir|keşfe|kaçırma|kaçmaz|vazgeçilmez|yolculuğa çık|ziyafet|şölen|atmosfer|deneyim|buluş(?:uyor|turuyor)|nabz|ışıltı|sihir|[!?—]|\p{Extended_Pictographic}/iu;

/** Whether a sentence reads like filler and must not go out. */
export const soundsGeneric = (text: string) => CLICHES.test(text.toLocaleLowerCase('tr'));

/** At most five are allowed; these say place, topic and language. */
const HASHTAGS = ['#berlinetkinlikleri', '#berlindeyaşam', '#berlintürk', '#berlinveranstaltungen'];

const month = (iso: string) => new Intl.DateTimeFormat('tr-TR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ve ${names.at(-1)}`);

/** "Berlin'de Ocak 2027 etkinlikleri", or "Berlin'de bu hafta" when all start this week. */
function topic(events: ReelEvent[], isoDate: string): string {
  if (isThisWeek(events, isoDate)) return "Berlin'de bu hafta";
  const months = [...new Set(events.map((e) => e.from.slice(0, 7)))].sort();
  return `Berlin'de ${list(months.map((m) => month(`${m}-01`)))} ${months.at(-1)!.slice(0, 4)} etkinlikleri`;
}

export function reelCaption(content: ReelContent, isoDate: string): string {
  const { events } = content;
  const caption = [
    `${topic(events, isoDate)}: ${list(events.map((e) => e.title))}.`,
    ...events.map((e) => {
      const d = dateLabel(e);
      return `\n📍 ${e.title}, ${d.days} ${d.month}, ${e.place}\n${e.detail ?? e.line}`;
    }),
    '\nSaatler ve fiyatlar değişebilir, bilet almadan önce etkinliğin kendi sayfasına bak.',
    `\n${HASHTAGS.join(' ')}`,
  ].join('\n');
  const problems = captionProblems(caption);
  if (problems.length > 0) throw new Error(`Reels açıklaması: ${problems.join(', ')}`);
  return caption;
}
