/* eslint-disable @typescript-eslint/naming-convention */
/* eslint-disable react/no-multi-comp */
/* eslint-disable max-lines */
/* eslint-disable i18next/no-literal-string */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import classNames from 'classnames';
import { NextPage } from 'next';
import useTranslation from 'next-translate/useTranslation';
import { useSelector } from 'react-redux';
import useSWRInfinite from 'swr/infinite';

import styles from './mushaf-wbw.module.scss';

import { fetcher } from '@/api';
import PageContainer from '@/components/PageContainer';
import groupLinesByVerses from '@/components/QuranReader/ReadingView/groupLinesByVerses';
import VerseText from '@/components/Verse/VerseText';
import arChapters from '@/data/chapters/ar.json';
import sqChapters from '@/data/chapters/sq.json';
import pageToChapterMappings from '@/data/page-to-chapter-mappings.json';
import Button, { ButtonType, ButtonVariant } from '@/dls/Button/Button';
import Spinner from '@/dls/Spinner/Spinner';
import useQcfFont from '@/hooks/useQcfFont';
import SurahBorderSvg from '@/public/surah-border.svg';
import { selectWordByWordLocale } from '@/redux/slices/QuranReader/readingPreferences';
import { getMushafId } from '@/utils/api';
import { PAGES_MUSHAF_MAP } from '@/utils/page';
import { getWordDataByLocation } from '@/utils/verse';
import { VersesResponse } from 'types/ApiResponses';
import { MushafLines, QuranFont } from 'types/QuranReader';
import Verse from 'types/Verse';
import Word, { CharType } from 'types/Word';

// If you want to change font to MadaniV2 change also the code_v1 to code_v2
const MUSHAF_FONT = QuranFont.MadaniV1;
const MUSHAF_LINES = MushafLines.FifteenLines;
const QURAN_FONT_SCALE = 4;
const PRINT_QURAN_FONT_SCALE = 3;
// Fine-tune between integer Quran font scales (e.g. 0.93 with scale 3 ~= 2.8).
const QURAN_FONT_SCALE_FINE_TUNE = 0.93;
const ARABIC_TEXT_LINE_HEIGHT = 0.1;
const ARABIC_TEXT_LINE_HEIGHT_FIRST_TWO_PAGES = 0.56;
const ARABIC_GLYPH_LINE_HEIGHT = 0.46;
const ARABIC_GLYPH_LINE_HEIGHT_FIRST_TWO_PAGES = 1;
const INITIAL_PAGE_COUNT = 2;
const PDF_BATCH_SIZE = 20;
const PDF_DOWNLOAD_PAGE_LIMIT = 604;
const QDC_HOST = 'https://api.qurancdn.com';
const SURAH_BORDER_ON_PREVIOUS_PAGE_CHAPTER_IDS = new Set([
  4, 10, 22, 24, 42, 27, 32, 37, 38, 45, 47, 53, 60, 64, 65, 80, 86, 91,
]);
const ORPHAN_AYAH_PAGE_FIXES: Record<number, Set<number>> = {
  6: new Set([1]),
  11: new Set([81]),
  17: new Set([49]),
  18: new Set([45]),
  19: new Set([64, 76]),
  20: new Set([50, 51, 76, 113, 135]),
  23: new Set([59]),
  26: new Set([44]),
  34: new Set([11]),
  36: new Set([54]),
  37: new Set([50, 51, 152, 153]),
  38: new Set([61, 82, 83]),
  50: new Set([34, 35]),
  53: new Set([42, 43, 44]),
  54: new Set([26, 27, 48, 49]),
  60: new Set([11]),
  65: new Set([12]),
  68: new Set([42]),
  70: new Set([38, 39]),
  72: new Set([13, 28]),
  74: new Set([45, 46, 47]),
  76: new Set([5, 24, 25]),
  80: new Set([37, 38, 39, 40, 41, 42]),
};

const getLineNumber = (lineKey: string): number => Number(lineKey.split('-Line')[1]);

const sortLineEntries = (lines: Record<string, Word[]>): [string, Word[]][] =>
  Object.entries(lines).sort((a, b) => getLineNumber(a[0]) - getLineNumber(b[0]));

type ChapterLocaleEntry = {
  revelationPlace?: string;
  versesCount?: number;
  transliteratedName?: string;
  translatedName?: string;
};

const SQ_CHAPTERS_BY_ID = sqChapters as Record<string, ChapterLocaleEntry>;
const AR_CHAPTERS_BY_ID = arChapters as Record<string, ChapterLocaleEntry>;
const PAGE_TO_CHAPTER_MAPPINGS = pageToChapterMappings as Record<string, string[]>;
const SURAH_COUNT = 114;
const SHORT_ENDING_AYAH_WORD_THRESHOLD = 7;

