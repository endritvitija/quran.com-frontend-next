// Regenerate the print index from 1.json ... 114.json in a local directory.
// See docs/print-studio.md for the reader query. Never copy translations from the CDN.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const words = JSON.parse(fs.readFileSync('albanian-wbw.json', 'utf8'));
const counts = [];
const lines = [];
const glyphs = [];
function recordGlyph(word) {
  const n = word.page_number - 1;
  if (!glyphs[n]) glyphs.push([]);
  const codes = word.code_v2;
  assert(/^[\uFC41-\uFDFF]+( [\uFC41-\uFDFF]+)*$/.test(codes), word.location);
  glyphs[n].push(codes);
}

let index = 0;
let last = 0;
function record(word) {
  const row = words[index];
  assert.equal(word.location, [row.surah_no, row.ayah_no, row.word_no].join(':'));
  const page = word.page_number - 1;
  const line = word.line_number;
  assert(page * 100 + line >= last);
  last = page * 100 + line;
  if (!lines[page]) lines.push({});
  index += 1;
  lines[page][line] = index;
}
for (let c = 1; c <= 114; c += 1) {
  const chapter = JSON.parse(fs.readFileSync(path.join(process.argv[2], `${c}.json`), 'utf8'));
  chapter.verses.forEach((verse) => {
    // At 2:181 the final numeric marker is tagged "word". Verify the text instead.
    const marker = verse.words.at(-1);
    assert.equal(
      marker.text_uthmani,
      String(verse.verse_number).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]),
    );
    assert.equal(marker.page_number, verse.words.at(-2).page_number);
    verse.words.forEach(recordGlyph);
    counts.push(verse.words.length - 1);
    verse.words.slice(0, -1).forEach(record);
  });
}
assert.equal(index, words.length);
assert.equal(lines.length, 604);
assert.equal(counts.length, 6236);
fs.writeFileSync(
  'data/print-lines.json',
  JSON.stringify(
    lines.map((page) => Object.entries(page).map(([n, end]) => Number(n) * 100000 + end)),
  ),
);
fs.writeFileSync('data/print-verse-counts.json', JSON.stringify(counts));

// The same presentation code maps to different artwork in each page font.
// Retain the exact source runs, including attached pauses and internal spaces.
glyphs.forEach((page, i) => {
  Array.from(page.join('').replaceAll(' ', '')).forEach((ch, j) => {
    assert.equal(ch.charCodeAt(0), 0xfc41 + j, `Unexpected V2 code on page ${i + 1}`);
  });
});
fs.writeFileSync('data/print-v2.json', JSON.stringify(glyphs.map((page) => page.join('|'))));
