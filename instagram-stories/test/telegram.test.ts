import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyCommands, parseCommand, previewText, RETRY_DELAYS_MS, sendMessage, sendVideoFile } from '../src/telegram.ts';

describe('Telegram calls', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    RETRY_DELAYS_MS.splice(0, RETRY_DELAYS_MS.length, 2_000, 8_000);
  });
  const setup = (...responses: (Error | { status: number; body: unknown })[]) => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 't');
    vi.stubEnv('TELEGRAM_CHAT_ID', '1');
    RETRY_DELAYS_MS.splice(0, RETRY_DELAYS_MS.length, 0, 0);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchSpy = vi.fn();
    for (const r of responses) {
      if (r instanceof Error) fetchSpy.mockRejectedValueOnce(r);
      else fetchSpy.mockResolvedValueOnce(new Response(JSON.stringify(r.body), { status: r.status }));
    }
    vi.stubGlobal('fetch', fetchSpy);
    return fetchSpy;
  };

  it('retries a reset connection and a busy server', async () => {
    const fetchSpy = setup(new TypeError('fetch failed'), { status: 502, body: {} }, { status: 200, body: { ok: true, result: 1 } });
    await expect(sendMessage('hi')).resolves.toBe(1);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('gives up after three attempts with the last error', async () => {
    setup(new TypeError('a'), new TypeError('b'), new TypeError('fetch failed'));
    await expect(sendMessage('hi')).rejects.toThrow('fetch failed');
  });

  it('does not retry a rejected request', async () => {
    const fetchSpy = setup({ status: 400, body: { ok: false, description: 'chat not found' } });
    await expect(sendMessage('hi')).rejects.toThrow('chat not found');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('sends a video file a second time after a dropped upload, with a time limit', async () => {
    const fetchSpy = setup(new TypeError('fetch failed'), { status: 200, body: { ok: true, result: {} } });
    await sendVideoFile(Buffer.from('mp4'), 'aksam.mp4', 'Sesli');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const init = fetchSpy.mock.calls[1]![1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect((init.body as FormData).get('caption')).toBe('Sesli');
  });

  it('gives a video file up after the second attempt', async () => {
    const fetchSpy = setup(new TypeError('a'), new TypeError('fetch failed'));
    await expect(sendVideoFile(Buffer.from('mp4'), 'aksam.mp4')).rejects.toThrow('fetch failed');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe('parseCommand', () => {
  it.each([
    ['/iptal', { type: 'cancel' }],
    ['İPTAL', { type: 'cancel' }],
    ['/iptal@BerlinBot', { type: 'cancel' }],
    ['/devam', { type: 'reset' }],
    ['/cikar 2 4', { type: 'remove', stories: [2, 4] }],
    ['çıkar 3,5', { type: 'remove', stories: [3, 5] }],
  ])('parses %s', (text, expected) => {
    expect(parseCommand(text)).toEqual(expected);
  });

  it('ignores chatter and empty removals', () => {
    expect(parseCommand('günaydın')).toBeNull();
    expect(parseCommand('/cikar')).toBeNull();
  });
});

describe('applyCommands', () => {
  it('collects removals in order and lets /devam reset everything', () => {
    expect(applyCommands([{ type: 'remove', stories: [2] }, { type: 'cancel' }, { type: 'reset' }, { type: 'remove', stories: [4] }], 5)).toEqual({
      cancelled: false,
      removed: [4],
    });
  });

  it('ignores story numbers that do not exist', () => {
    expect(applyCommands([{ type: 'remove', stories: [9] }], 5)).toEqual({ cancelled: false, removed: [] });
  });

  it('treats removing every story as a cancellation', () => {
    expect(applyCommands([{ type: 'remove', stories: [1, 2, 3] }], 3).cancelled).toBe(true);
  });
});

describe('previewText', () => {
  it('escapes model text before it reaches Telegram HTML', () => {
    const text = previewText({
      dateLabel: '5 Ekim 2026 Pazartesi',
      publishTime: '09:00',
      stories: [{ category: 'DÜNYA', kicker: 'x', headline: 'A <b>B</b> & C', summary: '', sources: ['BBC News'], links: ['https://example.com/?a=1&b=2'] }],
      failedFeeds: ['rbb24'],
      warnings: [],
    });
    expect(text).toContain('A &lt;b&gt;B&lt;/b&gt; &amp; C');
    expect(text).toContain('href="https://example.com/?a=1&amp;b=2"');
    expect(text).toContain('Okunamayan kaynak: rbb24');
  });
});
