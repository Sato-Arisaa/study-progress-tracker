import { addDoc, collection, deleteDoc, doc, getDoc, serverTimestamp, updateDoc } from "firebase/firestore";
import { auth } from "../lib/firebase";
import { createProgress, deleteProgress, updateProgress } from "./progressService";

jest.mock("../lib/firebase", () => ({ db: {}, auth: { currentUser: null } }));
jest.mock("firebase/firestore", () => ({
  addDoc: jest.fn(), deleteDoc: jest.fn(), getDoc: jest.fn(), updateDoc: jest.fn(),
  doc: jest.fn((db, name, id) => ({ path: `${name}/${id}`, id })),
  collection: jest.fn((db, name) => ({ path: name })),
  serverTimestamp: jest.fn(() => "server-time"), getDocs: jest.fn(), query: jest.fn(), where: jest.fn(),
}));

const material = { text_type: "textbook", start_page: 7, end_page: 20, user_id: "alice" };
const studyDate = { seconds: 12345 };
const record = Object.freeze({
  text_id: "book", user_id: "alice", page_start: 7, page_end: 12,
  labels: Object.freeze(["初回"]), updated_at: studyDate,
});
const snapshot = (value) => ({ exists: () => Boolean(value), data: () => value });
const valid = { pageStart: 8, pageEnd: 10, labels: ["復習"] };

beforeEach(() => {
  jest.clearAllMocks();
  auth.currentUser = { uid: "alice" };
  // react-scriptsは各テスト前にモック実装もリセットするため、毎回設定する。
  doc.mockImplementation((db, name, id) => ({ path: `${name}/${id}`, id }));
  collection.mockImplementation((db, name) => ({ path: name }));
  serverTimestamp.mockReturnValue("server-time");
  getDoc.mockReset().mockImplementation(async (ref) => snapshot(ref.path.startsWith("progresses/") ? record : material));
  updateDoc.mockReset().mockResolvedValue(undefined);
  deleteDoc.mockReset().mockResolvedValue(undefined);
  addDoc.mockReset().mockResolvedValue({ id: "new-record" });
});

test("本人の記録と教材を検証し、編集可能なフィールドだけを更新する", async () => {
  const result = await updateProgress("record", { pageStart: 10, pageEnd: 10, labels: [" 復習 ", "重要", "復習"] });
  expect(getDoc.mock.calls.map(([ref]) => ref.path)).toEqual(["progresses/record", "texts/book"]);
  expect(updateDoc).toHaveBeenCalledWith({ path: "progresses/record", id: "record" }, {
    page_start: 10, page_end: 10, labels: ["復習", "重要"],
  });
  expect(result).toEqual({ ...record, id: "record", page_start: 10, page_end: 10, labels: ["復習", "重要"] });
  expect(result.updated_at).toBe(studyDate);
  expect(serverTimestamp).not.toHaveBeenCalled();
  expect(record.page_start).toBe(7);
});

test("ラベル全削除は空配列で更新し、新規登録も共通の検証を使う", async () => {
  await updateProgress("record", { ...valid, labels: [] });
  expect(updateDoc.mock.calls[0][1].labels).toEqual([]);
  await expect(createProgress({ textId: "book", pageStart: 7, pageEnd: 7, labels: [" 復習 ", "復習"] })).resolves.toBe("new-record");
  expect(addDoc.mock.calls[0][1]).toEqual({
    text_id: "book", user_id: "alice", page_start: 7, page_end: 7, labels: ["復習"], updated_at: "server-time",
  });
});

test.each([[6, 10], [7, 21], [12, 10], [7.5, 10], [7, NaN], ["7", 10], [0, 10]])(
  "新規登録と更新の両方で不正なページ %s〜%s を拒否する", async (pageStart, pageEnd) => {
    await expect(updateProgress("record", { pageStart, pageEnd })).rejects.toThrow(/整数|ページ/u);
    await expect(createProgress({ textId: "book", pageStart, pageEnd })).rejects.toThrow(/整数|ページ/u);
    expect(updateDoc).not.toHaveBeenCalled();
    expect(addDoc).not.toHaveBeenCalled();
  });

test.each([null, "復習", [1], [""], [" "], ["　"], ["\u00a0"], ["x".repeat(41)], Array(21).fill("復習")].map((labels) => [labels]))(
  "新規登録と更新で不正なラベルを拒否する: %p", async (labels) => {
    await expect(updateProgress("record", { ...valid, labels })).rejects.toThrow("ラベル");
    await expect(createProgress({ textId: "book", ...valid, labels })).rejects.toThrow("ラベル");
    expect(updateDoc).not.toHaveBeenCalled();
    expect(addDoc).not.toHaveBeenCalled();
  });

test.each(["textId", "text_id", "user_id", "updated_at", "extra"])("更新時に変更不可の項目 %s を拒否する", async (key) => {
  await expect(updateProgress("record", { ...valid, [key]: "forged" })).rejects.toThrow("変更できる項目");
  expect(updateDoc).not.toHaveBeenCalled();
});

