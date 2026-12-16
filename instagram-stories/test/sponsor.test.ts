import { describe, expect, it } from 'vitest';
import { parseSponsors, sponsorFor } from '../src/sponsor.ts';
import { sponsorRow } from '../src/check.ts';

const booking = (over: Record<string, unknown> = {}) => ({
  marka: 'Örnek',
  mesaj: 'Kısa bir mesaj.',
  logo: 'ornek.svg',
  baslangic: '2026-12-10',
  bitis: '2026-12-16',
  ...over,
});
const parse = (sponsorlar: unknown[], logos = ['ornek.svg', 'diger.png']) =>
  parseSponsors({ sponsorlar }, (f) => logos.includes(f));

describe('sponsors', () => {
  it('picks the booking for the edition date and slot', () => {
    const { sponsors, problems } = parse([booking({ bulten: 'aksam' })]);
    expect(problems).toEqual([]);
    expect(sponsorFor({ isoDate: '2026-12-10', slot: 'aksam' }, sponsors)?.marka).toBe('Örnek');
    expect(sponsorFor({ isoDate: '2026-12-16', slot: 'sabah' }, sponsors)).toBeUndefined();
    expect(sponsorFor({ isoDate: '2026-12-17', slot: 'aksam' }, sponsors)).toBeUndefined();
  });

  it('drops a booking whose campaign photo is missing', () => {
    const kampanyalar = [{ vurgu: '4,90 €', gorsel: 'diger.png', yer: 'Prag' }, { vurgu: '5,90 €', gorsel: 'yok.jpg' }];
    const { sponsors, problems } = parse([booking({ kampanyalar })]);
    expect(sponsors).toEqual([]);
    expect(problems).toEqual(['Örnek: görsel dosyası yok: assets/sponsor/yok.jpg']);
  });

  it('runs on both editions by default', () => {
    const { sponsors } = parse([booking()]);
    expect(sponsorFor({ isoDate: '2026-12-12', slot: 'sabah' }, sponsors)).toBeDefined();
    expect(sponsorFor({ isoDate: '2026-12-12', slot: 'aksam' }, sponsors)).toBeDefined();
  });

  it('drops bookings with a missing logo, reversed dates or a too long message', () => {
    const { sponsors, problems } = parse([
      booking({ logo: 'yok.png' }),
      booking({ marka: 'Ters', baslangic: '2026-12-20' }),
      booking({ marka: 'Uzun', mesaj: 'x'.repeat(141) }),
    ]);
    expect(sponsors).toEqual([]);
    expect(problems).toHaveLength(3);
  });

  it('accepts a campaign and rejects a malformed code or colour', () => {
    const ok = parse([booking({ kampanya: { ust: 'TÜRKİYE', vurgu: '5,90 €', kod: 'BERLIN10', renk: '#C60C30' } })]);
    expect(ok.problems).toEqual([]);
    expect(ok.sponsors[0]?.kampanya?.vurgu).toBe('5,90 €');
    const bad = parse([booking({ kampanya: { vurgu: '5,90 €', kod: 'berlin 10', renk: 'red' } })]);
    expect(bad.sponsors).toEqual([]);
    expect(bad.problems).toHaveLength(2);
  });

  it('shows neither of two bookings that clash on the same edition', () => {
    const { sponsors, problems } = parse([
      booking(),
      booking({ marka: 'Diğer', logo: 'diger.png', baslangic: '2026-12-15', bitis: '2026-12-20', bulten: 'sabah' }),
    ]);
    expect(sponsors).toEqual([]);
    expect(problems).toEqual(['Örnek ve Diğer aynı bültene çakışıyor']);
  });

  it('allows a morning and an evening sponsor in the same week', () => {
    const { sponsors } = parse([booking({ bulten: 'sabah' }), booking({ marka: 'Diğer', logo: 'diger.png', bulten: 'aksam' })]);
    expect(sponsors).toHaveLength(2);
  });

  it('reports bookings in the connection check', () => {
    expect(sponsorRow(parse([]), '2026-12-12').detail).toBe('Tanımlı sponsor yok.');
    expect(sponsorRow(parse([booking()]), '2026-12-12').detail).toContain('bugün: Örnek');
    expect(sponsorRow(parse([booking({ logo: 'yok.png' })]), '2026-12-12').status).toBe('warn');
  });
});

describe('weekly campaigns', () => {
  it('rotates by booking week and carries the campaign message', async () => {
    const { withWeeklyCampaign, bookingWeek } = await import('../src/sponsor.ts');
    const [s] = parse([
      {
        marka: 'Örnek', mesaj: 'Genel', logo: 'ornek.svg', baslangic: '2026-12-09', bitis: '2027-03-01',
        kampanyalar: [{ vurgu: 'A', mesaj: 'Birinci' }, { vurgu: 'B' }],
      },
    ]).sponsors;
    expect(bookingWeek('2026-12-09', '2026-12-15')).toBe(0);
    expect(bookingWeek('2026-12-09', '2026-12-16')).toBe(1);
    expect(withWeeklyCampaign(s!, '2026-12-10')).toMatchObject({ kampanya: { vurgu: 'A' }, mesaj: 'Birinci' });
    expect(withWeeklyCampaign(s!, '2026-12-17')).toMatchObject({ kampanya: { vurgu: 'B' }, mesaj: 'Genel' });
    expect(withWeeklyCampaign(s!, '2026-12-24').kampanya?.vurgu).toBe('A');
    expect(sponsorFor({ isoDate: '2026-12-17', slot: 'sabah' }, [s!])?.kampanya?.vurgu).toBe('B');
  });
});
