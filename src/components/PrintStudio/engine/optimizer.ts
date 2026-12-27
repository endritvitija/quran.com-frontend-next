/* eslint-disable react-func/max-lines-per-function */
/* eslint-disable no-continue */
/* eslint-disable no-restricted-syntax -- Ordered windows require early exit. */
/* eslint-disable no-await-in-loop -- Process one batch at a time for cancellation and bounded memory. */
import { calculate, estimate, Job } from './book';
import { Settings, checkSettings } from './settings';
import { range } from './source';

const lower = (value: number, floor: number, t: number) => value - Math.max(0, value - floor) * t;
export function candidate(s: Settings, t: number): Settings {
  const next = { ...s };
  if (!s.lockWrap) next.wrap = Math.max(s.wrap, 90);
  if (!s.lockSpace) {
    next.minGap = lower(s.minGap, s.minWord, t);
    next.space = lower(s.space, s.minSpace, t);
  }
  if (!s.lockGap) next.gap = lower(s.gap, 1, t);
  if (!s.lockSurah) next.surahSpace = lower(s.surahSpace, 2, t);
  if (s.allowMargins && !s.lockMargins) {
    (['top', 'bottom', 'inner', 'outer'] as const).forEach((k) => {
      next[k] = lower(s[k], s.minMargin, t);
    });
  }
  if (s.allowFonts) {
    if (!s.lockArabic) next.size = lower(s.size, s.minSize, t);
    if (!s.lockLatin) next.translation = lower(s.translation, s.minTranslation, t);
  }
  return next;
}
export async function optimize(s: Settings, job: Job) {
  checkSettings(s);
  const target = s.goal === 'Target pages';
  const full = s.mode === 'Original Mushaf' || (s.mode === 'Fixed lines' && s.strict) || target;
  const factors = [0, 0.25, 0.5, 0.75, 1];
  if (!full && s.goal === 'Balanced') factors.splice(3);
  if (!full && s.goal === 'Maximum readability') factors.splice(2);
  const candidates = [
    s,
    ...factors
      .map((t) => candidate({ ...s, allowFonts: false, allowMargins: false }, t))
      .map((v) => ({ ...v, allowFonts: s.allowFonts, allowMargins: s.allowMargins })),
    ...factors.slice(1).map((t) => candidate(s, t)),
  ];
  const seen = new Set<string>();
  let before = 0;
  let best = Infinity;
  let chosen = s;
  let after = 0;
  let error = '';
  for (const variant of candidates) {
    const key = JSON.stringify(variant);
    if (seen.has(key)) continue;
    seen.add(key);
    job.signal.throwIfAborted();
    const label = `Testing layout ${seen.size}`;
    job.progress(label);
    try {
      const task = { ...job, progress: (msg: string) => job.progress(`${label} · ${msg}`) };
      const n = full
        ? (await calculate(variant, range, task)).pages.length
        : await estimate(variant, task);
      if (variant === s) before = n;
      const penalty =
        (s.size - variant.size + s.translation - variant.translation) *
        (s.goal === 'Minimum pages' ? 0 : 5);
      const score = target ? Math.abs(n - s.target) : n + penalty;
      if (score < best) {
        best = score;
        chosen = variant;
        after = n;
      }
      if (s.mode === 'Original Mushaf' || (target && n === s.target)) break;
    } catch (e) {
      job.signal.throwIfAborted();
      error = (e as Error).message;
    }
  }
  if (!after) throw Error(error || 'No layout fits these limits.');
  return { chosen, before, after, full };
}
