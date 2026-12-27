/* eslint-disable react-func/max-lines-per-function */
// @vitest-environment node
import fs from 'fs';

import { describe, it, expect, vi } from 'vitest';

import { compose } from './compose';
import { draw, basmala } from './drawing';
import { arabicFace, cachedMeasure, wraps } from './measure';
import { candidate } from './optimizer';
import { build, first, hasBismillah, paginate } from './paginate';
import { defaults, geometry, pt, pixels, checkSettings } from './settings';
import { readSource, RowData, ref, parseRef, juz } from './source';
import svg from './svg';
import { validate } from './validate';

import lines from '@/data/print-lines.json';
import codes from '@/data/print-v2.json';
import counts from '@/data/print-verse-counts.json';

const raw: RowData[] = JSON.parse(fs.readFileSync('albanian-wbw.json', 'utf8'));
const words = readSource(raw, lines, counts, codes);
const measure = (text: string, ar = false) => ({
  width: text.length * (ar ? 3 : 4),
  up: ar ? 14 : 7,
  down: ar ? 4 : 2,
});
const s = defaults;
const layout = (batch = words, settings = s, limit = Infinity) =>
  build(batch, settings, measure, new AbortController().signal, () => undefined, limit);

describe('Print source', () => {
  it('accounts for every translation, including the word before the mislabeled marker', () => {
    expect(words.length).toBe(77429);
    expect(words.filter((w) => w.end)).toHaveLength(6236);
    expect(words.find((w) => w.id === '2:181:13')?.end).toBe(true);
    expect(words.at(-1)?.id).toBe('114:6:3');
    expect(juz(words.at(-1)!)).toBe(30);
    expect(words[0].line).toEqual(9);
  });
  it('keeps V2 word and number glyphs tied to their source pages after reflow', async () => {
    const input = words.slice(0, 65);
    const marks = (await layout(input)).flatMap((page) => draw(page, s));
    const runs = marks.filter((m) => m[0] === 'ar' && m[4] !== basmala);
    expect(runs.map((m) => m.slice(5))).toEqual(input.map((w) => [w.page, w.glyph]));
    expect(runs[0][6]).toBe(runs[29][6]);
    expect(runs[0][5]).toBe(1);
    expect(runs[29][5]).toBe(2);
    expect(words.find((w) => w.id === '2:2:4')?.glyph).toBe('\uFC46\uFC47');
    expect(marks.find((m) => m[0] === 'number')?.slice(5)).toEqual([1, '\uFC45']);
    const spy = vi.fn(measure);
    const cached = cachedMeasure(spy);
    cached(words[0].glyph, true, 1);
    cached(words[0].glyph, true, 2);
    expect(spy).toHaveBeenCalledTimes(2);
  });
  it('refuses missing or reordered source data', () => {
    const duplicate = [...raw];
    duplicate[5] = duplicate[4];
    expect(() => readSource(duplicate, lines, counts, codes)).toThrow('1:2:2');
    duplicate[5] = { ...raw[5], shqip: '' };
    expect(() => readSource(duplicate, lines, counts, codes)).toThrow('1:2:2');
    expect(() => readSource(raw.slice(1), lines, counts, codes)).toThrow();
    expect(() => parseRef('2:287')).toThrow();
  });
  it('handles the special openings and the interior Bismillah', async () => {
    expect(words.filter(hasBismillah)).toHaveLength(112);
    expect(words.filter(hasBismillah).some((w) => [1, 9].includes(w.c))).toBe(false);
    const passage = words.filter((w) => ref(w) === 27030);
    const marks = draw((await layout(passage))[0], s);
    expect(marks.filter((m) => m[0] === 'ar').map((m) => m[4])).toEqual(passage.map((w) => w.ar));
    expect(marks.some((m) => m[4] === basmala)).toBe(false);
  });
});
describe('Print geometry', () => {
  it('uses physical units and mirrors binding space', () => {
    expect(pixels(pt(25.4))).toBeCloseTo(96);
    expect(geometry(s, 1).x).toBeCloseTo(pt(s.outer));
    expect(geometry(s, 2).x).toBeCloseTo(pt(s.inner + s.gutter));
    expect(geometry({ ...s, rtl: false }, 1).x).toEqual(geometry(s, 2).x);
    expect(geometry({ ...s, duplex: false }, 2).x).toEqual(geometry(s, 1).x);
    expect(geometry({ ...s, landscape: true, bleed: 2 }).w).toBeCloseTo(pt(s.height + 4));
    expect(() => checkSettings({ ...s, weight: 150 })).toThrow();
  });
  it('caches by language and keeps all translation segments', () => {
    const spy = vi.fn(measure);
    const cached = cachedMeasure(spy);
    cached('x');
    cached('x');
    cached('x', true);
    expect(spy).toHaveBeenCalledTimes(2);
    const { sq } = words.find((w) => w.id === '58:2:2')!;
    const choices = wraps(sq, cached, 64);
    expect(choices.length).toBeGreaterThan(2);
    expect(choices.every((v) => v.lines.join(' ') === sq)).toBe(true);
    expect(arabicFace({ ...s, arabic: 'Hafs + Naskh' }, 'كَفَرُوا۟')).toBe('Naskh');
  });
  it('respects locks even when reductions are allowed', () => {
    const locked = {
      ...s,
      allowFonts: true,
      allowMargins: true,
      lockMargins: true,
      lockArabic: true,
      lockLatin: true,
      lockGap: true,
      lockWrap: true,
      lockSpace: true,
      lockSurah: true,
    };
    expect(candidate(locked, 1)).toEqual(locked);
    expect(candidate(s, 1).size).toEqual(s.size);
  });
  it('keeps markers, RTL order, row bounds and opening groups intact', async () => {
    const input = words.slice(0, 1200);
    const pages = await layout(input);
    expect(validate(pages, input, s, measure, true).count).toBe(input.length);
    const cells = pages.flatMap((p) => p.rows.flatMap((r) => r.cells));
    expect(cells.map((c) => c.word.id)).toEqual(input.map((w) => w.id));
    expect(cells.every((c) => Boolean(c.marker) === c.word.end)).toBe(true);
    expect(cells[0].x).toBeGreaterThan(cells[1].x);
    expect(pages.flatMap((p) => draw(p, s)).filter((m) => m[4] === basmala)).toHaveLength(1);
    cells[1].lines = ['bad'];
    expect(() => validate(pages, input, s, measure, true)).toThrow(/mismatch/);
  });
  it('blocks impossible strict counts and preserves source lines', async () => {
    const input = words.slice(0, 29);
    const original = await layout(input, { ...s, mode: 'Original Mushaf' });
    expect(original[0].rows.map((r) => first(r).line)).toEqual([9, 10, 11, 12, 13, 14, 15]);
    const rows = compose(words.slice(30, 330), s, 270, measure);
    expect(() => paginate(rows, { ...s, mode: 'Fixed lines', strict: true, rows: 30 })).toThrow(
      /height/,
    );
    expect(paginate(rows, { ...s, mode: 'Fixed lines', rows: 8 })[0].rows).toHaveLength(8);
    expect(() => compose(input, s, 5, measure)).toThrow();
  });
  it('renders escaped text only', () => {
    expect(svg([['sq', 20, 20, 10, '<test> &']], s)).toContain('&lt;test&gt; &amp;');
  });
  it('uses identical preview and full pagination with real regression passages', async () => {
    const preview = await layout(words.slice(0, 3000), s, 6);
    const pages = await layout();
    expect(pages.slice(0, 6)).toEqual(preview);
    expect(validate(pages, words, s, measure, true).count).toEqual(words.length);
    const rows = pages.flatMap((p) => p.rows);
    const locations = new Set(rows.flatMap((r) => r.cells.map((c) => ref(c.word))));
    [
      2255, 2282, 8075, 9001, 11081, 17049, 18045, 19064, 19076, 20050, 20051, 20076, 20113, 20135,
      23059, 27030, 35011, 36054, 37050, 37153, 114006,
    ].forEach((key) => expect(locations.has(key)).toBe(true));
    expect(pages.every((p) => p.rows.length > 1)).toBe(true);
  }, 15000);
});
