import { useEffect, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { createTask, createSubtask, fetchTasks, updateSubtaskCompleted } from "../services/taskService";
import "./TaskPage.css";

export default function TaskPage() {
  const { user } = useAuth();
  const uid = user?.uid;
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [initialSubtasks, setInitialSubtasks] = useState("");
  const [subtaskTitles, setSubtaskTitles] = useState({});

  useEffect(() => {
    let cancelled = false;
    setTasks([]);
    setLoading(true);
    setError("");
    fetchTasks()
      .then((data) => { if (!cancelled) setTasks(data); })
      .catch(() => { if (!cancelled) setError("タスクの取得に失敗しました。接続を確認して一覧を更新してください。"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [uid]);

  async function refreshTasks() {
    try {
      setTasks(await fetchTasks());
    } catch {
      setError("一覧を読み込めませんでした。接続を確認して一覧を更新してください。");
    }
  }

  async function saveChange(action) {
    if (busy || loading) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err.code ? "保存できませんでした。接続を確認してもう一度お試しください。" : err.message);
    } finally {
      setBusy(false);
    }
  }

  function handleCreate(event) {
    event.preventDefault();
    const children = initialSubtasks.split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    saveChange(async () => {
      await createTask(title, children);
      setTitle("");
      setInitialSubtasks("");
      await refreshTasks();
    });
  }

  function handleAddSubtask(event, taskId) {
    event.preventDefault();
    saveChange(async () => {
      const name = subtaskTitles[taskId] ?? "";
      const id = await createSubtask(taskId, name);
      setTasks((current) => current.map((task) => task.id === taskId
        ? { ...task, subtasks: [...task.subtasks, { id, title: name.trim(), completed: false }] }
        : task));
      setSubtaskTitles((current) => ({ ...current, [taskId]: "" }));
    });
  }

  function handleSubtaskToggle(taskId, subtaskId, completed) {
    saveChange(async () => {
      await updateSubtaskCompleted(taskId, subtaskId, completed);
      // 基準版と同じく、保存成功後に該当するチェック状態だけ更新する。
      setTasks((current) => current.map((task) => task.id === taskId ? {
        ...task,
        subtasks: task.subtasks.map((subtask) => subtask.id === subtaskId
          ? { ...subtask, completed } : subtask),
      } : task));
    });
  }

  const disabled = loading || busy;
  return (
    <div className="page task-page">
      <header className="page-header">
        <h1 className="page-title">タスク管理</h1>
        <p className="page-description">やることを小タスクに分けて管理します。</p>
      </header>

      <section className="card" aria-labelledby="task-create-heading">
        <h2 id="task-create-heading">新しいタスク</h2>
        <form className="task-create-form" onSubmit={handleCreate}>
          <div className="form-group">
            <label className="form-label" htmlFor="task-title">タスク名</label>
            <input id="task-title" className="form-input" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} required disabled={disabled} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="initial-subtasks">最初の小タスク（任意）</label>
            <textarea id="initial-subtasks" className="form-textarea" value={initialSubtasks} onChange={(event) => setInitialSubtasks(event.target.value)} rows={3} disabled={disabled} aria-describedby="initial-subtasks-hint" />
            <p id="initial-subtasks-hint" className="form-hint">1行に1件、最初は100件まで入力できます。名前は120文字以内です。後からも追加できます。</p>
          </div>
          <button className="btn btn--primary" type="submit" disabled={disabled}>タスクを作成</button>
        </form>
      </section>

      {error && <p className="alert alert--error" role="alert">{error}</p>}
      {busy && <p role="status">保存中...</p>}
      {loading && <p role="status">読み込み中...</p>}
      <div className="task-list-heading">
        <h2>タスク一覧</h2>
        <button className="btn btn--secondary" type="button" disabled={disabled} onClick={() => saveChange(refreshTasks)}>一覧を更新</button>
      </div>
      {!loading && tasks.length === 0 && <p>まだタスクがありません。</p>}
      {!loading && tasks.map((task) => (
        <section className="card task-card" key={task.id} aria-labelledby={`task-${task.id}`}>
          <h2 id={`task-${task.id}`}>{task.title}</h2>
          <p>完了 {task.subtasks.filter((subtask) => subtask.completed).length} / {task.subtasks.length}件</p>
          <ul className="task-subtasks">
            {task.subtasks.map((subtask) => (
              <li key={subtask.id}>
                <label>
                  <input type="checkbox" checked={Boolean(subtask.completed)} disabled={disabled} onChange={(event) => handleSubtaskToggle(task.id, subtask.id, event.target.checked)} />
                  <span className={subtask.completed ? "task-completed" : ""}>{subtask.title}</span>
                </label>
              </li>
            ))}
          </ul>
          <form className="task-add-form" onSubmit={(event) => handleAddSubtask(event, task.id)}>
            <label className="form-label" htmlFor={`subtask-${task.id}`}>小タスク名</label>
            <input id={`subtask-${task.id}`} className="form-input" value={subtaskTitles[task.id] ?? ""} onChange={(event) => setSubtaskTitles((current) => ({ ...current, [task.id]: event.target.value }))} maxLength={120} required disabled={disabled} />
            <button className="btn btn--secondary" type="submit" disabled={disabled}>小タスクを追加</button>
          </form>
        </section>
      ))}
    </div>
  );
}
