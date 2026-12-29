import { act } from "react";
import { createRoot } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import { MemoryRouter } from "react-router-dom";
import ProgressDisplayPage from "./progress_display";
import { fetchTexts } from "../services/textService";
import { deleteProgress, fetchProgresses, updateProgress } from "../services/progressService";

jest.mock("../services/textService", () => ({ fetchTexts: jest.fn() }));
jest.mock("../services/progressService", () => ({
  deleteProgress: jest.fn(), fetchProgresses: jest.fn(), updateProgress: jest.fn(),
}));

const book = { id: "book", text_name: "数学", text_type: "textbook", start_page: 7, end_page: 16 };
const old = { id: "old", text_id: "book", user_id: "alice", page_start: 7, page_end: 10, labels: ["初回"], updated_at: new Date(1000) };
const latest = { id: "latest", text_id: "book", user_id: "alice", page_start: 9, page_end: 12, labels: ["復習"], updated_at: new Date(2000) };
const updatedRecord = (id, changes) => ({
  ...[old, latest].find((record) => record.id === id),
  page_start: changes.pageStart, page_end: changes.pageEnd, labels: changes.labels,
});
let container;
let root;

beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  jest.resetAllMocks();
  fetchTexts.mockResolvedValue([book]);
  fetchProgresses.mockResolvedValue([old, latest]);
  updateProgress.mockImplementation(async (id, changes) => updatedRecord(id, changes));
  deleteProgress.mockResolvedValue("latest");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(records) {
  if (records) fetchProgresses.mockResolvedValue(records);
  await act(async () => root.render(
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <ProgressDisplayPage />
    </MemoryRouter>
  ));
  act(() => container.querySelector("details > summary").click());
}
const rows = () => [...container.querySelectorAll(".study-history__list > li")];
const button = (name, scope = container) => [...scope.querySelectorAll("button")].find((node) => node.textContent === name);
const form = () => container.querySelector('form[aria-label="学習記録の編集"]');
const fields = () => form().querySelectorAll("input");
function begin(mode = "編集", index = 0) { act(() => button(mode, rows()[index]).click()); }
function change(index, value) { act(() => Simulate.change(fields()[index], { target: { value } })); }
async function click(name) { await act(async () => button(name).click()); }
async function save() { await act(async () => Simulate.submit(form())); }
function expectProgress(percent, nextPage) {
  expect(container.querySelector("progress").value).toBe(percent);
  expect(container.textContent).toContain(`最初の未学習ページ: p.${nextPage}`);
  expect(container.querySelector('a[href^="/progress/record"]').getAttribute("href")).toContain(`page=${nextPage}`);
}

test("編集の初期値、空欄・再入力、保存後の全表示と履歴の展開・スクロールを維持する", async () => {
  await render();
  const details = container.querySelector("details");
  const list = details.querySelector("ol");
  list.scrollTop = 80;
  const originalDate = rows()[0].querySelector("time").dateTime;
  const editButton = button("編集", rows()[0]);
  begin();
  expect(fields()[0].value).toBe("9");
  expect(fields()[1].value).toBe("12");
  expect(fields()[2].value).toBe("復習");
  expect(document.activeElement).toBe(fields()[0]);
  expect(button("編集", rows()[1]).disabled).toBe(true);
  change(0, "");
  expect(fields()[0].value).toBe("");
  expect(button("変更を保存").disabled).toBe(true);
  change(0, "1");
  expect(fields()[0].value).toBe("1");
  change(0, "15");
  change(1, "15");
  change(2, "#変更, 重要");
  await save();
  expect(updateProgress).toHaveBeenCalledWith("latest", { pageStart: 15, pageEnd: 15, labels: ["変更", "重要"] });
  expectProgress(50, 11);
  expect(container.textContent).toContain("学習済み 5 / 10 ページ（50%）");
  expect(container.querySelector(".progress-display-card__meta").textContent).toContain("p.15〜15");
  expect(container.querySelector(".progress-display-card__labels").textContent).toContain("変更・重要");
  expect(rows()[0].querySelector("time").dateTime).toBe(originalDate);
  expect(rows()[1].textContent).toContain("p.7〜10");
  expect(details.querySelector("summary").textContent).toBe("記録履歴（2件）");
  expect(container.querySelector('[role="gridcell"]').title).toContain("回数 1");
  expect(container.querySelector("details")).toBe(details);
  expect(details.open).toBe(true);
  expect(list.scrollTop).toBe(80);
  expect(document.activeElement).toBe(editButton);
  expect(form()).toBeNull();
  expect(fetchTexts).toHaveBeenCalledTimes(1);
  expect(fetchProgresses).toHaveBeenCalledTimes(1);
});

