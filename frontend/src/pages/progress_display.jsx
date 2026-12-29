import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import PageHeatmap from "../components/PageHeatmap";
import ProgressRecordActions from "../components/ProgressRecordActions";
import { fetchTexts } from "../services/textService";
import { deleteProgress, fetchProgresses, updateProgress } from "../services/progressService";
import { getProgressRecordRange, getTextPageBounds } from "../utils/pageStudy";
import { summarizeStudy } from "../utils/studySummary";
import { getTextTypeLabel } from "../utils/textRange";

function toMillis(value) {
  const ms = value?.toMillis ? value.toMillis()
    : value instanceof Date ? value.getTime() : value;
  return typeof ms === "number" && Number.isFinite(ms) ? ms : null;
}

function RecordRange({ record }) {
  const range = getProgressRecordRange(record);
  return range ? <>p.{range.start}〜{range.end}</> : <>学習範囲を確認できません</>;
}

function RecordDate({ value }) {
  const ms = toMillis(value);
  const date = ms === null ? null : new Date(ms);
  if (!date || Number.isNaN(date.getTime())) return <>日時不明</>;
  return <time dateTime={date.toISOString()}>{date.toLocaleString("ja-JP")}</time>;
}

function ProgressDisplayPage() {
  const [texts, setTexts] = useState([]);
  const [progresses, setProgresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const requestId = useRef(0);
  const [operation, setOperation] = useState(null);
  const operationRef = useRef(null);
  const [mutationBusy, setMutationBusy] = useState(false);
  const busyRef = useRef(false);
  const [mutationError, setMutationError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const returnFocus = useRef(null);
  const restoreFocus = useRef(false);

  const load = useCallback(async () => {
    const current = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const [textsList, progressesList] = await Promise.all([
        fetchTexts(), fetchProgresses(),
      ]);
      if (current !== requestId.current) return;
      setTexts(textsList);
      setProgresses(progressesList);
    } catch {
      if (current === requestId.current) {
        setError("教材や学習記録を読み込めませんでした。接続を確認して、もう一度お試しください。");
      }
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return () => { requestId.current += 1; };
  }, [load]);

  useEffect(() => {
    if (!operation && restoreFocus.current) {
      returnFocus.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [operation]);

  const beginOperation = (recordId, mode, button) => {
    if (busyRef.current || operationRef.current) return;
    const next = { recordId, mode };
    operationRef.current = next;
    setOperation(next);
    returnFocus.current = button;
    setMutationError(null);
    setFeedback(null);
  };

  const closeOperation = () => {
    operationRef.current = null;
    restoreFocus.current = true;
    setOperation(null);
    setMutationError(null);
  };

  const cancelOperation = () => {
    if (!busyRef.current) closeOperation();
  };

  const saveRecord = async (id, changes) => {
    if (busyRef.current || operationRef.current?.recordId !== id || operationRef.current?.mode !== "edit") return;
    busyRef.current = true;
    setMutationBusy(true);
    setMutationError(null);
    const current = requestId.current;
    try {
      const updated = await updateProgress(id, changes);
      if (current !== requestId.current) return;
      setProgresses((list) => list.map((record) => record.id === id ? { ...record, ...updated } : record));
      setFeedback("学習記録を更新しました。");
      closeOperation();
    } catch {
      if (current === requestId.current) setMutationError("学習記録を更新できませんでした。接続と入力内容を確認して、もう一度お試しください。");
    } finally {
      busyRef.current = false;
      if (current === requestId.current) setMutationBusy(false);
    }
  };

  const deleteRecord = async (id) => {
    if (busyRef.current || operationRef.current?.recordId !== id || operationRef.current?.mode !== "delete") return;
    busyRef.current = true;
    setMutationBusy(true);
    setMutationError(null);
    const current = requestId.current;
    const historySummary = returnFocus.current?.closest("details")?.querySelector("summary");
    try {
      await deleteProgress(id);
      if (current !== requestId.current) return;
      // 範囲ではなくIDで1件だけ除外する。重複する別記録はそのまま残す。
      setProgresses((list) => list.filter((record) => record.id !== id));
      returnFocus.current = historySummary;
      setFeedback("学習記録を削除しました。");
      closeOperation();
    } catch {
      if (current === requestId.current) setMutationError("学習記録を削除できませんでした。接続を確認して、もう一度お試しください。");
    } finally {
      busyRef.current = false;
      if (current === requestId.current) setMutationBusy(false);
    }
  };

  const rows = useMemo(() => {
    const byTextId = new Map();
    for (const record of progresses) {
      if (!byTextId.has(record.text_id)) byTextId.set(record.text_id, []);
      byTextId.get(record.text_id).push(record);
    }
    return texts.map((text) => {
      const records = (byTextId.get(text.id) ?? []).slice().sort((a, b) =>
        (toMillis(b.updated_at) ?? 0) - (toMillis(a.updated_at) ?? 0));
      return { text, records, summary: summarizeStudy(text, records) };
    });
  }, [texts, progresses]);

  return (
    <div className="page">
      <header className="page-header">
        <h1 className="page-title">進捗表示</h1>
        <p className="page-description">学習済みのページと、次に取り組むページを確認できます。</p>
      </header>

      {feedback && <p className="alert alert--success" role="status">{feedback}</p>}

      {error && <div className="alert alert--error" role="alert">
        {error}
        <button type="button" className="btn btn--text" onClick={load}>再読み込み</button>
      </div>}

      <section className="card" aria-label="教材ごとの進捗">
        {loading && <p role="status">進捗を読み込み中...</p>}
        {!loading && !error && texts.length === 0 && <div>
          <p>最初の教材を登録しましょう。</p>
          <Link className="btn btn--primary" to="/text/register">教材を登録する</Link>
        </div>}

        {!loading && !error && rows.length > 0 && <div className="progress-display-cards">
          {rows.map(({ text, records, summary }) => {
            const latest = records[0];
            const page = summary?.firstUnstudiedPage ?? getTextPageBounds(text)?.start;
            const query = new URLSearchParams({ textId: text.id, page: String(page) });
            return <article key={text.id} className="progress-display-card">
              <div className="progress-display-card__heading">
                <h2 className="progress-display-card__title">{text.text_name}</h2>
                <span className="progress-display-card__type">{getTextTypeLabel(text.text_type)}</span>
              </div>
              {summary ? <>
                <p className="progress-display-card__status">
                  {summary.isComplete ? "全ページ学習済み！" : records.length === 0 ? "未着手" : "学習中"}
                </p>
                <p className="progress-display-card__total">
                  学習済み {summary.studiedPages} / {summary.totalPages} ページ
                  <strong>（{summary.percentage}%）</strong>
                </p>
                <progress className="study-progress-bar" max="100" value={summary.percentage}
                  aria-label={`${text.text_name}の学習済み割合`} />
                <p className="progress-display-card__meta">
                  最新の学習範囲: {latest ? <RecordRange record={latest} /> : "まだ記録がありません"}
                </p>
                {Array.isArray(latest?.labels) && latest.labels.length > 0 &&
                  <p className="progress-display-card__labels">ラベル: {latest.labels.join("・")}</p>}
                <p className="progress-display-card__next">
                  {summary.isComplete ? "達成済みです。教材の先頭から復習を記録できます。"
                    : `最初の未学習ページ: p.${summary.firstUnstudiedPage}`}
                </p>
                <Link to={`/progress/record?${query}`} className="btn btn--primary"
                  aria-label={`${text.text_name}をここから記録`}>
                  ここから記録{summary.isComplete ? "（復習）" : ""}
                </Link>
                <PageHeatmap bounds={getTextPageBounds(text)} progressesForText={records} />
              </> : <p className="form-hint">{text.text_type === "video"
                ? "オンライン講義は教材情報のみ登録できます。進捗記録は未対応です。"
                : "教材のページ範囲を確認できないため、進捗を表示できません。"}</p>}

              <details className="study-history">
                <summary>記録履歴（{records.length}件）</summary>
                {records.length === 0 ? <p className="form-hint">まだ学習記録がありません。</p>
                  : <ol className="study-history__list">{records.map((record) =>
                    <li key={record.id}>
                      <RecordDate value={record.updated_at} />
                      <div><RecordRange record={record} /></div>
                      <div>ラベル: {Array.isArray(record.labels) && record.labels.length > 0
                        ? record.labels.join("・") : "なし"}</div>
                      <ProgressRecordActions text={text} record={record}
                        recordDate={<RecordDate value={record.updated_at} />} recordRange={<RecordRange record={record} />}
                        operation={operation} busy={mutationBusy} error={mutationError}
                        onBegin={beginOperation} onCancel={cancelOperation} onSave={saveRecord} onDelete={deleteRecord} />
                    </li>)}
                  </ol>}
              </details>
            </article>;
          })}
        </div>}
      </section>
    </div>
  );
}

export default ProgressDisplayPage;
