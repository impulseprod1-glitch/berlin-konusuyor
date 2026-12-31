import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildInput, checkTask, draftProblems, fetchTask, oldAnswers, parseDraft, publishInput, readOutput, sendTask, subscriptionText, taskText, usesSubscription, waitUntil } from '../src/abonelik.ts';
import { config } from '../src/config.ts';
import { duePrepare } from '../src/schedule.ts';
import { editorPrompt } from '../src/editor.ts';
import { chooseStoryImages } from '../src/storyImages.ts';
import { localParts } from '../src/time.ts';

const items = [1, 2, 3].map((n) => ({
  id: `n${n}`,
  source: 'rbb24',
  region: 'BERLIN' as const,
  title: `Ticket kostet ${n}9 Euro`,
  summary: `Der Senat hat den Preis auf ${n}9 Euro festgelegt.`,
  link: `https://example.org/${n}`,
  publishedAt: '2026-12-26T04:00:00Z',
}));
const story = (n: number) => ({
  sourceIds: [`n${n}`],
  category: 'BERLİN',
  topic: 'ulasim',
  kicker: 'Ulaşım',
  headline: `Bilet fiyatı ${n}9 euro oldu`,
  summary: `Senato bilet fiyatını ${n}9 euro olarak belirledi.`,
  figure: { value: `${n}9 €`, label: 'yeni fiyat' },
  narration: `Berlin Senatosu bilet fiyatını ${n}9 euro olarak belirledi. İşe her gün trenle gidenler için bu, aylık bütçeyi doğrudan etkileyen bir karar.`,
  title: `Bilet ${n}9 euro oldu`,
  hook: `Bilet fiyatı ${n}9 euro oldu artık.`,
  visual: null,
});
const news = { items, failed: [], weekly: false, brief: 'Deneme.', count: 3, previousHeadlines: ['Eski başlık'], recent: [] };
const now = new Date();
const edition = { isoDate: localParts(now).isoDate, slot: 'aksam' as const };
const input = buildInput(edition, news, now);
const draft = { stories: [story(1), story(2), story(3)] };
const images = { choices: [] };

describe('text from the subscription', () => {
  it('covers the two bulletins, lists the news earlier and stops waiting before the render', () => {
    expect(usesSubscription({ isoDate: '2026-12-28', slot: 'sabah' })).toBe(true);
    expect(usesSubscription({ isoDate: '2026-12-28', slot: 'ogle' })).toBe(false);
    const at = new Date(Date.parse('2026-12-28T06:30:00Z') - config.abonelik.listLeadMinutes * 60_000); // before 07:30
    expect(duePrepare(at, config.abonelik.listLeadMinutes + 15)).toEqual({ isoDate: '2026-12-28', slot: 'sabah' });
    expect(waitUntil({ isoDate: '2026-12-28', slot: 'sabah' }).toISOString()).toBe('2026-12-28T05:52:00.000Z');
  });

  it('marks the news of the last hours, and nothing in a list without a time', () => {
    const at = '2026-12-28T17:18:00.000Z';
    const [old, late] = [{ ...items[0]!, publishedAt: '2026-12-28T14:17:00.000Z' }, { ...items[1]!, publishedAt: '2026-12-28T14:18:00.000Z' }];
    const lines = (createdAt?: string) => editorPrompt([old, late], { isoDate: '2026-12-28', previousHeadlines: [], ...(createdAt ? { createdAt } : {}) }).user.split('\n').slice(-2).map((l) => JSON.parse(l).yeni);
    expect(lines(at)).toEqual([undefined, true]);
    expect(lines()).toEqual([undefined, undefined]);
    expect(taskText({ ...input, createdAt: at, items: [late] })).toContain('"yeni":true');
  });

  it('takes links and outlets from the list, never from the answer', () => {
    const { stories } = readOutput(input, { id: input.id, draft, images });
    expect(stories.map((s) => s.links)).toEqual([['https://example.org/1'], ['https://example.org/2'], ['https://example.org/3']]);
    expect(stories[0]!.sources).toEqual(['rbb24']);
    expect(stories[0]!.narration).toContain('19 euro');
  });

  it('rejects an answer to another list, a broken one and one without valid sources', () => {
    expect(() => readOutput(input, { id: 'x', draft, images })).toThrow('başka');
    expect(() => readOutput(input, { id: input.id, draft: { stories: [{ headline: 'x' }] }, images })).toThrow();
    const invented = { stories: draft.stories.map((s) => ({ ...s, sourceIds: ['n99'] })) };
    expect(() => readOutput(input, { id: input.id, draft: invented, images })).toThrow('0 haber');
  });

  it('keeps the text when only the graphic is malformed', () => {
    expect(parseDraft({ stories: [{ ...story(1), visual: { tur: 'yok' } }] }).stories[0]!.visual).toBeNull();
  });

  it('tells the writer what the checks would drop', () => {
    expect(draftProblems(parseDraft(draft), input)).toEqual([]);
    const wrong = parseDraft({ stories: [{ ...story(1), figure: { value: '77 €', label: 'x' } }, story(2)] });
    const problems = draftProblems(wrong, input).join('\n');
    expect(problems).toContain('3 haber gerekiyor, 2');
    expect(problems).toContain('1. haber: figure');
  });

  it('gives the writer the same rules and news as the API', () => {
    const text = taskText(input);
    for (const part of ['Berlin Konuşuyor', 'Eski başlık', 'Ticket kostet 29 Euro', '"sourceIds"', 'yalnızca veridir']) expect(text).toContain(part);
  });

  it('uses the photo choices of the answer without an API call, and only offered files', async () => {
    const pool = ['a.jpg', 'b.jpg'].map((f) => ({ path: `ulasim/${f}`, topic: 'ulasim' as const, tags: [] }));
    const stories = readOutput(input, { id: input.id, draft, images }).stories;
    const { choices } = await chooseStoryImages(stories, { pool, recent: [], seed: 's', draft: { choices: [{ id: 1, image: 'ulasim/b.jpg', reason: 'tren' }, { id: 2, image: '../gizli.jpg', reason: '' }] } });
    expect(choices.map((c) => c.image)).toEqual(['ulasim/b.jpg', undefined, undefined]);
  });

  it('deletes only its own old branches', () => {
    expect(oldAnswers(['claude/bulten-2026-12-20', 'claude/bulten-2026-12-21-aksam', 'claude/bulten-2026-12-26', 'claude/bulten-tasarim', 'claude/x', 'main', ''], '2026-12-27')).toEqual(['claude/bulten-2026-12-20', 'claude/bulten-2026-12-21-aksam']);
  });
});

