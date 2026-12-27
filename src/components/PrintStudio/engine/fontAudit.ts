/* eslint-disable react-func/max-lines-per-function */
import type { Page } from 'playwright-core';

// Ask Chromium which fonts actually shaped the text. FontFaceSet.check alone
// cannot detect a missing glyph that silently came from a system font.
export default async function auditFonts(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const probes = new Map<string, Set<string>>();
    document.querySelectorAll('text').forEach((node) => {
      const { fontFamily, fontWeight } = getComputedStyle(node);
      const key = `${fontWeight} 16px ${fontFamily}`;
      const set = probes.get(key) || new Set<string>();
      set.add(node.textContent || '');
      probes.set(key, set);
    });
    probes.forEach((runs, font) => {
      const probe = document.createElement('div');
      probe.className = 'probe';
      probe.style.cssText = `position:fixed;top:0;left:0;opacity:0;font:${font}`;
      probe.textContent = Array.from(runs).join(' ');
      document.body.appendChild(probe);
    });
    await document.fonts.ready;
  });
  const session = await page.context().newCDPSession(page);
  await session.send('DOM.enable');
  await session.send('CSS.enable');
  const { root } = await session.send('DOM.getDocument');
  const { nodeIds } = await session.send('DOM.querySelectorAll', {
    nodeId: root.nodeId,
    selector: '.probe',
  });
  await Promise.all(
    nodeIds.map(async (nodeId) => {
      const { fonts } = await session.send('CSS.getPlatformFontsForNode', { nodeId });
      if (!fonts.length || fonts.some((font) => !font.isCustomFont)) {
        throw Error('Font fallback detected. Check the local fonts and the source page mapping.');
      }
    }),
  );
  await session.detach();
  await page.evaluate(() => document.querySelectorAll('.probe').forEach((probe) => probe.remove()));
}
