/* eslint-disable react-func/max-lines-per-function */
import chapters from '@/data/chapters/sq.json';
import divisions from '@/data/juz-to-chapter-verse-mappings.json';

export const names = Object.values(chapters);
export const title = (n: number) => names[n - 1].transliteratedName;
export const total = 77429;
export interface Word {
  id: string;
  index: number;
  c: number;
  v: number;
  p: number;
  ar: string;
  glyph: string;
  markerGlyph: string;
  sq: string;
  end: boolean;
  page: number;
  line: number;
}
export const ref = (w: Word) => w.c * 1000 + w.v;
export const formatRef = (key: number) => `${Math.floor(key / 1000)}:${key % 1000}`;
export const range = { from: 1001, to: 114006 };
export type Selection = typeof range;
export function parseRef(value: string) {
  const [c, v] = value.split(':').map(Number);
  if (!/^\d{1,3}:\d{1,3}$/.test(value) || !names[c - 1] || v < 1 || v > names[c - 1].versesCount) {
    throw Error('Enter a valid surah and ayah, for example 2:255.');
  }
  return c * 1000 + v;
}
export const juz = (w: Word) =>
  Object.values(divisions).findIndex((d) => {
    const span = (d as Record<string, string>)[w.c];
    if (!span) return false;
    const [a, b] = span.split('-').map(Number);
    return w.v >= a && w.v <= (b || a);
  }) + 1;
export type RowData = Record<'surah_no' | 'ayah_no' | 'word_no', number> & {
  arabisht: string;
  shqip: string;
};
export function readSource(
  data: RowData[],
  lines: number[][],
  counts: number[],
  codes: string[],
): Word[] {
  let c = 1;
  let v = 1;
  let p = 1;
  let page = 0;
  let line = 0;
  let verse = 0;
  let glyphIndex = 0;
  const glyphs = codes.map((row) => row.split('|'));
  if (
    glyphs.length !== 604 ||
    data.length !== total ||
    lines.length !== 604 ||
    lines[603].slice(-1)[0] % 100000 !== total
  ) {
    throw Error('Incomplete word or page index. Restore the source files.');
  }
  const words = data.map((r, index) => {
    const id = `${c}:${v}:${p}`;
    if (
      c !== r.surah_no ||
      v !== r.ayah_no ||
      p !== r.word_no ||
      !r.arabisht?.trim() ||
      !r.shqip?.trim()
    ) {
      throw Error(`Missing, empty or out-of-order word at ${id}. Check albanian-wbw.json.`);
    }
    const end = p === counts[verse];
    const glyph = glyphs[page][glyphIndex];
    const markerGlyph = end ? glyphs[page][glyphIndex + 1] : '';
    if (!glyph || (end && !markerGlyph)) throw Error(`Missing Uthmanic V2 glyph at ${id}`);
    glyphIndex += end ? 2 : 1;
    const word = {
      glyph,
      markerGlyph,
      id,
      index,
      c,
      v,
      p,
      ar: r.arabisht,
      sq: r.shqip,
      end,
      page: page + 1,
      line: Math.floor(lines[page][line] / 100000),
    };
    if (index + 1 === lines[page][line] % 100000) {
      line += 1;
      if (line === lines[page].length) {
        if (glyphIndex !== glyphs[page].length) {
          throw Error(`V2 mapping mismatch on source page ${page + 1}`);
        }
        glyphIndex = 0;
        line = 0;
        page += 1;
      }
    }
    p += 1;
    if (end) {
      verse += 1;
      p = 1;
      v += 1;
      if (v > names[c - 1].versesCount) {
        c += 1;
        v = 1;
      }
    }
    return word;
  });
  if (verse !== 6236 || c !== 115 || page !== 604) {
    throw Error('Incomplete Quran. Verify the verse and page indices.');
  }
  return words;
}
