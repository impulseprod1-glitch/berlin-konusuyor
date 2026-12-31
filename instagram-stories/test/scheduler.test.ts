import { beforeEach, describe, expect, it } from 'vitest';
import { config } from '../src/config.ts';
import { startFrom, stepsBetween } from '../src/scheduler.ts';

const weekly = config.events as { enabled: boolean };

const at = (iso: string) => new Date(iso);
const brief = (from: string, until: string) =>
  stepsBetween(at(from), at(until)).map((s) => `${s.at.toISOString().slice(0, 16)} ${s.name} ${'slot' in s.edition ? s.edition.slot : 'kind' in s.edition ? s.edition.kind : 'code' in s.edition ? s.edition.code : 'reels'} ${s.workflow}`);

beforeEach(() => {
  weekly.enabled = true;
});

describe('without the weekly events', () => {
  it('starts neither slot, and only the Monday Reel written by hand', () => {
    weekly.enabled = false;
    // After 1 January, which has a Reel finished by hand (reels-hazir/).
    const week = brief('2027-01-02T00:00:00Z', '2027-01-12T00:00:00Z');
    expect(week.filter((s) => s.includes('events.yml'))).toEqual([]);
    expect(week.filter((s) => s.includes('reels prepare')).map((s) => s.slice(0, 10))).toEqual(['2027-01-04', '2027-01-08']);
  });
});

describe('scheduler steps', () => {
  it('starts a winter evening edition on time (19:30 CET = 18:30 UTC)', () => {
    // A Monday: the events list (18:00 CET) comes first.
    expect(brief('2026-12-07T13:00:00Z', '2026-12-07T18:15:00Z')).toEqual([
      '2026-12-07T16:30 events prepare pazartesi events.yml',
      '2026-12-07T16:40 events publish pazartesi events.yml',
      '2026-12-07T17:18 news list aksam stories-liste.yml',
      '2026-12-07T17:30 events publish retry pazartesi events.yml',
      '2026-12-07T17:35 prepare aksam stories-prepare.yml',
      '2026-12-07T18:10 publish aksam stories-publish.yml',
    ]);
  });

  it('covers the morning, the weekend hour and summer time', () => {
    // Saturday 09:30 CET
    expect(brief('2026-12-05T06:00:00Z', '2026-12-05T11:00:00Z')).toEqual([
      '2026-12-05T07:18 news list sabah stories-liste.yml',
      '2026-12-05T07:35 prepare sabah stories-prepare.yml',
      '2026-12-05T08:10 publish sabah stories-publish.yml',
      '2026-12-05T09:00 publish retry sabah stories-publish.yml',
    ]);
    // Monday 07:30 CEST
    expect(brief('2026-07-06T04:00:00Z', '2026-07-06T05:15:00Z')).toEqual([
      '2026-07-06T04:18 news list sabah stories-liste.yml',
      '2026-07-06T04:35 prepare sabah stories-prepare.yml',
      '2026-07-06T05:10 publish sabah stories-publish.yml',
    ]);
  });

  it('lists every step of a day exactly once across midnight', () => {
    const steps = stepsBetween(at('2026-12-07T12:00:00Z'), at('2026-12-08T12:00:00Z')).filter((s) => s.workflow !== 'events.yml');
    expect(steps).toHaveLength(8);
    expect(new Set(steps.map((s) => s.at.getTime())).size).toBe(8);
    expect(steps.map((s) => ('slot' in s.edition ? s.edition.slot : '')).join(' ')).toBe('aksam aksam aksam aksam sabah sabah sabah sabah');
  });

  it('lets consecutive runs hand over without gaps or repeats', () => {
    const a = stepsBetween(at('2026-12-07T15:00:00Z'), at('2026-12-07T18:10:00Z'));
    const b = stepsBetween(at('2026-12-07T18:10:00Z'), at('2026-12-07T23:00:00Z'));
    expect(a.map((s) => s.name)).toEqual(['events prepare', 'events publish', 'news list', 'events publish retry', 'prepare', 'publish']);
    expect(b.map((s) => s.name)).toEqual(['publish retry']);
  });
});

describe('weekly events steps', () => {
  it('prepares Thursday 17:00 and publishes 20:00 Berlin time', () => {
    const events = brief('2026-12-17T12:00:00Z', '2026-12-17T21:00:00Z').filter((s) => s.includes('events.yml'));
    expect(events).toEqual([
      '2026-12-17T16:00 events prepare seri events.yml',
      '2026-12-17T18:40 events publish seri events.yml',
      '2026-12-17T19:30 events publish retry seri events.yml',
    ]);
  });

  it('has no events steps on other days', () => {
    expect(brief('2026-12-15T00:00:00Z', '2026-12-16T23:00:00Z').filter((s) => s.includes('events.yml'))).toEqual([]);
  });
});

