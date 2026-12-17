import { describe, expect, it } from 'vitest';
import { alertKey, alertToPost } from '../src/alerts.ts';
import { assemble, type Parts } from '../src/narration.ts';
import { alertStoryHtml, degrees, pickWeatherPhoto, tempColor, weatherHtml } from '../src/render/hava.ts';
import { applyCommands, parseCommand } from '../src/telegram.ts';
import { zonedTime } from '../src/time.ts';
import {
  alertWindow,
  buildForecast,
  dominantIcon,
  fetchWeather,
  relevantAlerts,
  spokenDegrees,
  weatherSpeech,
  type BrightSkyAlert,
  type BrightSkyRecord,
  type Weather,
} from '../src/weather.ts';

/** Hourly Bright Sky records for `days` days from 2026-12-10, Berlin time. */
function records(days = 6): BrightSkyRecord[] {
  const out: BrightSkyRecord[] = [];
  for (let d = 0; d < days; d++) {
    for (let h = 0; h < 24; h++) {
      const iso = `2026-12-${String(10 + d).padStart(2, '0')}`;
      out.push({
        timestamp: zonedTime(iso, h, 0).toISOString(),
        temperature: -4 + d + 6 * Math.sin(((h - 8) / 24) * Math.PI * 2) * (h >= 8 && h <= 20 ? 1 : 0.3),
        icon: d === 1 && h >= 8 && h <= 20 && h % 2 ? 'snow' : h >= 8 && h <= 20 ? 'partly-cloudy-day' : 'clear-night',
        wind_speed: 10 + (h === 15 ? 4.4 : 0),
        precipitation_probability: h === 18 ? 23 : 5,
      });
    }
  }
  return out;
}

const alert = (o: Partial<BrightSkyAlert>): BrightSkyAlert => ({
  alert_id: 'a1',
  status: 'actual',
  category: 'met',
  severity: 'moderate',
  event_en: 'black ice',
  onset: '2026-12-10T22:00:00+01:00',
  expires: '2026-12-11T10:00:00+01:00',
  ...o,
});

describe('forecast', () => {
  it('summarises the day, the strip hours and the next five days', () => {
    const w = buildForecast(records(), '2026-12-10', 7);
    expect(w.leadLabel).toBe('Saat 07:00');
    expect(w.high).toBeGreaterThan(w.low);
    expect(w.wind).toBe(14);
    expect(w.rainChance).toBe(20);
    expect(w.hours.map((h) => h.hour)).toEqual([9, 12, 15, 18, 21]);
    expect(w.days.map((d) => d.weekday)).toEqual(['Cum', 'Cmt', 'Paz', 'Pzt', 'Sal']);
    // Snow in half the daytime hours outweighs the clouds.
    expect(w.days[0]!.icon).toBe('snow');
    expect(Object.is(w.low, -0)).toBe(false);
  });

  it('uses the high as the big number for tomorrow', () => {
    const w = buildForecast(records(), '2026-12-11');
    expect(w.lead).toBe(w.high);
    expect(w.leadLabel).toBe('Gündüz');
  });

  it('refuses a day without enough hours', () => {
    expect(() => buildForecast(records().slice(0, 10), '2026-12-10')).toThrow(/no full forecast/);
  });

  it('weights wet weather over clear hours, night icons count as day', () => {
    expect(dominantIcon(['clear-day', 'clear-day', 'rain'])).toBe('rain');
    expect(dominantIcon(['clear-night', 'clear-night', 'cloudy'])).toBe('clear-day');
  });

  it('fetches forecast and warnings, and survives a broken warning feed', async () => {
    const fake = (async (url: string) => {
      if (String(url).includes('/alerts')) return new Response('nope', { status: 500 });
      return Response.json({ weather: records() });
    }) as typeof fetch;
    const w = await fetchWeather({ isoDate: '2026-12-10', when: 'bugün', from: new Date('2026-12-10T06:30:00Z'), leadHour: 7, fetchImpl: fake });
    expect(w.alerts).toEqual([]);
    expect(w.days).toHaveLength(5);
  });
});

