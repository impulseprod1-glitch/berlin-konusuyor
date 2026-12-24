import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync } from 'node:fs';
import type { EventPick } from '../src/events/types.ts';

/* The Monday Reel: honest calendar claims, informing texts, and nothing goes out without a yes. */

const store = new Map<string, unknown>();
vi.mock('../src/storage.ts', () => ({
  exists: vi.fn(async (d: string, n: string) => store.has(`${d}/${n}`)),
  loadJson: vi.fn(async (d: string, n: string) => store.get(`${d}/${n}`) ?? null),
  saveJson: vi.fn(async (d: string, n: string, data: unknown) => void store.set(`${d}/${n}`, data)),
  uploadImage: vi.fn(async (_d: string, n: string) => `https://storage/${n}.jpg`),
  uploadVideo: vi.fn(async (_d: string, n: string) => `https://storage/${n}.mp4`),
}));
let sent: { at: number; text: string }[] = [];
vi.mock('../src/commands.ts', () => ({
  commandsBetween: vi.fn(async (from: Date, until: Date) =>
    sent.filter((c) => c.at >= from.getTime() && c.at <= until.getTime()).map((c) => telegram.parseCommand(c.text)).filter(Boolean),
  ),
}));
vi.mock('../src/telegram.ts', async (orig) => ({
  ...(await orig<typeof import('../src/telegram.ts')>()),
  sendMessage: vi.fn(async () => undefined),
  sendVideoFile: vi.fn(async () => undefined),
}));
vi.mock('../src/instagram.ts', async (orig) => ({ ...(await orig<typeof import('../src/instagram.ts')>()), publishReel: vi.fn(async () => 'reel-1') }));
vi.mock('../src/reels/video.ts', async (orig) => ({
  ...(await orig<typeof import('../src/reels/video.ts')>()),
  reelVideo: vi.fn(async () => ({ mp4: Buffer.from('mp4'), cover: Buffer.from('jpg') })),
}));

const telegram = await import('../src/telegram.ts');
const instagram = await import('../src/instagram.ts');
const { loadCurated, reelContent, toReelEvent, varied } = await import('../src/reels/icerik.ts');
const { dueReel, latestReel, reelCode } = await import('../src/reels/plan.ts');
const { buildCalendar, dateLabel } = await import('../src/reels/takvim.ts');
const { trackFor } = await import('../src/reels/video.ts');
const { prepareReel, publishReelIfApproved, reelCaption } = await import('../src/reels/yayin.ts');

const JAN4 = { isoDate: '2027-01-04' };
const NOON = new Date('2027-01-04T11:00:00Z');
const EVENING = new Date('2027-01-04T17:30:00Z');
const messages = () => vi.mocked(telegram.sendMessage).mock.calls.map((c) => c[0]);
const say = (text: string) => void sent.push({ at: Date.now(), text });
const ev = (from: string, until = from, title = 'X') => ({ from, until, title, line: 'l', de: 'd', place: 'p', image: 'i' });
const pick = (date: string, o: Partial<EventPick> = {}, event: Partial<EventPick['event']> = {}): EventPick => ({
  title: `Etkinlik ${date}`, why: 'w', category: 'SAHNE', badges: [], image: 'a.jpg', ...o,
  event: { id: date, title: `E ${date}`, date, venue: 'Velodrom', url: 'https://example.org', source: 'elle', ...event },
});

beforeEach(() => {
  store.clear();
  sent = [];
  vi.clearAllMocks();
});

