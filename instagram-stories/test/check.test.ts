import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { instagramCandidates, missingPermissions, narrationRow, runConnectionCheck } from '../src/check.ts';

const SECRETS = ['IG_ACCESS_TOKEN', 'IG_USER_ID', 'IG_GRAPH_BASE', 'TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'FIREBASE_SERVICE_ACCOUNT', 'ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY', 'GITHUB_STEP_SUMMARY'];

describe('helpers', () => {
  it('finds Instagram accounts behind Facebook Pages', () => {
    expect(
      instagramCandidates([
        { name: 'Berlin Konuşuyor', instagram_business_account: { id: '1784', username: 'berlin.konusuyor' } },
        { name: 'Page without Instagram' },
      ]),
    ).toEqual([{ page: 'Berlin Konuşuyor', id: '1784', username: 'berlin.konusuyor' }]);
  });

  it('lists required permissions that are missing or declined', () => {
    expect(
      missingPermissions([
        { permission: 'instagram_basic', status: 'granted' },
        { permission: 'instagram_content_publish', status: 'declined' },
        { permission: 'pages_show_list', status: 'granted' },
      ]),
    ).toEqual(['instagram_content_publish', 'pages_read_engagement']);
  });
});

describe('runConnectionCheck', () => {
  let saved: Record<string, string | undefined>;
  beforeEach(() => {
    saved = Object.fromEntries(SECRETS.map((k) => [k, process.env[k]]));
    SECRETS.forEach((k) => delete process.env[k]);
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    Object.entries(saved).forEach(([k, v]) => (v === undefined ? delete process.env[k] : (process.env[k] = v)));
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('reports every missing secret without calling any service', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    expect(await runConnectionCheck()).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    const output = vi.mocked(console.log).mock.calls.flat().join('\n');
    for (const name of ['IG_ACCESS_TOKEN', 'TELEGRAM_BOT_TOKEN', 'FIREBASE_SERVICE_ACCOUNT', 'ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY']) {
      expect(output).toContain(name);
    }
  });

  it('suggests IG_USER_ID from the token and never prints the token', async () => {
    process.env.IG_ACCESS_TOKEN = 'secret-token-value';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => {
        const path = new URL(url).pathname;
        const body = path.endsWith('/me/permissions')
          ? { data: ['instagram_basic', 'instagram_content_publish', 'pages_show_list', 'pages_read_engagement'].map((permission) => ({ permission, status: 'granted' })) }
          : path.endsWith('/me/accounts')
            ? { data: [{ name: 'Berlin Konuşuyor', instagram_business_account: { id: '17841400000000000', username: 'berlin.konusuyor' } }] }
            : { name: 'Story Bot' };
        return new Response(JSON.stringify(body), { status: 200 });
      }),
    );
    await runConnectionCheck();
    const output = vi.mocked(console.log).mock.calls.flat().join('\n');
    expect(output).toContain('`17841400000000000`');
    expect(output).toContain('Gerekli tüm izinler verilmiş');
    expect(output).not.toContain('secret-token-value');
  });
});

describe('the insights permission', () => {
  it('is a warning, not a failure: publishing works without it', async () => {
    vi.stubEnv('IG_ACCESS_TOKEN', 't');
    vi.stubEnv('IG_USER_ID', '1');
    vi.stubEnv('IG_GRAPH_BASE', '');
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async (url: URL) =>
      new URL(url).pathname.endsWith('/1/insights')
        ? new Response(JSON.stringify({ error: { message: '(#10) Application does not have permission for this action', code: 10 } }), { status: 400 })
        : new Response(JSON.stringify({ data: [], username: 'berlin.konusuyor' }), { status: 200 }),
    ));
    await runConnectionCheck();
    const output = vi.mocked(console.log).mock.calls.flat().join('\n');
    expect(output).toMatch(/⚠️ \| Ölçüm izni \| .*instagram_manage_insights/);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});

describe('narrationRow', () => {
  const reply = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status });

  it('warns, not fails, without the key: the card stories still go out', async () => {
    const fetchImpl = vi.fn();
    const row = await narrationRow({}, fetchImpl);
    expect(row).toMatchObject({ status: 'warn', item: 'Sesli bülten' });
    expect(row.detail).toContain('ELEVENLABS_API_KEY');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('names the voice and the credits left when there are enough', async () => {
    const fetchImpl = vi.fn(reply(200, { character_count: 2767, character_limit: 129632 }));
    const row = await narrationRow({ ELEVENLABS_API_KEY: 'k' }, fetchImpl);
    expect(row.status).toBe('ok');
    expect(row.detail).toContain('Ömer · eleven_v4');
    expect(row.detail).toContain('126.865');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.elevenlabs.io/v1/user/subscription');
    expect((init.headers as Record<string, string>)['xi-api-key']).toBe('k');
  });

  it('warns when fewer credits are left than a month of editions needs', async () => {
    const row = await narrationRow({ ELEVENLABS_API_KEY: 'k' }, vi.fn(reply(200, { character_count: 100000, character_limit: 129632 })));
    expect(row.status).toBe('warn');
    expect(row.detail).toContain('29.632');
  });

  it('warns when the key is rejected', async () => {
    const row = await narrationRow({ ELEVENLABS_API_KEY: 'bad' }, vi.fn(reply(401, { detail: { message: 'invalid_api_key' } })));
    expect(row.status).toBe('warn');
    expect(row.detail).toContain('anahtar geçersiz');
  });
});
