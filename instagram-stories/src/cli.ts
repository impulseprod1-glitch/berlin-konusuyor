import { mkdirSync, writeFileSync } from 'node:fs';
import { config, SLOTS, type SlotId } from './config.ts';
import { runConnectionCheck } from './check.ts';
import { editionKey, prepareEdition, produce, publishEdition } from './edition.ts';
import { requireEnv } from './env.ts';
import { renderSlides } from './render/render.ts';
import { editionSlides } from './render/templates.ts';
import { SAMPLE_STORIES } from './sample.ts';
import * as storage from './storage.ts';
import { sendMessage } from './telegram.ts';
import { localParts, zonedTime } from './time.ts';

/*
 * Usage:
 *   tsx src/cli.ts prepare --slot sabah|aksam [--now] [--force] [--date YYYY-MM-DD]
 *   tsx src/cli.ts publish --slot sabah|aksam [--now] [--date YYYY-MM-DD]
 *   tsx src/cli.ts preview [--slot sabah|aksam] [--sample]   → ./out/*.jpg, nothing uploaded
 *   tsx src/cli.ts check                     → connection check, finds IG_USER_ID
 *
 * Scheduled runs pass no flags and decide from the Berlin clock whether this
 * is the right run (the cron fires for both UTC offsets). --now skips that
 * check and the veto wait – for manual runs from the Actions tab.
 */

const [command = 'help', ...args] = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

const now = new Date();
const isoDate = option('--date') ?? localParts(now).isoDate;
const immediate = flag('--now');
/*
 * --slot auto (what the cron runs use) picks the edition from the Berlin clock:
 * prepare → the slot whose prepareHour is now; publish → the slot whose
 * publish window contains now. Outside every window the run exits quietly.
 */
function minutesFrom(slotId: SlotId): number {
  const s = SLOTS[slotId];
  return (now.getTime() - zonedTime(isoDate, s.publishAt.hour, s.publishAt.minute).getTime()) / 60_000;
}
const inPublishWindow = (id: SlotId) => minutesFrom(id) >= -40 && minutesFrom(id) <= config.maxPublishDelayHours * 60;

function resolveSlot(): SlotId | null {
  const requested = option('--slot') ?? 'sabah';
  if (requested !== 'auto') {
    if (!(requested in SLOTS)) throw new Error(`Unknown --slot "${requested}" (sabah | aksam | auto)`);
    return requested as SlotId;
  }
  const ids = Object.keys(SLOTS) as SlotId[];
  if (command === 'prepare') return ids.find((id) => SLOTS[id].prepareHour === localParts(now).hour) ?? null;
  if (command === 'publish') return ids.find(inPublishWindow) ?? null;
  return 'sabah';
}

const slotId = resolveSlot();
const slot = SLOTS[slotId ?? 'sabah'];
const key = editionKey(isoDate, slot.id);

const ALL_SECRETS = [
  'ANTHROPIC_API_KEY',
  'FIREBASE_SERVICE_ACCOUNT',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'IG_USER_ID',
  'IG_ACCESS_TOKEN',
];

async function main(): Promise<void> {
  switch (command) {
    case 'prepare': {
      requireEnv(...ALL_SECRETS);
      const hour = localParts(now).hour;
      if (!slotId || (!immediate && hour !== slot.prepareHour)) {
        console.log(`Berlin hour is ${hour}, ${slot.id} prepare runs at ${slot.prepareHour} – skipping (other DST slot)`);
        return;
      }
      if (!flag('--force') && (await storage.exists(key, 'manifest'))) {
        console.log(`Edition ${key} is already prepared – skipping (use --force to redo)`);
        return;
      }
      await prepareEdition(isoDate, slot, now);
      return;
    }

    case 'publish': {
      requireEnv(...ALL_SECRETS);
      if (!slotId || (!immediate && !inPublishWindow(slot.id))) {
        console.log(`${Math.round(minutesFrom(slot.id))} min from ${slot.id} publish time – outside the window, skipping`);
        return;
      }
      await publishEdition(isoDate, slot, { immediate });
      return;
    }

    case 'check': {
      // Reports every missing piece at once instead of stopping at the first.
      if (!(await runConnectionCheck())) process.exitCode = 1;
      return;
    }

    case 'preview': {
      const stories = flag('--sample') ? SAMPLE_STORIES : null;
      const rendered = stories
        ? await renderSlides(editionSlides(stories, isoDate, slot, { sample: true }))
        : (requireEnv('ANTHROPIC_API_KEY'), (await produce(isoDate, slot, now)).rendered);
      mkdirSync('out', { recursive: true });
      for (const slide of rendered) {
        writeFileSync(`out/${slide.name}.jpg`, slide.jpeg);
        console.log(`out/${slide.name}.jpg${slide.overflow.length > 0 ? `  ⚠ overflow: ${slide.overflow.join(', ')}` : ''}`);
      }
      return;
    }

    default:
      console.log('Usage: tsx src/cli.ts <prepare|publish|preview|check> [--now] [--force] [--sample] [--date YYYY-MM-DD]');
      process.exitCode = command === 'help' ? 0 : 1;
  }
}

main().catch(async (err: Error) => {
  console.error(err);
  process.exitCode = 1;
  // The editor should hear about a failed morning from Telegram, not from silence.
  if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID && command !== 'preview' && command !== 'check') {
    await sendMessage(`❌ <b>${command}</b> başarısız (${key}):\n${escapeText(err.message)}`).catch(() => {});
  }
});

function escapeText(text: string): string {
  return text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
}
