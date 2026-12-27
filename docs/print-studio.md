# Quran Print Studio

Use Node 18 and Yarn Classic from the repository root. The Next.js server must be able to start the
matching Playwright Chromium binary.

```sh
yarn install --frozen-lockfile
yarn playwright install chromium
yarn dev
```

Open [the studio](http://localhost:3000/print-studio) in Chromium. The editor runs separately from
the reading views. The selected settings and named presets stay in this browser's local storage. Use
**Presets → JSON** to transfer them between devices.

## Compose and export

1. Choose a preset. The default view shows the first six newly composed pages. The preview menu also
   offers twelve pages, a surah, a starting ayah, a continuous range or exact generated pages. A
   surah or ayah selection starts a new layout at page 1. Generated pages retain full-book
   placement, numbering and parity.
2. Set paper, typography and spacing in the sidebar. Lengths use the document unit. Type and spacing
   use points. Line heights are multipliers. A side-specific opening may insert an intentional
   blank. The extra binding gutter is inside the trim and outside the text area.
3. Use **Optimize layout** for a comparison. It tries a bounded set of alternatives. Typeface sizes
   and margins can only decrease with permission. Smart estimates sample nine sections including
   long verses and short surahs. Target mode paginates the candidates fully. Counts are estimates
   until marked exact.
4. Choose **Calculate exact page count** to check the complete Quran. The status bar opens
   statistics and validation details. Only visible pages and nearby scroll buffers mount. Guide
   overlays and zoom affect the screen only.
5. Choose **Export PDF** and confirm the scope. The preview defaults to six pages but the default
   export includes the complete Quran. Both quality options preserve vector text. Compact mode
   compresses PDF objects. Print at actual size with extra browser/printer scaling disabled. When
   bleed is enabled the trim box specifies the finished book size.

## Measured starting points

The following counts came from the bundled Playwright Chromium with Uthmanic V2 and Source Serif 4.
All four use Smart layout, right-to-left binding, a 2 mm gutter, a 6 mm header and a 7 mm footer.
Margin order is top, bottom, inner, outer.

| Preset               | Arabic / Albanian | Margins in mm  | Exact pages |
| -------------------- | ----------------- | -------------- | ----------: |
| B5 — Book Edition    | 16 / 8.5 pt       | 12, 14, 16, 10 |         784 |
| A4 — Balanced        | 18 / 9 pt         | 15, 15, 18, 12 |         642 |
| A4 — Large Print     | 22 / 11 pt        | 15, 15, 18, 12 |         959 |
| B5 — Compact Edition | 15 / 8 pt         | 12, 14, 16, 10 |         659 |

Fixed lines caps the number of rows. Strict mode reports an error when the requested rows exceed the
available height. End-of-content and forced surah breaks can produce shorter pages. Original Mushaf
preserves the source word lines and page boundaries. Its opening pages have substantial white space.
For a tested 604-page layout, select B5 Book Edition, switch to Custom at 310 × 430 mm, and choose
Original Mushaf. Many smaller formats cannot hold the original lines and translated text. Recheck
the exact count after changing fonts or platforms.

## Text and font provenance

- The API reads `albanian-wbw.json` from the project root. Each print word uses `arabisht` and
  `shqip` from the same record. IDs are surah, ayah and word number. The server checks the 77,429
  IDs and 6,236 verse lengths. Empty fields block rendering. No translation service runs at export.
- **Uthmanic V2** uses the reader's King Fahad Complex V2 page fonts. The visible Arabic word,
  including any pause signs, is drawn with its original `code_v2` and source page. Ayah markers also
  use these fonts. The four glyphs from 1:1 supply the decorative Bismillah for applicable surahs.
  Reflow never changes the glyph mapping.
- The Arabic Unicode string from the JSON remains the accessibility label and the basis for
  comparison. Glyph codes in a V2 PDF are page-specific, so copying or searching Arabic can yield
  presentation codes. Select Naskh for Unicode Arabic typography. The two editions can differ in
  orthography and pause signs. Both use the same Albanian words.
- Source Serif 4 is the default for translations, headings and page labels. The first full
  pagination loads all 604 local V2 font files. Subsequent adjustments can reuse them.
- `data/print-v2.json` records the glyph runs for each source page in reading order, including verse
  markers. The line index encodes each source line as its line number multiplied by 100,000 plus the
  one-based position of the last word. Number markers follow their final word even when the source
  placed the marker on the next line. The numeric marker at 2:181 is tagged as a word by the CDN.
  The indexing script verifies its number explicitly.
- To rebuild metadata, save one response per chapter as `1.json` through `114.json` from
  `https://api.qurancdn.com/api/qdc/verses/by_chapter/{chapter}?words=true&per_page=all&mushaf=1&word_fields=location,line_number,page_number,code_v2,text_uthmani`.
  Run `node scripts/index-print-lines.js /path/to/responses` and format the three output files with
  Prettier. Normal operation needs no CDN calls.
- Noto Naskh covers the source combining marks. In the optional Hafs + Naskh setting, words
  containing U+06DF, U+06E3 or U+06EB use Naskh throughout the word. Hafs v18 renders these marks as
  spacing placeholders. The Latin Source Serif 4 variable file and its SIL OFL license are from
  `@fontsource-variable/source-serif-4@6.0.1`.

## Verification

```sh
yarn test src/components/PrintStudio
PRINT_FULL=1 yarn test:integration print-studio.spec.ts --project=chromium --workers=1 --reporter=list --output=/tmp/print-studio-tests
python3 -m venv /tmp/print-proof
/tmp/print-proof/bin/pip install pymupdf numpy pillow
/tmp/print-proof/bin/python scripts/check-print-preview.py /tmp/print-studio-tests
```

The full integration test checks every pair, marker count, source page and V2 glyph run in the
drawing batches. The Python check compares rasterized PDF pages 1–6 against preview screenshots and
checks paper dimensions and nonempty text on every B5 page. The PDF route uses a network-isolated
Chromium page and checks for system font fallback. The browser merges batches of up to 24 pages.
Memory for the merged PDF grows with book length. For deployment, include the data files, local
fonts, Chromium executable and its system dependencies. The renderer limits concurrent jobs per
process. Protect this resource-intensive route with the deployment's access and rate controls before
public use.

Use the exports as proofs. Arabic text extraction can reorder shaped glyphs and combining marks. The
checks establish consistency with the supplied text and layout, not independent scholarly
certification, publication rights, or PDF/X compliance. Have a qualified reviewer check the Arabic,
stop signs and Albanian translation and approve a physical proof before distribution.
