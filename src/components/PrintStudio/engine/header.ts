import type { Row } from './compose';
import { canvasMeasure, Measure } from './measure';
import { geometry, pt, Settings } from './settings';
import { juz, title } from './source';

import chapters from '@/data/chapters/ar.json';

const names = Object.values(chapters);
const span = (a: number, b: number) => (a === b ? String(a) : `${a}–${b}`);
export const headerMeter = (s: Settings) =>
  canvasMeasure({ ...s, arabic: 'Naskh', size: 11, translation: 8.5, weight: 600 });
interface Run {
  text: string;
  arabic: boolean;
  width: number;
}
export interface Header {
  runs: (Run & { x: number; y: number })[];
  extra: number;
}
function pack(
  ranges: Map<number, number[]>,
  s: Settings,
  available: number,
  run: (text: string, arabic?: boolean) => Run,
) {
  const lines: { runs: Run[]; width: number }[] = [];
  ranges.forEach(([from, to], c) => {
    const latin = [
      s.surahNumber ? c : '',
      s.running ? title(c) : '',
      s.ayahRange ? span(from, to) : '',
    ]
      .filter(Boolean)
      .join('  ·  ');
    const group: Run[] = [];
    if (latin) group.push(run(latin));
    if (s.arabicTitle) group.push(run(names[c - 1].transliteratedName, true));
    if (!group.length) return;
    const size = group.reduce((sum, r) => sum + r.width, 0) + (group.length - 1) * 8;
    if (size > available) throw Error('Widen the page or hide some running header fields.');
    let line = lines[lines.length - 1];
    if (!line || line.width + 18 + size > available) {
      line = { runs: [], width: 0 };
      lines.push(line);
    }
    if (line.width) line.width += 18;
    line.width += size;
    line.runs.push(...group);
  });
  return lines;
}
function rangesFor(rows: Row[]) {
  const ranges = new Map<number, number[]>();
  rows.forEach(({ cells }) => {
    const { c, v } = cells[0].word;
    ranges.set(c, [ranges.get(c)?.[0] ?? v, cells[cells.length - 1].word.v]);
  });
  return ranges;
}
export function runningHeader(rows: Row[], s: Settings, n: number, measure: Measure): Header {
  const { width, innerRight } = geometry(s, n);
  const run = (text: string, arabic = false) => ({
    text,
    arabic,
    width: measure(text, arabic).width,
  });
  const start = rows[0].cells[0].word;
  const last = rows[rows.length - 1].cells;
  const section = s.juz ? run(`Xhuz’i ${span(juz(start), juz(last[last.length - 1].word))}`) : null;
  const page = s.headerPage ? run(String(n)) : null;
  const inset = Math.max(section?.width || 0, page?.width || 0) + 8;
  const lines = pack(rangesFor(rows), s, width - inset * 2, run);
  const runs: Header['runs'] = [];
  const y = pt(s.head) * 0.44 + 2.7;
  if (inset * 2 > width) throw Error('Increase the page width for the header.');
  const edge = (r: Run | null, right: boolean) => {
    if (r) runs.push({ ...r, x: right ? width - r.width / 2 : r.width / 2, y });
  };
  edge(page, !innerRight);
  edge(section, innerRight);
  lines.forEach((line, k) => {
    let x = (width - line.width) / 2;
    line.runs.forEach((r, i) => {
      if (i) x += r.arabic && !line.runs[i - 1].arabic ? 8 : 18;
      runs.push({ ...r, x: x + r.width / 2, y: y + k * 16 });
      x += r.width;
    });
  });
  return { runs, extra: Math.max(0, lines.length - 1) * 16 };
}
