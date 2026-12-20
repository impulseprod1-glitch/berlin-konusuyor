/*
 * Words the page never uses. "İslamcı", "İslamist", "İslami terör" and their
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
];

export const WORDING_RULE = `- "İslamcı", "İslamist", "İslami terör", "radikal İslam", "siyasal İslam", "cihatçı", "İslam Devleti" ve benzeri, şiddeti ya da siyaseti İslam'la ilişkilendiren ifadeleri hiçbir haberde kullanma; kaynak böyle yazsa da (Almanca "Islamist", "islamistisch", "Dschihadist", "Islamischer Staat"). Bunun yerine somut ol: örgütün adını ver (IŞİD için "DEAŞ"), ya da "saldırgan", "şüpheli", "aşırılıkçı", "terör örgütü" gibi dine atıf yapmayan ifadeler kullan.`;

function fold(text: string): string {
  return text.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
}

/** The loaded terms found in a text, empty when it is clean. */
export function loadedTerms(text: string): string[] {
  const folded = fold(text);
  return PATTERNS.map((p) => folded.match(p)?.[0]).filter((m): m is string => m !== undefined);
}
