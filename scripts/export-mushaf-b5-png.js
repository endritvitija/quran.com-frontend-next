/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');

const { chromium } = require('@playwright/test');

const BASE_URL = process.env.MUSHAF_URL || 'http://localhost:3000/mushaf-wbw';
const OUTPUT_DIR =
  process.env.MUSHAF_OUTPUT_DIR || path.join(process.cwd(), 'exports', 'mushaf-b5-png');
const PAGES_TO_EXPORT = Number(process.env.MUSHAF_PAGES || 10);
// B5 (176mm x 250mm) at 300 DPI -> 2079 x 2953 px
const B5_WIDTH_PX = Number(process.env.MUSHAF_B5_WIDTH_PX || 2079);
const B5_HEIGHT_PX = Number(process.env.MUSHAF_B5_HEIGHT_PX || 2953);
const ARABIC_SCALE = Number(process.env.MUSHAF_ARABIC_SCALE || 0.68);
const WBW_FONT_SIZE_PX = Number(process.env.MUSHAF_WBW_FONT_SIZE_PX || 28);
const PAGE_PADDING_HORIZONTAL_MM = Number(process.env.MUSHAF_PADDING_X_MM || 8);
const PAGE_PADDING_VERTICAL_MM = Number(process.env.MUSHAF_PADDING_Y_MM || 3);

const ensureOutputDir = () => {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
};

const injectExportStyles = async (page) => {
  await page.addStyleTag({
    content: `
      body {
        background: #fff !important;
      }

      #mushaf-wbw-print-root > header {
        display: none !important;
      }

      #mushaf-wbw-print-root main {
        gap: 0 !important;
      }

      /* Hide per-page title bar in export — frees vertical space for 15 lines */
      #mushaf-wbw-print-root section[id^="mushaf-page-"] > header {
        display: none !important;
      }

      #mushaf-wbw-print-root section[id^="mushaf-page-"] {
        width: ${B5_WIDTH_PX}px !important;
        min-height: ${B5_HEIGHT_PX}px !important;
        height: ${B5_HEIGHT_PX}px !important;
        overflow: hidden !important;
        box-sizing: border-box !important;
        margin: 0 auto !important;
        padding: ${PAGE_PADDING_VERTICAL_MM}mm ${PAGE_PADDING_HORIZONTAL_MM}mm !important;
        border: 0 !important;
        border-radius: 0 !important;
        background: #fff !important;
        box-shadow: none !important;
      }

      /* Tight row spacing: target 15 lines per page while preserving readability */
      #mushaf-wbw-print-root section[id^="mushaf-page-"] > div:nth-child(2) {
        gap: 0.5px !important;
        row-gap: 0.5px !important;
      }

      #mushaf-wbw-print-root [class*="pageLines"] {
        gap: 0.5px !important;
      }

      #mushaf-wbw-print-root section[id^="mushaf-page-"] > div:nth-child(2) > div {
        margin-block: 0 !important;
        padding-block: 0 !important;
      }

      /* Stretch each mushaf line to page width with balanced spacing */
      #mushaf-wbw-print-root [data-testid^="verse-arabic-"] {
        width: 100% !important;
      }

      #mushaf-wbw-print-root [data-testid^="verse-arabic-"] > div {
        width: 100% !important;
        display: flex !important;
        justify-content: space-between !important;
        align-items: flex-start !important;
        gap: 0 !important;
      }

      #mushaf-wbw-print-root [class*="verseTextContainer"] {
        gap: 0 !important;
      }

      #mushaf-wbw-print-root [class*="largeQuranTextLayout"] {
        line-height: 1.02 !important;
      }

      #mushaf-wbw-print-root [class*="wbwContainer"] {
        padding-block-start: 0 !important;
        padding-block-end: 0 !important;
        padding-inline: 0 !important;
      }

      #mushaf-wbw-print-root [class*="QuranWord_container"] {
        vertical-align: top !important;
      }

      /* Arabic glyphs: make slightly smaller for better B5 fit */
      #mushaf-wbw-print-root [data-font="code_v1"] {
        font-size: ${ARABIC_SCALE}em !important;
        line-height: 1 !important;
      }

      /* Word-by-word translation: make more readable */
      #mushaf-wbw-print-root p[dir="auto"] {
        font-size: ${WBW_FONT_SIZE_PX}px !important;
        line-height: 1.05 !important;
        margin: 0 !important;
      }
    `,
  });
};

const waitForMushafPage = async (page, pageNumber) => {
  const selector = `#mushaf-page-${pageNumber}`;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const element = await page.$(selector);
    if (element) return selector;
    await page.mouse.wheel(0, 5000);
    await page.waitForTimeout(250);
  }
  throw new Error(`Could not load ${selector}`);
};

const run = async () => {
  ensureOutputDir();

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 2400, height: 3400 },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();

  console.log(`Opening: ${BASE_URL}`);
  await page.goto(BASE_URL, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForSelector('#mushaf-page-1', { timeout: 120000 });
  await injectExportStyles(page);

  for (let i = 1; i <= PAGES_TO_EXPORT; i += 1) {
    const selector = await waitForMushafPage(page, i);
    const locator = page.locator(selector);
    await locator.scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);

    const filename = `mushaf-b5-page-${String(i).padStart(2, '0')}.png`;
    const filePath = path.join(OUTPUT_DIR, filename);
    await locator.screenshot({ path: filePath });
    console.log(`Saved ${filename}`);
  }

  await browser.close();
  console.log(`Done. PNG files saved in: ${OUTPUT_DIR}`);
};

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
