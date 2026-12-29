import { act } from "react";
import { createRoot } from "react-dom/client";
import { Simulate } from "react-dom/test-utils";
import { MemoryRouter } from "react-router-dom";
import ProgressDisplayPage from "./progress_display";
import ProgressRecordPage from "./ProgressRecordPage";
import { archiveText, fetchTexts, renameText, restoreText } from "../services/textService";
import { createProgress, deleteProgress, fetchProgresses, updateProgress } from "../services/progressService";

jest.mock("../services/textService", () => ({
  archiveText: jest.fn(), fetchTexts: jest.fn(), renameText: jest.fn(), restoreText: jest.fn(),
}));
jest.mock("../services/progressService", () => ({
  createProgress: jest.fn(), deleteProgress: jest.fn(), fetchProgresses: jest.fn(), updateProgress: jest.fn(),
}));
const book = { id: "book", text_name: "あ数学", text_type: "textbook", start_page: 7, end_page: 16 };
const records = [
  { id: "r1", text_id: "book", page_start: 7, page_end: 10, labels: ["初回"], updated_at: new Date(1000) },
  { id: "r2", text_id: "book", page_start: 9, page_end: 12, labels: ["復習"], updated_at: new Date(2000) },
];
let container;
let root;
let storedTexts;
function changedText(id, changes) {
  const updated = { ...storedTexts.find((text) => text.id === id), ...changes };
  storedTexts = storedTexts.map((text) => text.id === id ? updated : text);
  return updated;
}
beforeAll(() => { global.IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  jest.resetAllMocks();
  fetchProgresses.mockResolvedValue(records);
  renameText.mockImplementation(async (id, name) => changedText(id, { text_name: name }));
  archiveText.mockImplementation(async (id) => changedText(id, { archived: true }));
  restoreText.mockImplementation(async (id) => changedText(id, { archived: false }));
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
async function render(texts = [book], page = <ProgressDisplayPage />, path = "/progress/display") {
  storedTexts = texts.map((text) => ({ ...text }));
  fetchTexts.mockResolvedValue(storedTexts);
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}
    future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>{page}</MemoryRouter>));
}
const cards = () => [...container.querySelectorAll("article.progress-display-card")];
const button = (name, scope = container) => [...scope.querySelectorAll("button")].find((node) => node.textContent === name);
const viewButton = (archived) => [...container.querySelectorAll(".text-view-switch button")][archived ? 1 : 0];
const nameForm = () => container.querySelector('form[aria-label="教材名の編集"]');
function changeInput(node, value) { act(() => Simulate.change(node, { target: { value } })); }
async function click(name, scope) { await act(async () => button(name, scope).click()); }
async function switchView(archived) { await act(async () => viewButton(archived).click()); }
async function saveName(value) {
  changeInput(nameForm().querySelector("input"), value);
  await act(async () => Simulate.submit(nameForm()));
}

test("教材名をtrimして更新し、名前順・既存の進捗・履歴・日時・展開状態を維持する", async () => {
  await render([book, { ...book, id: "other", text_name: "か科学" }]);
  const card = cards()[0];
  const details = card.querySelector("details");
  act(() => details.querySelector("summary").click());
  const dates = [...card.querySelectorAll("time")].map((node) => node.dateTime);
  const heatmap = [...card.querySelectorAll('[role="gridcell"]')].map((node) => node.title);
  const editButton = button("教材名を編集", card);
  await click("教材名を編集", card);
  expect(nameForm().querySelector("input").value).toBe(book.text_name);
  expect(document.activeElement).toBe(nameForm().querySelector("input"));
  await saveName("  わ数学　");
  expect(renameText).toHaveBeenCalledWith("book", "わ数学");
  expect(cards().map((node) => node.querySelector("h2").textContent)).toEqual(["か科学", "わ数学"]);
  expect(cards()[1]).toBe(card);
  expect(card.querySelector("progress").value).toBe(60);
  expect([...card.querySelectorAll("time")].map((node) => node.dateTime)).toEqual(dates);
  expect([...card.querySelectorAll('[role="gridcell"]')].map((node) => node.title)).toEqual(heatmap);
  expect(details.open).toBe(true);
  expect(card.textContent).toContain("記録履歴（2件）");
  expect(document.activeElement).toBe(editButton);
  expect(fetchTexts).toHaveBeenCalledTimes(1);
  expect(fetchProgresses).toHaveBeenCalledTimes(1);
});

test.each(["", " ", "　", "x".repeat(121)])("不正な教材名を保存せず、入力内容を維持する: %p", async (value) => {
  await render();
  await click("教材名を編集");
  await saveName(value);
  expect(renameText).not.toHaveBeenCalled();
  expect(nameForm().textContent).toContain("1〜120文字");
  expect(nameForm().querySelector("input").value).toBe(value);
  expect(cards()[0].querySelector("h2").textContent).toBe(book.text_name);
});