const getSurahStartChapterId = (words: Word[]): number | null => {
  const firstWord = words[0];
  if (!firstWord) return null;

  const verseNumber =
    typeof firstWord.verse?.verseNumber === 'number'
      ? firstWord.verse.verseNumber
      : Number(firstWord.verseKey?.split(':')[1]);
  if (verseNumber !== 1) return null;

  const chapterIdFromVerse = firstWord.verse?.chapterId;
  if (typeof chapterIdFromVerse === 'number') return chapterIdFromVerse;
  if (typeof chapterIdFromVerse === 'string') return Number(chapterIdFromVerse);

  const chapterIdFromVerseKey = Number(firstWord.verseKey?.split(':')[0]);
  return Number.isFinite(chapterIdFromVerseKey) ? chapterIdFromVerseKey : null;
};

const getChapterAndVerseFromWord = (
  word: Word,
): {
  chapterId: number | null;
  verseNumber: number | null;
} => {
  const verseKey = word.verseKey || word.verse?.verseKey;
  if (verseKey) {
    const [chapter, ayah] = verseKey.split(':');
    const chapterId = Number(chapter);
    const verseNumber = Number(ayah);
    return {
      chapterId: Number.isFinite(chapterId) ? chapterId : null,
      verseNumber: Number.isFinite(verseNumber) ? verseNumber : null,
    };
  }

  const chapterId =
    typeof word.verse?.chapterId === 'number'
      ? word.verse.chapterId
      : Number(word.verse?.chapterId || NaN);
  const verseNumber = Number(word.verse?.verseNumber || NaN);
  return {
    chapterId: Number.isFinite(chapterId) ? chapterId : null,
    verseNumber: Number.isFinite(verseNumber) ? verseNumber : null,
  };
};

const getChapterAndVerseNumbers = (
  verse: Verse,
): {
  chapterId: number | null;
  verseNumber: number | null;
} => {
  const verseKey = verse.verseKey || verse.words?.[0]?.verseKey;
  if (verseKey) {
    const [chapter, ayah] = verseKey.split(':');
    const chapterId = Number(chapter);
    const verseNumber = Number(ayah);
    return {
      chapterId: Number.isFinite(chapterId) ? chapterId : null,
      verseNumber: Number.isFinite(verseNumber) ? verseNumber : null,
    };
  }

  const chapterId =
    typeof verse.chapterId === 'number' ? verse.chapterId : Number(verse.chapterId || NaN);
  const verseNumber = Number(verse.verseNumber || NaN);
  return {
    chapterId: Number.isFinite(chapterId) ? chapterId : null,
    verseNumber: Number.isFinite(verseNumber) ? verseNumber : null,
  };
};

const shouldTightenPageForOrphanFix = (verses: Verse[]): boolean =>
  verses.some((verse) => {
    const { chapterId, verseNumber } = getChapterAndVerseNumbers(verse);
    if (!chapterId || !verseNumber) return false;
    const problematicAyahs = ORPHAN_AYAH_PAGE_FIXES[chapterId];
    if (!problematicAyahs) return false;
    return problematicAyahs.has(verseNumber);
  });

type PageLayoutMetadata = {
  trailingSurahBorderChapterId: number | null;
  suppressedLeadingSurahBorderChapterIds: Set<number>;
  shouldTightenPageForOrphanFlow: boolean;
};

const getRenderablePages = (pages: VersesResponse[]): VersesResponse[] =>
  pages.filter((pageData) => pageData?.verses?.length);

const buildPageLayoutMetadata = (pages: VersesResponse[]): Record<number, PageLayoutMetadata> => {
  const metadataByPage: Record<number, PageLayoutMetadata> = {};

  pages.forEach((pageData, index) => {
    const pageNumber = pageData.verses[0]?.pageNumber || index + 1;
    const firstVerseIdentity = getChapterAndVerseNumbers(pageData.verses[0]);
    const nextFirstVerse = pages[index + 1]?.verses?.[0];
    const nextIdentity = nextFirstVerse ? getChapterAndVerseNumbers(nextFirstVerse) : null;
    const hasTrailingBorder =
      !!nextIdentity &&
      nextIdentity.verseNumber === 1 &&
      !!nextIdentity.chapterId &&
      SURAH_BORDER_ON_PREVIOUS_PAGE_CHAPTER_IDS.has(nextIdentity.chapterId);

    metadataByPage[pageNumber] = {
      trailingSurahBorderChapterId: hasTrailingBorder ? nextIdentity?.chapterId || null : null,
      suppressedLeadingSurahBorderChapterIds: new Set<number>(),
      shouldTightenPageForOrphanFlow: shouldTightenPageForOrphanFix(pageData.verses),
    };

    if (
      firstVerseIdentity.verseNumber === 1 &&
      !!firstVerseIdentity.chapterId &&
      SURAH_BORDER_ON_PREVIOUS_PAGE_CHAPTER_IDS.has(firstVerseIdentity.chapterId)
    ) {
      metadataByPage[pageNumber].suppressedLeadingSurahBorderChapterIds.add(
        firstVerseIdentity.chapterId,
      );
    }
  });

  return metadataByPage;
};

