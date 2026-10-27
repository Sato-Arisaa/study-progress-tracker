import { useEffect, useState } from "react";
import {
    fetchTasks,
    updateSubtaskCompleted,
} from "../services/taskService";

export default function TaskPage() {
    const [tasks, setTasks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        async function loadTasks() {
            try {
                const data = await fetchTasks();
                setTasks(data);
            } catch (err) {
                console.error(err);
                setError("タスクの取得に失敗しました。");
            } finally {
                setLoading(false);
            }
        }

        loadTasks();
    }, []);

    const handleSubtaskToggle = async (
        taskId,
        subtaskId,
        currentCompleted
    ) => {
        console.log("クリックされました");

        const newCompleted = !currentCompleted;

        console.log("taskId:", taskId);
        console.log("subtaskId:", subtaskId);
        console.log("変更前:", currentCompleted);
        console.log("変更後:", newCompleted);

        try {
            await updateSubtaskCompleted(
                taskId,
                subtaskId,
                newCompleted
            );

            console.log("Firestore更新成功");

            setTasks((currentTasks) =>
                currentTasks.map((task) => {
                    if (task.id !== taskId) {
                        return task;
                    }

                    return {
                        ...task,
                        subtasks: task.subtasks.map((subtask) => {
                            if (subtask.id !== subtaskId) {
                                return subtask;
                            }

                            return {
                                ...subtask,
                                completed: newCompleted,
                            };
                        }),
                    };
                })
            );

            console.log("Reactのstate更新成功");

        } catch (err) {
            console.error("更新エラー:", err);
        }
    };

    return (
        <div className="page">
            <header className="page-header">
                <h1 className="page-title">タスク表示</h1>
                <p className="page-description">
                    やることを小タスクに分けて管理します。
                </p>
            </header>

            {loading && <p>読み込み中...</p>}

            {error && <p>{error}</p>}

            {!loading &&
                tasks.map((task) => (
                    <section className="card" key={task.id}>
                        <h2>{task.task_title}</h2>

                        {task.subtasks.map((subtask) => (
                            <div key={subtask.id}>
                                <input
                                    type="checkbox"
                                    checked={subtask.completed}
                                    onChange={() =>
                                        handleSubtaskToggle(
                                            task.id,
                                            subtask.id,
                                            subtask.completed
                                        )
                                    }
                                />

                                {subtask.subtask_title}
                            </div>
                        ))}
                    </section>
                ))}
        </div>
    );
}