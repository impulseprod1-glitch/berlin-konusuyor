/*
 * Haber süzgeci of the site: which items may appear and which words may not.
 * Pure functions, so they can be tested without feeds or API keys
 * (instagram-stories/test/site-suzgec.test.ts). The word list and the rules
 * on tone follow instagram-stories/src/wording.ts.
 */

export const WORDING_RULE = `"İslamcı", "İslamist", "İslami terör", "radikal İslam", "siyasal İslam", "cihatçı", "İslam Devleti" ve benzeri, şiddeti ya da siyaseti İslam'la ilişkilendiren ifadeleri hiçbir metinde kullanma; kaynak böyle yazsa da (Almanca "Islamist", "Dschihadist", "Islamischer Staat"). Bunun yerine örgütün adını ver (IŞİD için "DEAŞ") ya da "saldırgan", "şüpheli", "aşırılıkçı", "terör örgütü" gibi dine atıf yapmayan ifadeler kullan.`;

export const STANCE_RULE = `Tarafsızlık: hiçbir parti, hükümet ya da savaşan taraf için övgü ya da yergi yazma; tartışmalı sözü sahibine bağla. Türkiye'yi, Türk milletini ve Almanya'daki Türkleri küçülten, suçlayan ya da genelleyen ifadeler kullanma; kaynağın Türkiye hakkındaki olumsuz sıfatını ve yorumunu aktarma. "Erdoğan rejimi", "Türk rejimi" gibi ifadeler yerine "Türkiye hükümeti" ya da kurumun adını yaz. Türkiye'ye yönelik bir eleştiri haberin konusuysa kimin eleştirdiğini söyle, Türkiye'nin yanıtı kaynakta varsa mutlaka yaz. Olguyu değiştirme, eksik bırakarak yanlış izlenim verme.`;

const LOADED_TERMS = [
  /islamci/, /islamist/, /islami\s*(teror|terror|asiri|militan|radikal|cihat)/, /radikal\s*islam/, /siyasal\s*islam/,
  /politik\s*islam/, /militan\s*islam/, /cihatci|cihadci|cihadist|cihatist|dschihadist/, /islamofasi/, /islam(i)?\s*devlet/, /islamischer\s*staat/,
  /(erdogan|turk|turkiye|ankara)('?[a-z]{1,4})?\s*rejimi/, /erdogan-?regime/, /diktator\s*erdogan/,
];

export function hasLoadedTerm(text) {
  const folded = String(text ?? '').toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/’/g, "'");
  return LOADED_TERMS.some((p) => p.test(folded));
}

/** Drops every item whose visible text still carries one of those words. */
export function withoutLoadedTerms(articles) {
  return articles.filter((a) => {
    // Without a Turkish title the site shows the original, whatever its language.
    const original = a.lang === 'tr' || !a.title_tr ? `${a.title} ${a.description}` : '';
    if (!hasLoadedTerm([a.title_tr, a.summary_tr, original].join(' '))) return true;
    console.log(`    🚫 Yasaklı ifade, haber çıkarıldı: ${a.title_tr || a.title}`);
    return false;
  });
}

export const LIMITS = { max: 20, min: 6, worldMax: 4, worldImportance: 6, importance: 3 };

/**
 * The items worth a place on the page, in their given order. Individual
 * accidents and crimes never pass, not even to fill a thin day. World news
 * passes when it is important, a few items at most. Items the editor has not
 * judged (no API key, failed call) pass.
 */
export function selectNews(articles, limits = LIMITS) {
  const allowed = articles.filter((a) => a.incident !== true);
  const byImportance = (list) => [...list].sort((a, b) => (b.importance ?? 5) - (a.importance ?? 5));
  const world = new Set(
    byImportance(allowed.filter((a) => a.scope === 'dunya' && a.relevant !== false && (a.importance ?? 0) >= limits.worldImportance)).slice(0, limits.worldMax),
  );
  const good = allowed.filter((a) => (a.scope === 'dunya' ? world.has(a) : a.relevant !== false && (a.importance ?? 5) >= limits.importance));
  const chosen = new Set(byImportance(good).slice(0, limits.max));
  if (chosen.size < limits.min) {
    for (const a of byImportance(allowed.filter((x) => x.relevant !== false))) {
      if (chosen.size >= limits.min) break;
      chosen.add(a);
    }
  }
  return articles.filter((a) => chosen.has(a));
}
