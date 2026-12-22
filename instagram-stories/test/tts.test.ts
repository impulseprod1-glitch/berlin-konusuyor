import { afterEach, describe, expect, it, vi } from 'vitest';
import { providerKey, speak, toWav, voiceLabel, wavSeconds } from '../src/tts.ts';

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

describe('speak · gemini', () => {
  afterEach(() => vi.unstubAllEnvs());

  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const audio = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: toWav(pcm(0.5)).toString('base64') } }] } }] };

  it('sends text, voice and style and returns the WAV', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    const fetchImpl = vi.fn(async () => reply(200, audio));
    const { wav } = await speak('Merhaba Berlin', { provider: 'gemini', voice: 'Kore', fetchImpl });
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
    const p = speak('x', { provider: 'gemini', fetchImpl: flaky });
    await vi.runAllTimersAsync();
    expect((await p).wav).toBeInstanceOf(Buffer);
    expect(flaky).toHaveBeenCalledTimes(2);
    vi.useRealTimers();

    const bad = vi.fn(async () => reply(400, { error: { message: 'invalid voice' } }));
    await expect(speak('x', { provider: 'gemini', fetchImpl: bad })).rejects.toThrow('invalid voice');
    expect(bad).toHaveBeenCalledTimes(1);
  });
});

describe('speak · elevenlabs', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const audio = {
    audio_base64: pcm(0.5).toString('base64'),
    alignment: { characters: ['a'], character_start_times_seconds: [0], character_end_times_seconds: [0.1] },
  };

  it('sends text, voice, model and neighbours, returns WAV and alignment', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', 'el-key');
    const fetchImpl = vi.fn(async () => reply(200, audio));
    const out = await speak("Konuşuyor'da", { provider: 'elevenlabs', previousText: 'önce', nextText: 'sonra', delivery: null, fetchImpl });
    expect(wavSeconds(out.wav)).toBeCloseTo(0.5, 3);
    expect(out.alignment).toEqual({ characters: ['a'], starts: [0], ends: [0.1] });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.elevenlabs.io/v1/text-to-speech/kur12deh5PREZdEk716F/with-timestamps?output_format=pcm_24000');
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({ text: "Konuşuyor'da", model_id: 'eleven_v4', language_code: 'tr', previous_text: 'önce', next_text: 'sonra' });
    expect((init.headers as Record<string, string>)['xi-api-key']).toBe('el-key');
  });

  it('leaves the neighbours out when there are none', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', 'k');
    const fetchImpl = vi.fn(async () => reply(200, audio));
    await speak('Tek', { provider: 'elevenlabs', fetchImpl });
    const body = JSON.parse(String((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body));
    expect(body).not.toHaveProperty('previous_text');
    expect(body).not.toHaveProperty('next_text');
  });

  it('retries 429/5xx, not 401, and says why', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', 'k');
    vi.useFakeTimers();
    const flaky = vi.fn().mockResolvedValueOnce(reply(503, { detail: { message: 'busy' } })).mockResolvedValueOnce(reply(200, audio));
    const p = speak('x', { provider: 'elevenlabs', fetchImpl: flaky });
    await vi.runAllTimersAsync();
    expect((await p).wav).toBeInstanceOf(Buffer);
    expect(flaky).toHaveBeenCalledTimes(2);
    vi.useRealTimers();

    const denied = vi.fn(async () => reply(401, { detail: { status: 'quota_exceeded', message: 'quota_exceeded: 12 credits left' } }));
    await expect(speak('x', { provider: 'elevenlabs', fetchImpl: denied })).rejects.toThrow('quota_exceeded');
    expect(denied).toHaveBeenCalledTimes(1);
  });

  it('keeps the reason of a validation error', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', 'k');
    const invalid = vi.fn(async () => reply(422, { detail: [{ loc: ['body', 'text'], msg: 'text too long', type: 'value_error' }] }));
    await expect(speak('x', { provider: 'elevenlabs', fetchImpl: invalid })).rejects.toThrow('ElevenLabs TTS: text too long');
  });

  it('fails clearly when the reply has no audio', async () => {
    vi.stubEnv('ELEVENLABS_API_KEY', 'k');
    const empty = vi.fn(async () => reply(200, {}));
    await expect(speak('x', { provider: 'elevenlabs', fetchImpl: empty })).rejects.toThrow('ElevenLabs TTS: no audio in response');
  });
});

describe('providers', () => {
  it('names the key and the voice of each provider', () => {
    expect(providerKey('elevenlabs')).toBe('ELEVENLABS_API_KEY');
    expect(providerKey('gemini')).toBe('GEMINI_API_KEY');
    expect(voiceLabel('elevenlabs')).toBe('Ömer · eleven_v4');
    expect(voiceLabel('gemini')).toBe('Charon · gemini-3.8-flash-tts');
  });
});
