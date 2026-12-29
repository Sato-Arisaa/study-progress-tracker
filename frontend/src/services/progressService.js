import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { assertCurrentUser, assertOwned, documentId, requireUserId } from "./serviceSession";
import { getTextPageBounds, normalizeProgressLabels } from "../utils/pageStudy";
import { validatePageRange } from "../utils/textRange";
import { isTextArchived } from "../utils/textMetadata";

function progressChanges(material, data) {
  if (material.text_type === "video") throw new Error("オンライン講義の進捗記録にはまだ対応していません");
  const bounds = Number.isSafeInteger(material.start_page) && Number.isSafeInteger(material.end_page)
    ? getTextPageBounds(material) : null;
  if (!bounds) throw new Error("教材のページ範囲を確認できません");
  const error = validatePageRange(data.pageStart, data.pageEnd, bounds);
  if (error) throw new Error(error);
  return {
    page_start: data.pageStart, page_end: data.pageEnd,
    labels: normalizeProgressLabels(data.labels),
  };
}

async function ownedMaterial(textId, uid) {
  const snapshot = await getDoc(doc(db, "texts", documentId(textId)));
  assertCurrentUser(uid);
  const material = assertOwned(snapshot, uid, "教材");
  if (isTextArchived(material)) throw new Error("アーカイブ済みの教材には記録できません。復元してから操作してください");
  return material;
}

async function ownedProgress(progressId, uid) {
  const ref = doc(db, "progresses", documentId(progressId));
  const snapshot = await getDoc(ref);
  assertCurrentUser(uid);
  return { ref, record: assertOwned(snapshot, uid, "学習記録") };
}

export async function createProgress(data) {
  const uid = requireUserId();
  const changes = progressChanges(await ownedMaterial(data.textId, uid), data);
  const payload = {
    text_id: data.textId, user_id: uid,
    page_start: changes.page_start, page_end: changes.page_end,
    updated_at: serverTimestamp(),
  };
  if (changes.labels.length) payload.labels = changes.labels;
  assertCurrentUser(uid);
  const progressRef = await addDoc(collection(db, "progresses"), payload);
  assertCurrentUser(uid);
  return progressRef.id;
}

export async function updateProgress(progressId, data) {
  const uid = requireUserId();
  if (!data || typeof data !== "object" || Array.isArray(data)
      || Object.keys(data).some((key) => !["pageStart", "pageEnd", "labels"].includes(key))) {
    throw new Error("変更できる項目は開始・終了ページとラベルのみです");
  }
  const { ref, record } = await ownedProgress(progressId, uid);
  const changes = progressChanges(await ownedMaterial(record.text_id, uid), data);
  assertCurrentUser(uid);
  // updated_at は学習日時。更新payloadには含めず、元の日時・教材・所有者を維持する。
  await updateDoc(ref, changes);
  assertCurrentUser(uid);
  return { ...record, ...changes, id: progressId };
}

export async function deleteProgress(progressId) {
  const uid = requireUserId();
  const { ref, record } = await ownedProgress(progressId, uid);
  await ownedMaterial(record.text_id, uid);
  assertCurrentUser(uid);
  await deleteDoc(ref);
  assertCurrentUser(uid);
  return progressId;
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
