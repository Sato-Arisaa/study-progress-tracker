import { collection, doc, getDoc, getDocs, query, updateDoc, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { assertCurrentUser, assertOwned, documentId, requireUserId } from "./serviceSession";
import { compareTextNames, isTextArchived, normalizeTextName } from "../utils/textMetadata";

function mapTextDoc(item) {
  const { text_range: _omitRange, ...data } = item.data();
  return {
    text_name: data.text_name ?? "（無題）",
    text_type: data.text_type ?? "",
    ...data,
    archived: isTextArchived(data),
    id: item.id,
  };
}

export async function fetchTexts() {
  return fetchTextsByUserId(requireUserId());
}

export async function fetchTextsByUserId(userId) {
  assertCurrentUser(userId);
  const snapshot = await getDocs(query(collection(db, "texts"), where("user_id", "==", userId)));
  assertCurrentUser(userId);
  return snapshot.docs.map(mapTextDoc)
    .sort(compareTextNames);
}

async function changeText(textId, mode, name) {
  const uid = requireUserId();
  const ref = doc(db, "texts", documentId(textId));
  const snapshot = await getDoc(ref);
  assertCurrentUser(uid);
  const text = assertOwned(snapshot, uid, "教材");
  if (isTextArchived(text) && mode !== "restore") {
    throw new Error("アーカイブ済みの教材は復元してから変更してください");
  }
  if (!isTextArchived(text) && mode === "restore") throw new Error("この教材はアーカイブされていません");
  const changes = mode === "rename" ? { text_name: normalizeTextName(name) } : { archived: mode === "archive" };
  assertCurrentUser(uid);
  await updateDoc(ref, changes);
  assertCurrentUser(uid);
  return { ...text, ...changes, id: textId };
}

export function renameText(textId, name) { return changeText(textId, "rename", name); }
export function archiveText(textId) { return changeText(textId, "archive"); }
export function restoreText(textId) { return changeText(textId, "restore"); }