test("教材名編集のキャンセルで表示を変えず、フォーカスを戻す", async () => {
  await render();
  const editButton = button("教材名を編集");
  await click("教材名を編集");
  changeInput(nameForm().querySelector("input"), "変更中");
  act(() => Simulate.keyDown(nameForm(), { key: "Escape" }));
  expect(nameForm()).toBeNull();
  expect(renameText).not.toHaveBeenCalled();
  expect(cards()[0].querySelector("h2").textContent).toBe(book.text_name);
  expect(document.activeElement).toBe(editButton);
});

test("オンライン講義も教材名を編集できる", async () => {
  await render([{ ...book, text_type: "video", start_page: null, end_page: null }]);
  await click("教材名を編集");
  await saveName("新しい講義名");
  expect(cards()[0].querySelector("h2").textContent).toBe("新しい講義名");
  expect(cards()[0].textContent).toContain("オンライン講義");
  expect(cards()[0].querySelector("progress")).toBeNull();
});

test("アーカイブ確認に教材名・件数・保持と復元の案内を表示し、取消で何も変更しない", async () => {
  await render();
  const archiveButton = button("アーカイブ");
  await click("アーカイブ");
  const confirmation = container.querySelector('form[aria-label="教材のアーカイブ確認"]');
  expect(confirmation.textContent).toContain(book.text_name);
  expect(confirmation.textContent).toContain("学習記録: 2件");
  expect(confirmation.textContent).toContain("通常の一覧から非表示");
  expect(confirmation.textContent).toContain("過去の記録は保持");
  expect(confirmation.textContent).toContain("後から復元");
  expect(archiveText).not.toHaveBeenCalled();
  await click("キャンセル");
  expect(archiveText).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(archiveButton);
  expect(cards()).toHaveLength(1);
});

test("アーカイブで通常一覧から除外し、閲覧専用の履歴を確認して、同じ進捗で復元できる", async () => {
  await render();
  await click("アーカイブ");
  await click("アーカイブする");
  expect(archiveText).toHaveBeenCalledWith("book");
  expect(cards()).toHaveLength(0);
  expect(container.textContent).toContain("現在使用中の教材はありません");
  expect(container.textContent).not.toContain("最初の教材");
  expect(viewButton(true).textContent).toBe("アーカイブ済み（1件）");
  expect(document.activeElement).toBe(viewButton(false));
  await switchView(true);
  const card = cards()[0];
  expect(card.textContent).toContain("アーカイブ済み・閲覧専用");
  expect(card.querySelector("progress").value).toBe(60);
  expect(card.querySelector('a[href^="/progress/record"]')).toBeNull();
  expect(button("教材名を編集", card)).toBeUndefined();
  expect(button("アーカイブ", card)).toBeUndefined();
  expect(button("編集", card)).toBeUndefined();
  expect(button("削除", card)).toBeUndefined();
  act(() => card.querySelector("summary").click());
  expect(card.querySelector("details").open).toBe(true);
  expect(card.textContent).toContain("記録履歴（2件）");
  const dates = [...card.querySelectorAll("time")].map((node) => node.dateTime);
  expect(card.querySelectorAll('[role="gridcell"]')).toHaveLength(2);
  await click("復元");
  await click("復元する");
  expect(restoreText).toHaveBeenCalledWith("book");
  expect(cards()).toHaveLength(0);
  expect(container.textContent).toContain("アーカイブ済みの教材はありません");
  expect(document.activeElement).toBe(viewButton(true));
  await switchView(false);
  expect(cards()[0].querySelector("progress").value).toBe(60);
  expect([...cards()[0].querySelectorAll("time")].map((node) => node.dateTime)).toEqual(dates);
  expect(cards()[0].querySelector('a[href^="/progress/record"]')).not.toBeNull();
  expect(button("編集", cards()[0])).toBeDefined();
  expect(createProgress).not.toHaveBeenCalled();
  expect(updateProgress).not.toHaveBeenCalled();
  expect(deleteProgress).not.toHaveBeenCalled();
  expect(fetchTexts).toHaveBeenCalledTimes(1);
});

test("archived未設定とfalseは通常表示、trueだけをアーカイブ表示にする", async () => {
  await render([book, { ...book, id: "active", text_name: "い", archived: false }, { ...book, id: "archived", archived: true }]);
  expect(cards()).toHaveLength(2);
  expect(viewButton(false).textContent).toBe("使用中（2件）");
  expect(viewButton(true).textContent).toBe("アーカイブ済み（1件）");
  await switchView(true);
  expect(cards()).toHaveLength(1);
});

test("教材未登録と全件アーカイブを区別し、アーカイブ0件も案内する", async () => {
  await render([]);
  expect(container.textContent).toContain("最初の教材を登録しましょう");
  await switchView(true);
  expect(container.textContent).toContain("アーカイブ済みの教材はありません");
});

