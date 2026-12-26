import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EventPick } from '../src/events/types.ts';

/* Reels: honest calendar claims, informing texts, checked news, and posting unless stopped. */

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
vi.mock('../src/reels/haber.ts', async (orig) => ({ ...(await orig<typeof import('../src/reels/haber.ts')>()), newsReel: vi.fn(async () => SAMPLE()) }));
vi.mock('../src/reels/haberVideo.ts', async (orig) => ({
  ...(await orig<typeof import('../src/reels/haberVideo.ts')>()),
  newsVideo: vi.fn(async () => ({ mp4: Buffer.from('mp4'), cover: Buffer.from('jpg'), seconds: 30, warnings: [] })),
}));
vi.mock('../src/reels/video.ts', async (orig) => ({
  ...(await orig<typeof import('../src/reels/video.ts')>()),
  reelVideo: vi.fn(async () => ({ mp4: Buffer.from('mp4'), cover: Buffer.from('jpg') })),
}));

const telegram = await import('../src/telegram.ts');
const instagram = await import('../src/instagram.ts');
const { loadCurated, reelContent, toReelEvent, varied } = await import('../src/reels/icerik.ts');
const { dueReel, latestReel, reelCode, reelKind, showsGerman } = await import('../src/reels/plan.ts');
const { loadReady } = await import('../src/reels/hazir.ts');
const { buildCalendar, dateLabel } = await import('../src/reels/takvim.ts');
const { trackFor } = await import('../src/reels/video.ts');
const { reelCaption, soundsGeneric } = await import('../src/reels/aciklama.ts');
const { prepareReel, publishDueReel, reelPreviewText } = await import('../src/reels/yayin.ts');

const { checkDraft, newsCaption, openedPages, outlet, SAMPLE_NEWS } = await import('../src/reels/haber.ts');
const { timedScenes } = await import('../src/reels/haberVideo.ts');
const SAMPLE = () => SAMPLE_NEWS;

const JAN4 = { isoDate: '2027-01-04' };
const JAN11 = { isoDate: '2027-01-11' };
const MONDAY = new Date('2027-01-11T17:30:00Z');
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
    const draft = { id: 1, title: 'Kısa ad', line: 'Vals ve dev bir orkestra.', de: 'Walzer mit großem Orchester.', detail: '' };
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

  it('names the week or both months in the first line', () => {
    const first = (events: ReturnType<typeof ev>[], day: string) => reelCaption({ events, warnings: [], keys: [], checkedOn: day }, day).split('\n')[0];
    expect(first([ev('2027-01-12', undefined, 'A'), ev('2027-01-13', undefined, 'B')], '2027-01-11')).toBe("Berlin'de bu hafta: A ve B.");
    expect(first([ev('2027-01-26', undefined, 'A'), ev('2027-02-05', undefined, 'B')], '2027-01-25')).toBe("Berlin'de Ocak ve Şubat 2027 etkinlikleri: A ve B.");
  });

  it('drops caption sentences that sound machine-made', () => {
    const p = pick('2027-01-12');
    const draft = { id: 1, title: 'A', line: 'Yeni bir oyun.', de: 'Ein neues Stück.', detail: 'Üç kuşağın göç hikâyesi. Oyundan sonra yönetmenle söyleşi var.' };
    expect(toReelEvent(p, '2027-01-11', draft).detail).toBe(draft.detail);
    for (const detail of ['Unutulmaz bir gece.', 'Sadece bir konser değil, aynı zamanda bir buluşma.', 'Müzik tutkunları için.', 'Eşsiz bir deneyim', 'Oyun başlıyor!', 'Bilet 20 euro.']) {
      expect(toReelEvent(p, '2027-01-11', { ...draft, detail }).detail).toBeUndefined();
    }
    expect(soundsGeneric('Bisikletçiler ahşap pistte yarışıyor.')).toBe(false);
  });

  it('starts with the approved track and then alternates', () => {
    expect(['2027-01-04', '2027-01-11', '2027-01-18'].map((d) => trackFor(d).parca)).toEqual(['vibrafon', 'islik-piyano', 'vibrafon']);
  });

  it('writes a caption without an invitation', () => {
    const text = reelCaption(loadCurated('2027-01-04')!, '2027-01-04');
    // The first line carries what people search for.
    expect(text.split('\n')[0]).toBe("Berlin'de Ocak 2027 etkinlikleri: Grüne Woche, André Rieu ve Sixdays Berlin.");
    expect(text).toContain('📍 Grüne Woche, 15–24 Ocak, Messe Berlin, 10.00–18.00');
    expect(text.match(/#/g)!.length).toBeLessThanOrEqual(5);
  });
});

