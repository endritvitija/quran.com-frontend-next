/* eslint-disable max-lines */
/* eslint-disable i18next/no-literal-string -- The print editor uses English controls alongside Albanian book content. */
import { useState } from 'react';

import { names, range, Selection, parseRef, formatRef } from './engine/source';
import css from './Studio.module.scss';

export interface Scope {
  selection: Selection;
  start: number;
  end: number;
  limit: number;
}
export const initial: Scope = { selection: range, start: 1, end: 0, limit: 6 };
export function scopeLabel({ selection, start, end, limit }: Scope) {
  if (end) return `Pages ${start}–${end}`;
  if (selection.from !== range.from || selection.to !== range.to) {
    return `Reflow · ${formatRef(selection.from)}–${formatRef(selection.to)}`;
  }
  return `First ${limit} pages`;
}
export default function ScopeForm({
  preview,
  scope,
  submit,
}: {
  preview: boolean;
  scope: Scope;
  submit: (v: Scope, compact: boolean) => void;
}) {
  const [mode, setMode] = useState(() => {
    if (scope.end) return 'Generated pages';
    if (scope.selection.from !== 1001 || scope.selection.to !== 114006) return 'Ayah range';
    return preview ? `First ${scope.limit} pages` : 'Complete Quran';
  });
  let hint = 'The selection reflows from page 1. Choose generated pages for exact book positions.';
  if (mode === 'Generated pages') {
    hint = 'Uses exact pages from the complete book, preserving numbering and binding.';
  }
  if (mode === 'Complete Quran') {
    hint = 'All 114 surahs. The full layout is checked before rendering.';
  }
  const [from, setFrom] = useState(formatRef(scope.selection.from));
  const [to, setTo] = useState(formatRef(scope.selection.to));
  const [start, setStart] = useState(scope.start);
  const [end, setEnd] = useState(scope.end || 6);
  const [compact, setCompact] = useState(true);
  const [error, setError] = useState('');
  const chapter = (label: string, value: string, set: (v: string) => void) => (
    <label htmlFor={`print-${label.replace(/ /g, '-')}`}>
      {label}
      <select
        id={`print-${label.replace(/ /g, '-')}`}
        value={value.split(':')[0]}
        onChange={(e) => set(`${e.target.value}:1`)}
      >
        {names.map((ch, i) => (
          <option key={ch.slug} value={i + 1}>
            {i + 1} · {ch.transliteratedName}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <form
      className={css.scope}
      onSubmit={(e) => {
        e.preventDefault();
        try {
          const result = { ...initial };
          if (mode === 'First 12 pages') result.limit = 12;
          if (mode === 'Generated pages') {
            if (start < 1 || end < start || !Number.isInteger(start) || !Number.isInteger(end)) {
              throw Error('Choose an ordered page range.');
            }
            result.start = start;
            result.end = end;
          }
          if (mode === 'Ayah range' || mode === 'Start at ayah') {
            result.selection = {
              from: parseRef(from),
              to: mode === 'Start at ayah' ? range.to : parseRef(to),
            };
          }
          if (mode === 'Surah' || mode === 'Surah range') {
            const c = Number(from.split(':')[0]);
            const d = mode === 'Surah' ? c : Number(to.split(':')[0]);
            result.selection = { from: c * 1000 + 1, to: d * 1000 + names[d - 1].versesCount };
          }
          if (result.selection.from > result.selection.to) {
            throw Error('The end must follow the start.');
          }
          submit(result, compact);
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <label htmlFor="print-content">
        Content
        <select id="print-content" value={mode} onChange={(e) => setMode(e.target.value)}>
          {[
            ...(preview
              ? ['First 6 pages', 'First 12 pages', 'Start at ayah']
              : ['Complete Quran']),
            'Surah',
            'Surah range',
            'Ayah range',
            'Generated pages',
          ].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      {mode.startsWith('Surah') && chapter('First surah', from, setFrom)}
      {mode === 'Surah range' && chapter('Last surah', to, setTo)}
      {(mode === 'Ayah range' || mode === 'Start at ayah') && (
        <label htmlFor="print-start-ayah">
          Start ayah
          <input id="print-start-ayah" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
      )}
      {mode === 'Ayah range' && (
        <label htmlFor="print-end-ayah">
          End ayah
          <input id="print-end-ayah" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      )}
      {mode === 'Generated pages' && (
        <>
          <label htmlFor="print-first-page">
            First page
            <input
              id="print-first-page"
              type="number"
              value={start}
              onChange={(e) => setStart(+e.target.value)}
            />
          </label>
          <label htmlFor="print-last-page">
            Last page
            <input
              id="print-last-page"
              type="number"
              value={end}
              onChange={(e) => setEnd(+e.target.value)}
            />
          </label>
        </>
      )}
      <p>{hint}</p>
      {!preview && (
        <label htmlFor="print-pdf-quality">
          PDF quality
          <select
            id="print-pdf-quality"
            value={compact ? 'Compact vector' : 'Standard vector'}
            onChange={() => setCompact(!compact)}
          >
            <option>Compact vector</option>
            <option>Standard vector</option>
          </select>
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <button type="submit" className={css.primary}>
        {preview ? 'Update preview' : 'Generate PDF'}
      </button>
    </form>
  );
}
