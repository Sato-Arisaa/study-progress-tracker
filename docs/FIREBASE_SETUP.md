# Firebase・データ構造の補足

起動と操作確認はルートの [README](../README.md) を参照してください。
実プロジェクトへの接続・Rulesのデプロイは今回の作業では行いません。

## データ構造

| 保存先 | 項目 |
|---|---|
| `users/{uid}` | `mail_address`, `created_at` |
| `texts/{id}` | `text_name`, `text_type`, `start_page`, `end_page`, `user_id` |
| `progresses/{id}` | `text_id`, `page_start`, `page_end`, `updated_at`, `user_id`, 任意の `labels` |
| `tasks/{id}` | `title`, `user_id`, `created_at` |
| `tasks/{id}/subtasks/{id}` | `title`, `completed` |

本・問題集の範囲は1以上の整数です。オンライン講義は元の形式のままページ範囲をnullとし、進捗記録は未対応です。
旧データに所有者IDを推測で付ける処理や、本番データの自動移行はありません。

## 安全性のために残した処理

取得には本人の `user_id` 条件を付け、Rulesでも本人のデータか確認します。
親タスクと最初の小タスクだけはwriteBatchでまとめて作成し、途中だけ保存される状態を防ぎます。
後からの小タスク追加はaddDoc、チェック変更はupdateDocです。
教材・進捗・親タスクの編集・削除は今回は提供せず、Rulesでも許可しません。

`subtask_ids`、`progress_count`、`last_progress_id` は使いません。
プロフィール初回作成の短いトランザクションだけは、同時初期化で作成日時を上書きしないため残しています。
ログイン状態変更後に古い取得結果を反映しない保護も維持しています。

## 設定と既存Docker構成

Emulator設定は `firebase/firebase.json` と `frontend/src/lib/firebase.js` にあります。
`.env.example` はダミー設定だけです。実際の `.env` や認証情報はGitへ追加しません。
Firebase CLIの間接依存2件は、Node.js 20で再現した互換性エラーを避けるためバージョンを固定しています。

既存のDocker構成も残しています。利用する場合はルートで `.env.example` を `.env` にコピーしてから `docker compose up --build` を実行します。
Dockerは今回の実機確認対象外です。まずREADMEのNode.jsによる手順を使用してください。
