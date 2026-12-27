// @vitest-environment node
import fs from 'fs';

import { it, expect } from 'vitest';

import { draw } from './drawing';
import { ink } from './ornament';
import { build, first, intro } from './paginate';
import { traditionalPreset as s, checkSettings, geometry, pt } from './settings';
import { readSource, ref } from './source';
import svg from './svg';
import { validate } from './validate';

import lines from '@/data/print-lines.json';
import codes from '@/data/print-v2.json';
import counts from '@/data/print-verse-counts.json';

const words = readSource(
  JSON.parse(fs.readFileSync('albanian-wbw.json', 'utf8')),
  lines,
  counts,
  codes,
);
const measure = (text: string, ar = false) => ({
  width: text.length * (ar ? 18 : 4),
  up: ar ? 17 : 7,
  down: ar ? 5 : 2,
});
const header = (text: string) => ({ ...measure(text), width: text.length * 4.5 });
const layout = (input = words, settings = s, limit = Infinity) =>
  build(
    input,
    settings,
    measure,
    new AbortController().signal,
    () => undefined,
    limit,
    true,
    header,
  );

it('uses the binding margins for the outer frame and rejects unsafe settings', () => {
  checkSettings(s);
  expect(geometry(s).width).toBeCloseTo(pt(152));
  expect(() => checkSettings({ ...s, outer: 3 })).toThrow(/frame/);
  expect(() => checkSettings({ ...s, preferredGap: 10 })).toThrow(/gap/);
  expect(() => checkSettings({ ...s, palette: 'Custom', secondaryInk: '#eeeeee' })).toThrow(
    /contrast/,
  );
  expect(() => checkSettings({ ...s, dividerInk: 'url(#bad)' })).toThrow(/dividerInk/);
});
it('keeps pairs, headers and verse ornaments aligned across the entire book', async () => {
  const pages = await layout();
  expect(await layout(words.slice(0, 3000), s, 6)).toEqual(pages.slice(0, 6));
  expect(validate(pages, words, s, measure, true).count).toBe(77429);
  const marks = pages.flatMap((p) => draw(p, s));
  expect(marks.filter((m) => m[0] === 'number')).toHaveLength(6236);
  expect(marks.filter((m) => m[0] === 'verse')).toHaveLength(6236);
  expect(marks.filter((m) => m[0] === 'ar' && m[7] !== undefined).map((m) => m[7])).toEqual(
    words.map((w) => w.index),
  );
  expect(pages.some((p) => (p.header?.extra ?? 0) > 0)).toBe(true);
  expect(pages.every((p) => p.rows.every((r) => r.cells.every((c) => c.lines.length <= 3)))).toBe(
    true,
  );
}, 15000);
it('places each dotted divider in the measured space between rows', async () => {
  const [page] = await layout(words.slice(0, 160));
  const { y, width } = geometry(s);
  const rules = draw(page, s).filter((m) => m[0] === 'divider');
  expect(rules).toHaveLength(page.rows.length - 1);
  rules.forEach(([, , cy, w], i) => {
    const above = page.rows[i];
    const below = page.rows[i + 1];
    expect(w).toBe(width);
    expect(cy - s.thickness / 2).toBeGreaterThan(y + above.y + above.height);
    expect(cy + s.thickness / 2).toBeLessThan(y + below.y - intro(s, first(below)));
  });
});
it('uses source parity even for a partial selection and keeps translations intact', async () => {
  const input = words.filter((w) => ref(w) >= 2017 && ref(w) <= 2024);
  const pages = await layout(input);
  const marks = pages.flatMap((p) => draw(p, s));
  const pairs = marks.filter((m) => m[0] === 'ar' || m[0] === 'sq');
  expect(pairs.every((m) => svg([m], s).includes(`fill="${ink(s, m[7])}"`))).toBe(true);
  input.forEach((w) => {
    const [ar, ...sq] = pairs.filter((m) => m[7] === w.index);
    expect(ar[4]).toBe(w.ar);
    expect(sq.map((m) => m[4]).join(' ')).toBe(w.sq);
    expect(sq.every((m) => m[1] === ar[1])).toBe(true);
  });
  expect(ink({ ...s, palette: 'Black only' }, 1)).toBe('#171717');
  expect(ink({ ...s, palette: 'Black and olive' }, 1)).toBe('#515D32');
  expect(ink({ ...s, palette: 'Custom', secondaryInk: '#123456' }, 1)).toBe('#123456');
});
