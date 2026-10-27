import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { assertCurrentUser, requireUserId } from "./serviceSession";

function mapTextDoc(item) {
  const { text_range: _omitRange, ...data } = item.data();
  return {
    text_name: data.text_name ?? "（無題）",
    text_type: data.text_type ?? "",
    ...data,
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
    .sort((a, b) => a.text_name.localeCompare(b.text_name, "ja"));
}
