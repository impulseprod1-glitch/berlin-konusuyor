import { describe, expect, it } from 'vitest';
import type Anthropic from '@anthropic-ai/sdk';
import { candidatesFor, chooseImages, resolveImageDraft, venueImage } from '../src/events/images.ts';
import { sampleEventPicks } from '../src/events/sample.ts';
import type { EventPick } from '../src/events/types.ts';
import { loadPool } from '../src/images.ts';
import { eventHtml, feedEventHtml } from '../src/render/etkinlik.ts';

const from = '2026-12-17';
const pool = loadPool();
const base = sampleEventPicks(from);
const pick = (o: Partial<EventPick> & { venue?: string; eventTitle?: string }): EventPick => ({
  ...base[3]!,
  ...o,
  event: { ...base[3]!.event, ...(o.venue ? { venue: o.venue } : {}), ...(o.eventTitle ? { title: o.eventTitle } : {}) },
});

/** A client whose parse() returns the given choices, like a model reply. */
const fakeClient = (choices: { id: number; image: string; reason: string }[]) =>
  ({ beta: { messages: { parse: async () => ({ parsed_output: { choices }, stop_reason: 'end_turn' }) } } }) as unknown as Anthropic;

describe('event photos', () => {
  it('gives a concert at the Philharmonie the Philharmonie photo, decided in code', async () => {
    const concert = pick({ category: 'MÜZİK', title: 'Türk bestecilerin gecesi', venue: 'Philharmonie Berlin' });
    expect(venueImage(concert, pool, new Set())?.tags).toEqual(['philharmonie']);
    const { picks } = await chooseImages([concert], { pool, model: false });
    expect(picks[0]!.image).toMatch(/@philharmonie\.jpg$/);
    expect(picks[0]!.imageNote).toContain('mekânın fotoğrafı');
  });

  it('never offers a sports photo for a film, and refuses one the model makes up', async () => {
    const film = pick({ category: 'FİLM', title: 'Türk filmleri akşamı', venue: 'Babylon' });
    const offered = candidatesFor(film, pool, new Set());
    expect(offered.length).toBeGreaterThan(0);
    expect(offered.every((f) => f.startsWith('kultur-yasam/'))).toBe(true);
    const sport = pool.find((i) => i.topic === 'spor')!.path;
    const { picks, warnings } = await chooseImages([film], { pool, client: fakeClient([{ id: 1, image: sport, reason: 'stadyum' }]) });
    expect(picks[0]!.image).toMatch(/^berlin-genel\//);
    expect(warnings.some((w) => w.includes('Berlin atmosfer fotoğrafı'))).toBe(true);
  });

  it('takes the model choice when it is a real candidate, and never the same file twice', async () => {
    const a = pick({ category: 'FİLM', title: 'Film A', venue: 'Babylon' });
    const b = pick({ category: 'FİLM', title: 'Film B', venue: 'Moviemento' });
    const file = candidatesFor(a, pool, new Set())[0]!;
    expect(file).toBeTruthy();
    const { picks } = await chooseImages([a, b], {
      pool,
      client: fakeClient([
        { id: 1, image: file, reason: 'sinema cephesi' },
        { id: 2, image: file, reason: 'yine sinema' },
      ]),
    });
    expect(picks[0]!.image).toBe(file);
    expect(picks[0]!.imageNote).toBe('sinema cephesi');
    expect(picks[1]!.image).toMatch(/^berlin-genel\//);
  });

  it('gives every slide a photo: a Berlin street photo when no topic photo fits', async () => {
    const kermes = pick({ category: 'TOPLULUK', title: 'Şehitlik Camii kış kermesi', venue: 'Şehitlik Camii' });
    expect(candidatesFor(kermes, pool, new Set())).toEqual([]);
    const { picks } = await chooseImages([kermes], { pool, client: fakeClient([]) });
    expect(picks[0]!.image).toMatch(/^berlin-genel\//);
    expect(feedEventHtml(picks[0]!, 0, 1, from)).toContain('GÖRSEL TEMSİLİ');
  });

  it('falls back to the typographic slide only when even the Berlin folder is empty', async () => {
    const kermes = pick({ category: 'TOPLULUK', title: 'Şehitlik Camii kış kermesi', venue: 'Şehitlik Camii' });
    const noCity = pool.filter((i) => i.topic !== 'berlin-genel');
    const { picks, warnings } = await chooseImages([kermes], { pool: noCity, client: fakeClient([]) });
    expect(picks[0]!.image).toBeUndefined();
    expect(warnings).toContain('1. Şehitlik Camii kış kermesi: uygun görsel yok, tipografik kare kullanılıyor');
    for (const html of [eventHtml(picks[0]!, 0, 1, from), feedEventHtml(picks[0]!, 0, 1, from)]) {
      expect(html).toContain('noimg');
      expect(html).toContain('class="typo"');
      expect(html).not.toContain('class="img"');
    }
  });

  it('keeps a Christmas market away from any other market photo', () => {
    const noel = pick({ category: 'PAZAR/FESTİVAL', title: 'Gendarmenmarkt Noel Pazarı', eventTitle: 'WeihnachtsZauber', venue: 'Gendarmenmarkt' });
    expect(candidatesFor(noel, pool, new Set())).toEqual([]);
  });

  it('never shows street musicians for a concert in a hall', () => {
    const hall = pick({ category: 'MÜZİK', title: 'Bir Türk sanatçının Berlin konseri', venue: 'Huxleys Neue Welt' });
    expect(candidatesFor(hall, pool, new Set()).some((f) => /sokak/.test(f))).toBe(false);
    const street = pick({ category: 'MÜZİK', title: 'Açık hava sokak müziği', venue: 'Mauerpark' });
    expect(candidatesFor(street, pool, new Set()).some((f) => /sokak/.test(f))).toBe(true);
  });

  it('labels a real concert photo as representative, not as AI-made', async () => {
    const hall = pick({ category: 'MÜZİK', title: 'Bir Türk sanatçının Berlin konseri', venue: 'Huxleys Neue Welt' });
    const { picks } = await chooseImages([hall], { pool, model: false });
    expect(picks[0]!.image).toMatch(/konser-.*\.foto\.jpg$/);
    const html = eventHtml(picks[0]!, 0, 1, from);
    expect(html).toContain('GÖRSEL TEMSİLİ');
    expect(html).not.toContain('GÖRSEL: YAPAY ZEKÂ');
  });

  it('drops a file name that is not a candidate', () => {
    const r = resolveImageDraft({ choices: [{ id: 1, image: 'kultur-yasam/uydurma.jpg', reason: 'x' }] }, [{ index: 0, candidates: ['kultur-yasam/a.jpg'] }], new Set());
    expect(r.get(0)).toEqual({ note: 'uygun görsel yok (model geçersiz ya da kullanılmış dosya seçti)' });
  });
});