type MushafPageProps = {
  pageNumber: number;
  totalPages: number;
  verses: Verse[];
  albanianTranslationMap: Record<string, string>;
  quranFontScale: number;
  trailingSurahBorderChapterId?: number | null;
  suppressedLeadingSurahBorderChapterIds?: Set<number>;
  shouldTightenPageForOrphanFlow?: boolean;
};

const getWbwLookupKey = (word: Word): string | null => {
  if (word.charTypeName !== CharType.Word || !word.location) return null;
  const [surah, ayah, wordNumberWithRange] = getWordDataByLocation(word.location);
  const wordNumber = wordNumberWithRange?.split('-')[0];
  if (!surah || !ayah || !wordNumber) return null;
  return `${surah}:${ayah}:${wordNumber}`;
};

const getCompactSurahHeaderLabel = (chapterIds: number[]): string => {
  const labels = chapterIds
    .map((chapterId, index) => {
      const chapter = SQ_CHAPTERS_BY_ID[String(chapterId)];
      const chapterName = chapter?.transliteratedName || '';
      const chapterMeaning = chapter?.translatedName || '';
      if (!chapterName) return null;
      if (index === 0) {
        return chapterMeaning
          ? `Surja ${chapterId}: ${chapterName} (${chapterMeaning})`
          : `Surja ${chapterId}: ${chapterName}`;
      }
      return `${chapterId}: ${chapterName}`;
    })
    .filter((label): label is string => !!label);

  if (!labels.length) return '';
  return labels.join(' - ');
};

const getSurahStartPageLookup = (): Record<number, number> => {
  const lookup: Record<number, number> = {};
  const sortedPages = Object.keys(PAGE_TO_CHAPTER_MAPPINGS)
    .map((page) => Number(page))
    .sort((a, b) => a - b);

  sortedPages.forEach((pageNumber) => {
    const chapterIds = PAGE_TO_CHAPTER_MAPPINGS[String(pageNumber)] || [];
    chapterIds.forEach((chapterIdText) => {
      const chapterId = Number(chapterIdText);
      if (!chapterId || lookup[chapterId]) return;
      lookup[chapterId] = pageNumber;
    });
  });

  return lookup;
};

const mapRevelationPlaceToAlbanian = (revelationPlace?: string): string => {
  if (revelationPlace === 'makkah') return 'Mekase';
  if (revelationPlace === 'madinah') return 'Medinase';
  return '-';
};

type SurahDirectoryRow = {
  chapterId: number;
  surahLabel: string;
  pageNumber: number | null;
  revelationPlaceLabel: string;
  arabicLabel: string;
};

const withAlbanianWbw = (
  verses: Verse[],
  albanianTranslationMap: Record<string, string>,
): Verse[] =>
  verses.map((verse) => ({
    ...verse,
    words: verse.words.map((word) => {
      const lookupKey = getWbwLookupKey(word);
      if (!lookupKey) return word;
      const albanianText = albanianTranslationMap[lookupKey];
      if (!albanianText) return word;
      return {
        ...word,
        translation: {
          ...word.translation,
          text: albanianText,
        },
      };
    }),
  }));

const shouldCenterLineForVisualBalance = (
  words: Word[],
  pageNumber: number,
  totalPages: number,
): boolean => {
  if (pageNumber >= totalPages - 1) return true;

  const verseWords = words.filter((word) => word.charTypeName === CharType.Word);
  if (!verseWords.length || verseWords.length > SHORT_ENDING_AYAH_WORD_THRESHOLD) return false;

  const firstWordIdentity = getChapterAndVerseFromWord(verseWords[0]);
  if (!firstWordIdentity.chapterId || !firstWordIdentity.verseNumber) return false;

  const isSingleVerseLine = verseWords.every((word) => {
    const identity = getChapterAndVerseFromWord(word);
    return (
      identity.chapterId === firstWordIdentity.chapterId &&
      identity.verseNumber === firstWordIdentity.verseNumber
    );
  });
  if (!isSingleVerseLine) return false;

  const chapterVerseCount = Number(
    SQ_CHAPTERS_BY_ID[String(firstWordIdentity.chapterId)]?.versesCount || NaN,
  );
  if (!Number.isFinite(chapterVerseCount)) return false;

  return firstWordIdentity.verseNumber === chapterVerseCount;
};

