import {
    collection,
    addDoc,
    getDocs,
    updateDoc,
    doc,
    serverTimestamp,
} from "firebase/firestore";

import { db } from "../lib/firebase";

export async function createTask(userId, title, subtaskTitles) {
    const taskRef = await addDoc(collection(db, "tasks"), {
        title: title,
        user_id: userId,
        created_at: serverTimestamp(),
    });

    await Promise.all(
        subtaskTitles.map((subtaskTitle) =>
            addDoc(
                collection(db, "tasks", taskRef.id, "subtasks"),
                {
                    title: subtaskTitle,
                    completed: false,
                }
            )
        )
    );

    return taskRef.id;
}

export async function fetchTasks() {
    // tasksコレクションを取得
    const taskSnapshot = await getDocs(collection(db, "tasks"));

    // 各taskについて、その中のsubtasksも取得
    const tasks = await Promise.all(
        taskSnapshot.docs.map(async (taskDoc) => {

            const subtaskSnapshot = await getDocs(
                collection(db, "tasks", taskDoc.id, "subtasks")
            );

            const subtasks = subtaskSnapshot.docs.map((subtaskDoc) => ({
                id: subtaskDoc.id,
                ...subtaskDoc.data(),
            }));

            return {
                id: taskDoc.id,
                ...taskDoc.data(),
                subtasks,
            };
        })
    );

    return tasks;
}

export async function updateSubtaskCompleted(
    taskId,
    subtaskId,
    completed
) {
    const subtaskRef = doc(
        db,
        "tasks",
        taskId,
        "subtasks",
        subtaskId
    );

    await updateDoc(subtaskRef, {
        completed: completed,
    });
}