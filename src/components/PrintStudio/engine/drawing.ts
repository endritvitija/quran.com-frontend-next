/* eslint-disable react-func/max-lines-per-function */
import { verseSize } from './metrics';
import { first, heading, hasBismillah, intro, opening, Page, prayer } from './paginate';
import { compact, separator, geometry, pt, Settings } from './settings';
import { juz, title } from './source';
import { v2, openingGlyphs } from './v2';

type TextKind = 'ar' | 'sq' | 'label' | 'number' | 'title' | 'verse';
export type Mark = [
  TextKind | 'ring' | 'box' | 'rule' | 'frame' | 'divider',
  number,
  number,
  number,
  string,
  number?,
  string?,
  number?,
];
const digits = (v: number) => String(v).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
export const basmala = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ';
export function draw(page: Page, s: Settings): Mark[] {
  const { x, y, width, w, h, bleed, innerRight } = geometry(s, page.n);
  const center = x + width / 2;
  const marks: Mark[] = [];
  const encoded = s.arabic === v2;
  if (page.blank) return marks;
  const start = first(page.rows[0]);
  const classic = compact(s);
  if (classic) {
    if (s.frame !== 'None') {
      marks.push(['frame', x, y - pt(s.head), width, String(h - 2 * bleed - pt(s.top + s.bottom))]);
    }
    page.header?.runs.forEach((r) =>
      marks.push([
        r.arabic ? 'title' : 'label',
        x + r.x,
        y - pt(s.head) + r.y,
        r.arabic ? 11 : 8.5,
        r.text,
      ]),
    );
    if (page.header?.runs.length) marks.push(['rule', x, y + page.header.extra - 2.5, width, '']);
  } else if (s.border) {
    const b = bleed + pt(2.2);
    marks.push(['box', b, b, w - b * 2, String(h - b * 2)]);
  }
  const caption = [s.running ? title(start.c) : '', s.juz ? `Xhuz’i ${juz(start)}` : '']
    .filter(Boolean)
    .join('   /   ');
  if (!classic && caption) {
    marks.push(['label', center, y - pt(s.head) / 2 + 2.4, Math.min(8, width / 18), caption]);
  }
  if (s.number !== 'Off') {
    const pos = (s.number === 'Inner') === innerRight ? x + width - 9 : x + 9;
    marks.push([
      'label',
      s.number === 'Center' ? center : pos,
      h - bleed - pt(s.bottom + s.foot / 2) + 3,
      9,
      String(page.n),
    ]);
  }
  page.rows.forEach((row, k) => {
    const word = first(row);
    const top = y + row.y;
    let cursor = top - intro(s, word);
    if (k && separator(s)) {
      const previous = page.rows[k - 1];
      marks.push(['divider', x, (y + previous.y + previous.height + cursor) / 2, width, '']);
    }
    if (s.headers && opening(word)) {
      const size = Math.min(13, s.size * 0.78, width / 18);
      if (size < 5) {
        throw Error(`Page ${page.n} is too narrow for the surah heading. Increase the page width.`);
      }
      const cy = cursor + heading(s) / 2;
      marks.push(
        ['rule', x, cy, width * 0.17, ''],
        ['rule', x + width * 0.83, cy, width * 0.17, ''],
      );
      marks.push(['label', center, cy + size * 0.34, size, `${word.c}  ·  ${title(word.c)}`]);
      cursor += heading(s);
    }
    if (s.bismillah && hasBismillah(word)) {
      marks.push([
        'ar',
        center,
        cursor + prayer(s) * 0.63,
        s.size,
        basmala,
        encoded ? 1 : undefined,
        encoded ? openingGlyphs : undefined,
      ]);
    }
    row.cells.forEach((cell) => {
      const mid = x + cell.x + (cell.width + cell.marker) / 2;
      const arabic: Mark = [
        'ar',
        mid,
        top + row.baseline,
        s.size,
        cell.word.ar,
        encoded ? cell.word.page : undefined,
        encoded ? cell.word.glyph : undefined,
      ];
      if (classic) arabic[7] = cell.word.index;
      marks.push(arabic);
      cell.lines.forEach((line, i) => {
        const translation: Mark = [
          'sq',
          mid,
          top + row.translationY + i * row.advance,
          s.translation,
          line,
        ];
        if (classic) translation[7] = cell.word.index;
        marks.push(translation);
      });
      if (cell.marker) {
        const mx = x + cell.x + cell.marker / 2;
        if (classic && s.markerStyle === 'Medallion') {
          marks.push(['verse', mx, top + row.translationY, verseSize(s), String(cell.word.v)]);
        }
        if (encoded) {
          marks.push([
            'number',
            mx,
            top + row.baseline,
            s.size,
            digits(cell.word.v),
            cell.word.page,
            cell.word.markerGlyph,
          ]);
          return;
        }
        const my = top + (row.translationY - s.gap - s.translation * 0.95) / 2;
        marks.push(
          ['ring', mx, my, s.size * 0.55, ''],
          ['number', mx, my + s.size * 0.17, s.size * 0.61, digits(cell.word.v)],
        );
      }
    });
  });
  return marks;
}
