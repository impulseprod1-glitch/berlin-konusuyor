import { describe, expect, it } from 'vitest';
import { applyCommands, parseCommand } from '../src/telegram.ts';

describe('/ekle', () => {
  it('reads a link and an optional note', () => {
    expect(parseCommand('/ekle https://ditib.example/kermes')).toEqual({ type: 'add', url: 'https://ditib.example/kermes' });
    expect(parseCommand('/ekle https://ditib.example/kermes  Pazar kermesi,\n çocuklara uygun')).toEqual({
      type: 'add',
      url: 'https://ditib.example/kermes',
      note: 'Pazar kermesi, çocuklara uygun',
    });
    expect(parseCommand('/ekle@BerlinBot https://x.example/a).')).toEqual({ type: 'add', url: 'https://x.example/a' });
    expect(parseCommand('ekle http://x.example')).toEqual({ type: 'add', url: 'http://x.example' });
  });

  it('ignores /ekle without a link', () => {
    expect(parseCommand('/ekle')).toBeNull();
    expect(parseCommand('/ekle kermes var')).toBeNull();
  });
});

describe('events veto', () => {
  it('scopes /etkinlik commands to the events series', () => {
    expect(parseCommand('/etkinlik iptal')).toEqual({ type: 'cancel', scope: 'events' });
    expect(parseCommand('/etkinlik çıkar 2 4')).toEqual({ type: 'remove', stories: [2, 4], scope: 'events' });
    expect(parseCommand('/cikar 2')).toEqual({ type: 'remove', stories: [2] });
  });

  it('keeps news and events decisions apart', () => {
    const commands = [parseCommand('/cikar 1')!, parseCommand('/etkinlik cikar 3')!, parseCommand('/ekle https://x.example')!];
    expect(applyCommands(commands, 5)).toEqual({ cancelled: false, removed: [1] });
    expect(applyCommands(commands, 5, 'events')).toEqual({ cancelled: false, removed: [3] });
    expect(applyCommands([parseCommand('/etkinlik iptal')!, parseCommand('/etkinlik devam')!], 5, 'events')).toEqual({ cancelled: false, removed: [] });
    expect(applyCommands([parseCommand('/etkinlik iptal')!], 5)).toEqual({ cancelled: false, removed: [] });
  });
});
