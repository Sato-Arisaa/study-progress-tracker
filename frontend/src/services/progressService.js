import { addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { assertCurrentUser, assertOwned, documentId, requireUserId } from "./serviceSession";

export async function createProgress(data) {
  const uid = requireUserId();
  const material = assertOwned(await getDoc(doc(db, "texts", documentId(data.textId))), uid, "教材");
  assertCurrentUser(uid);
  if (material.text_type === "video") throw new Error("オンライン講義の進捗記録にはまだ対応していません");
  if (!Number.isInteger(material.start_page) || !Number.isInteger(material.end_page) ||
      !Number.isInteger(data.pageStart) || !Number.isInteger(data.pageEnd) ||
      data.pageStart < 1 || data.pageStart < material.start_page ||
      data.pageEnd > material.end_page || data.pageStart > data.pageEnd) {
    throw new Error("教材のページ範囲内で、開始ページ以下にならない終了ページを整数で指定してください");
  }
  const labels = data.labels ?? [];
  if (!Array.isArray(labels) || labels.length > 20 || labels.some(
    (label) => typeof label !== "string" || !label.trim() || label.trim().length > 40
  )) {
    throw new Error("ラベルは各40文字以内で20個まで指定してください");
  }
  const payload = {
    text_id: data.textId, user_id: uid,
    page_start: data.pageStart, page_end: data.pageEnd,
    updated_at: serverTimestamp(),
  };
  if (labels.length) payload.labels = [...new Set(labels.map((label) => label.trim()))];
  const progressRef = await addDoc(collection(db, "progresses"), payload);
  assertCurrentUser(uid);
  return progressRef.id;
}

export async function fetchProgresses() {
  const uid = requireUserId();
  const snapshot = await getDocs(query(collection(db, "progresses"), where("user_id", "==", uid)));
  assertCurrentUser(uid);
  return snapshot.docs.map((item) => {
    const { progress_page: _omitProgressPage, ...data } = item.data();
    return { ...data, id: item.id };
  });
}
