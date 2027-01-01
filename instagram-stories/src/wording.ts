/*
 * Words the page never uses and the stance it takes. "İslamcı", "İslamist", "İslami terör" and their
 * kin tie violence and politics to Islam itself and so, indirectly, to every
 * Muslim. German outlets use them freely ("Islamist", "Dschihadist"), so the
 * editors are told to name the group or the act instead, and this check
 * catches what slips through: a story that still carries one is dropped.
 */

/** Matched against lower-cased text without accents ("İslamcı" → "islamci"). */
const PATTERNS: RegExp[] = [
  /islamci/, // İslamcı, İslamcılar, İslamcılık
  /islamist/,
  /islami\s*(teror|terror|asiri|militan|radikal|cihat)/,
  /radikal\s*islam/,
  /siyasal\s*islam/,
  /politik\s*islam/,
  /militan\s*islam/,
  /cihatci|cihadci|cihadist|cihatist/,
  /islamofasi/,
  /islam(i)?\s*devlet/, // name the group: IŞİD / DEAŞ
  // Loaded labels for Türkiye's government; the page writes "Türkiye hükümeti".
  /(erdogan|turk|turkiye|ankara)('?[a-z]{1,4})?\s*rejimi/,
  /diktator\s*erdogan/,
];

export const WORDING_RULE = `- "İslamcı", "İslamist", "İslami terör", "radikal İslam", "siyasal İslam", "cihatçı", "İslam Devleti" ve benzeri, şiddeti ya da siyaseti İslam'la ilişkilendiren ifadeleri hiçbir haberde kullanma; kaynak böyle yazsa da (Almanca "Islamist", "islamistisch", "Dschihadist", "Islamischer Staat"). Bunun yerine somut ol: örgütün adını ver (IŞİD için "DEAŞ"), ya da "saldırgan", "şüpheli", "aşırılıkçı", "terör örgütü" gibi dine atıf yapmayan ifadeler kullan.`;

/**
 * Neutral towards every party, careful with Türkiye: no slur or outlet
 * opinion is passed on, and Türkiye's own answer is given its place. Facts
 * stay facts – the rule is about words and balance, not about hiding news.
 */
export const STANCE_RULE = `- Tarafsız ol: hiçbir parti, hükümet, lider ya da savaşan taraf için övgü ya da yergi yazma; tartışmalı bir sözü sahibine bağla ("Bakan ... dedi").
- Türkiye'ye saygılı ve yapıcı bir dil kullan. Türkiye'yi, Türk milletini ve Almanya'daki Türkleri küçülten, suçlayan ya da genelleyen ifadeler yazma; kaynağın Türkiye hakkındaki olumsuz sıfatını ya da yorumunu aktarma. "Erdoğan rejimi", "Türk rejimi" gibi ifadeler yerine "Türkiye hükümeti" ya da kurumun adını yaz.
- Türkiye'ye yönelik bir eleştiri haberin konusuysa kimin eleştirdiğini söyle ve Türkiye'nin yanıtı kaynakta varsa mutlaka yaz. Olguları değiştirme, eksik bırakarak yanlış izlenim verme.`;

/** Which stories are worth a place: no stock news, one find where the sources have it, transport only when it matters. */
export const SELECTION_RULE = `- Klişe haberden uzak dur. Şu kalıpları seçme: siyasetçi demeci, uyarısı ya da çağrısı; sonuç çıkmayan görüşme; anket ve tahmin; "fiyatlar artıyor", "havalar soğuyor", "mağazalar doldu" gibi her yıl aynı gelen haber; rutin bakım ve kısa gecikme. Böyle bir konu ancak bugün yeni bir karar, kesin bir rakam ya da tarih getiriyorsa girer.
- Kaynaklarda varsa bir haberi "bunu bilmiyordum" dedirten türden seç: az bilinen bir hak ya da para konusu, şaşırtan bir araştırma ya da buluş, şehirde bir ilk, dikkat çekici bir başarı, büyük bir değişimin ilk işareti. Şaşırtıcı ama önemsiz olanı, magazini ve tek kişinin başına geleni alma. Uygun haber yoksa zorlama, abartarak ilginç hale getirme.
- Trafik ve ulaşım haberini çok kişinin gününü değiştiriyorsa seç: grev, hat ya da önemli yol kapanması, bilet fiyatı ya da kural değişikliği, havalimanında büyük aksama.
- Aynı bültende birbirine benzeyen iki konu olmasın.`;

function fold(text: string): string {
  return text.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/’/g, "'");
}

/** The loaded terms found in a text, empty when it is clean. */
export function loadedTerms(text: string): string[] {
  const folded = fold(text);
  return PATTERNS.map((p) => folded.match(p)?.[0]).filter((m): m is string => m !== undefined);
}

/**
 * No accident news (the editor's rule, 31 December 2026): neither single
 * crashes nor ones with many victims. The feeds already lose such items here,
 * so the writer never sees them. An item about a closed road or line stays:
 * the closure is the news then, and ACCIDENT_RULE says how to write it.
 */
export const ACCIDENT_RULE = `- Kaza haberi seçme: trafik, otobüs, tren, uçak, gemi, iş ve ev kazaları, çok sayıda ölü ya da yaralı olsa da, nerede olursa olsun bültene girmez. Tek istisna, kaza yüzünden Berlin'de bir yolun ya da hattın hâlâ kapalı olması: o zaman haberin konusu kapanma ve etkisidir, kaza ve kurbanları anlatılmaz.`;

const ACCIDENT =
  /(?<!\p{L})(?:\p{L}*unf[aä]ll(?!vers|stat|kass|chir)\p{L}*|\p{L}*ungl[uü]ck(?!lich)\p{L}*|verungl[uü]ck\p{L}*|flugzeugabst[uü]rz\p{L}*|massenkarambolage\p{L}*|entgleis\p{L}*|\p{L}*(?:bus|zug|auto|wagen|lkw|flugzeug|hubschrauber|transporter|schiff|boot) (?:\P{L}|\p{L}){0,30}?(?:stürzt|prallt|kollidiert|kippt|verunglückt)|(?:car|bus|coach|train|plane|jet|helicopter|lorry|truck|road|tram|boat|ferry|air) (?:crash(?:es|ed)?|accidents?|collisions?)|derail\p{L}*|plane crash\p{L}*|kaza(?:da|sı|sında|sından|sının|lar|larda|ya|nın)?|(?:uçuruma|şarampole) \p{L}+|(?:otobüs|uçak|helikopter|tren|gemi|tekne|kamyon|minibüs)\p{L}* (?:devrildi|düştü|çarpıştı|battı))(?!\p{L})/iu;
const CLOSURE = /gesperrt|sperrung|vollsperrung|unterbrochen|kapatıldı|kapalı|trafiğe kapa|closed|closure/iu;

/** True for a news item about an accident that is not about a closed road or line. */
export const isAccident = (item: { title: string; summary: string }): boolean =>
  ACCIDENT.test(`${item.title} ${item.summary}`) && !CLOSURE.test(item.title);
