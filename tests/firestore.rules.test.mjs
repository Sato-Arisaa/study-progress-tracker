import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import {
  collection, deleteDoc, doc, getDoc, getDocs, query,
  serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from "firebase/firestore";

const materialData = (overrides = {}) => ({
  text_name: "学習用教材", text_type: "textbook", start_page: 1, end_page: 100,
  user_id: "alice", ...overrides,
});
const taskData = (overrides = {}) => ({
  title: "学習計画", user_id: "alice", created_at: serverTimestamp(), ...overrides,
});
const childData = (overrides = {}) => ({ title: "第1章", completed: false, ...overrides });
const progressData = (overrides = {}) => ({
  text_id: "book", user_id: "alice", page_start: 1, page_end: 10,
  updated_at: serverTimestamp(), ...overrides,
});

const environment = await initializeTestEnvironment({
  projectId: "demo-study-progress",
  firestore: {
    host: "127.0.0.1", port: 8180,
    rules: await readFile(new URL("../firebase/firestore.rules", import.meta.url), "utf8"),
  },
});
const alice = environment.authenticatedContext("alice", { email: "alice@example.test" }).firestore();
const bob = environment.authenticatedContext("bob", { email: "bob@example.test" }).firestore();
const guest = environment.unauthenticatedContext().firestore();
beforeEach(async () => { await environment.clearFirestore(); });
after(async () => { await environment.cleanup(); });

async function createMaterial(id = "book", overrides = {}) {
  await setDoc(doc(alice, "texts", id), materialData(overrides));
}

async function createTaskWithChildren() {
  const batch = writeBatch(alice);
  batch.set(doc(alice, "tasks", "task"), taskData());
  batch.set(doc(alice, "tasks", "task", "subtasks", "first"), childData());
  await batch.commit();
}

test("unauthenticated access is denied", async () => {
  await createMaterial();
  await createTaskWithChildren();
  await assertFails(getDoc(doc(guest, "texts", "book")));
  await assertFails(getDocs(collection(guest, "progresses")));
  await assertFails(getDoc(doc(guest, "tasks", "task", "subtasks", "first")));
  await assertFails(setDoc(doc(guest, "tasks", "new"), taskData()));
  await assertFails(setDoc(doc(guest, "texts", "new"), materialData()));
  await assertFails(setDoc(doc(guest, "users", "alice"), {
    mail_address: "alice@example.test", created_at: serverTimestamp(),
  }));
});

test("a profile is private and only its owner's email can be changed", async () => {
  const ref = doc(alice, "users", "alice");
  await assertSucceeds(setDoc(ref, { mail_address: "alice@example.test", created_at: serverTimestamp() }));
  await assertSucceeds(updateDoc(ref, { mail_address: "new@example.test" }));
  assert.equal((await assertSucceeds(getDoc(ref))).data().mail_address, "new@example.test");
  await assertFails(getDoc(doc(bob, "users", "alice")));
  await assertFails(updateDoc(doc(bob, "users", "alice"), { mail_address: "bob@example.test" }));
  await assertFails(updateDoc(ref, { role: "admin" }));
});

test("the owner can save and retrieve materials, including a video without page bounds", async () => {
  await assertSucceeds(createMaterial());
  await assertSucceeds(createMaterial("video", { text_type: "video", start_page: null, end_page: null }));
  const result = await assertSucceeds(getDocs(query(collection(alice, "texts"), where("user_id", "==", "alice"))));
  assert.equal(result.size, 2);
  assert.equal((await getDoc(doc(alice, "texts", "book"))).data().end_page, 100);
});

test("cross-user reads, writes and queries without an owner filter are denied", async () => {
  await createMaterial();
  await createTaskWithChildren();
  await setDoc(doc(alice, "progresses", "record"), progressData());
  for (const [name, id] of [["texts", "book"], ["tasks", "task"], ["progresses", "record"]]) {
    await assertFails(getDoc(doc(bob, name, id)));
    await assertFails(deleteDoc(doc(bob, name, id)));
    await assertFails(getDocs(collection(alice, name)));
    await assertFails(getDocs(query(collection(bob, name), where("user_id", "==", "alice"))));
    const own = await assertSucceeds(getDocs(query(collection(bob, name), where("user_id", "==", "bob"))));
    assert.equal(own.empty, true);
  }
  await assertFails(getDocs(collection(bob, "tasks", "task", "subtasks")));
  await assertFails(setDoc(doc(bob, "texts", "forged"), materialData()));
  await assertFails(setDoc(doc(bob, "tasks", "forged"), taskData()));
});

test("material title, type and integer page bounds are validated", async () => {
  for (const [index, invalid] of [
    { start_page: 0 }, { end_page: 100001 }, { start_page: 10, end_page: 5 },
    { start_page: 1.5 }, { text_type: "other" }, { text_name: "" },
    { text_name: "x".repeat(121) }, { text_type: "video", start_page: 1, end_page: 10 },
    { extra: true },
  ].entries()) {
    await assertFails(createMaterial(`invalid-${index}`, invalid));
  }
  await createMaterial();
  await assertFails(updateDoc(doc(alice, "texts", "book"), { user_id: "bob" }));
  await assertFails(updateDoc(doc(alice, "texts", "book"), { text_name: "変更" }));
  await assertFails(deleteDoc(doc(alice, "texts", "book")));
});

test("progress can be saved and retrieved without modifying its material", async () => {
  await createMaterial();
  await assertSucceeds(setDoc(doc(alice, "progresses", "record"), progressData({ labels: ["復習"] })));
  assert.equal((await assertSucceeds(getDoc(doc(alice, "progresses", "record")))).data().page_end, 10);
  const result = await assertSucceeds(getDocs(query(collection(alice, "progresses"), where("user_id", "==", "alice"))));
  assert.equal(result.size, 1);
  assert.deepEqual((await getDoc(doc(alice, "texts", "book"))).data(), materialData());
  await assertFails(updateDoc(doc(alice, "progresses", "record"), { page_end: 20 }));
  await assertFails(deleteDoc(doc(alice, "progresses", "record")));
});

test("progress cannot reference another user's material, a video or an invalid page range", async () => {
  await createMaterial();
  await createMaterial("video", { text_type: "video", start_page: null, end_page: null });
  await assertFails(setDoc(doc(bob, "progresses", "forged"), progressData({ user_id: "bob" })));
  for (const [index, invalid] of [
    { user_id: "bob" }, { text_id: "missing" }, { text_id: "video" },
    { page_start: 0 }, { page_end: 101 }, { page_start: 11, page_end: 10 },
    { page_start: 1.5 }, { labels: "復習" }, { labels: Array(21).fill("復習") },
    { updated_at: null }, { extra: true },
  ].entries()) {
    await assertFails(setDoc(doc(alice, "progresses", `invalid-${index}`), progressData(invalid)));
  }
});

test("a task and its initial subtasks can be created together and extended", async () => {
  await assertSucceeds(createTaskWithChildren());
  await assertSucceeds(setDoc(doc(alice, "tasks", "task", "subtasks", "second"), childData({ title: "第2章" })));
  const result = await assertSucceeds(getDocs(query(collection(alice, "tasks"), where("user_id", "==", "alice"))));
  assert.equal(result.size, 1);
  assert.equal((await assertSucceeds(getDocs(collection(alice, "tasks", "task", "subtasks")))).size, 2);
  await assertFails(setDoc(doc(bob, "tasks", "task", "subtasks", "foreign"), childData()));
  await assertFails(setDoc(doc(alice, "tasks", "missing", "subtasks", "orphan"), childData()));
});

test("only the owner can toggle a subtask, and the state survives re-reading", async () => {
  await createTaskWithChildren();
  const ref = doc(alice, "tasks", "task", "subtasks", "first");
  await assertSucceeds(updateDoc(ref, { completed: true }));
  assert.equal((await getDoc(ref)).data().completed, true);
  await assertSucceeds(updateDoc(ref, { completed: false }));
  assert.equal((await getDoc(ref)).data().completed, false);
  await assertFails(updateDoc(doc(bob, "tasks", "task", "subtasks", "first"), { completed: true }));
  await assertFails(updateDoc(ref, { completed: "true" }));
  await assertFails(updateDoc(ref, { title: "変更" }));
  await assertFails(deleteDoc(ref));
});

test("task ownership, title and minimal subtask shape cannot be bypassed", async () => {
  await createTaskWithChildren();
  await assertFails(updateDoc(doc(alice, "tasks", "task"), { user_id: "bob" }));
  await assertFails(deleteDoc(doc(alice, "tasks", "task")));
  for (const [index, invalid] of [{ title: "" }, { title: "x".repeat(121) }, { extra: true }].entries()) {
    await assertFails(setDoc(doc(alice, "tasks", `invalid-${index}`), taskData(invalid)));
  }
  for (const [index, invalid] of [{ title: "" }, { completed: true }, { completed: "false" }, { extra: true }].entries()) {
    await assertFails(setDoc(doc(alice, "tasks", "task", "subtasks", `invalid-${index}`), childData(invalid)));
  }
});