describe('warnings', () => {
  const from = new Date('2026-12-10T06:30:00Z');

  it('maps DWD events to Turkish, most severe first, one per kind', () => {
    const list = relevantAlerts(
      [
        alert({ alert_id: 'f', severity: 'minor', event_en: 'frost' }),
        alert({ alert_id: 'i', severity: 'moderate', event_en: 'BLACK ICE', headline_de: 'Amtliche WARNUNG vor GLÄTTE' }),
        alert({ alert_id: 'i2', severity: 'minor', event_en: 'slippery roads' }),
        alert({ alert_id: 't', severity: 'severe', event_en: 'HEAVY THUNDERSTORM with HAIL' }),
      ],
      '2026-12-10',
      from,
    );
    expect(list.map((a) => [a.title, a.level])).toEqual([
      ['Gök gürültülü fırtına uyarısı', 3],
      ['Buzlanma uyarısı', 2],
      ['Don uyarısı', 1],
    ]);
    expect(list[1]!.headline).toBe('Amtliche WARNUNG vor GLÄTTE');
  });

  it('drops test messages, health warnings, expired ones and those starting after the day', () => {
    const list = relevantAlerts(
      [
        alert({ alert_id: 'x', status: 'test' }),
        alert({ alert_id: 'h', category: 'health', event_en: 'UV' }),
        alert({ alert_id: 'old', expires: '2026-12-10T06:00:00Z' }),
        alert({ alert_id: 'late', onset: '2026-12-12T08:00:00+01:00', expires: null }),
      ],
      '2026-12-10',
      from,
    );
    expect(list).toEqual([]);
  });

  it('names the day of a window only when it is not the slide’s day', () => {
    expect(alertWindow('2026-12-10T22:00:00+01:00', '2026-12-11T10:00:00+01:00', '2026-12-10')).toBe('22:00 – Cuma 10:00');
    expect(alertWindow('2026-12-10T14:00:00+01:00', null, '2026-12-10')).toBe('14:00 itibarıyla');
  });

  it('posts level 3+ only, one story per kind and day', () => {
    const list = relevantAlerts([alert({ severity: 'moderate' })], '2026-12-10', from);
    expect(alertToPost(list)).toBeUndefined();
    expect(alertToPost(list, 2)?.title).toBe('Buzlanma uyarısı');
    expect(alertKey('2026-12-10', { title: 'Gök gürültülü fırtına uyarısı' })).toBe('uyari-2026-12-10-gok-gurultulu-firtina-uyarisi');
  });

  it('has a stop word of its own that editions ignore', () => {
    expect(parseCommand('/uyari_iptal')).toEqual({ type: 'alert-cancel' });
    expect(parseCommand('uyarı iptal')).toEqual({ type: 'alert-cancel' });
    expect(applyCommands([{ type: 'alert-cancel' }], 5)).toEqual({ cancelled: false, removed: [] });
  });
});

const sample: Weather = {
  isoDate: '2026-12-10',
  when: 'bugün',
  lead: -2,
  leadLabel: 'Saat 07:00',
  icon: 'partly-cloudy-day',
  condition: 'Parçalı bulutlu',
  high: 2,
  low: -4,
  wind: 14,
  rainChance: 20,
  hours: [9, 12, 15, 18, 21].map((hour) => ({ hour, temp: 0, icon: 'cloudy' as const })),
  days: ['Cum', 'Cmt', 'Paz', 'Pzt', 'Sal'].map((weekday, i) => ({ isoDate: '', weekday, icon: 'rain' as const, high: i, low: -i })),
  alerts: [],
};
const ice = relevantAlerts([alert({})], '2026-12-10', new Date('2026-12-10T06:30:00Z'))[0]!;

describe('speech', () => {
  it('reads minus degrees as words and adds a real warning', () => {
    expect(spokenDegrees(-4)).toBe('eksi 4');
    expect(weatherSpeech(sample)).toBe('Berlin’de bugün hava parçalı bulutlu; en yüksek 2, en düşük eksi 4 derece.');
    expect(weatherSpeech({ ...sample, when: 'yarın', alerts: [ice] })).toBe(
      'Yarın Berlin’de hava parçalı bulutlu; en yüksek 2, en düşük eksi 4 derece. Meteoroloji buzlanma uyarısı yaptı.',
    );
  });

  it('puts the weather slide right after the cover and keeps it when stories are dropped', () => {
    const s = (n: number) => ({ jpeg: Buffer.from([n]), clips: [] });
    const parts: Parts = { cover: s(0), weather: s(9), stories: [s(1), s(2)], outro: { text: 'o', wav: Buffer.alloc(0), seconds: 1 } };
    expect(assemble(parts, 1).map((x) => x.jpeg[0])).toEqual([0, 9, 1]);
  });
});

describe('slides', () => {
  it('uses a real minus and never "-0"', () => {
    expect(degrees(-4)).toBe('−4°');
    expect(degrees(0)).toBe('0°');
  });

  it('shows the strip without a warning, the warning card instead of it with one', () => {
    const plain = weatherHtml(sample, '07:30');
    expect(plain).toContain('class="hours"');
    expect(plain).toContain('Kaynak: Deutscher Wetterdienst');
    const warned = weatherHtml({ ...sample, alerts: [ice] }, '07:30');
    expect(warned).not.toContain('class="hours"');
    expect(warned).toContain('Buzlanma uyarısı');
    expect(warned).toContain('22:00 – Cuma 10:00');
  });

  it('escapes DWD text on the warning story', () => {
    expect(alertStoryHtml({ ...ice, headline: '<b>GLÄTTE</b>' }, '2026-12-10', '12:00')).toContain('&lt;b&gt;GLÄTTE');
  });

  it('picks snow photos for snow and no winter photos in warm weather', () => {
    const files = ['snowy-street.jpg', 'canal-view-in-winter.jpg', 'rain-puddle.jpg', 'street-with-autumn-leaves.jpg'];
    expect(pickWeatherPhoto({ icon: 'snow', high: 0, isoDate: '2026-12-10' }, files)).toBe('hava-cevre/snowy-street.jpg');
    expect(pickWeatherPhoto({ icon: 'rain', high: 8, isoDate: '2026-12-10' }, files)).toBe('hava-cevre/rain-puddle.jpg');
    expect(pickWeatherPhoto({ icon: 'clear-day', high: 25, isoDate: '2026-06-10' }, files)).toBe('hava-cevre/street-with-autumn-leaves.jpg');
  });

  it('colours cold blue and warm orange', () => {
    expect(tempColor(-20)).toBe('rgb(111,134,255)');
    expect(tempColor(35)).toBe('rgb(255,118,66)');
  });
});
