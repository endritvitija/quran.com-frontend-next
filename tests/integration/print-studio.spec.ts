/* eslint-disable no-await-in-loop -- Navigation must finish before the next screenshot. */
import fs from 'fs';

import { expect, Page, test } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';

import { basmala, Mark } from '../../src/components/PrintStudio/engine/drawing';
import type { RowData } from '../../src/components/PrintStudio/engine/source';

test.use({ viewport: { width: 1440, height: 1350 } });
test.beforeEach(async ({ page, baseURL }) => {
  test.skip(
    !baseURL?.match(/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/),
    'Local print service only',
  );
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL!) ? route.continue() : route.abort(),
  );
  await page.goto('/print-studio', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('status')).toHaveText('Preview checked', { timeout: 90000 });
});

async function exportPdf(page: Page, mode: string) {
  await page.getByTitle('Export PDF').click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('select').first().selectOption(mode);
  const downloading = page.waitForEvent('download', { timeout: 300000 });
  await dialog.getByText('Generate PDF').click();
  const file = await downloading;
  const doc = await PDFDocument.load(fs.readFileSync((await file.path())!));
  return doc;
}

test('first six generated pages are stable through zoom, full pagination and range export', async ({
  page,
}, info) => {
  test.setTimeout(150000);
  await expect(page.getByLabel('Typeface')).toHaveValue('Uthmanic V2');
  await expect(page.getByLabel('Font family')).toHaveValue('Source Serif 4');
  await expect(page.locator('article text[direction="rtl"]').first()).toHaveAttribute(
    'font-family',
    /^StudioQCF2P1,/,
  );
  await expect(page.locator('article text[direction="ltr"]').first()).toHaveAttribute(
    'font-family',
    'StudioSourceSerif4',
  );
  await page.getByLabel('Zoom', { exact: true }).selectOption('Actual size');
  const preview: string[] = [];
  const sheet = page.locator('article');
  for (let n = 1; n <= 6; n += 1) {
    await expect(sheet).toHaveAttribute('aria-label', `Book page ${n}`);
    preview.push(await sheet.locator('div svg').innerHTML());
    await sheet.screenshot({ path: info.outputPath(`page-${n}.png`) });
    if (n < 6) await page.getByTitle('Next page').click();
  }
  await page.getByTitle('Zoom out').click();
  await page.getByText('Calculate exact page count').first().click();
  await expect(page.getByRole('status')).toHaveText('Layout checked');
  for (let n = 1; n <= 6; n += 1) {
    await expect(sheet).toHaveAttribute('aria-label', `Book page ${n}`);
    expect(await sheet.locator('div svg').innerHTML()).toBe(preview[n - 1]);
    if (n < 6) await page.getByTitle('Next page').click();
  }
  const pdf = await exportPdf(page, 'Generated pages');
  expect(pdf.getPageCount()).toBe(6);
  pdf.getPages().forEach((p) => {
    expect(p.getWidth()).toBeCloseTo((176 * 72) / 25.4, 2);
    expect(p.getHeight()).toBeCloseTo((250 * 72) / 25.4, 2);
  });
  fs.writeFileSync(info.outputPath('B5-six.pdf'), await pdf.save());
});

test('small fixed layout rejects overflow and original layout can fit larger paper', async ({
  page,
}) => {
  await page.getByLabel('Book format').selectOption('A5');
  await page.getByLabel('Binding', { exact: true }).selectOption('Left to right');
  await page.getByText('Layout', { exact: true }).first().click();
  await page.getByLabel('Layout mode').selectOption('Fixed lines');
  await page.getByLabel('Rows per page').fill('25');
  await page.getByLabel('Require the chosen row count').check();
  await expect(page.locator('div[role="alert"]')).toContainText('height');
  await expect(page.getByTitle('Export PDF')).toBeDisabled();
  await page.getByLabel('Book format').selectOption('Custom');
  await page.getByLabel('Width', { exact: true }).fill('310');
  await page.getByLabel('Height', { exact: true }).fill('430');
  await page.getByLabel('Layout mode').selectOption('Original Mushaf');
  await expect(page.getByRole('status')).toHaveText('Preview checked');
  await page.getByText('Calculate exact page count').first().click();
  await expect(page.getByText('604 pages · exact').first()).toBeVisible();
});

test('opt-in complete book export keeps all original pairs and verse markers', async ({
  page,
}, info) => {
  test.skip(process.env.PRINT_FULL !== '1', 'Set PRINT_FULL=1 to render the full book.');
  test.setTimeout(360000);
  const source: RowData[] = JSON.parse(fs.readFileSync('albanian-wbw.json', 'utf8'));
  const pairs: { ar: string; sq: string[] }[] = [];
  const glyphs = JSON.parse(fs.readFileSync('data/print-v2.json', 'utf8')) as string[];
  const expected = glyphs.flatMap((line, n) => line.split('|').map((g) => [n + 1, g]));
  const rendered: unknown[][] = [];
  let markers = 0;
  let pages = 0;
  const batches = new Set<string>();
  page.on('request', (req) => {
    if (!req.url().endsWith('/api/print-studio/pdf')) return;
    const batch = req.postDataJSON().pages as Mark[][];
    const id = JSON.stringify(batch[0]);
    if (batches.has(id)) return;
    batches.add(id);
    pages += batch.length;
    batch.flat().forEach(([kind, , , , text, sourcePage, glyph]) => {
      if ((kind === 'ar' && text !== basmala) || kind === 'number') {
        rendered.push([sourcePage, glyph]);
      }
      if (kind === 'ar' && text !== basmala) pairs.push({ ar: text, sq: [] });
      if (kind === 'sq') pairs[pairs.length - 1].sq.push(text);
      if (kind === 'number') markers += 1;
    });
  });
  const pdf = await exportPdf(page, 'Complete Quran');
  expect(pdf.getPageCount()).toBe(pages);
  expect(pairs.length).toBe(77429);
  expect(markers).toBe(6236);
  expect(rendered).toEqual(expected);
  expect(
    source.findIndex(
      (row, i) => row.arabisht !== pairs[i].ar || row.shqip !== pairs[i].sq.join(' '),
    ),
  ).toBe(-1);
  fs.writeFileSync(info.outputPath('B5-complete.pdf'), await pdf.save());
});

