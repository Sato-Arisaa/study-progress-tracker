import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { createText } from "../services/textCreateService";
import "./text_regist.css";

export default function MaterialRegistration() {
  const [materialTitle, setMaterialTitle] = useState('');
  const [materialType, setMaterialType] = useState('textbook');
  const [startPage, setStartPage] = useState('');
  const [endPage, setEndPage] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [registeredText, setRegisteredText] = useState(null);

  // 送信処理 
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setMessage('');
    setRegisteredText(null);

    const title = materialTitle.trim();
    if (!title || title.length > 120) {
      setMessage('教材名は1〜120文字で入力してください');
      return;
    }
    const start = Number(startPage);
    const end = Number(endPage);
    if (materialType !== 'video' &&
        (!Number.isInteger(start) || !Number.isInteger(end) ||
         start < 1 || end < start || end > 100000)) {
      setMessage('ページは1〜100000の整数で、開始ページが終了ページ以下になるよう入力してください');
      return;
    }

    // 登録するデータオブジェクト
    const registrationData = {
      text_name: title,
      text_type: materialType,
      start_page: materialType === 'video' ? null : start,
      end_page: materialType === 'video' ? null : end,
    };

    setSubmitting(true);
    try {
      const id = await createText(registrationData);
      setRegisteredText(materialType === 'video' ? null : { id, start });
      setMessage("登録が完了しました！");
      setMaterialTitle('');
      setStartPage('');
      setEndPage('');
    } catch (error) {
      setMessage('登録に失敗しました');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="page">
      <header className='page-header'>
        <h2 className="page-title">教材登録</h2>
        <p className="page-description">学習する教材の情報を登録します。</p>
      </header>
      <form onSubmit={handleSubmit} className="card">

        {/* 教材名 */}
        <div className="formGroup">
          <label className="label" htmlFor="material-title">
            教材名 <span className="required">*</span>
          </label>
          <input
            id="material-title"
            type="text"
            value={materialTitle}
            onChange={(e) => setMaterialTitle(e.target.value)}
            required
            maxLength={120}
            disabled={submitting}
            className="input"
          />
        </div>

        {/* 教材の形式 */}
        <div className="formGroup">
          <label className="label" htmlFor="material-type">
            教材の形式 <span className="required">*</span>
          </label>
          <select
            id="material-type"
            value={materialType}
            onChange={(e) => setMaterialType(e.target.value)}
            className="select"
            disabled={submitting}
          >
            <option value="textbook">教科書</option>
            <option value="workbook">問題集</option>
            <option value="video">オンライン講義</option>
          </select>
        </div>

        {/* ページ数 (オンライン講義以外の場合に表示) */}
        {materialType !== 'video' && (
          <div className="pageGroup">
            <div className="formGroup">
              <label className="label" htmlFor="material-start-page">
                開始ページ <span className="required">*</span>
              </label>
              <input
                id="material-start-page"
                type="number"
                value={startPage}
                onChange={(e) => setStartPage(e.target.value)}
                min="1"
                max="100000"
                step="1"
                required
                disabled={submitting}
                className="input"
              />
            </div>
            <div className="formGroup">
              <label className="label" htmlFor="material-end-page">
                終了ページ <span className="required">*</span>
              </label>
              <input
                id="material-end-page"
                type="number"
                value={endPage}
                onChange={(e) => setEndPage(e.target.value)}
                min="1"
                max="100000"
                step="1"
                required
                disabled={submitting}
                className="input"
              />
            </div>
          </div>
        )}

        {materialType === 'video' && (
          <p className="form-hint">オンライン講義は教材情報のみ登録できます。進捗記録は未対応です。</p>
        )}

        <div onClick={() => setMessage('')}>
          {message && (
            <div className="message-box" role="status">
              {message}
            </div>
          )}
        </div>

        {registeredText && (
          <p className="registration-next">
            <Link className="btn btn--primary" to={`/progress/record?${new URLSearchParams({
              textId: registeredText.id, page: String(registeredText.start),
            })}`}>この教材の進捗を記録する</Link>
          </p>
        )}

        <button type="submit" className="button"
          disabled={
            submitting ||
            !materialTitle ||
            (
              materialType !== 'video' &&
              (!startPage || !endPage)
            )
          }>{submitting ? '登録中...' : '教材を登録'}
        </button>
      </form>
    </div>

  );
}
