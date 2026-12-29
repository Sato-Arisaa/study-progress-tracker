import { Link } from "react-router-dom";
import { isTextArchived } from "../utils/textMetadata";

function TextSelect({ texts, value, onChange, disabled, loading, allTextsArchived = false }) {
  if (loading) {
    return (
      <select id="text" className="form-select" disabled>
        <option>教材を読み込み中...</option>
      </select>
    );
  }

  const activeTexts = texts.filter((text) => !isTextArchived(text));
  if (activeTexts.length === 0) {
    return (
      <div className="form-hint form-hint--warning">
        {allTextsArchived || texts.length > 0 ? <>
          使用中の教材がありません。アーカイブ済みの教材を復元すると、また記録できます。
          <Link className="success-link" to="/progress/display">進捗一覧で教材を復元する</Link>
        </> : <>
          最初の教材を登録しましょう。
          <Link className="success-link" to="/text/register">教材を登録する</Link>
        </>}
      </div>
    );
  }

  return (
    <select
      id="text"
      className="form-select"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      required
    >
      <option value="">教材を選択してください</option>
      {activeTexts.map((text) => (
        <option key={text.id} value={text.id}>
          {text.text_name}
        </option>
      ))}
    </select>
  );
}

export default TextSelect;
