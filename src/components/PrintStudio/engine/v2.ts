/* eslint-disable no-await-in-loop -- Limit parallel font downloads for the complete book. */
import type { Word } from './source';

export const v2 = 'Uthmanic V2';
export const openingGlyphs = '\uFC41\uFC42\uFC43\uFC44';
export const pageFace = (page: number) => `QCF2P${page}`;
export function pageFile(page: number) {
  if (!Number.isInteger(page) || page < 1 || page > 604) throw Error('Invalid V2 source page.');
  return `quran/hafs/v2/woff2/p${page}.woff2`;
}
const loaded = new Map<number, Promise<void>>();
function loadPage(page: number) {
  const hit = loaded.get(page);
  if (hit) return hit;
  const face = new FontFace(
    `Studio${pageFace(page)}`,
    `url("/fonts/${pageFile(page)}") format("woff2")`,
  );
  const pending = face
    .load()
    .then((font) => {
      document.fonts.add(font);
    })
    .catch(() => {
      loaded.delete(page);
      throw Error(`Could not load Uthmanic V2 page ${page}. Check the local Quran fonts.`);
    });
  loaded.set(page, pending);
  return pending;
}
export async function loadPages(
  words: Word[],
  signal: AbortSignal,
  progress: (message: string) => void,
) {
  const required = Array.from(new Set([1, ...words.map((word) => word.page)]));
  const pages = required.filter((n) => !loaded.has(n));
  for (let i = 0; i < pages.length; i += 12) {
    signal.throwIfAborted();
    progress(`Loading Uthmanic V2 · ${i + 1} / ${pages.length}`);
    await Promise.all(pages.slice(i, i + 12).map(loadPage));
  }
  // A previous calculation may have been cancelled with a batch still in flight.
  await Promise.all(required.map(loadPage));
}
