import { calculate, estimate, Job, stats } from './book';
import { headerMeter } from './header';
import { paginate, Page } from './paginate';
import { Settings, compactStyle, defaults, compact } from './settings';
import { range } from './source';

function averages(pages: Page[], s: Settings) {
  const { rows, words, fill } = stats(pages, s);
  return {
    perRow: words / rows,
    lines: rows / pages.length,
    perPage: words / pages.length,
    fill,
    exact: pages.length,
  };
}

// Reuse the same measured rows so that only pagination changes during the trial.
export function density(pages: Page[], s: Settings) {
  const rows = pages.flatMap((p) => p.rows);
  const meter = headerMeter(s);
  const trials = [12, 13, 14, 15, 0].map((limit) => {
    const result = paginate(
      rows,
      { ...s, rows: limit || s.rows, autoRows: !limit },
      Infinity,
      true,
      meter,
    );
    const metrics = averages(result, s);
    const variance =
      result.reduce((acc, p) => acc + (p.rows.length - metrics.lines) ** 2, 0) / result.length;
    const reached = result.filter((p) => p.rows.length === limit).length;
    // Prefer consistent pages if two settings save roughly the same amount of paper.
    const score = metrics.exact * (1 + Math.sqrt(variance) * 0.015 + (1 - metrics.fill) * 0.1);
    return { limit, ...metrics, score, reached };
  });
  const best = trials
    .filter((t) => !t.limit || t.reached)
    .sort((a, b) => a.score - b.score || a.limit - b.limit)[0];
  return { trials, best };
}
export default async function compareLayouts(s: Settings, job: Job) {
  const classic = compact(s)
    ? s
    : { ...s, ...compactStyle, head: Math.max(6, s.head), headerPage: s.number === 'Off' };
  const smart =
    s.mode === 'Smart'
      ? { ...s, head: classic.head }
      : {
          ...classic,
          mode: 'Smart',
          line: defaults.line,
          leading: defaults.leading,
          minGap: defaults.minGap,
          maxGap: defaults.maxGap,
          gap: defaults.gap,
          space: defaults.space,
        };
  const inspect = async (settings: Settings) => {
    const task = { ...job, progress: (msg: string) => job.progress(`${settings.mode} · ${msg}`) };
    const { pages } = await calculate(settings, range, task);
    const estimated = await estimate(settings, task);
    job.signal.throwIfAborted();
    return { pages, summary: { estimated, ...averages(pages, settings) } };
  };
  const a = await inspect(smart);
  const b = await inspect(classic);
  return { smart: a.summary, classic: b.summary, ...density(b.pages, classic) };
}
export type Comparison = Awaited<ReturnType<typeof compareLayouts>>;
