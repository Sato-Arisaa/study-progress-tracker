import { addDoc, collection, doc, getDoc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { auth } from "../lib/firebase";
import { archiveText, fetchTexts, renameText, restoreText } from "./textService";
import { createText } from "./textCreateService";

jest.mock("../lib/firebase", () => ({ db: {}, auth: { currentUser: null } }));
jest.mock("firebase/firestore", () => ({
  addDoc: jest.fn(), collection: jest.fn(), doc: jest.fn(), getDoc: jest.fn(),
  getDocs: jest.fn(), query: jest.fn(), updateDoc: jest.fn(), where: jest.fn(),
}));
const text = Object.freeze({ text_name: "数学", text_type: "textbook", start_page: 7, end_page: 16, user_id: "alice" });
const snapshot = (value, id = "book") => ({ id, exists: () => Boolean(value), data: () => value });

beforeEach(() => {
  jest.resetAllMocks();
  auth.currentUser = { uid: "alice" };
  doc.mockImplementation((db, name, id) => ({ path: `${name}/${id}`, id }));
  collection.mockImplementation((db, name) => ({ path: name }));
  query.mockImplementation((...args) => args);
  where.mockImplementation((...args) => args);
  getDoc.mockResolvedValue(snapshot(text));
  updateDoc.mockResolvedValue(undefined);
  addDoc.mockResolvedValue({ id: "new-book" });
});

test("名前の前後をtrimし、名前フィールドだけ更新して他の情報を維持する", async () => {
  const result = await renameText("book", "  線形代数　");
  expect(updateDoc).toHaveBeenCalledWith({ path: "texts/book", id: "book" }, { text_name: "線形代数" });
  expect(result).toEqual({ ...text, id: "book", text_name: "線形代数" });
  expect(text.text_name).toBe("数学");
});

test("オンライン講義の名前も変更できる", async () => {
  getDoc.mockResolvedValue(snapshot({ ...text, text_type: "video", start_page: null, end_page: null }));
  expect((await renameText("book", "講義")).text_name).toBe("講義");
});

test.each([null, undefined, "", " ", "　", "x".repeat(121)].map((name) => [name]))(
  "新規登録と編集で不正な名前を拒否する: %p", async (name) => {
    await expect(renameText("book", name)).rejects.toThrow("1〜120文字");
    await expect(createText({ ...text, text_name: name })).rejects.toThrow("1〜120文字");
    expect(updateDoc).not.toHaveBeenCalled();
    expect(addDoc).not.toHaveBeenCalled();
  });

test("120文字の教材名を登録・更新できる", async () => {
  await renameText("book", "あ".repeat(120));
  await createText({ ...text, text_name: "あ".repeat(120) });
  expect(updateDoc).toHaveBeenCalledTimes(1);
  expect(addDoc).toHaveBeenCalledTimes(1);
});

test("アーカイブ・復元はarchivedだけを書き換える", async () => {
  expect(await archiveText("book")).toEqual({ ...text, id: "book", archived: true });
  expect(updateDoc.mock.calls[0][1]).toEqual({ archived: true });
  getDoc.mockResolvedValue(snapshot({ ...text, archived: true }));
  expect(await restoreText("book")).toEqual({ ...text, id: "book", archived: false });
  expect(updateDoc.mock.calls[1][1]).toEqual({ archived: false });
});

test("アーカイブ済みの教材は名前変更・再アーカイブを拒否する", async () => {
  getDoc.mockResolvedValue(snapshot({ ...text, archived: true }));
  await expect(renameText("book", "変更")).rejects.toThrow("復元してから");
  await expect(archiveText("book")).rejects.toThrow("復元してから");
  expect(updateDoc).not.toHaveBeenCalled();
});

test("使用中の教材を復元する操作を拒否する", async () => {
  await expect(restoreText("book")).rejects.toThrow("アーカイブされていません");
  expect(updateDoc).not.toHaveBeenCalled();
});

test.each([null, undefined, "", "a/b"])("不正なIDで教材を操作しない: %p", async (id) => {
  for (const action of [renameText, archiveText, restoreText]) {
    await expect(action(id, "変更")).rejects.toThrow("IDが不正");
  }
  expect(getDoc).not.toHaveBeenCalled();
});

test.each([null, { ...text, user_id: "bob" }])("存在しない教材や他人の教材の操作を拒否する: %p", async (value) => {
  getDoc.mockResolvedValue(snapshot(value));
  for (const action of [renameText, archiveText, restoreText]) {
    await expect(action("book", "変更")).rejects.toThrow("教材が見つからないか");
  }
  expect(updateDoc).not.toHaveBeenCalled();
});

test("未ログインでは読み取り・書き込みを行わない", async () => {
  auth.currentUser = null;
  for (const action of [renameText, archiveText, restoreText]) {
    await expect(action("book", "変更")).rejects.toThrow("ログイン");
  }
  expect(getDoc).not.toHaveBeenCalled();
});

test.each([renameText, archiveText, restoreText])("教材読み取り中に認証が変わった場合は更新しない", async (action) => {
  getDoc.mockImplementationOnce(async () => {
    auth.currentUser = { uid: "bob" };
    return snapshot({ ...text, archived: action === restoreText });
  });
  await expect(action("book", "変更")).rejects.toThrow("ログイン状態が変わりました");
  expect(updateDoc).not.toHaveBeenCalled();
});

test.each([renameText, archiveText, restoreText])("書き込み中の認証変更を成功として返さない", async (action) => {
  getDoc.mockResolvedValue(snapshot({ ...text, archived: action === restoreText }));
  updateDoc.mockImplementationOnce(async () => { auth.currentUser = null; });
  await expect(action("book", "変更")).rejects.toThrow("ログイン");
});

test.each([renameText, archiveText, restoreText])("更新失敗を呼び出し元へ返す", async (action) => {
  getDoc.mockResolvedValue(snapshot({ ...text, archived: action === restoreText }));
  updateDoc.mockRejectedValueOnce(new Error("network-error"));
  await expect(action("book", "変更")).rejects.toThrow("network-error");
});

test("本人の全教材を取得し、archived未設定はfalseとして名前順に返す", async () => {
  getDocs.mockResolvedValue({ docs: [
    snapshot({ ...text, text_name: "う", archived: true }, "archived"),
    snapshot({ ...text, text_name: "あ" }, "legacy"),
    snapshot({ ...text, text_name: "い", archived: false }, "active"),
  ] });
  const result = await fetchTexts();
  expect(result.map((item) => [item.id, item.archived])).toEqual([["legacy", false], ["active", false], ["archived", true]]);
  expect(where).toHaveBeenCalledTimes(1);
  expect(where).toHaveBeenCalledWith("user_id", "==", "alice");
});

test.each([true, null, "false", 0])("新しい教材を不正なarchived状態で登録しない: %p", async (archived) => {
  await expect(createText({ ...text, archived })).rejects.toThrow("アーカイブ状態で登録できません");
  expect(addDoc).not.toHaveBeenCalled();
});
