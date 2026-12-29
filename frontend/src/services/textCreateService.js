import { addDoc, collection } from "firebase/firestore";
import { db } from "../lib/firebase";
import { requireUserId, assertCurrentUser } from "./serviceSession";
import { normalizeTextName } from "../utils/textMetadata";

export async function createText(data) {
  const uid = requireUserId();
  const name = normalizeTextName(data.text_name);
  if (data.archived !== undefined && data.archived !== false) {
    throw new Error("新しい教材はアーカイブ状態で登録できません");
  }
  if (!["textbook", "workbook", "video"].includes(data.text_type)) {
    throw new Error("教材の形式を選択してください");
  }
  const video = data.text_type === "video";
  const start = video ? null : Number(data.start_page);
  const end = video ? null : Number(data.end_page);
  if (!video && (!Number.isInteger(start) || !Number.isInteger(end) ||
      start < 1 || end < start || end > 100000)) {
    throw new Error("ページ範囲は1〜100000の整数で、開始ページ以下にならない終了ページを指定してください");
  }
  const docRef = await addDoc(collection(db, "texts"), {
    text_name: name, text_type: data.text_type,
    start_page: start, end_page: end, user_id: uid,
  });
  assertCurrentUser(uid);
  return docRef.id;
}
