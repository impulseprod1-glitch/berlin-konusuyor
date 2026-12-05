import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { previousEditionKey } from '../src/edition.ts';
import { pickBackground } from '../src/render/backgrounds.ts';

describe('pickBackground', () => {
  const root = mkdtempSync(join(tmpdir(), 'bg-'));
  mkdirSync(join(root, 'berlin'));
  for (const name of ['a.jpg', 'b.png', 'notes.txt']) writeFileSync(join(root, 'berlin', name), name);

  it('returns null for an empty or missing folder, so the slide stays typographic', () => {
    expect(pickBackground('dunya', 'x', root)).toBeNull();
  });

  it('picks the same image for the same headline and ignores non-images', () => {
    const first = pickBackground('berlin', 'Ring hattında bakım', root);
    expect(first).toMatch(/^data:image\/(jpeg|png);base64,/);
    expect(pickBackground('berlin', 'Ring hattında bakım', root)).toBe(first);
  });
});

describe('previousEditionKey', () => {
  it('akşam follows the same morning, sabah follows last evening', () => {
    expect(previousEditionKey('2026-12-05', 'aksam')).toBe('2026-12-05/sabah');
    expect(previousEditionKey('2026-12-05', 'sabah')).toBe('2026-12-04/aksam');
  });
});
