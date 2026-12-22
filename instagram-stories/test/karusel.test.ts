import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Feed posts from the calendar: silence never publishes, an approval counts
 * only for the version that was shown, and nothing is posted twice.
 */

const store = new Map<string, unknown>();
vi.mock('../src/storage.ts', () => ({
  exists: vi.fn(async (_d: string, name: string) => store.has(name)),
  loadJson: vi.fn(async (_d: string, name: string) => store.get(name) ?? null),
  saveJson: vi.fn(async (_d: string, name: string, data: unknown) => void store.set(name, data)),
  uploadImage: vi.fn(async (_d: string, name: string) => `https://storage/${name}.jpg`),
  uploadVideo: vi.fn(async (_d: string, name: string) => `https://storage/${name}.mp4`),
}));
/** What the editor wrote, with the time it was sent. */
let sent: { at: number; text: string }[] = [];
vi.mock('../src/commands.ts', () => ({
  commandsBetween: vi.fn(async (from: Date, until: Date) =>
    sent.filter((c) => c.at >= from.getTime() && c.at <= until.getTime()).map((c) => telegram.parseCommand(c.text)).filter(Boolean),
  ),
}));
vi.mock('../src/telegram.ts', async (orig) => ({
  ...(await orig<typeof import('../src/telegram.ts')>()),
  sendMessage: vi.fn(async () => undefined),
  sendAlbum: vi.fn(async () => undefined),
  sendPhotoFile: vi.fn(async () => undefined),
}));
vi.mock('../src/instagram.ts', async (orig) => ({
  ...(await orig<typeof import('../src/instagram.ts')>()),
  publishCarousel: vi.fn(async () => 'carousel-1'),
  publishPhoto: vi.fn(async () => 'photo-1'),
}));

const cardVideos = vi.fn(async (images: string[]) => images.map(() => Buffer.from('mp4')));
vi.mock('../src/karusel/muzik.ts', async (orig) => ({ ...(await orig<typeof import('../src/karusel/muzik.ts')>()), cardVideos: (images: string[]) => cardVideos(images) }));

const telegram = await import('../src/telegram.ts');
const instagram = await import('../src/instagram.ts');
const { CAROUSEL_DIR, jpegSize, loadCarousels } = await import('../src/karusel/takvim.ts');
const { gainFor } = await import('../src/karusel/muzik.ts');
const { isDue, prepareCarousel, previewText, publishApproved } = await import('../src/karusel/yayin.ts');

const dir = `${mkdtempSync(join(tmpdir(), 'karusel-'))}/`;
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** The smallest header jpegSize accepts; the tail makes each slide differ. */
function jpeg(width = 1080, height = 1350, tail = 0): Buffer {
  const b = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0, 0, 0, 0, 3, 0, 0, tail]);
  b.writeUInt16BE(height, 13);
  b.writeUInt16BE(width, 15);
  return b;
}
const META = { baslik: 'Deneme', tarih: '2026-12-26', saat: '11:00', aciklama: 'Merhaba <Berlin> #berlin' };
function write(folder: string, meta: object = META, slides = 3, image = jpeg()): void {
  rmSync(dir + folder, { recursive: true, force: true });
  mkdirSync(dir + folder, { recursive: true });
  writeFileSync(`${dir}${folder}/karusel.json`, JSON.stringify(meta));
  for (let i = 1; i <= slides; i++) writeFileSync(`${dir}${folder}/${String(i).padStart(2, '0')}.jpg`, image);
}
const load = (code = 'K05') => loadCarousels(dir).posts.find((p) => p.code === code)!;
const messages = () => vi.mocked(telegram.sendMessage).mock.calls.map((c) => c[0]);
const say = (text: string) => void sent.push({ at: Date.now(), text });

const AT = new Date('2026-12-26T10:00:00Z'); // 11:00 in Berlin
const DAY_BEFORE = new Date('2026-12-25T10:00:00Z');

beforeEach(() => {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir);
  write('K05-deneme');
  store.clear();
  sent = [];
  vi.clearAllMocks();
});

