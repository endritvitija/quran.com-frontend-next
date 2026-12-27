/* eslint-disable @typescript-eslint/naming-convention */
/* eslint-disable i18next/no-literal-string */
/* eslint-disable max-lines */
/* eslint-disable react-func/max-lines-per-function */
import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import classNames from 'classnames';
import { NextPage } from 'next';
import useTranslation from 'next-translate/useTranslation';
import { useSelector } from 'react-redux';
import useSWRInfinite from 'swr/infinite';

import styles from './line-wbw.module.scss';

import { fetcher } from '@/api';
import PageContainer from '@/components/PageContainer';
import VerseText from '@/components/Verse/VerseText';
import arChapters from '@/data/chapters/ar.json';
import sqChapters from '@/data/chapters/sq.json';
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

const MUSHAF_FONT = QuranFont.MadaniV1;
const MUSHAF_LINES = MushafLines.FifteenLines;
const QURAN_FONT_SCALE_FINE_TUNE = 0.93;
const INITIAL_PAGE_COUNT = 3;
const PDF_BATCH_SIZE = 25;
const PDF_DOWNLOAD_PAGE_LIMIT = 20;
const QDC_HOST = 'https://api.qurancdn.com';
const PRINT_ARABIC_SCALE = 3;
const PRINT_TRANSLATION_SIZE_PT = 5;

const DEFAULT_LINES_PER_VIEW = 10;
const DEFAULT_ARABIC_SCALE = 6;
const DEFAULT_TRANSLATION_SIZE_PX = 12;

const MIN_LINES_PER_VIEW = 6;
const MAX_LINES_PER_VIEW = 20;
const MIN_ARABIC_SCALE = 3;
const MAX_ARABIC_SCALE = 9;
const MIN_TRANSLATION_SIZE_PX = 12;
const MAX_TRANSLATION_SIZE_PX = 28;

type ChapterLocaleEntry = {
  transliteratedName?: string;
  translatedName?: string;
};

const SQ_CHAPTERS_BY_ID = sqChapters as Record<string, ChapterLocaleEntry>;
const AR_CHAPTERS_BY_ID = arChapters as Record<string, ChapterLocaleEntry>;

const getWbwLookupKey = (word: Word): string | null => {
  if (word.charTypeName !== CharType.Word || !word.location) return null;
  const [surah, ayah, wordNumberWithRange] = getWordDataByLocation(word.location);
  const wordNumber = wordNumberWithRange?.split('-')[0];
  if (!surah || !ayah || !wordNumber) return null;
  return `${surah}:${ayah}:${wordNumber}`;
};

const getWordOrderingIndex = (word: Word): number => {
  if (word.location) {
    const [, , wordNumberWithRange] = getWordDataByLocation(word.location);
    const startWord = Number(wordNumberWithRange?.split('-')[0]);
    if (Number.isFinite(startWord)) return startWord;
  }

  const position = Number((word as Word & { position?: number }).position);
  if (Number.isFinite(position)) return position;
  return Number.MAX_SAFE_INTEGER;
};

const sortWordsByOrder = (words: Word[]) =>
  [...words].sort((a, b) => getWordOrderingIndex(a) - getWordOrderingIndex(b));

const getVerseIdentity = (
  verse: Verse,
): {
  verseKey: string | null;
  chapterId: number | null;
  verseNumber: number | null;
} => {
  const verseKey = verse.verseKey || verse.words?.[0]?.verseKey || null;
  if (!verseKey) {
    const chapterId = Number(verse.chapterId || NaN);
    const verseNumber = Number(verse.verseNumber || NaN);
    return {
      verseKey: null,
      chapterId: Number.isFinite(chapterId) ? chapterId : null,
      verseNumber: Number.isFinite(verseNumber) ? verseNumber : null,
    };
  }

  const [chapter, ayah] = verseKey.split(':');
  const chapterId = Number(chapter);
  const verseNumber = Number(ayah);
  return {
    verseKey,
    chapterId: Number.isFinite(chapterId) ? chapterId : null,
    verseNumber: Number.isFinite(verseNumber) ? verseNumber : null,
  };
};