const MushafPage = ({
  pageNumber,
  totalPages,
  verses,
  albanianTranslationMap,
  quranFontScale,
  trailingSurahBorderChapterId = null,
  suppressedLeadingSurahBorderChapterIds = new Set<number>(),
  shouldTightenPageForOrphanFlow = false,
}: MushafPageProps) => {
  const shouldUseFirstTwoPageLayout = pageNumber === 1 || pageNumber === 2;
  const firstVerse = verses[0];
  const firstVerseIdentity = firstVerse ? getChapterAndVerseNumbers(firstVerse) : null;
  const mappedChapterIdsForPage = (PAGE_TO_CHAPTER_MAPPINGS[String(pageNumber)] || [])
    .map((chapterId) => Number(chapterId))
    .filter((chapterId) => Number.isFinite(chapterId) && chapterId > 0);
  const fallbackChapterId = firstVerseIdentity?.chapterId || null;
  let headerChapterIds = mappedChapterIdsForPage;
  if (!headerChapterIds.length && fallbackChapterId) {
    headerChapterIds = [fallbackChapterId];
  }
  const surahLabel = getCompactSurahHeaderLabel(headerChapterIds);
  const juzLabel =
    typeof firstVerse?.juzNumber === 'number' ? `Xhuz'i ${firstVerse.juzNumber}` : null;
  const shouldShowPageMetaHeader = !shouldUseFirstTwoPageLayout;
  const renderSurahBorder = (surahChapterId: number) => (
    <div
      className={classNames(styles.surahStart, {
        [styles.surahStartFirstTwoPageLayout]: shouldUseFirstTwoPageLayout,
      })}
    >
      <div className={styles.surahBorderRow}>
        <SurahBorderSvg className={styles.surahBorderSvg} />
        <div className={styles.surahNameGlyph} translate="no">
          {`surah${String(surahChapterId).padStart(3, '0')}`}
        </div>
      </div>
    </div>
  );
  const versesWithAlbanianWbw = useMemo(
    () => withAlbanianWbw(verses, albanianTranslationMap),
    [albanianTranslationMap, verses],
  );
  const lineEntries = useMemo(
    () => sortLineEntries(groupLinesByVerses(versesWithAlbanianWbw)),
    [versesWithAlbanianWbw],
  );

  return (
    <section
      id={`mushaf-page-${pageNumber}`}
      className={classNames(styles.page, {
        [styles.firstTwoPageLayout]: shouldUseFirstTwoPageLayout,
        [styles.orphanSensitivePage]: shouldTightenPageForOrphanFlow,
        [styles.pageWithMetaHeader]: shouldShowPageMetaHeader,
      })}
    >
      {shouldShowPageMetaHeader && (
        <header className={styles.pageMetaHeader}>
          <div className={styles.pageMetaLeftGroup}>
            <span className={classNames(styles.pageMetaItem, styles.pageMetaLeft)}>
              {surahLabel}
            </span>
          </div>
          <span className={classNames(styles.pageMetaItem, styles.pageMetaCenter)}>{juzLabel}</span>
        </header>
      )}
      <div className={styles.pageLines}>
        {/*
          Surah ayah 1 can span multiple visual lines.
          Show the surah header once per surah on this page.
        */}
        {(() => {
          const renderedSurahHeaders = new Set<number>();

          return lineEntries.map(([lineKey, words]) => {
            const surahStartChapterId = getSurahStartChapterId(words);
            const shouldShowSurahStart =
              surahStartChapterId !== null && !renderedSurahHeaders.has(surahStartChapterId);
            if (shouldShowSurahStart) renderedSurahHeaders.add(surahStartChapterId);
            const shouldShowLeadingSurahBorder =
              shouldShowSurahStart &&
              surahStartChapterId !== null &&
              !suppressedLeadingSurahBorderChapterIds.has(surahStartChapterId);

            const shouldShowBismillah =
              shouldShowSurahStart && surahStartChapterId !== 1 && surahStartChapterId !== 9;
            const shouldCenterLine = shouldCenterLineForVisualBalance(
              words,
              pageNumber,
              totalPages,
            );
            return (
              <div key={lineKey}>
                {shouldShowLeadingSurahBorder &&
                  surahStartChapterId !== null &&
                  renderSurahBorder(surahStartChapterId)}
                {shouldShowBismillah && (
                  <div
                    className={classNames(styles.bismillahRow, {
                      [styles.bismillahRowFirstTwoPageLayout]: shouldUseFirstTwoPageLayout,
                    })}
                  >
                    <span className={styles.bismillahUnicode} dir="rtl">
                      ﷽
                    </span>
                  </div>
                )}
                <div
                  className={classNames(styles.line, {
                    [styles.centeredLine]: shouldCenterLine,
                  })}
                >
                  <VerseText
                    words={words}
                    isReadingMode
                    isWordInteractionDisabled
                    // shouldShowH1ForSEO={pageNumber === 1 && lineIndex === 0}
                    quranFontOverride={MUSHAF_FONT}
                    quranTextFontScaleOverride={quranFontScale}
                    mushafLinesOverride={MUSHAF_LINES}
                    shouldShowWordByWordTranslation
                    shouldShowWordByWordTransliteration={false}
                  />
                </div>
              </div>
            );
          });
        })()}
        {trailingSurahBorderChapterId !== null && renderSurahBorder(trailingSurahBorderChapterId)}
      </div>
      <footer className={styles.pageFooter}>{pageNumber}</footer>
    </section>
  );
};

