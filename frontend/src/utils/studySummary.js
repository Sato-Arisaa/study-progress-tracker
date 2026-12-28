/**
 * 全記録の重複を除いてページ進捗を集計する純関数。
 * 範囲は両端を含む。オンライン講義・不正な教材範囲は null。
 * 戻り値: 学習済み数、総数、整数割合、最初の未学習ページ、完了状態、結合区間。
 * 記録数 N に対して時間 O(N log N)、追加領域 O(N)。
 */
export function summarizeStudy(text, records = []) {
  if (!text || text.text_type === "video") return null;
  const start = text.start_page;
  const end = text.end_page;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start) {
    return null;
  }

  const ranges = [];
  for (const record of Array.isArray(records) ? records : []) {
    const a = record?.page_start;
    const b = record?.page_end;
    if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b) || a < 1 || b < a) continue;
    const clipped = { start: Math.max(start, a), end: Math.min(end, b) };
    if (clipped.start <= clipped.end) ranges.push(clipped);
  }
  // 新しく作った配列だけをソートし、元の記録や配列は変更しない。
  ranges.sort((a, b) => a.start - b.start || a.end - b.end);
  const mergedRanges = [];
  for (const range of ranges) {
    const previous = mergedRanges[mergedRanges.length - 1];
    if (previous && range.start <= previous.end + 1) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      mergedRanges.push({ ...range });
    }
  }

  const totalPages = end - start + 1;
  let studiedPages = 0;
  let firstUnstudiedPage = start;
  for (const range of mergedRanges) {
    studiedPages += range.end - range.start + 1;
    // 一度隙間に達した候補は、後ろの区間を見ても進めない。
    if (range.start <= firstUnstudiedPage && firstUnstudiedPage <= range.end) {
      firstUnstudiedPage = range.end + 1;
    }
  }
  const isComplete = studiedPages === totalPages;
  return {
    studiedPages,
    totalPages,
    // 未学習が残る間は、四捨五入で100%にならないよう切り捨てる。
    percentage: isComplete ? 100 : Math.min(99, Math.floor(studiedPages / totalPages * 100)),
    firstUnstudiedPage: isComplete ? null : firstUnstudiedPage,
    isComplete,
    mergedRanges,
  };
}
