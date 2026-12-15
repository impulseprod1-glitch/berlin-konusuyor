import type { EventPick } from './types.ts';

/**
 * Layout fixtures for `npm run events-preview -- --sample`: realistic lengths,
 * one title at the upper limit, but no real events (every "why" says Örnek).
 */
export function sampleEventPicks(from: string): EventPick[] {
  const day = (n: number) => new Date(Date.parse(`${from}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const ev = (o: Partial<EventPick['event']> & { title: string; date: string; venue: string }): EventPick['event'] => ({ id: 'x', url: 'https://example.org', source: 'elle', ...o });
  return [
    {
      title: 'Gendarmenmarkt Noel Pazarı',
      why: 'Örnek: Sıcak şarap yerine sıcak elma suyu, akşam ışıklarıyla meydan.',
      category: 'PAZAR/FESTİVAL',
      badges: ['Çocuklarla'],
      priceLabel: "€2'den",
      event: ev({ title: 'WeihnachtsZauber Gendarmenmarkt', date: day(-20), endDate: day(15), venue: 'Gendarmenmarkt', district: 'Mitte', source: 'açık veri', credit: 'Kaynak: Senatsverwaltung WEB (CC BY)' }),
    },
    {
      title: 'Şehitlik Camii kış kermesi',
      why: 'Örnek: Ev yapımı börek, kitap standı ve çocuk atölyesi bir arada.',
      category: 'TOPLULUK',
      badges: ['Ücretsiz', 'Çocuklarla', 'Türkçe'],
      priceLabel: 'Ücretsiz',
      event: ev({ title: 'Kermes', date: day(2), time: '11:00', venue: 'Şehitlik Camii', district: 'Neukölln', price: 0 }),
    },
    {
      title: 'Ballhaus Naunynstraße’de Türkçe–Almanca yeni oyun: göç, aile ve üç kuşağın uzun hikâyesi',
      why: 'Örnek: İki dilli sahneleme, Almanca üst yazı; oyun sonrası söyleşi var.',
      category: 'SAHNE',
      badges: ['Türkçe'],
      priceLabel: "€14'ten",
      event: ev({ title: 'Premiere', date: day(3), time: '19:30', venue: 'Ballhaus Naunynstraße', district: 'Kreuzberg', price: 14, source: 'web' }),
    },
    {
      title: 'Bir Türk sanatçının Berlin konseri',
      why: 'Örnek: Yeni albümün şarkıları ve eski klasikler, yaklaşık iki saat.',
      category: 'MÜZİK',
      badges: ['Türkçe'],
      priceLabel: "€45'ten",
      event: ev({ title: 'Konzert', date: day(3), time: '20:00', venue: 'Huxleys Neue Welt', district: 'Neukölln', price: 45, source: 'Ticketmaster' }),
    },
    {
      title: 'Babylon’da Türk filmleri akşamı',
      why: 'Örnek: Almanca altyazılı iki film; gösterim sonrası yönetmenle söyleşi.',
      category: 'FİLM',
      badges: ['Türkçe'],
      priceLabel: "€9'dan",
      event: ev({ title: 'Türkische Filmtage', date: day(4), time: '18:00', venue: 'Babylon', district: 'Mitte', price: 9 }),
    },
  ];
}