test("全件アーカイブ時の入力画面では登録なしの案内と区別する", async () => {
  await render([{ ...book, archived: true }], <ProgressRecordPage />, "/progress/record");
  expect(container.textContent).toContain("使用中の教材がありません");
  expect(container.textContent).not.toContain("最初の教材");
  expect(container.querySelector('a[href="/progress/display"]')).not.toBeNull();
});

test("教材選択からアーカイブ済みを除外し、URLで直接指定しても未選択にする", async () => {
  await render([book, { ...book, id: "archived", text_name: "保存済み", archived: true }],
    <ProgressRecordPage />, "/progress/record?textId=archived&page=7");
  expect([...container.querySelectorAll("option")].map((node) => node.value)).toEqual(["", "book"]);
  expect(container.querySelector("select").value).toBe("");
  expect(container.textContent).toContain("指定された教材はアーカイブ済み");
  await act(async () => Simulate.submit(container.querySelector("form")));
  expect(createProgress).not.toHaveBeenCalled();
});

test("復元後の教材を再び選択しURL初期値で記録できる", async () => {
  await render([{ ...book, archived: false }], <ProgressRecordPage />, "/progress/record?textId=book&page=13");
  expect(container.querySelector("select").value).toBe("book");
  expect(container.querySelector("#progressStartNumber").value).toBe("13");
  await act(async () => Simulate.submit(container.querySelector("form")));
  expect(createProgress).toHaveBeenCalledWith({ textId: "book", pageStart: 13, pageEnd: 13, labels: [] });
});

test("別タブでアーカイブされた教材の保存失敗で入力を保持する", async () => {
  createProgress.mockRejectedValueOnce(new Error("アーカイブ済み"));
  await render([book], <ProgressRecordPage />, "/progress/record?textId=book&page=13");
  changeInput(container.querySelector("#labels"), "復習");
  await act(async () => Simulate.submit(container.querySelector("form")));
  expect(container.textContent).toContain("進捗を保存できませんでした");
  expect(container.querySelector("#progressStartNumber").value).toBe("13");
  expect(container.querySelector("#labels").value).toBe("復習");
  expect(container.querySelector('a[href="/progress/display"]')).toBeNull();
});

test("教材名保存失敗で入力と元の名前を保持し、再試行できる", async () => {
  renameText.mockRejectedValueOnce(new Error("Firestore denied"));
  await render();
  await click("教材名を編集");
  await saveName("新しい名前");
  expect(nameForm().querySelector("input").value).toBe("新しい名前");
  expect(nameForm().textContent).toContain("できませんでした");
  expect(container.textContent).not.toContain("Firestore");
  expect(cards()[0].querySelector("h2").textContent).toBe(book.text_name);
  await saveName("新しい名前");
  expect(nameForm()).toBeNull();
  expect(cards()[0].querySelector("h2").textContent).toBe("新しい名前");
});

test.each(["archive", "restore"])("%s失敗時に確認表示・一覧・件数を保持する", async (mode) => {
  const service = mode === "archive" ? archiveText : restoreText;
  service.mockRejectedValueOnce(new Error("network"));
  await render([{ ...book, archived: mode === "restore" }]);
  if (mode === "restore") await switchView(true);
  await click(mode === "archive" ? "アーカイブ" : "復元");
  await click(mode === "archive" ? "アーカイブする" : "復元する");
  expect(cards()).toHaveLength(1);
  expect(container.querySelector('[role="alert"]').textContent).toContain("できませんでした");
  expect(viewButton(true).textContent).toBe(`アーカイブ済み（${mode === "restore" ? 1 : 0}件）`);
  await click("キャンセル");
  expect(container.querySelector("form")).toBeNull();
});

test("教材操作と記録操作を同時に開始できず、操作中は表示切替も無効にする", async () => {
  await render();
  act(() => cards()[0].querySelector("summary").click());
  await click("編集");
  expect(button("教材名を編集").disabled).toBe(true);
  expect(viewButton(true).disabled).toBe(true);
  await click("キャンセル");
  await click("教材名を編集");
  expect(button("編集").disabled).toBe(true);
  expect(viewButton(true).disabled).toBe(true);
});

test.each(["rename", "archive", "restore"])("%sの処理中の二重送信・キャンセルを防止する", async (mode) => {
  let resolve;
  const service = { rename: renameText, archive: archiveText, restore: restoreText }[mode];
  service.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  await render([{ ...book, archived: mode === "restore" }]);
  if (mode === "restore") await switchView(true);
  await click({ rename: "教材名を編集", archive: "アーカイブ", restore: "復元" }[mode]);
  const form = container.querySelector("form");
  act(() => { Simulate.submit(form); Simulate.submit(form); });
  expect(service).toHaveBeenCalledTimes(1);
  expect(button("キャンセル").disabled).toBe(true);
  act(() => Simulate.click(button("キャンセル")));
  expect(container.querySelector("form")).toBe(form);
  await act(async () => resolve({ ...book, archived: mode === "archive" }));
  expect(container.querySelector("form")).toBeNull();
});
