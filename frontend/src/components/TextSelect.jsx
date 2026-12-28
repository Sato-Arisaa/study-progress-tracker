import { Link } from "react-router-dom";

function TextSelect({ texts, value, onChange, disabled, loading }) {
  if (loading) {
    return (
      <select id="text" className="form-select" disabled>
        <option>教材を読み込み中...</option>
      </select>
    );
  }

  if (texts.length === 0) {
    return (
      <div className="form-hint form-hint--warning">
        最初の教材を登録しましょう。
        <Link className="success-link" to="/text/register">教材を登録する</Link>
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
      {texts.map((text) => (
        <option key={text.id} value={text.id}>
          {text.text_name}
        </option>
      ))}
    </select>
  );
}

export default TextSelect;
