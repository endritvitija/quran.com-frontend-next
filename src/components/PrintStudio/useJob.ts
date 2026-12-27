import { useCallback, useEffect, useRef, useState } from 'react';

import { Book, calculate, estimate, Job } from './engine/book';
import compareLayouts, { Comparison } from './engine/comparison';
import { optimize } from './engine/optimizer';
import { Settings } from './engine/settings';
import { range } from './engine/source';
import { Scope } from './Scope';
import { download } from './usePresets';

export default function useJob(s: Settings, scope: Scope) {
  const [book, setBook] = useState<Book>();
  const [exact, setExact] = useState<number>();
  const [approx, setApprox] = useState<number>();
  const [status, progress] = useState('Loading fonts…');
  const [error, fail] = useState('');
  const [busy, busySet] = useState(true);
  const [showFull, show] = useState(false);
  const [layouts, setLayouts] = useState<Comparison>();
  const [comparison, compare] = useState<Awaited<ReturnType<typeof optimize>>>();
  const active = useRef<AbortController>();
  const scheduled = useRef<ReturnType<typeof setTimeout>>();
  const cancel = useCallback(() => {
    clearTimeout(scheduled.current);
    active.current?.abort();
    busySet(false);
    progress('Cancelled');
  }, []);
  const run = useCallback(async (task: (job: Job) => Promise<string>) => {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    const { signal } = controller;
    fail('');
    busySet(true);
    try {
      const message = await task({
        signal,
        progress: (msg) => {
          if (!signal.aborted) progress(msg);
        },
      });
      if (!signal.aborted) progress(message);
    } catch (e) {
      if (!signal.aborted) {
        fail((e as Error).message);
        progress('Check layout');
      }
    } finally {
      if (!signal.aborted) busySet(false);
    }
  }, []);
  const refresh = useCallback(
    (all = false) =>
      run(async (job) => {
        const { signal } = job;
        const selected = scope.selection.from !== range.from || scope.selection.to !== range.to;
        const result = await calculate(
          s,
          all ? range : scope.selection,
          job,
          all || selected || scope.end ? Infinity : scope.limit,
        );
        signal.throwIfAborted();
        if (result.exact && (all || !selected)) setExact(result.pages.length);
        if (!all || (!selected && !scope.end)) {
          if (scope.end > result.pages.length) {
            throw Error(`Choose a range within pages 1–${result.pages.length}.`);
          }
          show(all);
          setBook({ ...result, settings: s });
        }
        if (!all && (selected || !result.exact)) {
          job.progress('Estimating full book…');
          const n = await estimate(s, job).catch(() => undefined);
          signal.throwIfAborted();
          setApprox(n);
          if (!n) return 'Preview only · estimate unavailable';
        }
        return result.exact ? 'Layout checked' : 'Preview checked';
      }),
    [s, scope, run],
  );
  useEffect(() => {
    active.current?.abort();
    fail('');
    setLayouts(undefined);
    setExact(undefined);
    setApprox(undefined);
    busySet(true);
    progress('Updating…');
    scheduled.current = setTimeout(() => refresh(), 260);
    return () => {
      clearTimeout(scheduled.current);
      active.current?.abort();
    };
  }, [s, scope, refresh]);
  const compareBooks = () =>
    run(async (job) => {
      const report = await compareLayouts(s, job);
      job.signal.throwIfAborted();
      setLayouts(report);
      if (s.mode === 'Smart' && s.head >= 6) setExact(report.smart.exact);
      if (s.mode === 'Traditional Compact Mushaf') setExact(report.classic.exact);
      return 'Comparison ready';
    });
  const optimizeBook = () =>
    run(async (job) => {
      const result = await optimize(s, job);
      job.signal.throwIfAborted();
      compare(result);
      return 'Comparison ready';
    });
  const exportPDF = (choice: Scope, compact: boolean) =>
    run(async (job) => {
      const result = await calculate(s, choice.selection, job);
      job.signal.throwIfAborted();
      if (choice.selection.from === 1001 && choice.selection.to === 114006) {
        setExact(result.pages.length);
      }
      if (choice.end > result.pages.length) {
        throw Error(`The book has ${result.pages.length} pages. Shorten the range.`);
      }
      const pages = result.pages.slice(choice.start - 1, choice.end || undefined);
      const { default: exportBook } = await import('./engine/export');
      const file = await exportBook(pages, s, job.signal, job.progress, compact);
      job.signal.throwIfAborted();
      download(file, `Quran-${s.format}-${pages.length}p.pdf`);
      return `PDF ready · ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`;
    });
  return {
    book,
    showFull,
    approx,
    exact,
    status,
    error,
    busy,
    refresh,
    comparison,
    compare,
    cancel,
    layouts,
    setLayouts,
    compareBooks,
    optimizeBook,
    exportPDF,
  };
}
