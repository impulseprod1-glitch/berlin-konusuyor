import { describe, expect, it } from 'vitest';
import { toBerlinHours } from '../src/audience.ts';

describe('toBerlinHours', () => {
  it('shifts Pacific hours to Berlin hours, across DST', () => {
    expect(toBerlinHours({ '0': 5, '10': 7 }, new Date('2026-12-06T08:00:00Z'))[9]).toBe(5); // PST → CET: +9
    expect(toBerlinHours({ '0': 5, '10': 7 }, new Date('2026-12-06T08:00:00Z'))[19]).toBe(7);
    expect(toBerlinHours({ '0': 5 }, new Date('2026-07-06T08:00:00Z'))[9]).toBe(5); // PDT → CEST: +9
  });
});
