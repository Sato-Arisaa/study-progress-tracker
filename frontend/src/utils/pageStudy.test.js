import { buildHeatmapBuckets, getTextPageBounds, parseLabelInput } from "./pageStudy";
import { progressPercent, validatePageRange } from "./textRange";

test("教材のページ範囲を取得し、範囲のない講義は区別する", () => {
  expect(getTextPageBounds({ start_page: 5, end_page: 15 }))
    .toEqual({ start: 5, end: 15 });
  expect(getTextPageBounds({ start_page: null, end_page: null })).toBeNull();
  expect(getTextPageBounds({ start_page: 0, end_page: 15 })).toBeNull();
});

test.each([[0, 1], [2, 1], [1.5, 2], [1, 11]])("進捗範囲 %s〜%s を拒否する", (start, end) => {
  expect(validatePageRange(start, end, { start: 1, end: 10 })).not.toBeNull();
});

test("教材の境界を含む進捗範囲を保存できる", () => {
  expect(validatePageRange(1, 10, { start: 1, end: 10 })).toBeNull();
});

test("到達目安は終了位置を示し、1ページ教材も扱える", () => {
  expect(progressPercent(6, { start: 1, end: 11 })).toBe(50);
  expect(progressPercent(7, { start: 7, end: 7 })).toBe(100);
});

test("ヒートマップは重なった学習記録の回数を数える", () => {
  const records = [{ page_start: 4, page_end: 6 }, { page_start: 1, page_end: 5 }];
  expect(buildHeatmapBuckets({ start: 1, end: 12 }, records, 5).map((b) => b.count))
    .toEqual([2, 1, 0]);
  expect(buildHeatmapBuckets({ start: 1, end: 12 }, [], 0)).toEqual([]);
});

test("既存のラベル入力は区切り文字を処理し、20個以内にする", () => {
  expect(parseLabelInput("#復習, 数学、重要")).toEqual(["復習", "数学", "重要"]);
  expect(parseLabelInput(Array.from({ length: 21 }, (_, i) => `label${i}`).join(",")))
    .toHaveLength(20);
});
