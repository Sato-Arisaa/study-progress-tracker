import { doc, getDoc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../lib/firebase";
import { assertCurrentUser } from "./serviceSession";

export async function ensureUserProfile(uid, mailAddress) {
  assertCurrentUser(uid);
  const ref = doc(db, "users", uid);
  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(ref);
    assertCurrentUser(uid);
    if (!snap.exists()) {
      transaction.set(ref, { mail_address: mailAddress, created_at: serverTimestamp() });
    } else if (snap.data().mail_address !== mailAddress) {
      transaction.update(ref, { mail_address: mailAddress });
    }
  });
  return getUserProfile(uid);
}

export async function getUserProfile(uid) {
  assertCurrentUser(uid);
  const snap = await getDoc(doc(db, "users", uid));
  assertCurrentUser(uid);
  return snap.exists() ? { ...snap.data(), id: snap.id } : null;
}