const chunkArray = <T,>(items: T[], chunkSize: number): T[][] => {
  if (chunkSize <= 0) return [items];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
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

const LineWbwPage: NextPage = () => {
  const { lang } = useTranslation();
  const selectedWbwLocale = useSelector(selectWordByWordLocale);
  const wbwLocale = selectedWbwLocale || 'en';
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const requestedAlbanianKeysRef = useRef<Set<string>>(new Set());

  const [linesPerView, setLinesPerView] = useState(DEFAULT_LINES_PER_VIEW);
  const [arabicScale, setArabicScale] = useState(DEFAULT_ARABIC_SCALE);
  const [translationFontSizePx, setTranslationFontSizePx] = useState(DEFAULT_TRANSLATION_SIZE_PX);
  const [isPreparingPdf, setIsPreparingPdf] = useState(false);
  const [albanianTranslationMap, setAlbanianTranslationMap] = useState<Record<string, string>>({});

  const totalMushafPages = useMemo(() => {
    const { mushaf } = getMushafId(MUSHAF_FONT, MUSHAF_LINES);
    return PAGES_MUSHAF_MAP[mushaf];
  }, []);

  const getKey = useCallback(
    (pageIndex: number): [string, number, string, string] | null => {
      const pageNumber = pageIndex + 1;
      if (pageNumber > totalMushafPages) return null;
      return ['line-wbw', pageNumber, lang, wbwLocale];
    },
    [lang, totalMushafPages, wbwLocale],
  );

  const getDirectPageVerses = useCallback(
    (pageNumber: number, locale: string, wordByWordLocale: string): Promise<VersesResponse> => {
      const query = new URLSearchParams({
        words: 'true',
        per_page: 'all',
        // Keep complete verse words to avoid clipped ayahs when we merge by verse key.
        filter_page_words: 'false',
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

  const loadedMushafPages = data?.length || 0;
  const hasMorePages = loadedMushafPages < totalMushafPages;
  const pdfTargetPages = useMemo(
    () => Math.min(PDF_DOWNLOAD_PAGE_LIMIT, totalMushafPages),
    [totalMushafPages],
  );
  const sourcePageData = useMemo(
    () => (isPreparingPdf ? data?.slice(0, pdfTargetPages) : data) || [],
    [data, isPreparingPdf, pdfTargetPages],
  );

  const mergedVerses = useMemo<Verse[]>(() => {
    if (!sourcePageData.length) return [];

    const verseMap = new Map<string, Verse>();

    sourcePageData.forEach((pageData) => {
      pageData.verses.forEach((verse) => {
        const { verseKey } = getVerseIdentity(verse);
        if (!verseKey) return;

        const existing = verseMap.get(verseKey);
        if (!existing) {
          verseMap.set(verseKey, {
            ...verse,
            words: sortWordsByOrder(verse.words || []),
          });
          return;
        }

        const uniqueWordsByLocation = new Map<string, Word>();
        [...existing.words, ...(verse.words || [])].forEach((word) => {
          const key = word.location || `${word.charTypeName}-${getWordOrderingIndex(word)}`;
          if (!uniqueWordsByLocation.has(key)) {
            uniqueWordsByLocation.set(key, word);
          }
        });

        verseMap.set(verseKey, {
          ...existing,
          words: sortWordsByOrder(Array.from(uniqueWordsByLocation.values())),
        });
      });
    });

    return Array.from(verseMap.values()).sort((a, b) => {
      const aIdentity = getVerseIdentity(a);
      const bIdentity = getVerseIdentity(b);
      if (aIdentity.chapterId !== bIdentity.chapterId) {
        return (aIdentity.chapterId || 0) - (bIdentity.chapterId || 0);
      }
      return (aIdentity.verseNumber || 0) - (bIdentity.verseNumber || 0);
    });
  }, [sourcePageData]);

  useQcfFont(MUSHAF_FONT, mergedVerses);

  useEffect(() => {
    const keysToFetch: string[] = [];

    mergedVerses.forEach((verse) => {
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
  }, [mergedVerses]);

  useEffect(() => {
    if (!hasMorePages || isValidating || isPreparingPdf) return undefined;
    const node = loadMoreRef.current;
    if (!node) return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry?.isIntersecting) {
          setSize((prev) => Math.min(prev + 1, totalMushafPages));
        }
      },
      { rootMargin: '1200px 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMorePages, isPreparingPdf, isValidating, setSize, totalMushafPages]);

  useEffect(() => {
    if (!isPreparingPdf) return;
    if (error) {
      setIsPreparingPdf(false);
      return;
    }

    const allPagesLoaded = loadedMushafPages >= pdfTargetPages;
    if (!allPagesLoaded && !isValidating) {
      setSize((prev) => Math.min(prev + PDF_BATCH_SIZE, pdfTargetPages));
      return;
    }

    if (allPagesLoaded && !isValidating) {
      window.requestAnimationFrame(() => {
        window.print();
        setIsPreparingPdf(false);
      });
    }
  }, [error, isPreparingPdf, isValidating, loadedMushafPages, pdfTargetPages, setSize]);

  const versesWithAlbanianWbw = useMemo(
    () => withAlbanianWbw(mergedVerses, albanianTranslationMap),
    [albanianTranslationMap, mergedVerses],
  );
  const verseChunks = useMemo(
    () =>
      chunkArray(
        versesWithAlbanianWbw,
        isPreparingPdf ? Math.max(versesWithAlbanianWbw.length, 1) : linesPerView,
      ),
    [isPreparingPdf, linesPerView, versesWithAlbanianWbw],
  );
  const printSegmentsByChunk = useMemo(
    () =>
      verseChunks.map((chunk) => {
        const segments: Array<{
          key: string;
          chapterId: number | null;
          chapterLabel: string;
          chapterTranslated: string;
          chapterArabic: string;
          shouldShowSurahHeader: boolean;
          shouldShowBismillah: boolean;
          words: Word[];
        }> = [];
        let currentSegment: (typeof segments)[number] | null = null;

        chunk.forEach((verse) => {
          const { verseKey, chapterId, verseNumber } = getVerseIdentity(verse);
          const chapterLabel = chapterId
            ? SQ_CHAPTERS_BY_ID[String(chapterId)]?.transliteratedName || '-'
            : '-';
          const chapterTranslated = chapterId
            ? SQ_CHAPTERS_BY_ID[String(chapterId)]?.translatedName || ''
            : '';
          const chapterArabic = chapterId
            ? AR_CHAPTERS_BY_ID[String(chapterId)]?.transliteratedName || ''
            : '';
          const shouldShowSurahHeader = verseNumber === 1;
          const shouldShowBismillah =
            shouldShowSurahHeader && chapterId !== null && chapterId !== 1 && chapterId !== 9;

          if (!currentSegment || shouldShowSurahHeader) {
            if (currentSegment) segments.push(currentSegment);
            currentSegment = {
              key: verseKey || `${chapterId || 0}:${verseNumber || 0}`,
              chapterId,
              chapterLabel,
              chapterTranslated,
              chapterArabic,
              shouldShowSurahHeader,
              shouldShowBismillah,
              words: [...verse.words],
            };
            return;
          }

          currentSegment.words.push(...verse.words);
        });

        if (currentSegment) segments.push(currentSegment);
        return segments;
      }),
    [verseChunks],
  );

  const isInitialLoading = !data && !error;
  const onDownloadPdfClicked = useCallback(() => {
    if (isPreparingPdf) return;
    setIsPreparingPdf(true);
  }, [isPreparingPdf]);

  const readerContent = (() => {
    if (isInitialLoading) {
      return (
        <div className={styles.status}>
          <Spinner />
        </div>
      );
    }

    if (error) {
      return (
        <div className={styles.status}>
          Unable to load line-wbw pages. Please refresh and try again.
        </div>
      );
    }

    return (
      <main className={styles.reader}>
        {verseChunks.map((chunk, pageIndex) => (
          <section key={`line-wbw-virtual-page-${pageIndex + 1}`} className={styles.virtualPage}>
            <header className={styles.virtualPageHeader}>
              View {pageIndex + 1} • {chunk.length} ayahs
            </header>

            <div className={styles.ayahList}>
              {isPreparingPdf
                ? printSegmentsByChunk[pageIndex].map((segment) => (
                    <article key={segment.key} className={styles.ayahCard}>
                      {segment.shouldShowSurahHeader && (
                        <div className={styles.surahStart}>
                          <div className={styles.surahBorderRow}>
                            <SurahBorderSvg className={styles.surahBorderSvg} />
                            <span className={styles.surahNameOnBorder} dir="rtl" lang="ar">
                              {segment.chapterArabic || segment.chapterLabel}
                            </span>
                          </div>
                          <div className={styles.surahHeader}>
                            <span>{`Surja ${segment.chapterId}: ${segment.chapterLabel}`}</span>
                            <span>{segment.chapterTranslated}</span>
                            <span dir="rtl" lang="ar">
                              {segment.chapterArabic}
                            </span>
                          </div>
                          {segment.shouldShowBismillah && (
                            <div className={styles.bismillahRow}>
                              <span className={styles.bismillahUnicode} dir="rtl">
                                ﷽
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      <div className={styles.ayahText}>
                        <VerseText
                          words={segment.words}
                          isReadingMode
                          isWordInteractionDisabled
                          quranFontOverride={MUSHAF_FONT}
                          quranTextFontScaleOverride={PRINT_ARABIC_SCALE}
                          mushafLinesOverride={MUSHAF_LINES}
                          shouldShowWordByWordTranslation
                          shouldShowWordByWordTransliteration={false}
                        />
                      </div>
                    </article>
                  ))
                : chunk.map((verse) => {
                    const { verseKey, chapterId, verseNumber } = getVerseIdentity(verse);
                    const chapterLabel = chapterId
                      ? SQ_CHAPTERS_BY_ID[String(chapterId)]?.transliteratedName || '-'
                      : '-';
                    const chapterTranslated = chapterId
                      ? SQ_CHAPTERS_BY_ID[String(chapterId)]?.translatedName || ''
                      : '';
                    const chapterArabic = chapterId
                      ? AR_CHAPTERS_BY_ID[String(chapterId)]?.transliteratedName || ''
                      : '';

                    const shouldShowSurahHeader = verseNumber === 1;
                    const shouldShowBismillah =
                      shouldShowSurahHeader &&
                      chapterId !== null &&
                      chapterId !== 1 &&
                      chapterId !== 9;

                    return (
                      <article
                        key={verseKey || `${chapterId}-${verseNumber}`}
                        className={styles.ayahCard}
                      >
                        {shouldShowSurahHeader && (
                          <div className={styles.surahStart}>
                            <div className={styles.surahBorderRow}>
                              <SurahBorderSvg className={styles.surahBorderSvg} />
                              <span className={styles.surahNameOnBorder} dir="rtl" lang="ar">
                                {chapterArabic || chapterLabel}
                              </span>
                            </div>
                            <div className={styles.surahHeader}>
                              <span>{`Surja ${chapterId}: ${chapterLabel}`}</span>
                              <span>{chapterTranslated}</span>
                              <span dir="rtl" lang="ar">
                                {chapterArabic}
                              </span>
                            </div>
                            {shouldShowBismillah && (
                              <div className={styles.bismillahRow}>
                                <span className={styles.bismillahUnicode} dir="rtl">
                                  ﷽
                                </span>
                              </div>
                            )}
                          </div>
                        )}

                        <div className={styles.ayahMeta}>
                          <span>{verseKey || '-'}</span>
                        </div>

                        <div className={styles.ayahText}>
                          <VerseText
                            words={verse.words}
                            isReadingMode
                            isWordInteractionDisabled
                            quranFontOverride={MUSHAF_FONT}
                            quranTextFontScaleOverride={arabicScale}
                            mushafLinesOverride={MUSHAF_LINES}
                            shouldShowWordByWordTranslation
                            shouldShowWordByWordTransliteration={false}
                          />
                        </div>
                      </article>
                    );
                  })}
            </div>
          </section>
        ))}

        <div ref={loadMoreRef} className={classNames(styles.status, styles.loadMore)}>
          {hasMorePages ? <Spinner /> : 'All mushaf pages loaded'}
        </div>
      </main>
    );
  })();

  return (
    <PageContainer>
      <div
        id="line-wbw-root"
        className={classNames(styles.container, {
          [styles.exportMode]: isPreparingPdf,
        })}
        style={
          {
            '--line-wbw-translation-size': `${
              isPreparingPdf ? PRINT_TRANSLATION_SIZE_PT : translationFontSizePx
            }pt`,
          } as CSSProperties
        }
      >
        <header className={styles.toolbar}>
          <div className={styles.headingGroup}>
            <h1 className={styles.title}>Line WBW Quran</h1>
            <p className={styles.subtitle}>
              Ayah-by-ayah layout with larger Arabic and word-by-word Albanian translation.
            </p>
            <p className={styles.progress}>
              Loaded mushaf pages: {loadedMushafPages} / {totalMushafPages} • Ayahs loaded:{' '}
              {versesWithAlbanianWbw.length}
            </p>
          </div>

          <div className={styles.controls}>
            <label htmlFor="line-wbw-lines-per-view" className={styles.control}>
              <span>Lines per view</span>
              <input
                id="line-wbw-lines-per-view"
                type="range"
                min={MIN_LINES_PER_VIEW}
                max={MAX_LINES_PER_VIEW}
                value={linesPerView}
                onChange={(event) => setLinesPerView(Number(event.target.value))}
              />
              <strong>{linesPerView}</strong>
            </label>

            <label htmlFor="line-wbw-arabic-size" className={styles.control}>
              <span>Arabic size</span>
              <input
                id="line-wbw-arabic-size"
                type="range"
                min={MIN_ARABIC_SCALE}
                max={MAX_ARABIC_SCALE}
                value={arabicScale}
                onChange={(event) => setArabicScale(Number(event.target.value))}
              />
              <strong>{arabicScale}</strong>
            </label>

            <label htmlFor="line-wbw-translation-size" className={styles.control}>
              <span>Translation size</span>
              <input
                id="line-wbw-translation-size"
                type="range"
                min={MIN_TRANSLATION_SIZE_PX}
                max={MAX_TRANSLATION_SIZE_PX}
                value={translationFontSizePx}
                onChange={(event) => setTranslationFontSizePx(Number(event.target.value))}
              />
              <strong>{translationFontSizePx}pt</strong>
            </label>
          </div>
          <div className={styles.toolbarActions}>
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

        {readerContent}
      </div>

      {/* eslint-disable-next-line react/no-unknown-property */}
      <style jsx global>{`
        #line-wbw-root [class*='code_v1-font-size-'],
        #line-wbw-root [class*='code_v2-font-size-'],
        #line-wbw-root [class*='qpc_uthmani_hafs-font-size-'],
        #line-wbw-root [class*='fallback_qpc_uthmani_hafs-font-size-'] {
          font-size: calc(var(--font-size) * ${QURAN_FONT_SCALE_FINE_TUNE}) !important;
        }

        @media print {
          @page {
            size: B5 portrait;
            margin: 7mm 10mm;
          }

          body * {
            visibility: hidden !important;
          }

          #line-wbw-root,
          #line-wbw-root * {
            visibility: visible !important;
          }

          #line-wbw-root {
            position: absolute;
            inset: 0;
            width: 100%;
          }
        }
      `}</style>
    </PageContainer>
  );
};

export default LineWbwPage;
