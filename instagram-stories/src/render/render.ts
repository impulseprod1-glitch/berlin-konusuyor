import { chromium, type Browser } from 'playwright-core';
import type { SlideSource } from './templates.ts';

export interface RenderedSlide {
  name: string;
  jpeg: Buffer;
  /** data-fit blocks whose text still overflowed at the minimum size. */
  overflow: string[];
}

/**
 * Uses the system Google Chrome (preinstalled on GitHub's Ubuntu runners), so
 * CI does not download a browser every morning. CHROME_PATH overrides it.
 */
export function launchBrowser(): Promise<Browser> {
  const executablePath = process.env.CHROME_PATH;
  // The city model (maket.ts) draws WebGL without a graphics card; Chrome wants to be asked for that.
  const args = ['--enable-unsafe-swiftshader'];
  return chromium.launch(executablePath ? { executablePath, args } : { channel: 'chrome', args });
}

export async function renderSlides(slides: SlideSource[]): Promise<RenderedSlide[]> {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    const rendered: RenderedSlide[] = [];
    for (const slide of slides) {
      await page.setViewportSize({ width: 1080, height: slide.height ?? 1920 });
      await page.setContent(slide.html, { waitUntil: 'load' });
      const overflow = (await page.evaluate('window.__ready()')) as string[];
      // Instagram story containers accept JPEG only.
      const jpeg = await page.screenshot({ type: 'jpeg', quality: 92 });
      rendered.push({ name: slide.name, jpeg, overflow });
    }
    return rendered;
  } finally {
    await browser.close();
  }
}