test.each(["追加, 変更", ""])("ラベルを変更・全削除できる: %p", async (input) => {
  await render();
  begin();
  change(2, input);
  await save();
  expect(updateProgress.mock.calls[0][1].labels).toEqual(input ? ["追加", "変更"] : []);
  expect(rows()[0].textContent).toContain(input ? "ラベル: 追加・変更" : "ラベル: なし");
  if (!input) expect(container.querySelector(".progress-display-card__labels")).toBeNull();
});

test("古い記録を編集しても学習日時と並び順、最新記録を維持する", async () => {
  await render();
  const dates = rows().map((row) => row.querySelector("time").dateTime);
  begin("編集", 1);
  change(1, "8");
  await save();
  expect(rows().map((row) => row.querySelector("time").dateTime)).toEqual(dates);
  expect(rows()[0].textContent).toContain("復習");
  expect(rows()[1].textContent).toContain("p.7〜8");
  expect(container.querySelector(".progress-display-card__meta").textContent).toContain("p.9〜12");
  expectProgress(60, 13);
});

test.each([["", "10"], ["7", ""], ["6", "10"], ["7", "17"], ["12", "10"], ["7.5", "10"]])(
  "不正な数値 %s〜%s は送信せず、入力値を維持する", async (start, end) => {
    await render();
    begin();
    change(0, start);
    change(1, end);
    await save();
    expect(updateProgress).not.toHaveBeenCalled();
    expect(fields()[0].value).toBe(start);
    expect(fields()[1].value).toBe(end);
    expect(form().querySelector('[role="alert"]')).not.toBeNull();
    expectProgress(60, 13);
  });

test("40文字を超えるラベルを拒否し、修正後に再送信できる", async () => {
  await render();
  begin();
  change(2, "あ".repeat(41));
  await save();
  expect(updateProgress).not.toHaveBeenCalled();
  expect(form().textContent).toContain("各40文字以内");
  change(2, "修正");
  await save();
  expect(updateProgress).toHaveBeenCalledTimes(1);
});

test.each(["button", "escape"])("編集キャンセルは変更を保存せずフォーカスを戻す: %s", async (method) => {
  await render();
  const editButton = button("編集", rows()[0]);
  begin();
  change(0, "7");
  change(2, "変更");
  if (method === "button") await click("キャンセル");
  else act(() => Simulate.keyDown(form(), { key: "Escape" }));
  expect(updateProgress).not.toHaveBeenCalled();
  expect(form()).toBeNull();
  expectProgress(60, 13);
  expect(document.activeElement).toBe(editButton);
  begin();
  expect(fields()[0].value).toBe("9");
  expect(fields()[2].value).toBe("復習");
});

test("削除は対象情報を表示して確認し、キャンセルで記録を残す", async () => {
  await render();
  const deleteButton = button("削除", rows()[0]);
  begin("削除");
  const confirmation = container.querySelector('[role="region"]');
  expect(confirmation.textContent).toContain("数学");
  expect(confirmation.textContent).toContain("p.9〜12");
  expect(confirmation.textContent).toContain("記録日時");
  expect(confirmation.querySelector("time").dateTime).toBe(latest.updated_at.toISOString());
  expect(confirmation.textContent).toContain("元に戻せません");
  expect(document.activeElement).toBe(button("キャンセル"));
  expect(deleteProgress).not.toHaveBeenCalled();
  await click("キャンセル");
  expect(deleteProgress).not.toHaveBeenCalled();
  expect(rows()).toHaveLength(2);
  expect(document.activeElement).toBe(deleteButton);
  expectProgress(60, 13);
});

