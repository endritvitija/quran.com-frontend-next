import { memo } from 'react';

import { draw } from './engine/drawing';
import { Page } from './engine/paginate';
import { Settings, geometry, pixels, pt } from './engine/settings';
import svg from './engine/svg';
import css from './Studio.module.scss';

const Sheet = memo(
  ({ page, s, scale, guides }: { page: Page; s: Settings; scale: number; guides: string[] }) => {
    const box = geometry(s, page.n);
    const { w, h, x, y, width, height, bleed } = box;
    return (
      <article
        aria-label={`Book page ${page.n}`}
        className={css.sheet}
        style={{ width: pixels(w) * scale, height: pixels(h) * scale }}
      >
        <div dangerouslySetInnerHTML={{ __html: svg(draw(page, s), s) }} />
        <svg
          viewBox={`0 0 ${w} ${h}`}
          fill="none"
          stroke="#12827a"
          strokeWidth=".6"
          strokeDasharray="3,3"
          aria-hidden="true"
        >
          {guides.includes('Margins') && (
            <rect x={x} y={bleed + pt(s.top)} width={width} height={height + pt(s.head + s.foot)} />
          )}
          {guides.includes('Content') && (
            <rect x={x} y={y} width={width} height={height} stroke="#895c27" />
          )}
          {guides.includes('Rows') &&
            page.rows.map((r) => (
              <rect key={r.y} x={x} y={y + r.y} width={width} height={r.height} />
            ))}
        </svg>
      </article>
    );
  },
);

export default Sheet;
