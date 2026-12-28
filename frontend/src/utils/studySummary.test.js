import { summarizeStudy } from "./studySummary";
import { buildHeatmapBuckets } from "./pageStudy";

const book = { text_type: "textbook", start_page: 1, end_page: 10 };
const records = (...ranges) => ranges.map(([page_start, page_end]) => ({ page_start, page_end }));

test.each([
  ["記録なし", [], 0, 1, []],
  ["重複範囲", [[1, 4], [3, 7]], 7, 8, [{ start: 1, end: 7 }]],
  ["完全に同じ範囲の復習", [[2, 4], [2, 4]], 3, 1, [{ start: 2, end: 4 }]],
  ["隣接する範囲", [[1, 3], [4, 6]], 6, 7, [{ start: 1, end: 6 }]],
  ["飛び飛びの範囲", [[1, 2], [5, 6], [9, 10]], 6, 3,
    [{ start: 1, end: 2 }, { start: 5, end: 6 }, { start: 9, end: 10 }]],
  ["記録順が異なる", [[8, 10], [3, 5], [1, 3]], 8, 6,
    [{ start: 1, end: 5 }, { start: 8, end: 10 }]],
  ["全ページ学習済み", [[5, 10], [1, 4]], 10, null, [{ start: 1, end: 10 }]],
])("%s", (_, ranges, studiedPages, firstUnstudiedPage, mergedRanges) => {
  expect(summarizeStudy(book, records(...ranges))).toEqual({
    studiedPages, totalPages: 10, percentage: studiedPages * 10,
    firstUnstudiedPage, isComplete: studiedPages === 10, mergedRanges,
  });
});

test("開始ページが1以外でも両端を数え、問題集にも対応する", () => {
  expect(summarizeStudy({ ...book, text_type: "workbook", start_page: 10, end_page: 19 },
    records([10, 12], [15, 16]))).toMatchObject({
    studiedPages: 5, totalPages: 10, percentage: 50, firstUnstudiedPage: 13, isComplete: false,
  });
});

test("全1ページの教材の未着手と達成", () => {
  const text = { ...book, start_page: 37, end_page: 37 };
  expect(summarizeStudy(text, [])).toMatchObject({
    studiedPages: 0, totalPages: 1, percentage: 0, firstUnstudiedPage: 37, isComplete: false,
  });
  expect(summarizeStudy(text, records([37, 37]))).toMatchObject({
    studiedPages: 1, totalPages: 1, percentage: 100, firstUnstudiedPage: null, isComplete: true,
  });
});

test.each([[[1, 999]], [[2, 1000]], [[1, 499], [501, 1000]]])(
  "1ページだけ未学習なら100%%にしない: %p", (...ranges) => {
    expect(summarizeStudy({ ...book, end_page: 1000 }, records(...ranges))).toMatchObject({
      studiedPages: 999, totalPages: 1000, percentage: 99, isComplete: false,
    });
  });

test("オンライン講義はページ範囲があってもページ集計を返さない", () => {
  expect(summarizeStudy({ ...book, text_type: "video" }, records([1, 10]))).toBeNull();
  expect(summarizeStudy({ text_type: "video", start_page: null, end_page: null }, [])).toBeNull();
});

test("範囲外を教材内に切り詰め、不正な記録は数えない", () => {
  expect(summarizeStudy({ ...book, start_page: 10, end_page: 20 }, [
    ...records([1, 12], [19, 25], [1, 9], [21, 30], [4, 2], [0, 3], [1.5, 3]),
    null, {}, { page_start: "10", page_end: 20 }, { page_start: 10, page_end: Infinity },
  ])).toMatchObject({ studiedPages: 5, totalPages: 11, percentage: 45, firstUnstudiedPage: 13 });
});

test.each([null, {}, { start_page: 0, end_page: 10 }, { start_page: 10, end_page: 1 },
  { start_page: 1.5, end_page: 10 }, { start_page: 1, end_page: Infinity }])(
  "不正な教材範囲を集計しない: %p", (text) => expect(summarizeStudy(text, [])).toBeNull());

test("教材・配列・各記録を変更せず、ヒートマップの復習回数を維持する", () => {
  const text = Object.freeze({ ...book });
  const input = Object.freeze(records([5, 8], [1, 6], [1, 6]).map(Object.freeze));
  const before = JSON.stringify(input);
  const result = summarizeStudy(text, input);
  expect(result.studiedPages).toBe(8);
  expect(JSON.stringify(input)).toBe(before);
  expect(buildHeatmapBuckets({ start: 1, end: 10 }, input).map((b) => b.count)).toEqual([3, 3]);
  result.mergedRanges[0].end = 10;
  expect(input[0].page_end).toBe(8);
});
