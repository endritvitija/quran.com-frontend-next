/* eslint-disable react-func/max-lines-per-function */
import fs from 'fs/promises';
import path from 'path';

import type { NextApiRequest, NextApiResponse } from 'next';
import { chromium } from 'playwright-core';

import { Mark } from '@/components/PrintStudio/engine/drawing';
import auditFonts from '@/components/PrintStudio/engine/fontAudit';
import { fonts, fontCss } from '@/components/PrintStudio/engine/measure';
import {
  Settings,
  checkSettings,
  geometry,
  pixels,
} from '@/components/PrintStudio/engine/settings';
import svg from '@/components/PrintStudio/engine/svg';
import { v2, pageFile, pageFace } from '@/components/PrintStudio/engine/v2';

export const config = { api: { bodyParser: { sizeLimit: '4mb' }, responseLimit: '12mb' } };
let active = 0;
async function render(s: Settings, pages: Mark[][], res: NextApiResponse) {
  const { w, h } = geometry(s);
  const faces: Record<string, string> = { ...fonts };
  if (s.arabic === v2) {
    pages.flat().forEach(([kind, , , , , n]) => {
      if (kind === 'ar' || kind === 'number') {
        if (!n) throw Error('Missing page number.');
        faces[pageFace(n)] = pageFile(n);
      }
    });
  }
  if (Object.keys(faces).length > 100) {
    throw Error('Too many source fonts in a single print batch.');
  }
  const files: Record<string, string> = {};
  await Promise.all(
    Object.values(faces).map(async (file) => {
      const bytes = await fs.readFile(path.join(process.cwd(), 'public/fonts', file));
      files[file] = `data:font/${file.split('.').pop()};base64,${bytes.toString('base64')}`;
    }),
  );
  const css = fontCss((file) => files[file], faces);
  // Pad the media to whole pixels. The merger removes this rounding allowance at the bottom/right.
  const size = `${Math.ceil(pixels(w)) + 3}px ${Math.ceil(pixels(h)) + 3}px`;
  const content = pages.map((marks) => `<section>${svg(marks, s)}</section>`).join('');
  const html = `<!doctype html><meta charset="utf-8"><style>${css}
 @page{size:${size};margin:0}body{margin:0;-webkit-print-color-adjust:exact}
 section{width:${w}pt;height:${h}pt;break-after:page}section:last-child{break-after:auto}svg{display:block}</style>${content}`;
  const browser = await chromium.launch({ headless: true });
  const close = () => {
    browser.close().catch(() => undefined);
  };
  res.once('close', close);
  try {
    const page = await browser.newPage();
    await page.route('**/*', (route) => route.abort());
    await page.setContent(html);
    await page.evaluate(async () => {
      await document.fonts.ready;
      document.fonts.forEach((face) => {
        if (face.status === 'error') throw Error('Print font unavailable.');
      });
    });
    await auditFonts(page);
    return await page.pdf({
      preferCSSPageSize: true,
      displayHeaderFooter: false,
      scale: 1,
      printBackground: true,
    });
  } finally {
    res.off('close', close);
    await browser.close();
  }
}
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).end();
  if (
    !req.headers['content-type']?.startsWith('application/json') ||
    req.headers['sec-fetch-site'] === 'cross-site'
  ) {
    return res.status(403).end();
  }
  if (active >= 2) return res.status(429).send('Print renderer busy. Retry shortly.');
  const { settings, pages } = req.body || {};
  try {
    checkSettings(settings);
    geometry(settings);
    if (
      !Array.isArray(pages) ||
      !pages.length ||
      pages.length > 24 ||
      pages.flat().length > 32000
    ) {
      throw Error();
    }
  } catch {
    return res.status(400).send('Invalid print settings or page batch.');
  }
  active += 1;
  try {
    const bytes = await render(settings, pages, res);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(bytes);
  } catch (error) {
    const { message } = error as Error;
    if (message.startsWith('Font fallback')) return res.status(422).send(message);
    return res
      .status(500)
      .send(
        message.includes('Executable')
          ? 'Install Chromium with yarn playwright install chromium.'
          : 'Unable to render this batch. Check Chromium and local print fonts.',
      );
  } finally {
    active -= 1;
  }
}
