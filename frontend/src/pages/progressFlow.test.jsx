import { act } from "react";
import { createRoot } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import { Link, MemoryRouter } from "react-router-dom";
import ProgressDisplayPage from "./progress_display";
import ProgressRecordPage from "./ProgressRecordPage";
import MaterialRegistration from "./text_regist";
import { fetchTexts } from "../services/textService";
import { fetchProgresses, createProgress } from "../services/progressService";
import { createText } from "../services/textCreateService";

// SDKに接続せず、画面とサービスの境界をテストする。
jest.mock("../services/textService", () => ({ fetchTexts: jest.fn() }));
jest.mock("../services/progressService", () => ({ fetchProgresses: jest.fn(), createProgress: jest.fn() }));
jest.mock("../services/textCreateService", () => ({ createText: jest.fn() }));

const book = { id: "book", text_name: "数学", text_type: "textbook", start_page: 7, end_page: 20 };
const video = { id: "video", text_name: "講義", text_type: "video", start_page: null, end_page: null };
let container;
let root;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  jest.resetAllMocks();
  fetchTexts.mockResolvedValue([book]);
  fetchProgresses.mockResolvedValue([]);
  createProgress.mockResolvedValue("record-id");
  createText.mockResolvedValue("new-book-id");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(page, path = "/") {
  await act(async () => root.render(
    <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      {page}
    </MemoryRouter>
  ));
}

function change(selector, value) {
  act(() => Simulate.change(container.querySelector(selector), { target: { value } }));
}

async function submit() {
  await act(async () => Simulate.submit(container.querySelector("form")));
}

test("未着手教材を0%で表示し、先頭ページから記録できる", async () => {
  await render(<ProgressDisplayPage />);
  expect(container.textContent).toContain("未着手");
  expect(container.textContent).toContain("学習済み 0 / 14 ページ（0%）");
  expect(container.textContent).toContain("最初の未学習ページ: p.7");
  expect(container.querySelector("progress").value).toBe(0);
  expect(container.querySelector("a").getAttribute("href")).toBe("/progress/record?textId=book&page=7");
  expect(container.textContent).toContain("教科書");
});

test("教材0件では登録リンクを表示する", async () => {
  fetchTexts.mockResolvedValue([]);
  await render(<ProgressDisplayPage />);
  expect(container.textContent).toContain("最初の教材を登録しましょう");
  expect(container.querySelector("a").getAttribute("href")).toBe("/text/register");
  expect(container.textContent).not.toMatch(/Firestore|texts/);
});

test.each(["texts", "progresses"])("%sの取得失敗は空データ扱いせず、再試行できる", async (source) => {
  const service = source === "texts" ? fetchTexts : fetchProgresses;
  service.mockRejectedValueOnce(new Error("Firestore technical error"));
  await render(<ProgressDisplayPage />);
  expect(container.querySelector('[role="alert"]').textContent).toContain("読み込めませんでした");
  expect(container.textContent).not.toMatch(/最初の教材|未着手|Firestore/);
  await act(async () => container.querySelector("button").click());
  expect(container.textContent).toContain("未着手");
});

test("集計は重複を除き、最新範囲と履歴は日時降順、ヒートマップは復習回数を保つ", async () => {
  fetchProgresses.mockResolvedValue([
    { id: "old", text_id: "book", page_start: 7, page_end: 10, updated_at: new Date(1000), labels: ["初回"] },
    { id: "new", text_id: "book", page_start: 7, page_end: 10, updated_at: { toMillis: () => 3000 }, labels: ["復習"] },
    { id: "middle", text_id: "book", page_start: 15, page_end: 20, updated_at: 2000 },
  ]);
  await render(<ProgressDisplayPage />);
  expect(container.textContent).toContain("学習済み 10 / 14 ページ（71%）");
  expect(container.textContent).toContain("最新の学習範囲: p.7〜10");
  expect(container.textContent).toContain("最初の未学習ページ: p.11");
  const details = container.querySelector("details");
  expect(details.querySelector("summary").textContent).toBe("記録履歴（3件）");
  expect([...details.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
    expect.stringContaining("ラベル: 復習"), expect.stringContaining("p.15〜20"), expect.stringContaining("ラベル: 初回"),
  ]);
  expect(details.querySelectorAll("time")).toHaveLength(3);
  expect(container.querySelector('[role="gridcell"]').title).toContain("回数 2");
  act(() => details.querySelector("summary").click());
  expect(details.open).toBe(true);
  act(() => details.querySelector("summary").click());
  expect(details.open).toBe(false);
  expect(fetchTexts).toHaveBeenCalledTimes(1);
  expect(fetchProgresses).toHaveBeenCalledTimes(1);
});

test("達成済みは100%で、教材先頭から復習するリンクがある", async () => {
  fetchProgresses.mockResolvedValue([{ id: "r", text_id: "book", page_start: 7, page_end: 20 }]);
  await render(<ProgressDisplayPage />);
  expect(container.textContent).toContain("全ページ学習済み！");
  expect(container.querySelector("progress").value).toBe(100);
  expect(container.querySelector("a").textContent).toContain("復習");
  expect(container.querySelector("a").getAttribute("href")).toContain("page=7");
});

test("オンライン講義にページ割合やヒートマップ、記録リンクを表示しない", async () => {
  fetchTexts.mockResolvedValue([video]);
  await render(<ProgressDisplayPage />);
  expect(container.textContent).toContain("オンライン講義");
  expect(container.querySelector("progress")).toBeNull();
  expect(container.querySelector('[role="grid"]')).toBeNull();
  expect(container.querySelector("a")).toBeNull();
  expect(container.textContent).not.toContain("%");
});