const MushafWbwPage: NextPage = () => {
  const { lang } = useTranslation();
  const selectedWbwLocale = useSelector(selectWordByWordLocale);
  const wbwLocale = selectedWbwLocale || 'en';
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const requestedAlbanianKeysRef = useRef<Set<string>>(new Set());
  const [isPreparingPdf, setIsPreparingPdf] = useState(false);
  const [albanianTranslationMap, setAlbanianTranslationMap] = useState<Record<string, string>>({});
  const totalPages = useMemo(() => {
    const { mushaf } = getMushafId(MUSHAF_FONT, MUSHAF_LINES);
    return PAGES_MUSHAF_MAP[mushaf];
  }, []);
  const getKey = useCallback(
    (pageIndex: number): [string, number, string, string] | null => {
      const pageNumber = pageIndex + 1;
      if (pageNumber > totalPages) return null;
      return ['mushaf-wbw', pageNumber, lang, wbwLocale];
    },
    [lang, totalPages, wbwLocale],
  );

  const getDirectPageVerses = useCallback(
    (pageNumber: number, locale: string, wordByWordLocale: string): Promise<VersesResponse> => {
      const query = new URLSearchParams({
        words: 'true',
        per_page: 'all',
        filter_page_words: 'true',
        mushaf: String(getMushafId(MUSHAF_FONT, MUSHAF_LINES).mushaf),
        reciter: '7',
        word_translation_language: wordByWordLocale,
        word_fields:
          'verse_key,verse_id,page_number,line_number,location,text_uthmani,text_imlaei_simple,code_v1,qpc_uthmani_hafs',
        locale,
      });

      const url = `${QDC_HOST}/api/qdc/verses/by_page/${pageNumber}?${query.toString()}`;
      return fetcher<VersesResponse>(url, {});
    },
    [],
  );

  const { data, error, isValidating, setSize } = useSWRInfinite<VersesResponse>(
    getKey,
    (_cacheKeyPrefix, pageNumber, locale, wbwLocaleFromKey) =>
      getDirectPageVerses(pageNumber, locale, wbwLocaleFromKey),
    {
      initialSize: INITIAL_PAGE_COUNT,
      revalidateFirstPage: false,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
    },
  );

  const loadedPageCount = data?.length || 0;
  const hasMorePages = loadedPageCount < totalPages;
  const verses = useMemo(() => (data ? data.flatMap((pageData) => pageData.verses) : []), [data]);

  // Preload Madani v1 page fonts as pages are fetched.
  useQcfFont(MUSHAF_FONT, verses);

  useEffect(() => {
    const keysToFetch: string[] = [];

    verses.forEach((verse) => {
      verse.words.forEach((word) => {
        const key = getWbwLookupKey(word);
        if (!key) return;
        if (requestedAlbanianKeysRef.current.has(key)) return;
        requestedAlbanianKeysRef.current.add(key);
        keysToFetch.push(key);
      });
    });

    if (!keysToFetch.length) return;

    fetch('/api/albanian-wbw', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ keys: keysToFetch }),
    })
      .then((response) => response.json())
      .then((payload: { translations?: Record<string, string> }) => {
        if (!payload?.translations) return;
        setAlbanianTranslationMap((prev) => ({
          ...prev,
          ...payload.translations,
        }));
      })
      .catch(() => {
        // Keep rendering with upstream word translations if local Albanian endpoint fails.
      });
  }, [verses]);

  useEffect(() => {
    if (!hasMorePages || isValidating || isPreparingPdf) return undefined;
    const node = loadMoreRef.current;
    if (!node) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting) {
          setSize((prev) => Math.min(prev + 1, totalPages));
        }
      },
      { rootMargin: '1000px 0px' },
    );

    observer.observe(node);

    return () => observer.disconnect();
  }, [hasMorePages, isPreparingPdf, isValidating, setSize, totalPages]);

  useEffect(() => {
    if (!isPreparingPdf) return;
    if (error) {
      setIsPreparingPdf(false);
      return;
    }

    const pdfTargetPages = Math.min(PDF_DOWNLOAD_PAGE_LIMIT, totalPages);
    const allPagesLoaded = loadedPageCount >= pdfTargetPages;
    if (!allPagesLoaded && !isValidating) {
      setSize((prev) => Math.min(prev + PDF_BATCH_SIZE, pdfTargetPages));
      return;
    }

    if (allPagesLoaded && !isValidating) {
      window.requestAnimationFrame(() => {
        window.print();
        // Keep export mode enabled until print dialog closes.
        setIsPreparingPdf(false);
      });
    }
  }, [error, isPreparingPdf, isValidating, loadedPageCount, setSize, totalPages]);

  const onDownloadPdfClicked = useCallback(() => {
    if (isPreparingPdf) return;
    setIsPreparingPdf(true);
  }, [isPreparingPdf]);

  const isInitialLoading = !data && !error;
  const visiblePageData = useMemo(
    () => (isPreparingPdf ? data?.slice(0, PDF_DOWNLOAD_PAGE_LIMIT) : data) || [],
    [data, isPreparingPdf],
  );
  const renderablePageData = useMemo(() => getRenderablePages(visiblePageData), [visiblePageData]);
  const pageLayoutMetadata = useMemo(
    () => buildPageLayoutMetadata(renderablePageData),
    [renderablePageData],
  );
  const surahDirectoryRows = useMemo<SurahDirectoryRow[]>(() => {
    const surahStartPageLookup = getSurahStartPageLookup();

    return Array.from({ length: SURAH_COUNT }, (_, index) => {
      const chapterId = index + 1;
      const sqChapter = SQ_CHAPTERS_BY_ID[String(chapterId)];
      const arChapter = AR_CHAPTERS_BY_ID[String(chapterId)];
      const transliteratedName = sqChapter?.transliteratedName || '';
      const translatedName = sqChapter?.translatedName || '';
      const surahLabel = translatedName
        ? `${transliteratedName} (${translatedName})`
        : `${transliteratedName} (${translatedName})` || '-';
      return {
        chapterId,
        surahLabel,
        pageNumber: surahStartPageLookup[chapterId] || null,
        revelationPlaceLabel: mapRevelationPlaceToAlbanian(sqChapter?.revelationPlace),
        arabicLabel: arChapter?.transliteratedName || '',
      };
    });
  }, []);

  if (error) {
    return (
      <PageContainer>
        <div className={styles.status}>
          Unable to load mushaf pages. Please refresh and try again.
        </div>
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      <div
        id="mushaf-wbw-print-root"
        className={classNames(styles.container, {
          [styles.exportMode]: isPreparingPdf,
        })}
      >
        <header className={styles.toolbar}>
          <div>
            <h1 className={styles.title}>Continuous Mushaf (Word by Word)</h1>
            <p className={styles.subtitle}>
              Madani v1 mushaf style with inline Albanian word-by-word translation.
            </p>
          </div>
          <div className={styles.actions}>
            <span className={styles.progress}>
              Loaded {loadedPageCount} / {totalPages} pages
            </span>
            <Button
              onClick={onDownloadPdfClicked}
              type={ButtonType.Primary}
              variant={ButtonVariant.Outlined}
              isLoading={isPreparingPdf}
            >
              Download as PDF
            </Button>
          </div>
        </header>

        {isInitialLoading ? (
          <div className={styles.status}>
            <Spinner />
          </div>
        ) : (
          <>
            <section className={styles.printOnlyBlankFirstPage} aria-hidden />
            <main
              className={classNames(styles.mushaf, {
                [styles.exportMode]: isPreparingPdf,
              })}
            >
              {renderablePageData.map((pageData, index) => {
                const pageNumber = pageData.verses?.[0]?.pageNumber || index + 1;
                const metadata = pageLayoutMetadata[pageNumber];
                return (
                  <MushafPage
                    key={`mushaf-page-${pageNumber}`}
                    pageNumber={pageNumber}
                    totalPages={totalPages}
                    verses={pageData.verses}
                    albanianTranslationMap={albanianTranslationMap}
                    quranFontScale={isPreparingPdf ? PRINT_QURAN_FONT_SCALE : QURAN_FONT_SCALE}
                    trailingSurahBorderChapterId={metadata?.trailingSurahBorderChapterId}
                    suppressedLeadingSurahBorderChapterIds={
                      metadata?.suppressedLeadingSurahBorderChapterIds
                    }
                    shouldTightenPageForOrphanFlow={metadata?.shouldTightenPageForOrphanFlow}
                  />
                );
              })}
              <div ref={loadMoreRef} className={styles.loadMoreSentinel}>
                {hasMorePages && <Spinner />}
              </div>
              {!hasMorePages && (
                <section className={styles.surahDirectorySection}>
                  <div className={styles.surahDirectoryFrame}>
                    <h2 className={styles.surahDirectoryTitle}>
                      Përmbajtja me emrat e sureve dhe ndarja e tyre në mekase dhe medinase
                    </h2>
                    <table className={styles.surahDirectoryTable}>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Suretu</th>
                          <th>Faqja</th>
                          <th>Ndarja</th>
                          <th dir="rtl">السورة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {surahDirectoryRows.map((row) => (
                          <tr key={`surah-directory-row-${row.chapterId}`}>
                            <td>{row.chapterId}</td>
                            <td>{row.surahLabel}</td>
                            <td>{row.pageNumber || '-'}</td>
                            <td>{row.revelationPlaceLabel}</td>
                            <td dir="rtl" lang="ar">
                              {row.arabicLabel}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </main>
          </>
        )}
      </div>
      {/* eslint-disable-next-line react/no-unknown-property */}
      <style jsx global>{`
        #mushaf-wbw-print-root [class*='code_v1-font-size-'],
        #mushaf-wbw-print-root [class*='code_v2-font-size-'],
        #mushaf-wbw-print-root [class*='qpc_uthmani_hafs-font-size-'],
        #mushaf-wbw-print-root [class*='fallback_qpc_uthmani_hafs-font-size-'] {
          font-size: calc(var(--font-size) * ${QURAN_FONT_SCALE_FINE_TUNE}) !important;
        }

        @media print {
          @page {
            size: B5 portrait;
            margin: 7mm 10mm;
          }

          html,
          body {
            width: 176mm;
            height: 250mm;
            margin: 0 !important;
            padding: 0 !important;
            background: white !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }

          body * {
            visibility: hidden !important;
          }

          #mushaf-wbw-print-root,
          #mushaf-wbw-print-root * {
            visibility: visible !important;
          }

          #mushaf-wbw-print-root {
            position: absolute;
            inset: 0;
            width: 100%;
          }

          #mushaf-wbw-print-root > header {
            display: none !important;
          }

          #mushaf-wbw-print-root main {
            gap: 0 !important;
          }

          #mushaf-wbw-print-root section[id^='mushaf-page-'] {
            width: 176mm !important;
            min-height: 265mm !important;
            height: 250mm !important;
            overflow: hidden !important;
            display: flex !important;
            flex-direction: column !important;
            box-sizing: border-box !important;
            margin: 0 auto !important;
            padding: 1.8mm 1mm 0 !important;
            border: 0 !important;
            border-radius: 0 !important;
            background: #fff !important;
            box-shadow: none !important;
             {
              /* background-color: yellow !important; */
            }
          }

          #mushaf-wbw-print-root section[id^='mushaf-page-']:last-of-type {
            break-after: auto !important;
            page-break-after: auto !important;
          }

          #mushaf-wbw-print-root section[class*='orphanSensitivePage'] [class*='pageLines'] {
            gap: 0 !important;
          }

          #mushaf-wbw-print-root section[class*='orphanSensitivePage'] [class*='line'] {
            margin-block: 0 !important;
          }

          /* Special frame for pages 1 and 2 */
          #mushaf-wbw-print-root section[class*='firstTwoPageLayout'] {
             {
              /* background: red !important; */
            }
             {
              /* background-repeat: no-repeat !important; */
            }
             {
              /* background-position: center !important; */
            }
             {
              /* background-size: 100% 100% !important; */
            }
          }

          #mushaf-wbw-print-root section#mushaf-page-1 {
            padding-top: 50mm !important;
          }
          #mushaf-wbw-print-root section#mushaf-page-2 {
            padding-top: 50mm !important;
          }

          #mushaf-wbw-print-root section[class*='firstTwoPageLayout'] [class*='pageLines'] {
             {
              /* max-width:212mm !important; */
            }
            margin: 0 auto !important;
            padding: 0 !important;
          }

          #mushaf-wbw-print-root section#mushaf-page-1 [class*='surahStart'],
          #mushaf-wbw-print-root section#mushaf-page-2 [class*='surahStart'] {
            padding: 0 !important;
            margin-block: 0.6mm 0.5mm !important;
          }

          #mushaf-wbw-print-root section[id^='mushaf-page-'] > div:nth-child(2) {
            gap: 0.5px !important;
            row-gap: 0.5px !important;
          }

          #mushaf-wbw-print-root [class*='pageLines'] {
            gap: 0.5px !important;
          }

          #mushaf-wbw-print-root section[id^='mushaf-page-'] > div:nth-child(2) > div {
            margin-block: 0 !important;
            padding-block: 0 !important;
          }

          #mushaf-wbw-print-root [class*='surahNameGlyph'] {
            font-size: clamp(2rem, 3.8vw, 3.1rem) !important;
          }

          #mushaf-wbw-print-root
            section[id^='mushaf-page-']:not(#mushaf-page-1):not(#mushaf-page-2)
            [class*='surahNameGlyph'] {
            font-size: clamp(2.2rem, 4.2vw, 3.5rem) !important;
          }

          #mushaf-wbw-print-root [data-testid^='verse-arabic-'] {
            width: 100% !important;
          }

          #mushaf-wbw-print-root [data-testid^='verse-arabic-'] > div {
            width: 100% !important;
            display: flex !important;
            justify-content: space-between !important;
            align-items: flex-start !important;
            gap: 0 !important;
          }

          #mushaf-wbw-print-root
            section[class*='firstTwoPageLayout']
            [data-testid^='verse-arabic-']
            > div {
            justify-content: center !important;
             {
              /* gap: 0.55rem !important; */
            }
          }

          #mushaf-wbw-print-root [class*='centeredLine'] [data-testid^='verse-arabic-'] > div {
            justify-content: center !important;
            gap: 0.55rem !important;
          }

          #mushaf-wbw-print-root
            section[class*='firstTwoPageLayout']
            [class*='qpc_uthmani_hafs-font-size-'],
          #mushaf-wbw-print-root
            section[class*='firstTwoPageLayout']
            [class*='code_v1-font-size-'] {
            font-size: calc(var(--font-size) * 1.08) !important;
          }

          #mushaf-wbw-print-root [class*='verseTextContainer'] {
            gap: 0 !important;
          }

          #mushaf-wbw-print-root [class*='largeQuranTextLayout'] {
            line-height: ${ARABIC_TEXT_LINE_HEIGHT} !important;
          }

          #mushaf-wbw-print-root
            section[class*='firstTwoPageLayout']
            [class*='largeQuranTextLayout'] {
            line-height: ${ARABIC_TEXT_LINE_HEIGHT_FIRST_TWO_PAGES} !important;
          }

          #mushaf-wbw-print-root [class*='wbwContainer'] {
            padding-block-start: 0 !important;
            padding-block-end: 0 !important;
            padding-inline: 0 !important;
          }

          #mushaf-wbw-print-root [class*='QuranWord_container'] {
            vertical-align: top !important;
          }

          #mushaf-wbw-print-root [data-font='code_v1'] {
            font-size: 0.7em !important;
            line-height: ${ARABIC_GLYPH_LINE_HEIGHT} !important;
          }

          /* Keep ayah-end markers in circle style on first 2 pages */
          #mushaf-wbw-print-root section#mushaf-page-1 [data-font='code_v1'],
          #mushaf-wbw-print-root section#mushaf-page-2 [data-font='code_v1'] {
            font-size: 1.02em !important;
            line-height: ${ARABIC_GLYPH_LINE_HEIGHT_FIRST_TWO_PAGES} !important;
            display: inline-block !important;
             {
              /* transform: translateY(-0.02em); */
            }
          }

          #mushaf-wbw-print-root p[dir='auto'] {
            font-size: 10.5px !important;
            line-height: 0.8 !important;
            margin: 0 !important;
          }

          #mushaf-wbw-print-root section[class*='firstTwoPageLayout'] p[dir='auto'] {
            line-height: 1.3 !important;
            font-size: 12px !important;
          }
        }
      `}</style>
    </PageContainer>
  );
};

export default MushafWbwPage;
