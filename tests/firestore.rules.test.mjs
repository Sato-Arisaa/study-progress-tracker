import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, query,
  serverTimestamp, setDoc, Timestamp, updateDoc, where, writeBatch,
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

// clearFirestoreは必ず空のテスト専用Emulatorに向ける。開発用8180番には接続しない。
const testProjectId = "demo-study-progress-rules-test";
if (process.env.GCLOUD_PROJECT !== testProjectId || process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18180") {
  throw new Error("Rulesテストは npm run test:rules で専用Emulatorを起動して実行してください");
}
const environment = await initializeTestEnvironment({
  projectId: testProjectId,
  firestore: {
    host: "127.0.0.1", port: 18180,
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
});

test("the owner can edit pages and add, replace, clear or remove labels while retaining the study date", async () => {
  await createMaterial("book", { start_page: 7 });
  const ref = doc(alice, "progresses", "record");
  await setDoc(ref, progressData({ page_start: 7 }));
  const original = (await getDoc(ref)).data();
  await assertSucceeds(updateDoc(ref, { page_start: 10, page_end: 10, labels: ["追加"] }));
  await assertSucceeds(updateDoc(ref, { labels: ["変更", "重要"] }));
  let saved = (await getDoc(ref)).data();
  assert.equal(saved.page_start, 10);
  assert.equal(saved.page_end, 10);
  assert.deepEqual(saved.labels, ["変更", "重要"]);
  assert.deepEqual(saved.updated_at, original.updated_at);
  assert.equal(saved.user_id, original.user_id);
  assert.equal(saved.text_id, original.text_id);
  await assertSucceeds(updateDoc(ref, { labels: [] }));
  assert.deepEqual((await getDoc(ref)).data().labels, []);
  await assertSucceeds(updateDoc(ref, { labels: deleteField() }));
  saved = (await getDoc(ref)).data();
  assert.equal("labels" in saved, false);
  assert.deepEqual(saved.updated_at, original.updated_at);
});

test("editing and deleting one record leaves its material and other overlapping records unchanged", async () => {
  await createMaterial();
  const ref = doc(alice, "progresses", "record");
  const other = doc(alice, "progresses", "other");
  await setDoc(ref, progressData());
  await setDoc(other, progressData({ labels: ["復習"] }));
  const beforeOther = (await getDoc(other)).data();
  const beforeMaterial = (await getDoc(doc(alice, "texts", "book"))).data();
  await assertSucceeds(updateDoc(ref, { page_start: 5, page_end: 20 }));
  assert.deepEqual((await getDoc(other)).data(), beforeOther);
  await assertSucceeds(deleteDoc(ref));
  const remaining = await getDocs(query(collection(alice, "progresses"), where("user_id", "==", "alice")));
  assert.deepEqual(remaining.docs.map((item) => item.id), ["other"]);
  assert.deepEqual((await getDoc(other)).data(), beforeOther);
  assert.deepEqual((await getDoc(doc(alice, "texts", "book"))).data(), beforeMaterial);
});

test("other users and unauthenticated clients cannot edit or delete an owner's record", async () => {
  await createMaterial();
  await setDoc(doc(alice, "progresses", "record"), progressData());
  for (const client of [bob, guest]) {
    const ref = doc(client, "progresses", "record");
    await assertFails(updateDoc(ref, { page_end: 20 }));
    await assertFails(deleteDoc(ref));
    await assertFails(setDoc(ref, progressData({ user_id: "bob" })));
  }
  assert.equal((await getDoc(doc(alice, "progresses", "record"))).data().page_end, 10);
});

test("updates reject invalid pages, protected field changes, field deletion and additional fields", async () => {
  await createMaterial();
  await createMaterial("another");
  const ref = doc(alice, "progresses", "record");
  await setDoc(ref, progressData());
  const before = (await getDoc(ref)).data();
  for (const changes of [
    { page_start: 0 }, { page_start: -1 }, { page_start: 1.5 }, { page_start: "1" },
    { page_end: 101 }, { page_end: "10" }, { page_end: null }, { page_start: 11, page_end: 10 },
    { user_id: "bob" }, { text_id: "another" }, { updated_at: Timestamp.fromMillis(0) },
    { updated_at: serverTimestamp() }, { user_id: deleteField() }, { text_id: deleteField() },
    { updated_at: deleteField() }, { page_start: deleteField() }, { page_end: deleteField() },
    { extra: true },
  ]) {
    await assertFails(updateDoc(ref, changes));
  }
  assert.deepEqual((await getDoc(ref)).data(), before);
  await assertFails(updateDoc(doc(alice, "progresses", "missing"), { page_end: 20 }));
});

test("label element types and size limits are enforced on both create and update", async () => {
  await createMaterial();
  const ref = doc(alice, "progresses", "record");
  await setDoc(ref, progressData());
  const valid = Array(20).fill("あ".repeat(40));
  await assertSucceeds(updateDoc(ref, { labels: valid }));
  await assertSucceeds(setDoc(doc(alice, "progresses", "valid-labels"), progressData({ labels: valid })));
  for (const [index, labels] of [
    "復習", null, {}, [null], [1], [true], [{}], [""], [" \t\n"], ["　"], ["\u00a0"], ["\ufeff"], ["\u000b"],
    ["x".repeat(41)], Array(21).fill("復習"),
  ].entries()) {
    await assertFails(updateDoc(ref, { labels }));
    await assertFails(setDoc(doc(alice, "progresses", `invalid-labels-${index}`), progressData({ labels })));
  }
  // 全20か所の型検証を確認し、途中や末尾の不正要素も通さない。
  for (let index = 0; index < 20; index += 1) {
    const labels = Array(20).fill("復習");
    labels[index] = 1;
    await assertFails(updateDoc(ref, { labels }));
  }
});

test("updates still validate the referenced material's ownership, type and current bounds", async () => {
  await createMaterial("video", { text_type: "video", start_page: null, end_page: null });
  await createMaterial("foreign", { user_id: "alice" });
  await environment.withSecurityRulesDisabled(async (context) => {
    const admin = context.firestore();
    await setDoc(doc(admin, "texts", "foreign"), materialData({ user_id: "bob" }));
    await setDoc(doc(admin, "texts", "offset"), materialData({ start_page: 10 }));
    for (const text_id of ["video", "foreign", "missing", "offset"]) {
      await setDoc(doc(admin, "progresses", text_id), progressData({ text_id, updated_at: Timestamp.fromMillis(1000) }));
    }
  });
  for (const id of ["video", "foreign", "missing", "offset"]) {
    const ref = doc(alice, "progresses", id);
    await assertFails(updateDoc(ref, { page_end: 20 }));
    // 所有者は壊れた参照を持つ自分の記録も削除できる。
    await assertSucceeds(deleteDoc(ref));
  }
});

test("progress cannot reference another user's material, a video or an invalid page range", async () => {
  await createMaterial();
  await createMaterial("video", { text_type: "video", start_page: null, end_page: null });
  await assertFails(setDoc(doc(bob, "progresses", "forged"), progressData({ user_id: "bob" })));
  for (const [index, invalid] of [
    { user_id: "bob" }, { text_id: "missing" }, { text_id: "video" },
    { page_start: 0 }, { page_end: 101 }, { page_start: 11, page_end: 10 },
    { page_start: 1.5 }, { labels: "復習" }, { labels: Array(21).fill("復習") },
    { updated_at: null }, { updated_at: Timestamp.fromMillis(0) }, { extra: true },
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
