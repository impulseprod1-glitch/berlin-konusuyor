import { writeFileSync } from 'node:fs';
import { usesSubscription } from './abonelik.ts';
import { config } from './config.ts';
import { carouselKey } from './karusel/yayin.ts';
import { loadCarousels, type CarouselPost } from './karusel/takvim.ts';
import { eventsKey, eventsPublishAt, kindOn, type EventsEdition } from './events/schedule.ts';
import { prepareLead, reelKey, reelKind, reelPublishAt, type ReelEdition, type ReelKind } from './reels/plan.ts';
import { ACTIVE_SLOTS, publishAt, editionKey, type Edition } from './schedule.ts';
import { addDays, localParts, sleep } from './time.ts';

/*
 * GitHub starts this repository's cron runs hours late, so the editions are
 * started from a long-running scheduler job instead: it sleeps until each step
 * of an edition and starts that workflow through the API. workflow_dispatch
 * events create runs even when sent with the job's own GITHUB_TOKEN, so no
 * personal token and no outside service is needed. Each scheduler run covers a
 * few hours; the workflow then starts its successor.
 */

export type Workflow = 'stories-liste.yml' | 'stories-prepare.yml' | 'stories-publish.yml' | 'events.yml' | 'stories-carousel.yml' | 'stories-reels.yml';

export interface Step {
  at: Date;
  edition: Edition | EventsEdition | CarouselPost | ReelEdition;
  name: string;
  workflow: Workflow;
  inputs: Record<string, string>;
}

/**
 * Minutes relative to the publish time. Prepare runs only for the edition that
 * is due (`scheduled`); publish waits inside the job until the publish time and
 * prepares the edition itself if prepare failed. The retry is a no-op once the
 * edition is out – markers in Firebase Storage prevent double posts.
 */
interface PlanStep {
  name: string;
  offset: number;
  workflow: Workflow;
  inputs: Record<string, string>;
}

const PLAN: PlanStep[] = [
  { name: 'prepare', offset: -55, workflow: 'stories-prepare.yml', inputs: { scheduled: 'true' } },
  { name: 'publish', offset: -20, workflow: 'stories-publish.yml', inputs: {} },
  { name: 'publish retry', offset: 30, workflow: 'stories-publish.yml', inputs: {} },
];

/** The news list for the scheduled task that writes the bulletin (abonelik.ts). */
const LIST_STEP: PlanStep = { name: 'news list', offset: -config.abonelik.listLeadMinutes, workflow: 'stories-liste.yml', inputs: { scheduled: 'true' } };

/**
 * The weekly events slots (Thursday series, Monday list): prepare a few hours
 * (Monday: half an hour) ahead for the Telegram veto, publish like the news.
 */
const EVENTS_PLAN = (e: EventsEdition) => [
  { name: 'events prepare', offset: -config.events[e.kind].prepareLeadMinutes, inputs: { step: 'prepare', scheduled: 'true' } },
  { name: 'events publish', offset: -20, inputs: { step: 'publish', scheduled: 'true' } },
  { name: 'events publish retry', offset: 30, inputs: { step: 'publish', scheduled: 'true' } },
];

/** A feed post: the preview a day ahead, then each look for the editor's approval. */
const CAROUSEL_PLAN = [
  { name: 'carousel prepare', offset: -config.carousel.previewLeadMinutes, step: 'prepare' },
  ...config.carousel.attemptMinutes.map((offset) => ({ name: 'carousel publish', offset, step: 'publish' })),
];

/** A Reel day: made some hours before (shown a day ahead when finished by hand), then the publish attempts. */
const reelsPlan = (kind: ReelKind) => [
  { name: 'reels prepare', offset: -prepareLead(kind), step: 'prepare' },
  ...config.reels.attemptMinutes.map((offset) => ({ name: 'reels publish', offset, step: 'publish' })),
];

