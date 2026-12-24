import type { Story } from './editor.ts';
import type { Weather } from './weather.ts';

/**
 * Layout fixtures for `npm run preview -- --sample`: realistic lengths,
 * including a headline and summary at the upper limit, but no real news.
 * The cover is labelled "Tasarım Örneği" so these never pass as an edition.
 */
export const SAMPLE_STORIES: Story[] = [
  {
    category: 'BERLİN',
    kicker: 'Ulaşım',
    topic: 'ulasim',
    headline: 'Ring hattında hafta sonu bakım: S-Bahn seferleri kısmen duruyor',
    title: 'Ring hattında hafta sonu S-Bahn yok',
    hook: 'Hafta sonu Ring hattında S-Bahn yok.',
    visual: { tur: 'takvim', satirlar: [{ zaman: 'Cumartesi', olay: 'Ring kısmen kapalı' }, { zaman: 'Pazar', olay: 'Yedek otobüs' }] },
    narration: 'Cumartesi ve pazar trenler Ring hattının bir bölümünde çalışmayacak, sebebi bakım çalışması. Yerine otobüs seferleri planlanıyor. Yola çıkmadan önce BVG uygulamasına bakın, yolculuğa biraz daha zaman ayırın.',
    summary:
      'Örnek metin: Cumartesi ve pazar günleri Ring hattının bir bölümünde trenler çalışmayacak. Yolcular için yedek otobüs seferleri planlanıyor; sefer bilgisi için BVG uygulamasını kontrol edin.',
    sources: ['rbb24'],
    links: [],
  },
  {
    category: 'ALMANYA',
    kicker: 'Kira',
    topic: 'konut-kira',
    headline: 'Kira artışlarına yeni sınır tartışılıyor',
    title: 'Kira freni uzayabilir',
    visual: { tur: 'soz', kim: 'Federal hükümet', soz: 'Kira freninin süresini uzatmak görüşülüyor' },
    narration: 'Kiracılar için önemli bir gelişme: kira freninin süresi uzayabilir. Federal hükümet düzenlemeyi şu sıralar görüşüyor. Karar Berlin’de milyonlarca kiracıyı doğrudan ilgilendiriyor.',
    summary:
      'Örnek metin: Federal hükümet, büyük şehirlerde kira freninin (Mietpreisbremse) süresini uzatmayı görüşüyor. Düzenleme Berlin’de kiracı olarak yaşayan milyonlarca kişiyi doğrudan ilgilendiriyor.',
    sources: ['tagesschau', 'DW Türkçe'],
    links: [],
  },
  {
    category: 'ALMANYA',
    kicker: 'Vatandaşlık',
    topic: 'goc-oturum',
    headline: 'Vatandaşlık başvurularında bekleme süreleri uzuyor',
    title: 'Vatandaşlıkta bekleme uzuyor',
    narration: 'Bir de vatandaşlık başvurusu yapanlara haber var: bekleme süreleri uzuyor. Pek çok eyalette başvurunun sonuçlanması bir yılı aşıyor. Belgelerinizi eksiksiz vermek süreci hızlandırabilir.',
    summary: 'Örnek metin: Pek çok eyalette başvuruların sonuçlanması bir yılı aşıyor.',
    figure: { value: '14 ay', label: 'ortalama bekleme süresi (örnek)' },
    sources: ['tagesschau'],
    links: [],
  },
  {
    category: 'DÜNYA',
    kicker: 'İklim',
    topic: 'dunya',
    headline: 'Avrupa Birliği ülkeleri yeni iklim hedefi üzerinde uzlaşmaya çok yakın, son karar haftaya',
    summary:
      'Örnek metin: Üye ülkelerin çevre bakanları, 2040 için belirlenecek emisyon hedefi konusunda Brüksel’de bir araya geldi. Uzlaşma sağlanırsa hedef, sanayiden ulaşıma kadar pek çok alanda yeni kuralların temelini oluşturacak.',
    narration: 'Avrupa Birliği’nde gözler yeni iklim hedefinde. Çevre bakanları uzlaşmaya çok yakın, son kararın haftaya çıkması bekleniyor. Sonuç, sanayiden ulaşıma pek çok alanı etkileyecek.',
    sources: ['BBC News', 'DW Türkçe'],
    links: [],
  },
  {
    category: 'DÜNYA',
    kicker: 'Ekonomi',
    topic: 'ekonomi-fiyatlar',
    headline: 'Petrol fiyatları haftaya düşüşle başladı',
    summary: 'Örnek metin: Piyasalardaki dalgalanma akaryakıt fiyatlarına birkaç gün gecikmeyle yansıyabilir.',
    sources: ['BBC News'],
    links: [],
  },
];

/** Offline weather for previews: 3 °C now, rain from 14:00. Clearly a sample, never fetched. */
export const SAMPLE_WEATHER: Weather = {
  isoDate: '2026-12-17',
  when: 'bugün',
  lead: 3,
  leadLabel: 'Şu an',
  icon: 'rain',
  condition: 'Yağmurlu',
  high: 6,
  low: 1,
  wind: 18,
  rainChance: 80,
  hours: [9, 12, 15, 18, 21].map((hour) => ({ hour, temp: hour < 14 ? 3 : 5, icon: hour < 14 ? 'cloudy' : 'rain' })),
  days: [
    { isoDate: '2026-12-18', weekday: 'Cum', icon: 'cloudy', high: 5, low: 0 },
    { isoDate: '2026-12-19', weekday: 'Cmt', icon: 'snow', high: 1, low: -3 },
    { isoDate: '2026-12-20', weekday: 'Paz', icon: 'partly-cloudy-day', high: 2, low: -2 },
  ],
  alerts: [],
};
