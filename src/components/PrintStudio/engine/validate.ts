/* eslint-disable react-func/max-lines-per-function */
import { Measure, arabicInk } from './measure';
import { first, intro, Page } from './paginate';
import { geometry, separator, Settings } from './settings';
import { Word } from './source';

export interface Issue {
  n: number;
  id: string;
  message: string;
}
export function validate(
  pages: Page[],
  words: Word[],
  s: Settings,
  measure: Measure,
  complete: boolean,
) {
  const warnings: Issue[] = [];
  const { height, width } = geometry(s);
  let i = 0;
  pages.forEach(({ n, rows, blank, used }, index) => {
    if (n !== index + 1 || (!rows.length && !blank) || used > height + 0.01) {
      throw Error(`Invalid page ${n}. Check page height or spacing.`);
    }
    if (blank) {
      if (rows.length || !['Left page', 'Right page'].includes(s.start)) {
        throw Error(`Unexpected blank on page ${n}. Check the opening side.`);
      }

      warnings.push({ n, id: '', message: 'Intentional blank for the selected opening side.' });
      return;
    }
    let bottom = pages[index].header?.extra ?? 0;
    rows.forEach((row, rowIndex) => {
      const { id } = first(row);
      if (
        row.y - intro(s, first(row)) < bottom + (rowIndex ? s.space + separator(s) : 0) - 0.01 ||
        row.y + row.height > height + 0.01
      ) {
        throw Error(`Overlapping rows on page ${n}, ${id}. Increase page height.`);
      }
      bottom = row.y + row.height;
      let right = width;
      row.cells.forEach((cell) => {
        const { word, x, marker, lines } = cell;
        const src = words[i];
        if (
          !src ||
          src.id !== word.id ||
          src.index !== word.index ||
          src.ar !== word.ar ||
          src.glyph !== word.glyph ||
          src.markerGlyph !== word.markerGlyph ||
          !word.ar ||
          !word.sq.trim() ||
          src.sq !== lines.join(' ') ||
          Boolean(marker) !== (src.end && s.markers)
        ) {
          throw Error(`Content mismatch on page ${n} at ${src?.id || id}. Verify source mapping.`);
        }
        const { ink } = arabicInk(word, s, measure);
        let previousBottom = row.baseline + ink.down;
        const fits = lines.every((line, k) => {
          const t = measure(line);
          const baseline = row.translationY + k * row.advance;
          const gap = baseline - t.up - previousBottom;
          previousBottom = baseline + t.down;
          return (
            t.width <= cell.width - marker && gap >= -0.01 && baseline + t.down <= row.height + 0.1
          );
        });
        if (
          !fits ||
          ink.width > cell.width - marker ||
          ink.up > row.baseline ||
          x < -0.01 ||
          x + cell.width > right + 0.01
        ) {
          throw Error(
            `Unsafe glyph spacing on page ${n} at ${word.id}. Increase leading or paper width.`,
          );
        }
        right = x - s.minGap;
        i += 1;
      });
    });
    if (
      used < height * 0.5 &&
      index < pages.length - 1 &&
      s.mode === 'Smart' &&
      s.start === 'Continue'
    ) {
      warnings.push({
        n,
        id: first(rows[0]).id,
        message: 'Less than half full. Check spacing or the following opening.',
      });
    }
  });
  if (!pages.length || (complete && i !== words.length)) {
    throw Error('Incomplete layout. Check the selection and recalculate.');
  }
  return { warnings, count: i };
}