test("削除成功で選択記録だけを除外し、重複していた範囲と教材を残して再集計する", async () => {
  await render();
  const details = container.querySelector("details");
  begin("削除");
  await click("削除する");
  expect(deleteProgress).toHaveBeenCalledWith("latest");
  expect(deleteProgress).toHaveBeenCalledTimes(1);
  expectProgress(40, 11);
  expect(rows()).toHaveLength(1);
  expect(rows()[0].textContent).toContain("p.7〜10");
  expect(container.querySelector(".progress-display-card__meta").textContent).toContain("p.7〜10");
  expect(container.querySelector(".progress-display-card__labels").textContent).toContain("初回");
  expect(container.querySelector('[role="gridcell"]').title).toContain("回数 1");
  expect(container.querySelector("details")).toBe(details);
  expect(details.open).toBe(true);
  expect(document.activeElement).toBe(details.querySelector("summary"));
  expect(container.querySelectorAll("article")).toHaveLength(1);
  expect(fetchProgresses).toHaveBeenCalledTimes(1);
});

test("同一範囲の復習記録を片方削除しても学習済みページ数は変わらない", async () => {
  await render([{ ...old, page_start: 9, page_end: 12 }, latest]);
  expectProgress(40, 7);
  expect(container.querySelector('[role="gridcell"]').title).toContain("回数 2");
  begin("削除");
  await click("削除する");
  expectProgress(40, 7);
  expect(container.querySelector('[role="gridcell"]').title).toContain("回数 1");
  expect(rows()).toHaveLength(1);
});

test("最後の記録を削除すると教材は残り、未着手・0%と先頭ページに戻る", async () => {
  await render([old]);
  begin("削除");
  await click("削除する");
  expect(deleteProgress).toHaveBeenCalledWith("old");
  expectProgress(0, 7);
  expect(container.textContent).toContain("未着手");
  expect(container.textContent).toContain("学習済み 0 / 10 ページ（0%）");
  expect(container.textContent).toContain("記録履歴（0件）");
  expect(container.textContent).toContain("まだ記録がありません");
  expect(container.querySelectorAll("article")).toHaveLength(1);
  expect(container.querySelector("details").open).toBe(true);
  expect(document.activeElement).toBe(container.querySelector("summary"));
  expect(container.querySelector('[role="gridcell"]').title).toContain("回数 0");
});

test("達成済みの記録を編集すると学習中に戻り、未学習ページを提示する", async () => {
  await render([{ ...latest, page_start: 7, page_end: 16 }]);
  expect(container.textContent).toContain("全ページ学習済み！");
  begin();
  change(1, "15");
  await save();
  expectProgress(90, 16);
  expect(container.querySelector(".progress-display-card__status").textContent).toBe("学習中");
  expect(container.textContent).not.toContain("全ページ学習済み！");
});

test("編集失敗は元の記録・入力を保持し、エラー後に再試行できる", async () => {
  updateProgress.mockRejectedValueOnce(new Error("Firestore denied"));
  await render();
  begin();
  change(0, "15");
  change(1, "15");
  change(2, "変更中");
  await save();
  expect(fields()[0].value).toBe("15");
  expect(fields()[2].value).toBe("変更中");
  expect(form().textContent).toContain("更新できませんでした");
  expect(container.textContent).not.toContain("Firestore");
  expectProgress(60, 13);
  await save();
  expectProgress(50, 11);
});

test("削除失敗は記録と確認画面を残し、再試行できる", async () => {
  deleteProgress.mockRejectedValueOnce(new Error("Firestore denied"));
  await render();
  begin("削除");
  await click("削除する");
  expect(rows()).toHaveLength(2);
  expect(container.querySelector('[role="region"]').textContent).toContain("削除できませんでした");
  expect(container.textContent).not.toContain("Firestore");
  expectProgress(60, 13);
  await click("削除する");
  expectProgress(40, 11);
});

test.each(["edit", "delete"])("%sの二重送信と処理中のキャンセルを防ぐ", async (mode) => {
  let resolve;
  const service = mode === "edit" ? updateProgress : deleteProgress;
  service.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  await render();
  begin(mode === "edit" ? "編集" : "削除");
  act(() => {
    if (mode === "edit") { Simulate.submit(form()); Simulate.submit(form()); }
    else { Simulate.click(button("削除する")); Simulate.click(button("削除する")); }
  });
  expect(service).toHaveBeenCalledTimes(1);
  expect(button("キャンセル").disabled).toBe(true);
  act(() => Simulate.click(button("キャンセル")));
  expect(button("キャンセル")).toBeDefined();
  expect(button("編集", rows()[1]).disabled).toBe(true);
  await act(async () => resolve(mode === "edit" ? latest : "latest"));
  expect(button("キャンセル")).toBeUndefined();
});
