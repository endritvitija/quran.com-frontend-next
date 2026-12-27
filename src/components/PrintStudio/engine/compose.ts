/* eslint-disable react-func/max-lines-per-function */
/* eslint-disable no-continue */
import { block, Block, Measure, Variant } from './measure';
import { Settings } from './settings';
import { Word } from './source';

export interface Cell extends Variant {
  word: Word;
  x: number;
  marker: number;
}
export interface Row {
  cells: Cell[];
  height: number;
  baseline: number;
  translationY: number;
  advance: number;
  used: number;
}
interface Break {
  next: number;
  depth: number;
  score: number;
}
function metrics(s: Settings, up: number, down: number, depth: number) {
  const band = Math.max(up + down + 2, s.size * s.leading, s.markers ? s.size * 1.1 + 1 : 0);
  const extra = band - up - down - 2;
  const baseline = 1 + up + extra * ({ Top: 0, Middle: 0.5, Bottom: 1 }[s.align] ?? 0.5);
  const advance = s.translation * Math.max(s.line, 1.22);
  return {
    baseline,
    advance,
    translationY: band + s.gap + s.translation * 0.95,
    height: band + s.gap + advance * depth + 1,
  };
}
function prefer(blocks: Block[], i: number, s: Settings, width: number, cost: number[]): Break {
  const original = s.mode === 'Original Mushaf';
  let best = { next: i, depth: 0, score: Infinity };
  let up = 0;
  let down = 0;
  let min = 0;
  // Each frontier entry is the narrowest prefix allowed at a shared translation depth.
  const widths: number[] = [];
  const penalties: number[] = [];
  for (let j = i; j < blocks.length; j += 1) {
    const { variants, ink, word } = blocks[j];
    up = Math.max(up, ink.up);
    down = Math.max(down, ink.down);
    min += variants[variants.length - 1].width + (j === i ? 0 : s.minGap);
    if (min > width) break;
    const last = variants[variants.length - 1].lines.length;
    while (widths.length < last) {
      widths.push(widths[widths.length - 1] || 0);
      penalties.push(penalties[penalties.length - 1] || 0);
    }
    let k = 0;
    for (let d = 0; d < widths.length; d += 1) {
      if (variants[0].lines.length > d + 1) {
        widths[d] = Infinity;
        continue;
      }
      while (variants[k + 1]?.lines.length <= d + 1) k += 1;
      const option = variants[k];
      widths[d] += option.width + (j === i ? 0 : s.minGap);
      penalties[d] +=
        (option.lines.length - 1) * 0.55 +
        Math.max(0, option.width - blocks[j].marker - s.wrap) * 0.04;
      if (widths[d] > width || (original && j + 1 < blocks.length)) continue;
      const slack = (width - widths[d]) / width;
      const final = j + 1 === blocks.length;
      const { height } = metrics(s, up, down, d + 1);
      const sparse = slack * slack * (final ? 18 : 110) + (i === j && blocks.length > 1 ? 55 : 0);
      const score = height + s.space + sparse + penalties[d] + cost[j + 1] - (word.end ? 1.8 : 0);
      if (score < best.score) best = { next: j + 1, depth: d + 1, score };
    }
  }
  return best;
}
function position(blocks: Block[], depth: number, s: Settings, width: number): Row {
  let used = 0;
  let up = 0;
  let down = 0;
  const cells = blocks.map(({ ink, variants, word, marker }) => {
    up = Math.max(up, ink.up);
    down = Math.max(down, ink.down);
    const choice = variants.filter((v) => v.lines.length <= depth).pop()!;
    used += choice.width;
    return { ...choice, word, marker, x: 0 };
  });
  // Spend spare width on fewer line breaks without increasing row height.
  const spaces = cells.length - 1;
  let spare = width - used - spaces * s.minGap;
  cells.forEach((cell, i) => {
    const choice = blocks[i].variants.find(
      (v) => v.width - cell.width <= spare && v.width - cell.marker <= s.wrap + 2,
    );
    if (choice) {
      spare -= choice.width - cell.width;
      used += choice.width - cell.width;
      Object.assign(cell, choice);
    }
  });
  let gap = s.minGap;
  if (s.justify === 'Smart' && spaces > 0 && (used + spaces * gap) / width > 0.63) {
    gap = Math.min(s.maxGap, (width - used) / spaces);
  }
  used += spaces * gap;
  let right = s.justify === 'Center' ? (width + used) / 2 : width;
  cells.forEach((cell) => {
    right -= cell.width;
    Object.assign(cell, { x: right });
    right -= gap;
  });
  return { ...metrics(s, up, down, Math.max(...cells.map((c) => c.lines.length))), cells, used };
}
export function compose(words: Word[], s: Settings, width: number, measure: Measure): Row[] {
  const blocks = words.map((w) => block(w, s, measure, width));
  const cost = Array(blocks.length + 1).fill(0);
  const breaks: Break[] = [];
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    breaks[i] = prefer(blocks, i, s, width, cost);
    cost[i] = breaks[i].score;
  }
  const result: Row[] = [];
  for (let i = 0; i < blocks.length; ) {
    const { next, depth } = breaks[i];
    if (next <= i) {
      throw Error(
        `Mushaf page ${words[i].page}, line ${words[i].line} (${words[i].id}) is too wide. Try automatic fitting or a wider page.`,
      );
    }
    result.push(position(blocks.slice(i, next), depth, s, width));
    i = next;
  }
  return result;
}