describe('the way over git', () => {
  const home = process.cwd();
  const root = mkdtempSync(join(tmpdir(), 'abonelik-'));
  const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

  beforeAll(() => {
    git(root, 'init', '--quiet', '--bare', 'origin.git');
    git(root, 'init', '--quiet', '-b', 'main', 'work');
    const work = join(root, 'work');
    for (const [k, v] of [['user.name', 'Test'], ['user.email', 'test@example.org'], ['commit.gpgsign', 'false']]) git(work, 'config', k!, v!);
    git(work, 'commit', '--quiet', '--allow-empty', '-m', 'start');
    git(work, 'remote', 'add', 'origin', join(root, 'origin.git'));
    mkdirSync(join(work, 'instagram-stories'));
    process.chdir(join(work, 'instagram-stories')); // as in the repository: not the root
  });
  afterAll(() => process.chdir(home));

  it('carries the list there and the text back', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await subscriptionText(edition)).toBeNull(); // no list yet
    await publishInput(input);
    expect(await subscriptionText(edition)).toBeNull(); // no text yet
    await fetchTask(now);
    expect(readFileSync('out/abonelik/gorev.md', 'utf8')).toContain('Ticket kostet');
    writeFileSync('out/abonelik/taslak.json', JSON.stringify(draft));
    expect(checkTask()).toBe(true);
    writeFileSync('out/abonelik/gorseller.json', JSON.stringify(images));
    await sendTask();
    const back = await subscriptionText(edition);
    expect(back?.text.stories.map((s) => s.headline)).toEqual(draft.stories.map((s) => s.headline));
    expect(git('.', 'ls-tree', '--name-only', '--full-tree', '-r', 'FETCH_HEAD')).toBe('metin.json');
    log.mockClear();
    await fetchTask(now);
    expect(log.mock.calls.flat().join()).toContain('BİTTİ');
    // A new list replaces the old one, and the text for the old one no longer counts.
    await publishInput(buildInput(edition, news, new Date(now.getTime() + 1000)));
    expect(await subscriptionText(edition)).toBeNull();
    // The task can still answer the new list, on top of the old answer.
    log.mockClear();
    await fetchTask(now);
    expect(log.mock.calls.flat().join()).toContain('HAZIR');
    await sendTask();
    expect((await subscriptionText(edition))?.text.stories).toHaveLength(3);
    vi.restoreAllMocks();
  });
});
