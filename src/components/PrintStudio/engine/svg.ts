import type { Mark } from './drawing';
import { family, arabicFace } from './measure';
import { divider, frame, ink } from './ornament';
import { compact, geometry, Settings } from './settings';
import { pageFace, pageFile, v2 } from './v2';

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (n: number) => {
  if (!Number.isFinite(n) || n < 0 || n > 2200) {
    throw Error('Invalid print coordinate. Check page settings.');
  }
  return +n.toFixed(4);
};
// Both destinations use only these primitives. Never accept client HTML, URLs or styles.
export default function svg(marks: Mark[], s: Settings) {
  const { w, h } = geometry(s);
  const content = marks
    .map(([kind, left, top, value, text, sourcePage, glyph, index]) => {
      const x = num(left);
      const y = num(top);
      const size = num(value);
      const classic = compact(s);
      let marker = '#222';
      if (classic) marker = s.markerStyle === 'Black' ? '#171717' : '#80602D';
      if (kind === 'frame') return frame(s, x, y, size, num(Number(text)));
      if (kind === 'divider') return divider(s, x, y, size);
      if (kind === 'ring') {
        return `<circle cx="${x}" cy="${y}" r="${size}" fill="none" stroke="${marker}" stroke-width=".65"/>`;
      }
      if (kind === 'box') {
        return `<rect x="${x}" y="${y}" width="${size}" height="${num(
          Number(text),
        )}" fill="none" stroke="#777" stroke-width=".45"/>`;
      }
      if (kind === 'rule') {
        return `<path d="M${x} ${y}h${size}" stroke="${
          classic ? '#A58A56' : '#777'
        }" stroke-width=".5"/>`;
      }
      if (!['ar', 'sq', 'number', 'label', 'title', 'verse'].includes(kind)) {
        throw Error('Invalid drawing command.');
      }
      if (size > 60 || typeof text !== 'string' || text.length > 200) {
        throw Error('Invalid text run.');
      }
      const ar = kind === 'ar' || kind === 'number' || kind === 'title';
      const encoded = ar && kind !== 'title' && s.arabic === v2;
      let face = family(s.latin);
      if (encoded) {
        if (!sourcePage || typeof glyph !== 'string' || !/^([\uFC41-\uFDFF] ?){1,4}$/.test(glyph)) {
          throw Error('Missing V2 mapping.');
        }
        pageFile(sourcePage);
        face = `${family(pageFace(sourcePage))}, ${face}`;
      } else if (ar) face = family(kind !== 'ar' ? 'Naskh' : arabicFace(s, text));
      const label = encoded ? ` aria-label="${escapeText(text).replace(/"/g, '&quot;')}"` : '';
      let fill = kind === 'sq' ? s.color : '#101010';
      if (classic) fill = ink(s, index);
      if (kind === 'number' && classic) fill = marker;
      if (kind === 'title') fill = '#80602D';
      const weight = {
        title: 400,
        verse: s.weight,
        ar: 400,
        number: 400,
        sq: s.weight,
        label: 600,
      }[kind];
      return `<text x="${x}" y="${y}" font-family="${face}"${label} font-size="${size}" font-weight="${weight}" direction="${
        ar ? 'rtl' : 'ltr'
      }" fill="${fill}">${escapeText(encoded ? glyph! : text)}</text>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="100%" height="100%" text-anchor="middle" text-rendering="geometricPrecision" xml:space="preserve">${content}</svg>`;
}