describe('Monday Reel steps', () => {
  const reels = (from: string, until: string) => brief(from, until).filter((s) => s.includes('stories-reels.yml'));

  it('makes it at noon and looks for the approval four times from 18:30 CET', () => {
    expect(reels('2027-01-04T00:00:00Z', '2027-01-05T00:00:00Z')).toEqual([
      '2027-01-04T11:00 reels prepare reels stories-reels.yml',
      '2027-01-04T17:30 reels publish reels stories-reels.yml',
      '2027-01-04T18:10 reels publish reels stories-reels.yml',
      '2027-01-04T19:10 reels publish reels stories-reels.yml',
      '2027-01-04T20:40 reels publish reels stories-reels.yml',
    ]);
  });

  it('starts on 4 January and stays on Mondays', () => {
    // The only one before is the New Year greeting, finished by hand.
    expect(new Set(reels('2026-12-30T00:00:00Z', '2027-01-04T00:00:00Z').map((x) => x.slice(0, 10)))).toEqual(new Set(['2026-12-31', '2027-01-01']));
    expect(reels('2027-01-02T00:00:00Z', '2027-01-04T00:00:00Z')).toEqual([]);
    expect(reels('2027-01-05T00:00:00Z', '2027-01-08T00:00:00Z')).toEqual([]);
    expect(reels('2027-01-08T00:00:00Z', '2027-01-08T17:31:00Z')).toEqual(['2027-01-08T15:00 reels prepare reels stories-reels.yml', '2027-01-08T17:30 reels publish reels stories-reels.yml']);
  });
});

describe('Reel finished by hand', () => {
  it('is shown a day ahead and posted at its own time, each step with its day', () => {
    const steps = stepsBetween(at('2026-12-27T00:00:00Z'), at('2026-12-30T00:00:00Z')).filter((s) => s.workflow === 'stories-reels.yml');
    expect(steps.map((s) => `${s.at.toISOString().slice(0, 16)} ${s.name}`)).toEqual([
      '2026-12-28T11:00 reels prepare',
      '2026-12-29T11:00 reels publish',
      '2026-12-29T11:40 reels publish',
      '2026-12-29T12:40 reels publish',
      '2026-12-29T14:10 reels publish',
    ]);
    expect(steps.every((s) => s.inputs.date === '2026-12-29' && s.inputs.scheduled === 'true')).toBe(true);
  });
});

describe('carousel steps', () => {
  const post = (code: string, publishAt?: Date) => ({ code, title: code, caption: 'x', slides: [], hash: 'h', ...(publishAt ? { publishAt, isoDate: '2026-12-26' } : {}) });
  const steps = (from: string, until: string, ...posts: ReturnType<typeof post>[]) =>
    stepsBetween(at(from), at(until), posts)
      .filter((s) => s.workflow === 'stories-carousel.yml')
      .map((s) => `${s.at.toISOString().slice(0, 16)} ${s.inputs.step} ${s.inputs.code}`);

  it('shows a post a day ahead and looks for the approval four times (11:00 CET)', () => {
    expect(steps('2026-12-24T00:00:00Z', '2026-12-27T00:00:00Z', post('K05', at('2026-12-26T10:00:00Z')))).toEqual([
      '2026-12-25T10:00 prepare K05',
      '2026-12-26T10:00 publish K05',
      '2026-12-26T10:40 publish K05',
      '2026-12-26T11:40 publish K05',
      '2026-12-26T13:10 publish K05',
    ]);
  });

  it('never starts a post without a date', () => {
    expect(steps('2026-12-01T00:00:00Z', '2027-02-01T00:00:00Z', post('K11'))).toEqual([]);
  });
});

describe('scheduler start', () => {
  const now = at('2026-12-07T18:00:00Z');

  it('continues where the previous run stopped', () => {
    expect(startFrom(now, at('2026-12-07T17:58:00Z'))).toEqual(at('2026-12-07T17:58:00Z'));
  });

  it('drops steps whose windows have long closed', () => {
    expect(startFrom(now, at('2026-12-07T10:00:00Z'))).toEqual(at('2026-12-07T16:30:00Z'));
  });

  it('catches up only a few minutes on a fresh start', () => {
    expect(startFrom(now)).toEqual(at('2026-12-07T17:45:00Z'));
  });
});
