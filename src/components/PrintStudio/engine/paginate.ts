/* eslint-disable react-func/max-lines-per-function */
/* eslint-disable no-restricted-syntax -- Ordered windows require early exit. */
/* eslint-disable no-await-in-loop -- Process one batch at a time for cancellation and bounded memory. */
/* eslint-disable max-lines */
import { compose, Row } from './compose';
import { Header, runningHeader } from './header';
import { Measure } from './measure';
import { geometry, isLeft, Settings, compact, separator } from './settings';
import { Word } from './source';

export const opening = (w: Word) => w.v === 1 && w.p === 1;
export const hasBismillah = (w: Word) => opening(w) && w.c !== 1 && w.c !== 9;
export const first = (r: Row) => r.cells[0].word;
export const heading = (s: Settings) => Math.max(22, s.size * 1.55);
export const prayer = (s: Settings) => s.size * 2.15;
export function intro(s: Settings, w: Word) {
  const band =
    (opening(w) && s.headers ? heading(s) : 0) + (hasBismillah(w) && s.bismillah ? prayer(s) : 0);
  return band ? band + s.surahSpace : 0;
}
export interface Placed extends Row {
  y: number;
}
export interface Page {
  n: number;
  rows: Placed[];
  used: number;
  blank: boolean;
  header?: Header;
}
export type Progress = (message: string) => void;
export const pause = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
export const rowCount = (pages: Page[]) => pages.flatMap((p) => p.rows).length;

function pageBreak(rows: Row[], i: number, s: Settings, height: number, n: number, final: boolean) {
  const original = s.mode === 'Original Mushaf';
  const fixed = s.mode === 'Fixed lines';
  const limit = fixed || (compact(s) && !s.autoRows) ? s.rows : Infinity;
  let used = 0;
  let j = i;
  const start = first(rows[i]);
  while (j < rows.length && j - i < limit) {
    const row = rows[j];
    const w = first(row);
    if (
      j > i &&
      ((original && w.page !== start.page) || (!original && opening(w) && s.start !== 'Continue'))
    ) {
      break;
    }
    const need = row.height + intro(s, w) + (j === i ? 0 : s.space + separator(s));
    if (used + need > height) {
      if (j === i || original || (fixed && s.strict)) {
        throw Error(
          `Page ${n} at ${w.id} needs ${Math.ceil(
            used + need - height,
          )} pt more height. Reduce type or spacing, increase paper height or choose Smart layout.`,
        );
      }
      break;
    }
    used += need;
    j += 1;
  }
  if (!original && !(fixed && s.strict) && j - i > 2 && j < rows.length) {
    const last = first(rows[j - 1]);
    const next = first(rows[j]);
    if (opening(last) && last.c === next.c) j -= 1;
    else if (
      next.c === last.c &&
      (j + 1 === rows.length ? final : opening(first(rows[j + 1]))) &&
      !opening(first(rows[j - 2]))
    ) {
      j -= 1;
    }
  }
  return j;
}
export function paginate(
  rows: Row[],
  s: Settings,
  max = Infinity,
  final = true,
  meter: Measure | undefined = undefined,
) {
  const { height } = geometry(s);
  const pages: Page[] = [];
  let i = 0;
  while (i < rows.length && pages.length < max) {
    const w = first(rows[i]);
    if (
      s.mode !== 'Original Mushaf' &&
      opening(w) &&
      ['Right page', 'Left page'].includes(s.start) &&
      isLeft(s, pages.length + 1) !== (s.start === 'Left page')
    ) {
      pages.push({ n: pages.length + 1, rows: [], used: 0, blank: true });
      if (pages.length >= max) break;
    }
    const n = pages.length + 1;
    let j = pageBreak(rows, i, s, height, n, final);
    let header: Header | undefined;
    if (compact(s) && meter) {
      header = runningHeader(rows.slice(i, j), s, n, meter);
      let reserved = 0;
      while (header.extra > reserved) {
        reserved = header.extra;
        j = pageBreak(rows, i, s, height - reserved, n, final);
        header = runningHeader(rows.slice(i, j), s, n, meter);
      }
    }
    const batch = rows.slice(i, j);
    let used = header?.extra ?? 0;
    const placed = batch.map((row, k) => {
      const y = used + intro(s, first(row)) + (k === 0 ? 0 : s.space + separator(s));
      used = y + row.height;
      return { ...row, y };
    });
    const stretch =
      batch.length > 1 ? Math.min(s.space * 0.45, (height - used) / (batch.length - 1)) : 0;
    if (used > height * 0.78) {
      placed.forEach((r, k) => {
        Object.assign(r, { y: r.y + k * stretch });
      });
      used += stretch * (batch.length - 1);
    }
    pages.push({ n, rows: placed, used, blank: false, header });
    i = j;
  }
  return pages;
}

// Commit only the front of each lookahead window. Fetch boundaries never become line breaks.
export async function build(
  words: Word[],
  s: Settings,
  measure: Measure,
  signal: AbortSignal,
  progress: Progress,
  limit = Infinity,
  complete = true,
  meter: Measure | undefined = undefined,
) {
  const { width } = geometry(s);
  const rows: Row[] = [];
  let i = 0;
  let lastYield = Date.now();
  let nextCheck = 0;
  while (i < words.length) {
    signal.throwIfAborted();
    const w = words[i];
    const original = s.mode === 'Original Mushaf';
    let end = i + 1;
    while (
      end < words.length &&
      words[end].c === w.c &&
      (original ? w.page === words[end].page && w.line === words[end].line : end - i < 240)
    ) {
      end += 1;
    }
    if (end === words.length && !complete) break;
    const window = compose(words.slice(i, end), s, width, measure);
    const stop = !original && end - i === 240 ? i + 165 : end;
    for (const row of window) {
      rows.push(row);
      i += row.cells.length;
      if (i >= stop) break;
    }
    if (Number.isFinite(limit) && rows.length >= nextCheck) {
      const preview = paginate(rows, s, limit + 2, false, meter);
      if (
        preview.length > limit + 1 ||
        (preview.length > limit && preview[limit].rows.length >= 2)
      ) {
        return preview.slice(0, limit);
      }
      nextCheck = rows.length + 10;
    }
    if (Date.now() - lastYield > 24) {
      progress(`Composing · ${Math.floor((100 * i) / words.length)}%`);
      await pause();
      lastYield = Date.now();
    }
  }
  return paginate(rows, s, limit, complete, meter);
}
