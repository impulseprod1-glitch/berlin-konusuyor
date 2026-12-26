import { describe, expect, it } from 'vitest';
import { ACTIVE_SLOTS, duePrepare, duePublish, editionKey, isAnimated, isSlot, nearestEdition, previousEdition, timeLabel } from '../src/schedule.ts';

const at = (iso: string) => new Date(iso);

describe('edition schedule', () => {
  it('publishes weekdays 07:30, weekends 09:30, evenings 19:30', () => {
    expect(timeLabel({ isoDate: '2026-12-07', slot: 'sabah' })).toBe('07:30'); // Monday
    expect(timeLabel({ isoDate: '2026-12-05', slot: 'sabah' })).toBe('09:30'); // Saturday
    expect(timeLabel({ isoDate: '2026-12-06', slot: 'aksam' })).toBe('19:30');
  });

  it('prepares only from the cron slot that matches Berlin time (winter)', () => {
    expect(duePrepare(at('2026-12-07T05:40:00Z'))).toEqual({ isoDate: '2026-12-07', slot: 'sabah' }); // 06:40 CET
    expect(duePrepare(at('2026-12-07T04:40:00Z'))).toBeNull(); // 05:40, summer slot
    expect(duePrepare(at('2026-12-07T17:40:00Z'))).toEqual({ isoDate: '2026-12-07', slot: 'aksam' });
    expect(duePrepare(at('2026-12-07T16:40:00Z'))).toBeNull();
  });

  it('prepares only from the cron slot that matches Berlin time (summer and weekend)', () => {
    expect(duePrepare(at('2026-07-06T04:40:00Z'))).toEqual({ isoDate: '2026-07-06', slot: 'sabah' }); // 06:40 CEST
    expect(duePrepare(at('2026-07-06T05:40:00Z'))).toBeNull(); // 07:40, after publish time
    expect(duePrepare(at('2026-12-05T07:40:00Z'))).toEqual({ isoDate: '2026-12-05', slot: 'sabah' }); // Sat 08:40
    expect(duePrepare(at('2026-12-05T05:40:00Z'))).toBeNull();
  });

  it('opens the publish window 40 minutes early and keeps it for retries', () => {
    expect(duePublish(at('2026-12-07T05:05:00Z'))).toBeNull(); // 06:05, too early
    expect(duePublish(at('2026-12-07T06:05:00Z'))).toEqual({ isoDate: '2026-12-07', slot: 'sabah' });
    expect(duePublish(at('2026-12-07T07:05:00Z'))).toEqual({ isoDate: '2026-12-07', slot: 'sabah' }); // retry
    expect(duePublish(at('2026-12-07T18:05:00Z'))).toEqual({ isoDate: '2026-12-07', slot: 'aksam' });
    expect(duePublish(at('2026-12-07T16:30:00Z'))).toBeNull();
  });

  it('keeps the animated lunch edition for manual runs but never starts it on schedule', () => {
    expect(timeLabel({ isoDate: '2026-12-05', slot: 'ogle' })).toBe('12:30');
    expect(isAnimated('ogle')).toBe(true);
    expect(isAnimated('sabah')).toBe(false);
    expect(isSlot('ogle')).toBe(true);
    expect(ACTIVE_SLOTS).toEqual(['sabah', 'aksam']);
    expect(duePrepare(at('2026-12-07T10:35:00Z'))).toBeNull(); // 11:35 CET
    expect(duePublish(at('2026-12-07T11:10:00Z'))).toBeNull();
    expect(nearestEdition(at('2026-12-07T11:30:00Z')).slot).not.toBe('ogle');
    expect(editionKey({ isoDate: '2026-12-07', slot: 'ogle' })).toBe('2026-12-07-ogle');
  });

  it('keeps the weekend morning window open until 12:30', () => {
    // Saturday 12:10 CET: the 09:30 morning window is still open until 12:30.
    expect(duePublish(at('2026-12-05T11:10:00Z'))).toEqual({ isoDate: '2026-12-05', slot: 'sabah' });
    expect(duePublish(at('2026-12-05T11:40:00Z'))).toBeNull();
    expect(duePublish(at('2026-12-05T09:00:00Z'))).toEqual({ isoDate: '2026-12-05', slot: 'sabah' });
  });

  it('keys the morning by date alone and chains editions across midnight', () => {
    expect(editionKey({ isoDate: '2026-12-07', slot: 'sabah' })).toBe('2026-12-07');
    expect(editionKey({ isoDate: '2026-12-07', slot: 'aksam' })).toBe('2026-12-07-aksam');
    expect(previousEdition({ isoDate: '2026-12-07', slot: 'sabah' })).toEqual({ isoDate: '2026-12-06', slot: 'aksam' });
    expect(previousEdition({ isoDate: '2026-12-07', slot: 'ogle' })).toEqual({ isoDate: '2026-12-07', slot: 'sabah' });
    expect(previousEdition({ isoDate: '2026-12-07', slot: 'aksam' })).toEqual({ isoDate: '2026-12-07', slot: 'ogle' });
    expect(nearestEdition(at('2026-12-07T16:30:00Z')).slot).toBe('aksam');
  });
});
