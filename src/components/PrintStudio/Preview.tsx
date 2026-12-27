/* eslint-disable max-lines */
/* eslint-disable i18next/no-literal-string -- The print editor uses English controls alongside Albanian book content. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  File,
  Fullscreen,
  Minus,
  Plus,
  ScanLine,
  Settings2,
  GalleryVertical,
  ChevronDown,
} from 'lucide-react';

import { Page } from './engine/paginate';
import { Settings, geometry, pixels } from './engine/settings';
import Sheet from './Sheet';
import css from './Studio.module.scss';

export default function Preview({
  pages,
  s,
  current,
  go,
  scope,
  open,
  zoom,
  warning,
}: {
  pages: Page[];
  s: Settings;
  current: number;
  go: (i: number) => void;
  scope: string;
  open: () => void;
  zoom: (n: number) => void;
  warning: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState('Single');
  const [fit, setFit] = useState('Fit page');
  const [size, resize] = useState([0, 0]);
  const [factor, set] = useState(1);
  const [guides, toggle] = useState<string[]>(['Warnings']);
  const [tools, show] = useState(false);
  const facing = view === 'Facing';
  const scroll = view === 'Continuous';
  const { w, h } = geometry(s);
  const wide = Math.max(0.1, (size[0] - 44 - (facing ? 12 : 0)) / pixels(w) / (facing ? 2 : 1));
  const normal = fit === 'Fit width' ? wide : factor;
  const scale =
    fit === 'Fit page' ? Math.min(wide, Math.max(0.1, (size[1] - 46) / pixels(h))) : normal;
  const step = pixels(h) * scale + 24;
  const i = Math.max(0, Math.min(current, pages.length - 1));
  const navigate = (n: number) => {
    const next = Math.max(0, Math.min(pages.length - 1, n));
    go(next);
    if (scroll && ref.current) ref.current.scrollTop = step * next;
  };
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      resize([entry.contentRect.width, entry.contentRect.height]),
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => zoom(Math.round(100 * scale)), [scale, zoom]);
  useLayoutEffect(() => {
    if (!ref.current) return;
    if (scroll && Math.round(ref.current.scrollTop / step) !== i) ref.current.scrollTop = step * i;
    else if (!scroll) ref.current.scrollTop = 0;
  }, [step, scroll, pages, i]);
  const adjust = (delta: number) => {
    set(Math.max(0.2, Math.min(3, scale + delta)));
    setFit('Manual');
  };
  const spread = facing ? i - (i % 2) : i;
  const start = scroll ? Math.max(0, i - 2) : spread;
  const batch = facing ? 2 : 1;
  const shown = pages.slice(start, start + (scroll ? Math.ceil(size[1] / step) + 5 : batch));
  const number = pages[i]?.n ?? 1;
  return (
    <main className={css.preview}>
      <div className={css.controls}>
        <button type="button" onClick={open} aria-label="Preview range" title="Preview range">
          {scope}
          <ChevronDown size={14} />
        </button>
        <div className={css.group}>
          {(
            [
              ['Single', File],
              ['Facing', BookOpen],
              ['Continuous', GalleryVertical],
            ] as const
          ).map(([v, Icon]) => (
            <button
              type="button"
              aria-label={v}
              title={v}
              aria-pressed={view === v}
              key={v}
              onClick={() => setView(v)}
            >
              <Icon size={16} />
            </button>
          ))}
        </div>
        <div className={css.group}>
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => adjust(-0.1)}>
            <Minus size={15} />
          </button>
          <select
            aria-label="Zoom"
            value={fit}
            onChange={(e) => {
              setFit(e.target.value);
              if (e.target.value === 'Actual size') set(1);
            }}
          >
            {['Fit page', 'Fit width', 'Actual size', ...(fit === 'Manual' ? ['Manual'] : [])].map(
              (v) => (
                <option key={v} value={v}>
                  {v === 'Manual' ? `${Math.round(scale * 100)}%` : v}
                </option>
              ),
            )}
          </select>
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => adjust(0.1)}>
            <Plus size={15} />
          </button>
        </div>
        <div className={css.group}>
          <button
            type="button"
            aria-label="Show guides"
            title="Show guides"
            aria-pressed={tools}
            onClick={() => show(!tools)}
          >
            <Settings2 size={17} />
          </button>
          <button
            type="button"
            aria-label="Fullscreen"
            title="Fullscreen"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen()
            }
          >
            <Fullscreen size={17} />
          </button>
        </div>
        {tools && (
          <div className={css.popover}>
            {['Margins', 'Content', 'Rows', 'Warnings'].map((g) => (
              <label htmlFor={`guide-${g}`} key={g} className={css.check}>
                <input
                  id={`guide-${g}`}
                  type="checkbox"
                  checked={guides.includes(g)}
                  onChange={() =>
                    toggle(guides.includes(g) ? guides.filter((v) => v !== g) : [...guides, g])
                  }
                />
                {g}
              </label>
            ))}
          </div>
        )}
      </div>
      <div
        className={css.canvas}
        ref={ref}
        onScroll={(e) => {
          if (scroll) go(Math.min(pages.length - 1, Math.round(e.currentTarget.scrollTop / step)));
        }}
      >
        {!pages.length ? (
          <div className={css.empty}>
            <ScanLine size={32} />
            Book preview
          </div>
        ) : (
          <div
            className={css.sheets}
            style={
              scroll
                ? { height: pages.length * step, paddingTop: start * step, flexDirection: 'column' }
                : { flexDirection: facing && s.rtl ? 'row-reverse' : 'row' }
            }
          >
            {shown.map((p) => (
              <Sheet key={p.n} page={p} s={s} scale={scale} guides={guides} />
            ))}
          </div>
        )}
      </div>
      {!!warning && guides.includes('Warnings') && <div className={css.warn}>{warning}</div>}
      <div className={css.pager}>
        <button
          type="button"
          disabled={spread < 1}
          onClick={() => navigate(spread - batch)}
          aria-label="Previous page"
          title="Previous page"
        >
          <ChevronLeft size={16} />
        </button>
        <input
          aria-label="Page number"
          key={number}
          type="number"
          defaultValue={number}
          onBlur={(e) => navigate(+e.target.value - (pages[0]?.n || 1))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />{' '}
        / {pages[pages.length - 1]?.n || '–'}
        <button
          type="button"
          disabled={spread + batch >= pages.length}
          onClick={() => navigate(spread + batch)}
          aria-label="Next page"
          title="Next page"
        >
          <ChevronRight size={16} />
        </button>
      </div>
    </main>
  );
}
