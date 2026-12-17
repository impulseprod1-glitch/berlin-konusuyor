import { afterEach, describe, expect, it, vi } from 'vitest';
import { speak, toWav, wavSeconds } from '../src/tts.ts';

const pcm = (seconds: number, rate = 24000) => Buffer.alloc(Math.round(seconds * rate) * 2);

describe('wav helpers', () => {
  it('wraps raw PCM in a header at the stated rate and measures it', () => {
    const wav = toWav(pcm(1.5, 24000), 'audio/L16;codec=pcm;rate=24000');
    expect(wav.subarray(0, 4).toString()).toBe('RIFF');
    expect(wavSeconds(wav)).toBeCloseTo(1.5, 3);
    expect(wavSeconds(toWav(pcm(2, 16000), 'audio/L16;rate=16000'))).toBeCloseTo(2, 3);
  });

  it('passes WAV through untouched', () => {
    const wav = toWav(pcm(1));
    expect(toWav(wav, 'audio/wav')).toBe(wav);
  });

  it('measures a WAV whose data size was left open by a streaming writer', () => {
    const wav = toWav(pcm(1));
    wav.writeUInt32LE(0xffffffff, 40);
    expect(wavSeconds(wav)).toBeCloseTo(1, 3);
  });
});

describe('speak', () => {
  afterEach(() => vi.unstubAllEnvs());

  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const audio = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: toWav(pcm(0.5)).toString('base64') } }] } }] };

  it('sends text, voice and style and returns the WAV', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const fetchImpl = vi.fn(async () => reply(200, audio));
    const wav = await speak('Merhaba Berlin', { voice: 'Kore', fetchImpl });
    expect(wavSeconds(wav)).toBeCloseTo(0.5, 3);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/:generateContent$/);
    const body = JSON.parse(String(init.body));
    expect(body.contents[0].parts[0].text).toBe('Merhaba Berlin');
    expect(body.generationConfig.speechConfig.voiceConfig.voice).toBe('Kore');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
  });

  it('retries on overload, not on a bad request', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'k');
    vi.useFakeTimers();
    const flaky = vi.fn().mockResolvedValueOnce(reply(503, { error: { message: 'overloaded' } })).mockResolvedValueOnce(reply(200, audio));
    const p = speak('x', { fetchImpl: flaky });
    await vi.runAllTimersAsync();
    await expect(p).resolves.toBeInstanceOf(Buffer);
    expect(flaky).toHaveBeenCalledTimes(2);
    vi.useRealTimers();

    const bad = vi.fn(async () => reply(400, { error: { message: 'invalid voice' } }));
    await expect(speak('x', { fetchImpl: bad })).rejects.toThrow('invalid voice');
    expect(bad).toHaveBeenCalledTimes(1);
  });
});

describe('speak with ElevenLabs', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads with ElevenLabs once a key and a voice are set, passing the neighbouring text', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'gemini-key');
    vi.stubEnv('ELEVENLABS_API_KEY', 'eleven-key');
    vi.stubEnv('ELEVENLABS_VOICE_ID', 'voice123');
    const fetchImpl = vi.fn(async () => new Response(new Uint8Array(toWav(pcm(0.8)))));
    const wav = await speak('İkinci haber', { previousText: 'Birinci haber', nextText: 'Üçüncü haber', fetchImpl });
    expect(wavSeconds(wav)).toBeCloseTo(0.8, 3);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v1\/text-to-speech\/voice123\?output_format=wav_24000$/);
    expect((init.headers as Record<string, string>)['xi-api-key']).toBe('eleven-key');
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ text: 'İkinci haber', language_code: 'tr', previous_text: 'Birinci haber', next_text: 'Üçüncü haber' });
  });

  it('stays with Gemini while no ElevenLabs voice is chosen', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'gemini-key');
    vi.stubEnv('ELEVENLABS_API_KEY', 'eleven-key');
    vi.stubEnv('ELEVENLABS_VOICE_ID', '');
    const audio = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: toWav(pcm(0.5)).toString('base64') } }] } }] };
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(audio), { status: 200 }));
    await speak('Merhaba', { fetchImpl });
    expect(String((fetchImpl.mock.calls[0] as unknown as [string])[0])).toMatch(/:generateContent$/);
  });

  it('retries a rate limit, then gives up on a bad request with the API message', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', 'eleven-key');
    vi.stubEnv('ELEVENLABS_VOICE_ID', 'voice123');
    vi.useFakeTimers();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: { message: 'too many' } }), { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: { message: 'voice not found' } }), { status: 400 }));
    const done = speak('Merhaba', { fetchImpl }).catch((e: Error) => e);
    await vi.runAllTimersAsync();
    vi.useRealTimers();
    expect(((await done) as Error).message).toBe('ElevenLabs TTS: voice not found');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});