test("本人の教材とURLページを選択し、空欄から再入力でき、スライダーと連動する", async () => {
  await render(<ProgressRecordPage />, "/progress/record?textId=book&page=11");
  expect(container.querySelector("select").value).toBe("book");
  expect(container.querySelector("#progressStartNumber").value).toBe("11");
  expect(container.querySelector("#progressEndNumber").value).toBe("11");
  change("#progressStartNumber", "");
  expect(container.querySelector("#progressStartNumber").value).toBe("");
  expect(container.querySelector('[type="submit"]').disabled).toBe(true);
  await submit();
  expect(createProgress).not.toHaveBeenCalled();
  change("#progressStartNumber", "1");
  expect(container.querySelector("#progressStartNumber").value).toBe("1");
  change("#progressStartNumber", "12");
  expect(container.querySelector("#progressStartPage").value).toBe("12");
  change("#progressEndPage", "15");
  expect(container.querySelector("#progressEndNumber").value).toBe("15");
  expect(container.textContent).toContain("今回の学習ページ数: 4 ページ");
  change("#labels", "#復習, 重要");
  await submit();
  expect(createProgress).toHaveBeenCalledWith({ textId: "book", pageStart: 12, pageEnd: 15, labels: ["復習", "重要"] });
  expect(container.textContent).toContain("進捗を保存しました");
  expect(container.querySelector('a[href="/progress/display"]').textContent).toBe("進捗一覧へ戻る");
  expect(container.querySelector("#progressStartNumber").value).toBe("12");
});

test.each(["", "abc", "0", "6", "21", "7.5", "Infinity"])("不正なURLページ %s は教材先頭に戻す", async (page) => {
  await render(<ProgressRecordPage />, `/progress/record?textId=book&page=${page}`);
  expect(container.querySelector("#progressStartNumber").value).toBe("7");
  expect(container.querySelector("#progressEndNumber").value).toBe("7");
  expect(container.textContent).toContain("先頭ページを設定しました");
});

test("他人の教材IDや存在しないIDは未選択にする", async () => {
  await render(<ProgressRecordPage />, "/progress/record?textId=someone-else&page=10");
  expect(container.querySelector("select").value).toBe("");
  expect(container.textContent).toContain("ご自身の教材を選択してください");
  await submit();
  expect(createProgress).not.toHaveBeenCalled();
});

test("入力後に別の記録リンクへ移動すると、新しいURLを適用する", async () => {
  await render(<><ProgressRecordPage /><Link to="/progress/record?textId=book&page=18">別の記録リンク</Link></>,
    "/progress/record?textId=book&page=10");
  change("#progressStartNumber", "12");
  expect(container.querySelector("#progressStartNumber").value).toBe("12");
  await act(async () => container.querySelector("a").click());
  expect(container.querySelector("#progressStartNumber").value).toBe("18");
  expect(container.querySelector("#progressEndNumber").value).toBe("18");
});

test.each([["", "10"], ["7", ""], ["12", "10"], ["6", "10"], ["7", "21"], ["7.5", "10"]])(
  "不正な入力範囲 %s〜%s は保存せず、入力自体は保持する", async (start, end) => {
    await render(<ProgressRecordPage />, "/progress/record?textId=book&page=10");
    change("#progressStartNumber", start);
    change("#progressEndNumber", end);
    await submit();
    expect(createProgress).not.toHaveBeenCalled();
    expect(container.querySelector("#progressStartNumber").value).toBe(start);
    expect(container.querySelector("#progressEndNumber").value).toBe(end);
    expect(container.querySelector('[role="alert"]')).not.toBeNull();
  });

test("保存失敗時は入力を保ち、技術用語を表示しない", async () => {
  createProgress.mockRejectedValue(new Error("Firestore permission-denied"));
  await render(<ProgressRecordPage />, "/progress/record?textId=book&page=11");
  await submit();
  expect(container.textContent).toContain("進捗を保存できませんでした");
  expect(container.textContent).not.toContain("Firestore");
  expect(container.querySelector("#progressStartNumber").value).toBe("11");
});

test("オンライン講義の記録入力は無効にする", async () => {
  fetchTexts.mockResolvedValue([video]);
  await render(<ProgressRecordPage />, "/progress/record?textId=video&page=1");
  expect(container.textContent).toContain("オンライン講義の進捗記録は未対応");
  expect(container.querySelector("#progressStartNumber").disabled).toBe(true);
  expect(container.querySelector('[type="submit"]').disabled).toBe(true);
  await submit();
  expect(createProgress).not.toHaveBeenCalled();
});

test("入力画面の教材取得失敗は0件と区別する", async () => {
  fetchTexts.mockRejectedValue(new Error("network"));
  await render(<ProgressRecordPage />);
  expect(container.textContent).toContain("教材を読み込めませんでした");
  expect(container.textContent).not.toContain("最初の教材");
  expect(container.querySelector("form")).toBeNull();
});

test("教材登録で返されたIDと開始ページを記録リンクに使用する", async () => {
  await render(<MaterialRegistration />);
  change("#material-title", "線形代数");
  change("#material-start-page", "12");
  change("#material-end-page", "50");
  await submit();
  expect(createText).toHaveBeenCalledWith({ text_name: "線形代数", text_type: "textbook", start_page: 12, end_page: 50 });
  expect(container.querySelector("a").getAttribute("href")).toBe("/progress/record?textId=new-book-id&page=12");
});

test("オンライン講義の登録はページ範囲なしで、記録リンクを追加しない", async () => {
  await render(<MaterialRegistration />);
  change("#material-title", "講義");
  change("#material-type", "video");
  await submit();
  expect(createText).toHaveBeenCalledWith({ text_name: "講義", text_type: "video", start_page: null, end_page: null });
  expect(container.textContent).toContain("登録が完了しました");
  expect(container.querySelector("a")).toBeNull();
});