test('preset edits, optimizer and a reflowed ayah preserve the original text', async ({ page }) => {
  const settings = page.getByLabel('Current preset');
  await settings.selectOption('A4 — Balanced');
  await expect(page.getByRole('spinbutton', { name: 'Arabic size', exact: true })).toHaveValue(
    '18',
  );
  await page.getByRole('spinbutton', { name: 'Arabic size', exact: true }).fill('20');
  await page.getByTitle('Undo').click();
  await expect(page.getByRole('spinbutton', { name: 'Arabic size', exact: true })).toHaveValue(
    '18',
  );
  await page.getByTitle('Redo').click();
  page.once('dialog', (dialog) => dialog.accept('Print proof'));
  await page.getByTitle('Save preset').click();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(settings).toHaveValue('Print proof');
  await expect(page.getByRole('spinbutton', { name: 'Arabic size', exact: true })).toHaveValue(
    '20',
  );
  await page.getByTitle('Optimize layout').click();
  await page.getByText('Apply and preview').click();
  await expect(page.getByRole('spinbutton', { name: 'Arabic size', exact: true })).toHaveValue(
    '20',
  );
  await page.getByTitle('Preview range').click();
  await page.getByRole('dialog').locator('select').first().selectOption('Ayah range');
  await page.getByLabel('Start ayah').fill('27:30');
  await page.getByLabel('End ayah').fill('27:30');
  await page.getByText('Update preview').click();
  await expect(page.getByRole('status')).toHaveText('Layout checked');
  const pdf = await exportPdf(page, 'Ayah range');
  expect(pdf.getPageCount()).toBe(1);
  const rows: RowData[] = JSON.parse(fs.readFileSync('albanian-wbw.json', 'utf8'));
  const arabic = rows
    .filter((row) => row.surah_no === 27 && row.ayah_no === 30)
    .map((row) => row.arabisht);
  expect(
    await page
      .locator('article text[direction="rtl"]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label'))),
  ).toEqual([...arabic, '٣٠']);
});

test('traditional B5 pairs, automatic density trials and reference passage', async ({
  page,
}, info) => {
  test.setTimeout(180000);
  await page.getByLabel('Current preset').selectOption('B5 — Traditional Word-by-Word');
  await page.getByLabel('Zoom', { exact: true }).selectOption('Actual size');
  const sheet = page.locator('article');
  await expect(sheet.getByText('البقرة')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Preview checked');
  const previews: string[] = [];
  for (let n = 1; n <= 6; n += 1) {
    await expect(sheet).toHaveAttribute('aria-label', `Book page ${n}`);
    previews.push(await sheet.locator('div svg').innerHTML());
    await sheet.screenshot({ path: info.outputPath(`page-${n}.png`) });
    if (n < 6) await page.getByTitle('Next page').click();
  }
  await page.getByText('Compare layouts', { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Exact pages')).toBeVisible({ timeout: 90000 });
  const counts = await dialog
    .locator('table')
    .first()
    .locator('tbody tr')
    .last()
    .locator('td')
    .allTextContents();
  expect(Number(counts[1])).toBeLessThan(Number(counts[0]));
  await expect(dialog.locator('table').last().locator('tbody tr')).toHaveCount(5);
  await dialog.screenshot({ path: info.outputPath('comparison.png') });
  await dialog.getByTitle('Close').click();
  await page.getByText('Calculate exact page count').first().click();
  await expect(page.getByRole('status')).toHaveText('Layout checked');
  for (let n = 1; n <= 6; n += 1) {
    await expect(sheet).toHaveAttribute('aria-label', `Book page ${n}`);
    expect(await sheet.locator('div svg').innerHTML()).toBe(previews[n - 1]);
    if (n < 6) await page.getByTitle('Next page').click();
  }
  const pdf = await exportPdf(page, 'Generated pages');
  expect(pdf.getPageCount()).toBe(6);
  fs.writeFileSync(info.outputPath('Traditional-six.pdf'), await pdf.save());
  await page.getByText('El-Bekare · 2:17–24', { exact: true }).click();
  await expect(sheet.getByText(/El-Bekare.*17–24/)).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Layout checked');
  await sheet.screenshot({ path: info.outputPath('reference.png') });
  const passage = await exportPdf(page, 'Ayah range');
  expect(passage.getPageCount()).toBe(1);
  fs.writeFileSync(info.outputPath('Traditional-2-17-24.pdf'), await passage.save());
  await page.getByLabel('Word colors').selectOption('Black only');
  await page.getByLabel('Separators').selectOption('None');
  await page.getByLabel('Page frame').selectOption('None');
  await expect(sheet.locator('path[stroke-dasharray]')).toHaveCount(0);
  await expect(sheet.locator('text[aria-label][fill="#80602D"]')).toHaveCount(8);
});