describe('the calendar', () => {
  it('has only valid folders in the repository', () => {
    expect(loadCarousels(CAROUSEL_DIR).problems).toEqual([]);
  });

  it('reads date, slides and caption, soonest first and undated last', () => {
    write('K11-acil', { baslik: 'Acil', aciklama: 'a' });
    write('K02-quiz', { ...META, tarih: '2026-12-24' });
    const { posts, problems } = loadCarousels(dir);
    expect(problems).toEqual([]);
    expect(posts.map((p) => p.code)).toEqual(['K02', 'K05', 'K11']);
    expect(posts[1]!.publishAt).toEqual(AT);
    expect(posts[1]!.slides.map((s) => s.name)).toEqual(['01', '02', '03']);
  });

  it('reports broken folders and keeps the rest', () => {
    write('K06-boyut', META, 2, jpeg(1080, 1080));
    write('K07-kare-yok', META, 0);
    write('K08-cok-kare', META, 11);
    write('K09-saatsiz', { ...META, saat: undefined });
    write('K10-uzun', { ...META, aciklama: 'a'.repeat(2201) });
    write('K05-ikinci');
    write('isimsiz');
    const { posts, problems } = loadCarousels(dir);
    expect(posts.map((p) => p.code)).toEqual(['K05']);
    expect(problems).toHaveLength(7);
  });

  it('is empty when there is no folder yet', () => {
    expect(loadCarousels(`${dir}yok/`)).toEqual({ posts: [], problems: [] });
  });

  it('reads the size of a JPEG only', () => {
    expect(jpegSize(jpeg())).toEqual({ width: 1080, height: 1350 });
    expect(jpegSize(Buffer.from('not a jpeg'))).toBeNull();
  });
});

describe('commands', () => {
  it('reads the tapped and the typed form', () => {
    expect(telegram.parseCommand('/karusel_onay_K05')).toEqual({ type: 'carousel', action: 'approve', code: 'K05' });
    expect(telegram.parseCommand('/karusel_iptal_K05@berlin_bot')).toEqual({ type: 'carousel', action: 'cancel', code: 'K05' });
    expect(telegram.parseCommand('Karusel onay k05')).toEqual({ type: 'carousel', action: 'approve', code: 'K05' });
  });

  it('reads the short form, with or without slash, space and leading zero', () => {
    for (const text of ['/ok05', 'ok 5', 'OK K05', '/ok05@berlin_bot']) expect(telegram.parseCommand(text)).toEqual({ type: 'carousel', action: 'approve', code: 'K05' });
    expect(telegram.parseCommand('/no15')).toEqual({ type: 'carousel', action: 'cancel', code: 'K15' });
    for (const text of ['ok', '/no', 'ok 15 dakika', 'ok15 no16', 'okul 15']) expect(telegram.parseCommand(text)).toBeNull();
    for (const action of ['approve', 'cancel'] as const) expect(telegram.parseCommand(telegram.verdictCommand(action, 'K05'))).toEqual({ type: 'carousel', action, code: 'K05' });
  });

  it('approves nothing without a code, and never touches an edition', () => {
    expect(telegram.parseCommand('/karusel onay')).toBeNull();
    const cancel = telegram.parseCommand('/karusel_iptal_K05')!;
    expect(telegram.applyCommands([cancel], 5)).toEqual({ cancelled: false, removed: [] });
    expect(telegram.applyCommands([cancel], 5, 'events')).toEqual({ cancelled: false, removed: [] });
  });
});

