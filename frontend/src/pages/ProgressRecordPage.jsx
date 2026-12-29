import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import ProgressForm from "../components/ProgressForm";
import { createProgress } from "../services/progressService";
import { fetchTexts } from "../services/textService";
import { getTextPageBounds, parseLabelInput } from "../utils/pageStudy";
import { validatePageRange } from "../utils/textRange";
import { isTextArchived } from "../utils/textMetadata";

function ProgressRecordPage() {
  const [searchParams] = useSearchParams();
  const query = searchParams.toString();
  const appliedQuery = useRef(null);
  const requestId = useRef(0);
  const [texts, setTexts] = useState([]);
  const [textsLoading, setTextsLoading] = useState(true);
  const [textsError, setTextsError] = useState(null);
  const [textId, setTextId] = useState("");
  // 入力中の空文字を保持し、検証・保存時だけ数値に変換する。
  const [progressStartPage, setProgressStartPage] = useState("1");
  const [progressEndPage, setProgressEndPage] = useState("1");
  const [labelsInput, setLabelsInput] = useState("");
  const [initialNotice, setInitialNotice] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const activeTexts = useMemo(() => texts.filter((text) => !isTextArchived(text)), [texts]);

  const loadTexts = useCallback(async () => {
    const current = ++requestId.current;
    setTextsLoading(true);
    setTextsError(null);
    try {
      const list = await fetchTexts();
      if (current === requestId.current) setTexts(list);
    } catch {
      if (current === requestId.current) {
        setTextsError("教材を読み込めませんでした。接続を確認して、もう一度お試しください。");
      }
    } finally {
      if (current === requestId.current) setTextsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTexts();
    return () => { requestId.current += 1; };
  }, [loadTexts]);

  useEffect(() => {
    if (textsLoading || textsError || appliedQuery.current === query) return;
    appliedQuery.current = query;
    const params = new URLSearchParams(query);
    const requestedId = params.get("textId");
    // fetchTexts は本人の教材だけを取得する。URLのIDを直接信用しない。
    const requestedText = texts.find((text) => text.id === requestedId);
    const selected = isTextArchived(requestedText) ? null : requestedText;
    setTextId(selected?.id ?? "");
    setInitialNotice(isTextArchived(requestedText)
      ? "指定された教材はアーカイブ済みです。進捗一覧で復元してから記録してください。"
      : requestedId && !selected ? "指定された教材が見つかりません。ご自身の教材を選択してください。" : null);
    const bounds = selected?.text_type !== "video" ? getTextPageBounds(selected) : null;
    const rawPage = params.get("page");
    const page = rawPage !== null && /^\d+$/u.test(rawPage) ? Number(rawPage) : NaN;
    const valid = bounds && Number.isSafeInteger(page) && page >= bounds.start && page <= bounds.end;
    const initialPage = valid ? page : bounds?.start ?? 1;
    if (bounds && rawPage !== null && !valid) {
      setInitialNotice("指定されたページが教材の範囲内ではないため、先頭ページを設定しました。");
    }
    setProgressStartPage(String(initialPage));
    setProgressEndPage(String(initialPage));
    setLabelsInput("");
    setSubmitSuccess(false);
    setSubmitError(null);
  }, [query, texts, textsLoading, textsError]);

  const selected = activeTexts.find((text) => text.id === textId);
  const bounds = selected?.text_type !== "video" ? getTextPageBounds(selected) : null;
  const rangeError = !selected ? null : !bounds
    ? selected.text_type === "video"
      ? "オンライン講義の進捗記録は未対応です。ページ範囲のある教材を選んでください。"
      : "教材のページ範囲を確認できません。別の教材を選んでください。"
    : progressStartPage.trim() === "" || progressEndPage.trim() === ""
      ? "開始・終了ページを入力してください"
      : validatePageRange(Number(progressStartPage), Number(progressEndPage), bounds);

  const clearResult = () => {
    setSubmitSuccess(false);
    setSubmitError(null);
  };

  const handleTextChange = (id) => {
    const text = activeTexts.find((item) => item.id === id);
    setTextId(text?.id ?? "");
    const start = getTextPageBounds(text)?.start ?? 1;
    setProgressStartPage(String(start));
    setProgressEndPage(String(start));
    setInitialNotice(null);
    clearResult();
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || textsLoading || textsError) return;
    clearResult();
    if (!selected) {
      setSubmitError("教材を選択してください");
      return;
    }
    if (rangeError || !bounds) return;

    setSubmitting(true);
    try {
      // createProgress 側でも教材の所有権と範囲を再検証する。
      await createProgress({
        textId: selected.id,
        pageStart: Number(progressStartPage),
        pageEnd: Number(progressEndPage),
        labels: parseLabelInput(labelsInput),
      });
      setSubmitSuccess(true);
      setLabelsInput("");
    } catch {
      setSubmitError("進捗を保存できませんでした。接続と入力内容を確認して、もう一度お試しください。");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="page">
      <header className="page-header">
        <h1 className="page-title">進捗記録</h1>
        <p className="page-description">今日学習したページ範囲を記録します。</p>
      </header>
      {textsError && <div className="alert alert--error" role="alert">
        {textsError}
        <button type="button" className="btn btn--text" onClick={loadTexts}>再読み込み</button>
      </div>}
      {initialNotice && <p className="form-hint" role="status">{initialNotice}</p>}
      {!textsError && <section className="card">
        <ProgressForm
          texts={activeTexts}
          allTextsArchived={texts.length > 0 && activeTexts.length === 0}
          textsLoading={textsLoading}
          textId={textId}
          onTextChange={handleTextChange}
          progressStartPage={progressStartPage}
          progressEndPage={progressEndPage}
          onProgressStartPageChange={(value) => { setProgressStartPage(String(value)); clearResult(); }}
          onProgressEndPageChange={(value) => { setProgressEndPage(String(value)); clearResult(); }}
          labelsInput={labelsInput}
          onLabelsChange={(value) => { setLabelsInput(value); clearResult(); }}
          rangeError={rangeError}
          onSubmit={handleSubmit}
          submitting={submitting}
          submitError={submitError}
          submitSuccess={submitSuccess}
        />
      </section>}
    </div>
  );
}

export default ProgressRecordPage;