test("削除は所有者を確認した記録1件のみを対象にする", async () => {
  await expect(deleteProgress("record")).resolves.toBe("record");
  expect(deleteDoc).toHaveBeenCalledTimes(1);
  expect(deleteDoc).toHaveBeenCalledWith({ path: "progresses/record", id: "record" });
  expect(getDoc.mock.calls.map(([ref]) => ref.path)).toEqual(["progresses/record", "texts/book"]);
  expect(updateDoc).not.toHaveBeenCalled();
  expect(addDoc).not.toHaveBeenCalled();
});

test.each([null, undefined, "", "a/b", "/record"])("不正な記録IDを更新・削除の前に拒否する: %p", async (id) => {
  await expect(updateProgress(id, valid)).rejects.toThrow("IDが不正");
  await expect(deleteProgress(id)).rejects.toThrow("IDが不正");
  expect(getDoc).not.toHaveBeenCalled();
  expect(updateDoc).not.toHaveBeenCalled();
  expect(deleteDoc).not.toHaveBeenCalled();
});

test("未ログインでは更新・削除の読み取りすら行わない", async () => {
  auth.currentUser = null;
  await expect(updateProgress("record", valid)).rejects.toThrow("ログイン");
  await expect(deleteProgress("record")).rejects.toThrow("ログイン");
  expect(getDoc).not.toHaveBeenCalled();
});

test.each([null, { ...record, user_id: "bob" }])("存在しない記録や他人の記録を拒否する: %p", async (value) => {
  getDoc.mockResolvedValue(snapshot(value));
  await expect(updateProgress("record", valid)).rejects.toThrow("学習記録が見つからないか");
  await expect(deleteProgress("record")).rejects.toThrow("学習記録が見つからないか");
  expect(updateDoc).not.toHaveBeenCalled();
  expect(deleteDoc).not.toHaveBeenCalled();
});

test.each([null, { ...material, user_id: "bob" }, { ...material, text_type: "video" },
  { ...material, start_page: null, end_page: null }, { ...material, start_page: "7" }])("更新対象の教材も検証する: %p", async (value) => {
  getDoc.mockResolvedValueOnce(snapshot(record)).mockResolvedValueOnce(snapshot(value));
  await expect(updateProgress("record", valid)).rejects.toThrow(/教材|オンライン講義/u);
  expect(updateDoc).not.toHaveBeenCalled();
});

test.each([updateProgress, deleteProgress])("記録取得中にアカウントが変わった場合は書き込まない", async (action) => {
  getDoc.mockImplementationOnce(async () => {
    auth.currentUser = { uid: "bob" };
    return snapshot(record);
  });
  await expect(action("record", valid)).rejects.toThrow("ログイン状態が変わりました");
  expect(updateDoc).not.toHaveBeenCalled();
  expect(deleteDoc).not.toHaveBeenCalled();
});

test("教材取得中にログアウトした場合も書き込まない", async () => {
  getDoc.mockResolvedValueOnce(snapshot(record)).mockImplementationOnce(async () => {
    auth.currentUser = null;
    return snapshot(material);
  });
  await expect(updateProgress("record", valid)).rejects.toThrow("ログイン");
  expect(updateDoc).not.toHaveBeenCalled();
});

test.each([[updateProgress, updateDoc], [deleteProgress, deleteDoc]])(
  "書き込み待ち中のログイン変更を成功として返さない", async (action, write) => {
    write.mockImplementationOnce(async () => { auth.currentUser = { uid: "bob" }; });
    await expect(action("record", valid)).rejects.toThrow("ログイン状態が変わりました");
    expect(write).toHaveBeenCalledTimes(1);
  });

test.each([[updateProgress, updateDoc], [deleteProgress, deleteDoc]])(
  "SDKの書き込み失敗は成功値に変換せず呼び出し元へ返す", async (action, write) => {
    write.mockRejectedValueOnce(new Error("network-error"));
    await expect(action("record", valid)).rejects.toThrow("network-error");
  });

test.each([createProgress, updateProgress, deleteProgress])("保存直前の教材がアーカイブ済みなら記録の作成・編集・削除を拒否する", async (action) => {
  getDoc.mockImplementation(async (ref) => snapshot(ref.path.startsWith("progresses/") ? record : { ...material, archived: true }));
  const result = action === createProgress ? action({ textId: "book", ...valid }) : action("record", valid);
  await expect(result).rejects.toThrow("アーカイブ済み");
  expect(addDoc).not.toHaveBeenCalled();
  expect(updateDoc).not.toHaveBeenCalled();
  expect(deleteDoc).not.toHaveBeenCalled();
});

test("復元された教材では再び全記録操作が可能になる", async () => {
  getDoc.mockImplementation(async (ref) => snapshot(ref.path.startsWith("progresses/") ? record : { ...material, archived: false }));
  await createProgress({ textId: "book", ...valid });
  await updateProgress("record", valid);
  await deleteProgress("record");
  expect(addDoc).toHaveBeenCalledTimes(1);
  expect(updateDoc).toHaveBeenCalledTimes(1);
  expect(deleteDoc).toHaveBeenCalledTimes(1);
});

test("削除時の教材取得中に認証が変わった場合も削除しない", async () => {
  getDoc.mockResolvedValueOnce(snapshot(record)).mockImplementationOnce(async () => {
    auth.currentUser = null;
    return snapshot(material);
  });
  await expect(deleteProgress("record")).rejects.toThrow("ログイン");
  expect(deleteDoc).not.toHaveBeenCalled();
});
