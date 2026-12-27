/* eslint-disable i18next/no-literal-string -- English print controls. */
import type { Comparison } from './engine/comparison';
import css from './Studio.module.scss';

export default function LayoutReport({ result }: { result: Comparison }) {
  const { smart, classic, best, trials } = result;
  const row = (label: string, key: keyof typeof smart) => {
    const format = (n: number) => {
      if (key === 'fill') return `${(n * 100).toFixed(1)}%`;
      return key === 'estimated' || key === 'exact' ? n : n.toFixed(1);
    };
    return (
      <tr key={key}>
        <th scope="row">{label}</th>
        <td>{format(smart[key])}</td>
        <td>{format(classic[key])}</td>
      </tr>
    );
  };
  return (
    <div className={css.info}>
      <p>
        Complete Quran · identical paper, margins, fonts and type sizes. Utilization measures the
        filled height of each page.
      </p>
      <table className={css.report}>
        <thead>
          <tr>
            <th>Layout</th>
            <th>Smart</th>
            <th>Traditional</th>
          </tr>
        </thead>
        <tbody>
          {row('Words per row', 'perRow')}
          {row('Rows per page', 'lines')}
          {row('Words per page', 'perPage')}
          {row('Utilization', 'fill')}
          {row('Estimated pages', 'estimated')}
          {row('Exact pages', 'exact')}
        </tbody>
      </table>
      <strong>
        Recommended · {best.limit ? `up to ${best.limit} rows` : 'automatic row count'}
      </strong>
      <p>
        Traditional Compact Mushaf · Each page fits as many complete rows as its height allows, up
        to the selected limit.
      </p>
      <table className={css.report}>
        <thead>
          <tr>
            <th>Row limit</th>
            <th>Average</th>
            <th>At limit</th>
            <th>Pages</th>
          </tr>
        </thead>
        <tbody>
          {trials.map((t) => (
            <tr key={t.limit} className={best === t ? css.best : undefined}>
              <th scope="row">{t.limit || 'Auto'}</th>
              <td>{t.lines.toFixed(1)}</td>
              <td>{t.limit ? t.reached : '–'}</td>
              <td>{t.exact}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
