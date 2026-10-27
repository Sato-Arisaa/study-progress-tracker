import {
  addDoc, collection, doc, getDoc, getDocs, query, serverTimestamp,
  updateDoc, where, writeBatch,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { assertCurrentUser, assertOwned, documentId, requireUserId } from "./serviceSession";

function validateTitle(value, label) {
  const title = typeof value === "string" ? value.trim() : "";
  if (!title || title.length > 120) throw new Error(`${label}は1〜120文字で入力してください`);
  return title;
}

async function ownedTask(taskId, uid) {
  const ref = doc(db, "tasks", documentId(taskId));
  assertOwned(await getDoc(ref), uid, "タスク");
  assertCurrentUser(uid);
  return ref;
}

export async function createTask(title, subtaskTitles = []) {
  const uid = requireUserId();
  const name = validateTitle(title, "タスク名");
  // 初回の一括保存を小さく保つための上限。後から追加する小タスクの総数上限ではない。
  if (!Array.isArray(subtaskTitles) || subtaskTitles.length > 100) {
    throw new Error("最初の小タスクは100件以内で入力してください");
  }
  const titles = subtaskTitles.map((value) => validateTitle(value, "小タスク名"));
  const ref = doc(collection(db, "tasks"));
  const batch = writeBatch(db);
  batch.set(ref, { title: name, user_id: uid, created_at: serverTimestamp() });
  titles.forEach((value) => {
    batch.set(doc(collection(ref, "subtasks")), { title: value, completed: false });
  });
  assertCurrentUser(uid);
  await batch.commit();
  assertCurrentUser(uid);
  return ref.id;
}

export async function fetchTasks() {
  const uid = requireUserId();
  const snapshot = await getDocs(query(collection(db, "tasks"), where("user_id", "==", uid)));
  const tasks = await Promise.all(snapshot.docs.map(async (task) => {
    const children = await getDocs(collection(task.ref, "subtasks"));
    return {
      ...task.data(),
      id: task.id,
      subtasks: children.docs.map((child) => ({ ...child.data(), id: child.id })),
    };
  }));
  assertCurrentUser(uid);
  return tasks.sort((a, b) => (b.created_at?.toMillis?.() ?? 0) - (a.created_at?.toMillis?.() ?? 0));
}

export async function createSubtask(taskId, title) {
  const uid = requireUserId();
  const name = validateTitle(title, "小タスク名");
  const parent = await ownedTask(taskId, uid);
  const child = await addDoc(collection(parent, "subtasks"), { title: name, completed: false });
  assertCurrentUser(uid);
  return child.id;
}

export async function updateSubtaskCompleted(taskId, subtaskId, completed) {
  if (typeof completed !== "boolean") throw new Error("完了状態が不正です");
  const uid = requireUserId();
  const parent = await ownedTask(taskId, uid);
  await updateDoc(doc(parent, "subtasks", documentId(subtaskId)), { completed });
  assertCurrentUser(uid);
}
