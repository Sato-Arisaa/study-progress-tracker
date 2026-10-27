import { auth } from "../lib/firebase";

export function requireUserId() {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("ログインしてから操作してください");
  return uid;
}

export function assertCurrentUser(uid) {
  if (requireUserId() !== uid) throw new Error("ログイン状態が変わりました。もう一度お試しください");
}

export function assertOwned(snapshot, uid, label = "データ") {
  if (!snapshot.exists() || snapshot.data().user_id !== uid) {
    throw new Error(`${label}が見つからないか、操作する権限がありません`);
  }
  return snapshot.data();
}

export function documentId(value) {
  if (typeof value !== "string" || !value || value.includes("/")) {
    throw new Error("データのIDが不正です");
  }
  return value;
}