/** Steps with from < at <= until, in time order. */
export function stepsBetween(from: Date, until: Date, carousels: CarouselPost[] = []): Step[] {
  const first = localParts(from).isoDate;
  const days = Math.ceil((until.getTime() - from.getTime()) / 86_400_000) + 1;
  const steps: Step[] = [];
  for (let d = -1; d <= days; d++) {
    for (const slot of ACTIVE_SLOTS) {
      const edition = { isoDate: addDays(first, d), slot };
      for (const p of usesSubscription(edition) ? [LIST_STEP, ...PLAN] : PLAN) {
        const at = new Date(publishAt(edition).getTime() + p.offset * 60_000);
        if (at > from && at <= until) steps.push({ at, edition, name: p.name, workflow: p.workflow, inputs: p.inputs });
      }
    }
    const isoDate = addDays(first, d);
    const kind = config.events.enabled ? kindOn(isoDate) : null;
    if (kind) {
      const edition = { isoDate, kind };
      for (const p of EVENTS_PLAN(edition)) {
        const at = new Date(eventsPublishAt(edition).getTime() + p.offset * 60_000);
        if (at > from && at <= until) steps.push({ at, edition, name: p.name, workflow: 'events.yml', inputs: p.inputs });
      }
    }
    const reel = reelKind(isoDate);
    if (reel) {
      const edition: ReelEdition = { isoDate };
      for (const p of reelsPlan(reel)) {
        const at = new Date(reelPublishAt(edition).getTime() + p.offset * 60_000);
        if (at > from && at <= until) steps.push({ at, edition, name: p.name, workflow: 'stories-reels.yml', inputs: { step: p.step, date: isoDate, scheduled: 'true' } });
      }
    }
  }
  for (const edition of carousels) {
    if (!edition.publishAt) continue;
    for (const p of CAROUSEL_PLAN) {
      const at = new Date(edition.publishAt.getTime() + p.offset * 60_000);
      if (at > from && at <= until) steps.push({ at, edition, name: p.name, workflow: 'stories-carousel.yml', inputs: { step: p.step, code: edition.code, scheduled: 'true' } });
    }
  }
  return steps.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/**
 * Where a run starts. A successor continues exactly where its predecessor
 * stopped; steps more than this late are dropped (their windows have closed).
 * A run without a predecessor (first start, cron fallback) catches up only on
 * the last few minutes.
 */
const MAX_CATCH_UP_MINUTES = 90;
const FRESH_START_MINUTES = 15;

export function startFrom(now: Date, after?: Date): Date {
  const floor = now.getTime() - (after ? MAX_CATCH_UP_MINUTES : FRESH_START_MINUTES) * 60_000;
  return new Date(Math.max(after?.getTime() ?? 0, floor));
}

export interface SchedulerOptions {
  repo: string;
  token: string;
  ref: string;
  hours: number;
  after?: Date;
  /** File that always holds the time up to which every step was handled. */
  progressFile?: string;
}

export async function runScheduler(o: SchedulerOptions): Promise<void> {
  const now = new Date();
  const from = startFrom(now, o.after);
  const until = new Date(now.getTime() + o.hours * 3_600_000);
  const progress = (t: Date) => o.progressFile && writeFileSync(o.progressFile, t.toISOString());
  progress(from);

  const carousels = loadCarousels();
  carousels.problems.forEach((p) => console.warn(`Carousel left out: ${p}`));
  const steps = stepsBetween(from, until, carousels.posts);
  console.log(`Scheduler ${berlin(from)} → ${berlin(until)} (Berlin): ${steps.length} step(s)`);
  for (const s of steps) console.log(`  ${berlin(s.at)}  ${s.name} ${stepKey(s.edition)}`);

  for (const s of steps) {
    const wait = s.at.getTime() - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      await dispatch(s, o);
      console.log(`${berlin(new Date())} started ${s.workflow} (${s.name} ${stepKey(s.edition)})`);
    } catch (err) {
      // One failed start must not stop the later steps; the retry step covers publish.
      console.error(`${berlin(new Date())} could not start ${s.workflow}: ${(err as Error).message}`);
      process.exitCode = 1;
    }
    progress(s.at);
  }

  const rest = until.getTime() - Date.now();
  if (rest > 0) await sleep(rest);
  progress(until);
}

async function dispatch(s: Step, o: SchedulerOptions): Promise<void> {
  const url = `https://api.github.com/repos/${o.repo}/actions/workflows/${s.workflow}/dispatches`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${o.token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: o.ref, inputs: s.inputs }),
    }).catch((err: Error) => err);
    if (!(res instanceof Error) && res.ok) return;
    const reason = res instanceof Error ? res.message : `${res.status} ${await res.text()}`;
    if (attempt >= 4) throw new Error(reason);
    await sleep(attempt * 30_000);
  }
}

function berlin(d: Date): string {
  const p = localParts(d);
  return `${p.isoDate} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

const stepKey = (e: Step['edition']) => ('code' in e ? carouselKey(e) : 'kind' in e ? eventsKey(e) : 'slot' in e ? editionKey(e) : reelKey(e));
