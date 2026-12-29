import { useEffect, useId, useRef, useState } from "react";
import { isTextArchived, normalizeTextName } from "../utils/textMetadata";

function TextOperation({ text, recordCount, mode, busy, error, onSave, onCancel }) {
  const id = useId();
  const focusTarget = useRef(null);
  const [name, setName] = useState(text.text_name);
  const [nameError, setNameError] = useState(null);
  useEffect(() => { focusTarget.current?.focus({ preventScroll: true }); }, []);

  const submit = (event) => {
    event.preventDefault();
    if (busy) return;
    let normalized;
    if (mode === "rename") {
      try { normalized = normalizeTextName(name); setNameError(null); }
      catch (err) { setNameError(err.message); return; }
    }
    onSave(text.id, normalized);
  };

  return <form className="text-management__panel" aria-label={mode === "rename" ? "教材名の編集"
    : mode === "archive" ? "教材のアーカイブ確認" : "教材の復元確認"}
    aria-busy={busy} onSubmit={submit} noValidate onKeyDown={(event) => {
      if (event.key === "Escape" && !busy) { event.preventDefault(); onCancel(); }
    }}>
    {mode === "rename" ? <div className="form-group">
      <label className="form-label" htmlFor={id}>教材名</label>
      <input id={id} ref={focusTarget} className="form-input" value={name} type="text" disabled={busy}
        onChange={(event) => { setName(event.target.value); setNameError(null); }}
        aria-invalid={Boolean(nameError)} aria-describedby={nameError ? `${id}-error` : undefined} />
      <p className="form-hint">1〜120文字。前後の空白は保存時に除きます。</p>
      {nameError && <p id={`${id}-error`} className="form-hint form-hint--error" role="alert">{nameError}</p>}
    </div> : <div>
      <h3>{mode === "archive" ? "この教材をアーカイブしますか？" : "この教材を復元しますか？"}</h3>
      <p>教材名: {text.text_name}</p>
      <p>学習記録: {recordCount}件</p>
      <p>{mode === "archive"
        ? "通常の一覧から非表示になります。過去の記録は保持され、後から復元できます。"
        : "通常の一覧と進捗記録の教材選択に戻ります。過去の記録と学習日時はそのまま残ります。"}</p>
    </div>}
    {error && <p className="alert alert--error" role="alert">{error}</p>}
    <div className="text-management__buttons">
      <button className="btn btn--secondary" type="submit" disabled={busy}>
        {busy ? "処理中..." : mode === "rename" ? "教材名を保存" : mode === "archive" ? "アーカイブする" : "復元する"}
      </button>
      <button className="btn btn--secondary" type="button" disabled={busy} onClick={onCancel}
        ref={mode !== "rename" ? focusTarget : undefined}>キャンセル</button>
    </div>
  </form>;
}

export default function TextManagementActions({ text, recordCount, operation, busy, error, onBegin, onSave, onCancel }) {
  const active = operation?.textId === text.id;
  return <div className="text-management" aria-label={`${text.text_name}の教材管理`}>
    <div className="text-management__buttons" hidden={active}>
      {isTextArchived(text)
        ? <button className="btn btn--secondary" type="button" disabled={Boolean(operation)}
          onClick={(event) => onBegin(text.id, "restore", event.currentTarget)}>復元</button>
        : <>
          <button className="btn btn--secondary" type="button" disabled={Boolean(operation)}
            onClick={(event) => onBegin(text.id, "rename", event.currentTarget)}>教材名を編集</button>
          <button className="btn btn--secondary" type="button" disabled={Boolean(operation)}
            onClick={(event) => onBegin(text.id, "archive", event.currentTarget)}>アーカイブ</button>
        </>}
    </div>
    {active && <TextOperation text={text} recordCount={recordCount} mode={operation.mode} busy={busy}
      error={error} onSave={onSave} onCancel={onCancel} />}
  </div>;
}
