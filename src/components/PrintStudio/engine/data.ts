/* eslint-disable no-await-in-loop -- Process one batch at a time for cancellation and bounded memory. */
import { Progress } from './paginate';
import { Selection, Word, range, total } from './source';

const totals = new Map<string, number>();
const cache = new Map<string, Word[]>();
export default async function fetchWords(
  sel: Selection,
  signal: AbortSignal,
  progress: Progress,
  minimum = Infinity,
) {
  const key = JSON.stringify(sel);
  let words = cache.get(key) || [];
  let count =
    totals.get(key) ?? (sel.from === range.from && sel.to === range.to ? total : Infinity);
  do {
    if (words.length >= minimum || words.length === count) break;
    progress(`Loading words · ${words.length.toLocaleString()}`);
    const response = await fetch(
      `/api/print-studio/words?from=${sel.from}&to=${sel.to}&offset=${words.length}`,
      { signal },
    );
    const result = await response.json();
    if (!response.ok) throw Error(result.error || 'Cannot read albanian-wbw.json.');
    count = result.total;
    totals.set(key, count);
    if (!count || (!result.words.length && words.length < count)) {
      throw Error('Empty selection or incomplete source.');
    }
    const next = result.words as Word[];
    const expected = words.length ? words[words.length - 1].index + 1 : next[0]?.index;
    if (next.some((w, i) => w.index !== expected + i) || words.length + next.length > count) {
      throw Error('Source order changed between batches. Reload the studio.');
    }
    words = words.concat(next);
    if (cache.size > 18) cache.clear();
    cache.set(key, words);
  } while (words.length < count);
  return { words, complete: words.length === count };
}
