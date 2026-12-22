import { expect, it, vi } from 'vitest';

const now = Date.now();
const command = (code: string) => ({ at: now, command: { type: 'carousel' as const, action: 'approve' as const, code } });
let log = [command('K01')];
vi.mock('../src/storage.ts', () => ({
  loadJson: vi.fn(async () => log),
  saveJson: vi.fn(async (_k: string, _n: string, data: typeof log) => void (log = data)),
}));
vi.mock('../src/telegram.ts', () => ({
  // While this run reads the queue, another one appends K02 to the log.
  fetchCommands: vi.fn(async () => {
    log = [...log, command('K02')];
    return [command('K03')];
  }),
}));

it('keeps commands another run logged while this one read the queue', async () => {
  const { commandsBetween } = await import('../src/commands.ts');
  const found = await commandsBetween(new Date(now - 1), new Date(now + 1));
  expect(found.map((c) => ('code' in c ? c.code : ''))).toEqual(['K01', 'K02', 'K03']);
  expect(log).toHaveLength(3);
});
