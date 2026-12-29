import { useEffect, useId, useRef, useState } from "react";
import { getTextPageBounds, normalizeProgressLabels, parseLabelInput } from "../utils/pageStudy";
import { validatePageRange } from "../utils/textRange";

function ProgressEditor({ text, record, busy, error, onSave, onCancel }) {
  const id = useId();
  const firstInput = useRef(null);
  const [start, setStart] = useState(String(record.page_start));
  const [end, setEnd] = useState(String(record.page_end));
  const [labels, setLabels] = useState((record.labels ?? []).join(", "));
  const [labelError, setLabelError] = useState(null);
  const bounds = text.text_type !== "video" ? getTextPageBounds(text) : null;
  const rangeError = !bounds ? "教材のページ範囲を確認できません。"
    : !start.trim() || !end.trim() ? "開始・終了ページを入力してください"
      : validatePageRange(Number(start), Number(end), bounds);

  useEffect(() => { firstInput.current?.focus({ preventScroll: true }); }, []);

  const submit = (event) => {
    event.preventDefault();
    if (busy || rangeError) return;
    let normalizedLabels;
    try {
      normalizedLabels = normalizeProgressLabels(parseLabelInput(labels));
      setLabelError(null);
    } catch (err) {
      setLabelError(err.message);
      return;
    }
    onSave(record.id, { pageStart: Number(start), pageEnd: Number(end), labels: normalizedLabels });
  };

  return <form className="progress-form progress-edit-form" aria-label="学習記録の編集"
    aria-busy={busy} onSubmit={submit} noValidate
    onKeyDown={(event) => {
      if (event.key === "Escape" && !busy) { event.preventDefault(); onCancel(); }
    }}>
    <fieldset className="progress-edit-fields" disabled={busy}>
      <legend>学習記録を編集</legend>
      <p className="form-hint">教材ページ: {bounds ? `${bounds.start}〜${bounds.end}` : "確認できません"}。記録日時は変更されません。</p>
      <div className="progress-edit-pages">
        <div className="form-group">
          <label htmlFor={`${id}-start`} className="form-label">開始ページ</label>
          <input id={`${id}-start`} ref={firstInput} className="form-input" type="number"
            min={bounds?.start} max={bounds?.end} step="1" value={start}
            onChange={(event) => setStart(event.target.value)}
            aria-invalid={Boolean(rangeError)} aria-describedby={rangeError ? `${id}-range-error` : undefined} />
        </div>
        <div className="form-group">
          <label htmlFor={`${id}-end`} className="form-label">終了ページ</label>
          <input id={`${id}-end`} className="form-input" type="number"
            min={bounds?.start} max={bounds?.end} step="1" value={end}
            onChange={(event) => setEnd(event.target.value)}
            aria-invalid={Boolean(rangeError)} aria-describedby={rangeError ? `${id}-range-error` : undefined} />
        </div>
      </div>
      {rangeError && <p id={`${id}-range-error`} className="form-hint form-hint--error" role="alert">{rangeError}</p>}
      <div className="form-group">
        <label htmlFor={`${id}-labels`} className="form-label">ラベル（任意）</label>
        <input id={`${id}-labels`} className="form-input" type="text" value={labels}
          onChange={(event) => { setLabels(event.target.value); setLabelError(null); }}
          aria-invalid={Boolean(labelError)} aria-describedby={`${id}-labels-hint`} autoComplete="off" />
        <p id={`${id}-labels-hint`} className="form-hint">カンマ・空白で区切り、各40文字以内・最大20個。空欄にするとラベルをすべて削除します。</p>
      </div>
      {labelError && <p className="form-hint form-hint--error" role="alert">{labelError}</p>}
      {error && <p className="alert alert--error" role="alert">{error}</p>}
      <div className="study-history__actions">
        <button type="submit" className="btn btn--primary" disabled={busy || Boolean(rangeError)}>
          {busy ? "保存中..." : "変更を保存"}
        </button>
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={onCancel}>キャンセル</button>
      </div>
    </fieldset>
  </form>;
}

function DeleteConfirmation({ text, record, recordDate, recordRange, busy, error, onDelete, onCancel }) {
  const id = useId();
  const cancelButton = useRef(null);
  useEffect(() => { cancelButton.current?.focus({ preventScroll: true }); }, []);
  return <section className="progress-delete-confirm" role="region" aria-labelledby={`${id}-title`}
    aria-busy={busy} onKeyDown={(event) => {
      if (event.key === "Escape" && !busy) { event.preventDefault(); onCancel(); }
    }}>
    <h3 id={`${id}-title`}>この学習記録を削除しますか？</h3>
    <dl>
      <dt>教材</dt><dd>{text.text_name}</dd>
      <dt>学習範囲</dt><dd>{recordRange}</dd>
      <dt>記録日時</dt><dd>{recordDate}</dd>
    </dl>
    <p>削除すると元に戻せません。教材と他の学習記録は残ります。</p>
    {error && <p className="alert alert--error" role="alert">{error}</p>}
    <div className="study-history__actions">
      <button type="button" className="btn btn--danger" disabled={busy} onClick={() => onDelete(record.id)}>
        {busy ? "削除中..." : "削除する"}
      </button>
      <button type="button" ref={cancelButton} className="btn btn--secondary" disabled={busy} onClick={onCancel}>キャンセル</button>
    </div>
  </section>;
}

export default function ProgressRecordActions({ text, record, recordDate, recordRange,
  operation, busy, error, onBegin, onCancel, onSave, onDelete }) {
  const active = operation?.recordId === record.id;
  return <>
    <div className="study-history__actions" hidden={active}>
      <button type="button" className="btn btn--secondary" disabled={Boolean(operation)}
        onClick={(event) => onBegin(record.id, "edit", event.currentTarget)}>編集</button>
      <button type="button" className="btn btn--danger-text" disabled={Boolean(operation)}
        onClick={(event) => onBegin(record.id, "delete", event.currentTarget)}>削除</button>
    </div>
    {active && (operation.mode === "edit"
      ? <ProgressEditor text={text} record={record} busy={busy} error={error} onSave={onSave} onCancel={onCancel} />
      : <DeleteConfirmation text={text} record={record} recordDate={recordDate} recordRange={recordRange}
        busy={busy} error={error} onDelete={onDelete} onCancel={onCancel} />)}
  </>;
}