describe('approval', () => {
  it('sends the slides and the caption, and does not send the same version twice', async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    await prepareCarousel(load(), DAY_BEFORE);
    expect(telegram.sendAlbum).toHaveBeenCalledTimes(1);
    expect(messages()).toHaveLength(1);
    expect(messages()[0]).toContain('Merhaba &lt;Berlin&gt;');
    expect(messages()[0]).toContain('26 Aralık 2026 Cumartesi 11:00');
    expect(messages()[0]).toContain('Yayınla: /ok05');
    expect(messages()[0]).toContain('11:00, 11:40, 12:40, 14:10');
    expect(instagram.publishCarousel).not.toHaveBeenCalled();
  });

  it('shows the open check before the approval', () => {
    write('K05-deneme', { ...META, kontrol: 'Bilet fiyatı' });
    expect(previewText(load(), DAY_BEFORE)).toContain('Onaydan önce kontrol:</b> Bilet fiyatı');
  });

  it('publishes after a yes, once', async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    say('/ok05');
    await publishApproved(load(), AT);
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).toHaveBeenCalledTimes(1);
    expect(instagram.publishCarousel).toHaveBeenCalledWith(['01', '02', '03'].map((n) => `https://storage/${n}.jpg`), META.aciklama);
    expect(store.get('state-done')).toMatchObject({ mediaId: 'carousel-1' });
  });

  it('publishes nothing on silence, says so once, and once more at the end', async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    vi.mocked(telegram.sendMessage).mockClear();
    await publishApproved(load(), AT);
    await publishApproved(load(), new Date(AT.getTime() + 40 * 60_000));
    expect(messages()).toHaveLength(1);
    expect(messages()[0]).toContain('onayını bekliyor');
    await publishApproved(load(), new Date(AT.getTime() + 191 * 60_000));
    expect(messages()).toHaveLength(2);
    expect(messages()[1]).toContain('onay gelmedi');
    expect(instagram.publishCarousel).not.toHaveBeenCalled();
  });

  it('takes a late yes at the next look', async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    await publishApproved(load(), AT);
    say('/karusel_onay_K05');
    await publishApproved(load(), new Date(AT.getTime() + 40 * 60_000));
    expect(instagram.publishCarousel).toHaveBeenCalledTimes(1);
  });

  it("follows the last word and ignores another post's approval", async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    say('/karusel_onay_K05');
    say('/karusel_iptal_K05');
    say('/karusel_onay_K06');
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).not.toHaveBeenCalled();
    expect(messages().at(-1)).toContain('iptal edildi');
  });

  it('asks again when the post was edited after the approval', async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    sent.push({ at: Date.now() - 5_000, text: '/karusel_onay_K05' });
    write('K05-deneme', { ...META, aciklama: 'Yeni metin' });
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).not.toHaveBeenCalled();
    expect(messages().at(-1)).toContain('önceki onay geçersiz');
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).not.toHaveBeenCalled();
  });

  it('shows a post that was never sent instead of publishing it', async () => {
    say('/karusel_onay_K05');
    await publishApproved(load(), AT);
    expect(telegram.sendAlbum).toHaveBeenCalledTimes(1);
    expect(instagram.publishCarousel).not.toHaveBeenCalled();
  });

  it('posts a single image as a photo', async () => {
    write('K05-deneme', META, 1);
    await prepareCarousel(load(), DAY_BEFORE);
    say('/karusel_onay_K05');
    await publishApproved(load(), AT);
    expect(instagram.publishPhoto).toHaveBeenCalledWith('https://storage/01.jpg', META.aciklama);
    expect(telegram.sendAlbum).not.toHaveBeenCalled();
  });
});