describe('news', () => {
  const items = [{ id: 'n1', source: 'rbb24', region: 'BERLIN' as const, title: 'BVG: Ticket kostet 4,70 Euro', summary: 'Ab 1. Februar gilt der neue Preis.', link: 'https://www.rbb24.de/a', publishedAt: '2027-01-08T10:00:00Z' }];
  const pages = [{ url: 'https://www.tagesspiegel.de/b', text: 'Der Einzelfahrschein kostet ab dem\n1. Februar 4,70 Euro, bisher waren es 4,00 Euro. Schalter öffnen um 18:30 Uhr.' }];
  const scene = (o = {}) => ({ big: '4,70 €', line: 'Berlin’de tek yön bilet 1 Şubat gününden itibaren 4,70 euro.', de: 'Einzelticket kostet ab 1. Februar 4,70 Euro.', photo: 'metro', topic: 'ulasim' as const, ...o });
  const draft = (o = {}) => ({
    sourceIds: ['n1'], category: 'BERLİN' as const, headline: 'Berlin’de bilet 4,70 euro', scenes: [scene(), scene(), scene(), scene()],
    caption: `Berlin'de BVG bilet fiyatı 2027 Şubat ayında değişiyor. ${'Tek yön bilet artık 4,70 euro. '.repeat(7)}`, hashtags: ['#bvg'],
    quotes: [{ url: 'https://tagesspiegel.de/b', text: 'kostet ab dem 1. Februar 4,70 Euro' }], ...o,
  });
  const problems = (o = {}) => checkDraft(draft(o), items, pages, '2027-01-08').problems.join(' ');

  it('passes a story backed by a feed item and an opened page', () => {
    expect(problems()).toBe('');
    expect(problems({ scenes: [scene({ line: 'Gişeler bugün saat 18.30 gibi yeniden açılıyor.' }), scene(), scene(), scene()], quotes: [{ url: 'https://tagesspiegel.de/b', text: 'Schalter öffnen um 18:30 Uhr' }] })).toBe('');
  });

  it('rejects one outlet, invented quotes and numbers without a source', () => {
    expect(problems({ quotes: [] })).toContain('doğrulanmadı');
    expect(problems({ quotes: [{ url: 'https://tagesspiegel.de/b', text: 'Das Ticket wird 9 Euro kosten' }] })).toContain('doğrulanmadı');
    expect(problems({ quotes: [{ url: 'https://never-opened.de/b', text: 'kostet ab dem 1. Februar 4,70 Euro' }] })).toContain('doğrulanmadı');
    expect(problems({ scenes: [scene({ big: '5 €' }), scene(), scene(), scene()] })).toContain('1. sahne big: içindeki sayı');
    expect(problems({ sourceIds: ['n9'] })).toContain('sourceIds');
  });

  it('rejects filler, loaded words and a caption nobody could find', () => {
    expect(problems({ headline: 'Unutulmaz bir gün' })).toContain('kalıp cümle');
    expect(problems({ headline: 'İslamcı örgüt' })).toContain('yasaklı');
    expect(problems({ caption: `Bilet fiyatı değişiyor. ${'Berlin bileti artık pahalı. '.repeat(9)}` })).toContain('yer adı');
    expect(problems({ scenes: [scene()] })).toContain('4–5 sahne');
  });

  it('reads opened pages and counts outlets by domain', () => {
    expect([outlet('https://www.rbb24.de/a'), outlet('https://m.rbb24.de/b'), outlet('https://www.sabah.com.tr/x'), outlet('x')]).toEqual(['rbb24.de', 'rbb24.de', 'sabah.com.tr', '']);
    const block = { type: 'web_fetch_tool_result', content: { type: 'web_fetch_result', url: 'https://a.de', content: { source: { type: 'text', data: 'Text' } } } };
    expect(openedPages([block] as never)).toEqual([{ url: 'https://a.de', text: 'Text' }]);
  });

  it('adds sources and at most five hashtags to the caption', () => {
    const text = newsCaption(draft({ hashtags: ['#bvg', '#bilet', '#mehr'] }), ['rbb24', 'tagesspiegel.de']);
    expect(text).toContain('Kaynaklar: rbb24, tagesspiegel.de');
    expect(text.match(/#/g)!.length).toBeLessThanOrEqual(5);
  });

  it('gives every word and scene its time, with or without word timings', () => {
    const { scenes, total } = timedScenes(SAMPLE_NEWS, { seconds: 24, words: null });
    expect(scenes.map((s) => s.words.length)).toEqual(SAMPLE_NEWS.scenes.map((s) => s.line.split(' ').length));
    expect(scenes[0]!.start).toBe(0);
    scenes.forEach((s, i) => expect(s.end).toBe(scenes[i + 1]?.start ?? total));
  });

  it('is made on Friday afternoon and posted the same evening', async () => {
    const FRI = { isoDate: '2027-01-08' };
    expect(reelKind(FRI.isoDate)).toBe('haber');
    expect(dueReel('prepare', new Date('2027-01-08T15:00:00Z'))).toEqual(FRI);
    expect(dueReel('prepare', new Date('2027-01-08T11:00:00Z'))).toBeNull();
    await prepareReel(FRI, new Date('2027-01-08T15:00:00Z'));
    expect(messages()[0]).toContain('Haber: ');
    await publishDueReel(FRI, new Date('2027-01-08T17:30:00Z'));
    expect(instagram.publishReel).toHaveBeenCalledTimes(1);
  });

  it('shows German subtitles in the first and third week', () => {
    expect(['2027-01-04', '2027-01-08', '2027-01-11', '2027-01-15', '2027-01-22', '2027-01-29'].map(showsGerman)).toEqual([true, true, false, false, true, false]);
  });
});

describe('publishing', () => {
  it('has its own command that never mixes with a feed post', () => {
    expect(reelCode(JAN4)).toBe('R0104');
    expect(telegram.verdictCommand('approve', 'R0104')).toBe('/okR0104');
    for (const t of ['/okR0104', '/okr0104@berlin_bot', 'ok r0104']) expect(telegram.parseCommand(t)).toEqual({ type: 'carousel', action: 'approve', code: 'R0104' });
    expect(telegram.parseCommand('/noR0104')).toEqual({ type: 'carousel', action: 'cancel', code: 'R0104' });
    expect(telegram.parseCommand('/ok0104')).toBeNull();
  });

  const thursday = () => void store.set('etkinlik-2027-01-07/manifest', { picks: [pick('2027-01-12'), pick('2027-01-13'), pick('2027-01-14')] });

  it('sends the preview once and says when it goes out', async () => {
    thursday();
    await prepareReel(JAN11, new Date('2027-01-11T11:00:00Z'));
    await prepareReel(JAN11, new Date('2027-01-11T11:00:00Z'));
    expect(telegram.sendVideoFile).toHaveBeenCalledTimes(1);
    expect(messages()[0]).toContain('18:30’da kendiliğinden yayınlanır');
    expect(messages()[0]).toContain('Durdur: /noR0111');
    expect(messages()[0]).not.toContain('/okR');
    expect(instagram.publishReel).not.toHaveBeenCalled();
  });

  it('posts once without an answer', async () => {
    thursday();
    await prepareReel(JAN11, new Date('2027-01-11T11:00:00Z'));
    await publishDueReel(JAN11, MONDAY);
    await publishDueReel(JAN11, MONDAY);
    expect(instagram.publishReel).toHaveBeenCalledTimes(1);
  });

  it('stays in when stopped', async () => {
    thursday();
    await prepareReel(JAN11, new Date('2027-01-11T11:00:00Z'));
    say('/noR0111');
    await publishDueReel(JAN11, MONDAY);
    expect(instagram.publishReel).not.toHaveBeenCalled();
    expect(messages().at(-1)).toContain('iptal edildi');
  });

  it('leaves time to stop a Reel that was made late', async () => {
    store.set('reels-2027-01-11/manifest', { preparedAt: '2027-01-11T17:20:00Z', videoUrl: 'v', coverUrl: 'k', caption: 'c', keys: [] });
    await publishDueReel(JAN11, MONDAY);
    expect(instagram.publishReel).not.toHaveBeenCalled();
    await publishDueReel(JAN11, new Date('2027-01-11T18:10:00Z'));
    expect(instagram.publishReel).toHaveBeenCalledTimes(1);
  });

  it('prepares instead of posting when the editor has not seen it', async () => {
    thursday();
    await publishDueReel(JAN11, MONDAY);
    expect(telegram.sendVideoFile).toHaveBeenCalledTimes(1);
    expect(messages()[0]).toContain('19:10’da kendiliğinden');
    expect(instagram.publishReel).not.toHaveBeenCalled();
  });

  it('waits for a yes while a check is open, and says so once', async () => {
    const { makeReel } = await import('../src/reels/uret.ts');
    const reel = await makeReel(JAN4, NOON);
    expect(reelPreviewText(JAN4, { ...reel, hold: 'Fiyat' }, NOON)).toContain('onayını bekliyor: /okR0104');
    store.set('reels-2027-01-04/manifest', { preparedAt: new Date(Math.floor(Date.now() / 1000) * 1000).toISOString(), videoUrl: 'https://storage/reels.mp4', coverUrl: 'https://storage/kapak.jpg', caption: reel.caption, keys: [], hold: 'Fiyat' });
    await publishDueReel(JAN4, EVENING);
    await publishDueReel(JAN4, EVENING);
    expect(instagram.publishReel).not.toHaveBeenCalled();
    expect(messages().filter((m) => m.includes('Bot tekrar bakacak'))).toHaveLength(1);
    say('/okR0104');
    await publishDueReel(JAN4, EVENING);
    expect(instagram.publishReel).toHaveBeenCalledWith('https://storage/reels.mp4', expect.stringContaining('Grüne Woche'), 'https://storage/kapak.jpg');
  });

  it('lets the last word count and ignores another Reel’s yes', async () => {
    await prepareReel(JAN4, NOON);
    say('/okR0104');
    say('/noR0104');
    say('/okR0111');
    await publishDueReel(JAN4, EVENING);
    expect(instagram.publishReel).not.toHaveBeenCalled();
  });

  it('does not try again by itself after an unclear failure', async () => {
    await prepareReel(JAN4, NOON);
    say('/okR0104');
    vi.mocked(instagram.publishReel).mockRejectedValueOnce(new Error('socket'));
    await expect(publishDueReel(JAN4, EVENING)).rejects.toThrow('Profile bak');
    await publishDueReel(JAN4, EVENING);
    expect(instagram.publishReel).toHaveBeenCalledTimes(1);
  });

  it('is due only on its day', () => {
    expect(dueReel('prepare', NOON)).toEqual(JAN4);
    expect(dueReel('publish', NOON)).toBeNull();
    expect(dueReel('publish', EVENING)).toEqual(JAN4);
    expect(dueReel('publish', new Date('2027-01-05T17:30:00Z'))).toBeNull();
    expect(dueReel('publish', new Date('2026-12-28T17:30:00Z'))).toBeNull();
  });
});

describe('Reels finished by hand', () => {
  const DEC29 = { isoDate: '2026-12-29' };
  const DAY_BEFORE = new Date('2026-12-28T11:01:00Z');
  const TIME = new Date('2026-12-29T11:00:30Z');

  it('are all complete', () => {
    const { reels, problems } = loadReady();
    expect(problems).toEqual([]);
    expect(reels.get('2026-12-29')).toMatchObject({ hour: 12, minute: 0 });
  });

  it('report a broken folder without stopping', () => {
    const dir = `${mkdtempSync(join(tmpdir(), 'hazir-'))}/`;
    mkdirSync(`${dir}2027-02-01`);
    writeFileSync(`${dir}2027-02-01/reel.json`, JSON.stringify({ baslik: 'A', saat: '12:00', aciklama: 'x' }));
    mkdirSync(`${dir}yarin`);
    const { reels, problems } = loadReady(dir);
    expect(reels.size).toBe(0);
    expect(problems).toEqual(['2027-02-01: reel.mp4 yok', 'yarin: klasör adı 2026-12-29 biçiminde olmalı']);
  });

  it('are due a day ahead for the preview and at their own time for posting', () => {
    expect(reelKind('2026-12-29')).toBe('hazir');
    expect(reelKind('2026-12-28')).toBeNull();
    expect(dueReel('prepare', DAY_BEFORE, '2026-12-29')).toEqual(DEC29);
    expect(dueReel('publish', DAY_BEFORE, '2026-12-29')).toBeNull();
    expect(dueReel('publish', TIME, '2026-12-29')).toEqual(DEC29);
    expect(dueReel('publish', new Date('2026-12-30T11:00:00Z'), '2026-12-29')).toBeNull();
  });

  it('go out only after a yes', async () => {
    await prepareReel(DEC29, DAY_BEFORE);
    expect(messages()[0]).toContain('onayını bekliyor: /okR1229');
    await publishDueReel(DEC29, TIME);
    expect(instagram.publishReel).not.toHaveBeenCalled();
    say('/okR1229');
    await publishDueReel(DEC29, TIME);
    expect(instagram.publishReel).toHaveBeenCalledTimes(1);
    expect(instagram.publishReel).toHaveBeenCalledWith('https://storage/reels.mp4', expect.stringContaining('Böller'), 'https://storage/kapak.jpg');
  });
});