describe('calendar', () => {
  it('shows the approved January: 13 taken days, month starting on a Friday', () => {
    const cal = buildCalendar(loadCurated('2027-01-04')!.events, '2027-01-04');
    expect([cal.cells.length, cal.cells[0]!.column, cal.rows, cal.takenDays]).toEqual([31, 4, 5, 13]);
    expect(cal.headline).toEqual(['Ocak ayının', '13 günü dolu.']);
    expect(cal.closing).toEqual(['Üç etkinlik,', '13 gün.']);
    expect(cal.origins.map((i) => cal.cells[i]!.label)).toEqual(['15', '27', '29']);
  });

  it('shows five weeks from Monday when an event lies in the next month', () => {
    const cal = buildCalendar([ev('2027-01-27'), ev('2027-01-30', '2027-02-02')], '2027-01-25');
    expect([cal.cells[0]!.isoDate, cal.cells.length]).toEqual(['2027-01-25', 35]);
    expect(cal.cells.find((c) => c.isoDate === '2027-02-01')!.label).toBe('1 Şub');
    expect(cal.headline).toEqual(['Bu haftanın', '2 etkinliği.']);
    expect(cal.closing).toEqual(['İki etkinlik,', '5 gün.']);
  });

  it('counts a shared day once and gives each event its own cell where possible', () => {
    const cal = buildCalendar([ev('2027-01-12'), ev('2027-01-12', '2027-01-13'), ev('2027-01-12')], '2027-01-11');
    expect(cal.takenDays).toBe(2);
    expect(cal.origins.map((i) => cal.cells[i]!.label)).toEqual(['12', '13', '12']);
  });

  it('writes date labels', () => {
    expect(dateLabel(ev('2027-01-15', '2027-01-24'))).toEqual({ days: '15–24', month: 'Ocak' });
    expect(dateLabel(ev('2027-01-30', '2027-02-02'))).toEqual({ days: '30–2', month: 'Oca–Şub' });
  });
});

describe('content', () => {
  it('has only valid hand-written weeks, all on Mondays', () => {
    for (const f of readdirSync(new URL('../assets/etkinlik/reels/', import.meta.url))) {
      const day = f.replace('.json', '');
      expect(() => buildCalendar(loadCurated(day)!.events, day)).not.toThrow();
      expect(latestReel(day)).toEqual({ isoDate: day });
    }
  });

  it('keeps the model’s line only when it informs', () => {
    const p = pick('2027-01-12', {}, { time: '19:30' });
    const draft = { id: 1, title: 'Kısa ad', line: 'Vals ve dev bir orkestra.', de: 'Walzer mit großem Orchester.' };
    expect(toReelEvent(p, '2027-01-11', draft)).toMatchObject({ title: 'Kısa ad', line: draft.line, de: draft.de, place: 'Velodrom, 19.30' });
    for (const line of ['Bu geceyi kaçırma.', 'Hazır mısın?', 'Haydi Velodroma.', 'Gel, izle.', 'Bilet 20 euro.', 'x'.repeat(80), '']) {
      expect(toReelEvent(p, '2027-01-11', { ...draft, line })).toMatchObject({ line: 'Sahne gösterisi.', de: 'Auf der Bühne.' });
    }
    expect(toReelEvent(p, '2027-01-11', { ...draft, line: 'Genç dansçılar sahnede.' }).line).toBe('Genç dansçılar sahnede.');
  });

  it('starts a running event on the Monday', () => {
    expect(toReelEvent(pick('2027-01-01', {}, { endDate: '2027-01-14' }), '2027-01-11')).toMatchObject({ from: '2027-01-11', until: '2027-01-14' });
  });

  it('prefers different categories', () => {
    const picks = [pick('2027-01-11'), pick('2027-01-12'), pick('2027-01-13', { category: 'MÜZİK' }), pick('2027-01-14', { category: 'ÇOCUK' })];
    expect(varied(picks, 3).map((p) => p.event.date)).toEqual(['2027-01-11', '2027-01-13', '2027-01-14']);
  });

  it('takes Thursday’s events that are still ahead, with plain lines if Claude fails', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'x');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 400 })));
    store.set('etkinlik-2027-01-07/manifest', { picks: [pick('2027-01-09'), pick('2027-01-11', {}, { endDate: '2027-03-30' }), pick('2027-01-12'), pick('2027-01-13'), pick('2027-01-14')] });
    const content = await reelContent({ isoDate: '2027-01-11' }, NOON);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    expect(content.events.map((e) => e.from)).toEqual(['2027-01-12', '2027-01-13', '2027-01-14']);
    expect(content.warnings[0]).toContain('hazır metinle');
  });

  it('starts with the approved track and then alternates', () => {
    expect(['2027-01-04', '2027-01-11', '2027-01-18'].map((d) => trackFor(d).parca)).toEqual(['vibrafon', 'islik-piyano', 'vibrafon']);
  });

  it('writes a caption without an invitation', () => {
    const text = reelCaption(loadCurated('2027-01-04')!, '2027-01-04');
    expect(text).toContain('Ocak ayının 13 günü dolu.');
    expect(text).toContain('15–24 Ocak: Grüne Woche, Messe Berlin, 10.00–18.00');
  });
});

