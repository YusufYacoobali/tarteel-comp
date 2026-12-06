import type { MushafPage } from "../data/mushaf-parser";

export type LineMetrics = { width: number; height: number };

/** All ayah rows share the largest size that fits the widest/tallest measured row. */
export function fitPageFont(
  width: number,
  height: number,
  metrics: readonly LineMetrics[],
) {
  const measured = metrics.filter(
    (metric) => metric.width > 0 && metric.height > 0,
  );
  return measured.length
    ? Math.min(
        ...measured.map((metric) =>
          fitMushafFont(width, height, metric.width, metric.height),
        ),
      )
    : 12;
}

export function fitMushafFont(
  width: number,
  height: number,
  measuredWidth: number,
  measuredHeight: number,
) {
  if (measuredWidth <= 0 || measuredHeight <= 0) return 19;
  return Math.max(
    1,
    Math.min(
      width * 0.25,
      (width * 100) / measuredWidth,
      (height * 100) / measuredHeight,
    ),
  );
}

export function pageAtOffset(offset: number, width: number, total: number) {
  if (width <= 0 || !Number.isFinite(offset)) return 1;
  return Math.max(1, Math.min(total, total - Math.round(offset / width)));
}

/** Include both surahs when a printed page contains an ending and a new heading. */
export function pageSurahIds(page: MushafPage) {
  return [
    ...new Set(
      page.lines.flatMap((line) =>
        line.surah
          ? [line.surah]
          : line.words.map((word) => Number(word.key.split(":")[0])),
      ),
    ),
  ];
}
