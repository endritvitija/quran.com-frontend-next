import { Settings } from './settings';

const gold = '#97733B';
const olive = '#63663C';
export function ink(s: Settings, index?: number) {
  if (index === undefined) return '#171717';
  if (s.palette === 'Custom') return index % 2 ? s.secondaryInk : s.primaryInk;
  if (index % 2 === 0 || s.palette === 'Black only') return '#171717';
  return s.palette === 'Black and olive' ? '#515D32' : '#80602D';
}
export function divider(s: Settings, x: number, y: number, width: number) {
  const dots =
    s.divider === 'Dotted'
      ? `stroke-linecap="round" stroke-dasharray="${s.thickness * 0.65} ${Math.max(
          1.1,
          s.thickness * 3.5,
        )}"`
      : '';
  return `<path d="M${x} ${y}h${width}" stroke="${s.dividerInk}" stroke-width="${s.thickness}" ${dots}/>`;
}
// All ornaments stay in the margin, including the diagonal tips of the stars.
export function frame(s: Settings, x: number, y: number, width: number, height: number) {
  const rect = (d: number, color: string, weight: number) =>
    `<rect x="${-d}" y="${-d}" width="${width + d * 2}" height="${
      height + d * 2
    }" stroke="${color}" stroke-width="${weight}"/>`;
  const lines = rect(9, gold, 0.8) + rect(7, olive, 0.38);
  const star = (
    cx: number,
    cy: number,
  ) => `<g transform="translate(${cx} ${cy})" stroke="${gold}" stroke-width=".52">
    <path d="M0 -5.9 1.7 -4 4.2 -4.2 4 -1.7 5.9 0 4 1.7 4.2 4.2 1.7 4 0 5.9 -1.7 4 -4.2 4.2 -4 1.7 -5.9 0 -4 -1.7 -4.2 -4.2 -1.7 -4Z" fill="white"/>
    <path d="M0 -3.6 3.6 0 0 3.6 -3.6 0Z" fill="${olive}" />
    <circle r="1.15" fill="#F9EAC1"/></g>`;
  const jewel = (
    cx: number,
    cy: number,
    a: number,
  ) => `<g transform="translate(${cx} ${cy}) rotate(${a})">
    <path d="M-21 0 -10 -2 0 -4 10 -2 21 0 10 2 0 4 -10 2Z" fill="white" stroke="${gold}" stroke-width=".6"/>
    <path d="M-14 0 -7 -1.3 -3 0 -7 1.3Z M14 0 7 -1.3 3 0 7 1.3Z" fill="${olive}"/>${star(
    0,
    0,
  )}</g>`;
  const design =
    s.frame === 'Traditional geometric'
      ? rect(10.35, gold, 0.32) +
        [-8, width + 8]
          .map((cx) => star(cx, -8) + star(cx, height + 8) + jewel(cx, height / 2, 90))
          .join('') +
        jewel(width / 2, -8, 0) +
        jewel(width / 2, height + 8, 0)
      : '';
  return `<g transform="translate(${x} ${y})" fill="none">${lines}${design}</g>`;
}
