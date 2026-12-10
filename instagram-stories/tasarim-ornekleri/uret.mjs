// Örnek story tasarımlarını 1080×1920 PNG olarak üretir:  node tasarim-ornekleri/uret.mjs
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { STILLER } from './stiller.mjs';

const require = createRequire(import.meta.url);
const { chromium } = (() => {
  try { return require('playwright'); } catch { return require('playwright-core'); }
})();

const out = fileURLToPath(new URL('./png/', import.meta.url));
mkdirSync(out, { recursive: true });
const only = process.argv.slice(2);
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
for (const [name, html] of STILLER) {
  if (only.length && !only.some((o) => name.startsWith(o))) continue;
  await page.setContent(html(), { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${out}${name}.png`, type: 'png' });
  console.log('✓', name);
}
await browser.close();