describe('approval', () => {
  it('has its own command that never mixes with a feed post', () => {
    expect(reelCode(JAN4)).toBe('R0104');
    expect(telegram.verdictCommand('approve', 'R0104')).toBe('/okR0104');
    for (const t of ['/okR0104', '/okr0104@berlin_bot', 'ok r0104']) expect(telegram.parseCommand(t)).toEqual({ type: 'carousel', action: 'approve', code: 'R0104' });
    expect(telegram.parseCommand('/noR0104')).toEqual({ type: 'carousel', action: 'cancel', code: 'R0104' });
    expect(telegram.parseCommand('/ok0104')).toBeNull();
  });

  it('sends the video once and posts nothing by itself', async () => {
    await prepareReel(JAN4, NOON);
    await prepareReel(JAN4, NOON);
    expect(telegram.sendVideoFile).toHaveBeenCalledTimes(1);
    expect(messages()[0]).toContain('Yayınla: /okR0104');
    expect(messages()[0]).toContain('18:30, 19:10, 20:10, 21:40');
    expect(instagram.publishReel).not.toHaveBeenCalled();
  });

  it('treats silence as no and says so once', async () => {
    await prepareReel(JAN4, NOON);
    await publishReelIfApproved(JAN4, EVENING);
    await publishReelIfApproved(JAN4, EVENING);
    expect(instagram.publishReel).not.toHaveBeenCalled();
    expect(messages().filter((m) => m.includes('onayını bekliyor'))).toHaveLength(1);
  });

  it('posts once after a yes', async () => {
    await prepareReel(JAN4, NOON);
    say('/okR0104');
    await publishReelIfApproved(JAN4, EVENING);
    await publishReelIfApproved(JAN4, EVENING);
    expect(instagram.publishReel).toHaveBeenCalledTimes(1);
    expect(instagram.publishReel).toHaveBeenCalledWith('https://storage/takvim.mp4', expect.stringContaining('Grüne Woche'), 'https://storage/kapak.jpg');
  });

  it('lets the last word count and ignores another Reel’s yes', async () => {
    await prepareReel(JAN4, NOON);
    say('/okR0104');
    say('/noR0104');
    say('/okR0111');
    await publishReelIfApproved(JAN4, EVENING);
    expect(instagram.publishReel).not.toHaveBeenCalled();
  });

  it('does not try again by itself after an unclear failure', async () => {
    await prepareReel(JAN4, NOON);
    say('/okR0104');
    vi.mocked(instagram.publishReel).mockRejectedValueOnce(new Error('socket'));
    await expect(publishReelIfApproved(JAN4, EVENING)).rejects.toThrow('Profile bak');
    await publishReelIfApproved(JAN4, EVENING);
    expect(instagram.publishReel).toHaveBeenCalledTimes(1);
  });

  it('is due only on its Monday', () => {
    expect(dueReel('prepare', NOON)).toEqual(JAN4);
    expect(dueReel('publish', NOON)).toBeNull();
    expect(dueReel('publish', EVENING)).toEqual(JAN4);
    expect(dueReel('publish', new Date('2027-01-05T17:30:00Z'))).toBeNull();
    expect(dueReel('publish', new Date('2026-12-28T17:30:00Z'))).toBeNull();
  });
});
