/* eslint-disable no-continue */
/* eslint-disable @typescript-eslint/naming-convention -- Format and typeface names are display strings. */
import { markerWidth } from './metrics';
import { Settings, compact } from './settings';
import { Word } from './source';
import { pageFace, v2 } from './v2';

export const fonts = {
  Hafs: 'quran/hafs/uthmanic_hafs/UthmanicHafs1Ver18.ttf',
  Naskh: 'lang/arabic/NotoNaskhArabic-Regular.ttf',
  Figtree: 'lang/Figtree/Figtree.ttf',
  'Source Serif 4': 'lang/SourceSerif4/source-serif-4-latin-wght-normal.woff2',
};
export const family = (name: string) => `Studio${name.replace(/\s/g, '')}`;
export const fontCss = (url: (name: string) => string, faces: Record<string, string> = fonts) =>
  Object.entries(faces)
    .map(
      ([name, file]) =>
        `@font-face{font-family:${family(name)};src:url("${url(file)}");font-weight:${
          name === 'Figtree' || name === 'Source Serif 4' ? '200 900' : '400'
        };}`,
    )
    .join('');
// Hafs v18 maps these combining marks to spacing placeholder glyphs. Shape
// the entire word with Naskh so joins, offsets and the source string survive.
export function arabicFace(s: Settings, text: string) {
  return s.arabic === 'Naskh' || /[\u06df\u06e3\u06eb]/.test(text) ? 'Naskh' : 'Hafs';
}
export async function loadFonts(s: Settings) {
  const required = new Set([s.latin]);
  if (s.arabic !== v2 || (compact(s) && s.arabicTitle)) required.add('Naskh');
  if (s.arabic === 'Hafs + Naskh') required.add('Hafs');
  await Promise.all(
    Array.from(required).map(async (name) => {
      const spec = `${name === s.latin ? s.weight : 400} 32px ${family(name)}`;
      if (!(await document.fonts.load(spec)).length || !document.fonts.check(spec)) {
        throw Error(`Cannot load ${name}. Check the local font files.`);
      }
    }),
  );
  await document.fonts.ready;
}

export interface Ink {
  width: number;
  up: number;
  down: number;
}
export type Measure = (text: string, arabic?: boolean, page?: number) => Ink;
export function cachedMeasure(raw: Measure): Measure {
  const cache = new Map<string, Ink>();
  return (text, arabic = false, page = 0) => {
    const key = `${Number(arabic)}:${page}:${text}`;
    const hit = cache.get(key);
    if (hit) return hit;
    const result = raw(text, arabic, page);
    cache.set(key, result);
    return result;
  };
}
const meters = new Map<string, Measure>();
export function canvasMeasure(s: Settings) {
  const key = JSON.stringify([s.arabic, s.size, s.latin, s.weight, s.translation]);
  if (meters.has(key)) return meters.get(key)!;
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.textAlign = 'center';
  const measure = cachedMeasure((text, ar, page) => {
    const face = page ? pageFace(page) : arabicFace(s, text);
    ctx.direction = ar ? 'rtl' : 'ltr';
    ctx.font = `${ar ? 400 : s.weight} ${4 * (ar ? s.size : s.translation)}px ${family(
      ar ? face : s.latin,
    )}${page ? `, ${family(s.latin)}` : ''}`;
    const metric = ctx.measureText(text);
    const width =
      Math.max(metric.width, metric.actualBoundingBoxLeft * 2, metric.actualBoundingBoxRight * 2) /
      4;
    if (!Number.isFinite(width) || !width) {
      throw Error(`Cannot measure “${text}”. Check font coverage.`);
    }
    return {
      width,
      up: metric.actualBoundingBoxAscent / 4,
      down: Math.max(0, metric.actualBoundingBoxDescent / 4),
    };
  });
  if (meters.size >= 4) meters.delete(meters.keys().next().value as string);
  meters.set(key, measure);
  return measure;
}
export interface Variant {
  lines: string[];
  width: number;
}
export interface Block {
  word: Word;
  ink: Ink;
  variants: Variant[];
  marker: number;
}

// Only split at a source space. Partition by minimum possible widest line.
export function wraps(text: string, measure: Measure, preferred: number): Variant[] {
  const parts = text.split(' ');
  const single = { lines: [text], width: measure(text).width };
  if (parts.length === 1) return [single];
  const solutions: Variant[][] = [[{ lines: [], width: 0 }]];
  const result = [single];
  for (let n = 1; n <= parts.length; n += 1) {
    const row: Variant[] = [];
    for (let i = n; i <= parts.length; i += 1) {
      for (let j = n - 1; j < i; j += 1) {
        const prior = solutions[n - 1][j];
        if (!prior) continue;
        const line = parts.slice(j, i).join(' ');
        if (!line.trim()) continue;
        const width = Math.max(prior.width, measure(line).width);
        if (!row[i] || row[i].width > width) row[i] = { lines: prior.lines.concat(line), width };
      }
    }
    solutions.push(row);
    const option = row[parts.length];
    if (option && option.width < result[result.length - 1].width) result.push(option);
    if (n >= 3 && option && option.width <= preferred) break;
  }
  return result;
}
export function arabicInk(word: Word, s: Settings, measure: Measure) {
  if (s.arabic !== v2) {
    return { ink: measure(word.ar, true), marker: word.end && s.markers ? s.size * 1.19 + 2 : 0 };
  }
  const ink = measure(word.glyph, true, word.page);
  if (!s.markers || !word.end) return { ink, marker: 0 };
  const number = measure(word.markerGlyph, true, word.page);
  return {
    ink: {
      width: ink.width,
      up: Math.max(ink.up, number.up),
      down: Math.max(ink.down, number.down),
    },
    marker: number.width + 2,
  };
}
export function block(word: Word, s: Settings, measure: Measure, width: number): Block {
  const { ink, marker: base } = arabicInk(word, s, measure);
  const marker = base ? markerWidth(base, word.v, s, measure) : 0;
  const pad = compact(s) ? 0.4 : 2;
  const room = width - marker - pad;
  const variants = wraps(word.sq, measure, Math.min(room, s.wrap))
    .filter((v) => !compact(s) || v.lines.length <= 3)
    .map((v) => ({ ...v, width: Math.max(ink.width, v.width) + pad + marker }))
    .filter((v, i, list) => v.width <= width && (i === 0 || v.width < list[i - 1].width));
  if (!variants.length) {
    const available = width.toFixed(1);
    throw Error(`Word ${word.id} exceeds ${available} pt. Increase the width or reduce type size.`);
  }
  return { word, ink, variants, marker };
}