describe('music', () => {
  const MUSIC = { ...META, muzik: { parca: 'marka', kesimler: [0.4, 7, 13.5, 20] } };
  const videos = ['01', '02', '03'].map((n) => `https://storage/${n}.mp4`);
  const images = ['01', '02', '03'].map((n) => `https://storage/${n}.jpg`);
  beforeEach(() => write('K05-deneme', MUSIC));

  it('needs a known track and one cut more than cards, 3–60 s apart', () => {
    expect(load().music).toMatchObject({ track: 'marka', cuts: MUSIC.muzik.kesimler });
    write('K06-parca', { ...MUSIC, muzik: { ...MUSIC.muzik, parca: 'yok' } });
    write('K07-eksik', { ...MUSIC, muzik: { parca: 'marka', kesimler: [0, 5] } });
    write('K08-kisa', { ...MUSIC, muzik: { parca: 'marka', kesimler: [0, 2, 8, 14] } });
    write('K09-tek', { ...MUSIC, muzik: { parca: 'marka', kesimler: [0, 5] } }, 1);
    expect(loadCarousels(dir).problems).toHaveLength(4);
  });

  it('is brought to one loudness without clipping', () => {
    const summary = (i: number, peak: number) => `t: 1 M: -20 S: -20 I: -30.0 LUFS\n  I:         ${i} LUFS\n  LRA low: -20 LUFS\n    Peak:       ${peak} dBFS`;
    expect(gainFor(summary(-13.4, 0.1))).toBe(-2.6);
    expect(gainFor(summary(-20, -10))).toBe(4);
    expect(gainFor(summary(-20, -3))).toBe(1.5);
    expect(() => gainFor('')).toThrow('ölçülemedi');
  });

  it('counts as an edit, so it needs a new approval', () => {
    const before = load().hash;
    write('K05-deneme');
    expect(load().hash).not.toBe(before);
  });

  it('is heard in the preview and goes out as videos', async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    expect(telegram.sendAlbum).toHaveBeenCalledExactlyOnceWith(videos, 'video');
    expect(messages()[0]).toContain('Kartlar müzikli');
    say('/karusel_onay_K05');
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).toHaveBeenCalledExactlyOnceWith(videos.map((video) => ({ video })), META.aciklama);
    expect(messages().at(-1)).not.toContain('müziksiz');
  });

  it('falls back to images when the encode fails, and says so', async () => {
    cardVideos.mockRejectedValueOnce(new Error('spawn ffmpeg ENOENT'));
    await prepareCarousel(load(), DAY_BEFORE);
    expect(telegram.sendAlbum).toHaveBeenCalledExactlyOnceWith(images);
    expect(messages()[0]).toContain('Müzik eklenemedi');
    say('/karusel_onay_K05');
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).toHaveBeenCalledExactlyOnceWith(images, META.aciklama);
  });

  it('posts the images when Instagram refuses the videos before publishing', async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    say('/karusel_onay_K05');
    vi.mocked(instagram.publishCarousel).mockRejectedValueOnce(new instagram.ContainerError('video not processed'));
    await publishApproved(load(), AT);
    expect(vi.mocked(instagram.publishCarousel).mock.calls.at(-1)![0]).toEqual(images);
    expect(messages().at(-1)).toContain('müziksiz çıktı');
  });

  it('never posts a second time when the outcome is unclear', async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    say('/karusel_onay_K05');
    vi.mocked(instagram.publishCarousel).mockRejectedValueOnce(new TypeError('fetch failed'));
    await expect(publishApproved(load(), AT)).rejects.toThrow('Profile bak');
    expect(instagram.publishCarousel).toHaveBeenCalledTimes(1);
  });
});

describe('failures', () => {
  beforeEach(async () => {
    await prepareCarousel(load(), DAY_BEFORE);
    sent.push({ at: Date.now(), text: '/karusel_onay_K05' });
  });

  it('tries again after Instagram refused it', async () => {
    vi.mocked(instagram.publishCarousel).mockRejectedValueOnce(new instagram.ContainerError('image not fetched', 9004));
    await expect(publishApproved(load(), AT)).rejects.toThrow('image not fetched');
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).toHaveBeenCalledTimes(2);
    expect(store.has('state-done')).toBe(true);
  });

  it.each([new TypeError('fetch failed'), new instagram.GraphError('HTTP 502', undefined, 502)])('does not post again on its own when the outcome is unclear (%s)', async (err) => {
    vi.mocked(instagram.publishCarousel).mockRejectedValueOnce(err);
    await expect(publishApproved(load(), AT)).rejects.toThrow('Profile bak');
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).toHaveBeenCalledTimes(1);
    sent.push({ at: Date.parse((store.get('state-unclear') as { at: string }).at), text: '/karusel_onay_K05' });
    await new Promise((r) => setTimeout(r, 1_050));
    await publishApproved(load(), AT);
    expect(instagram.publishCarousel).toHaveBeenCalledTimes(2);
  });
});

describe('isDue', () => {
  const due = (step: 'prepare' | 'publish', iso: string) => isDue(load(), step, new Date(iso));
  it('publishes only on its own day', () => {
    expect(due('publish', '2026-12-25T10:00:00Z')).toBe(false);
    expect(due('publish', '2026-12-26T09:50:00Z')).toBe(false);
    expect(due('publish', '2026-12-26T10:01:00Z')).toBe(true);
    expect(due('publish', '2026-12-26T13:20:00Z')).toBe(true);
    expect(due('publish', '2026-12-27T10:01:00Z')).toBe(false);
  });
  it('previews a day ahead', () => {
    expect(due('prepare', '2026-12-25T10:01:00Z')).toBe(true);
    expect(due('prepare', '2026-12-23T10:01:00Z')).toBe(false);
  });
  it('is never due without a date', () => {
    write('K05-deneme', { baslik: 'x', aciklama: 'y' });
    expect(due('publish', '2026-12-26T10:01:00Z')).toBe(false);
  });
});
