# requirements.md — 成果物の形式と役割の詳細

## 対象リポジトリ
- 最初の対象：このリポジトリ（my-site。Vite＋React、Vercelで公開）
- 他のリポジトリに使うときは、このハーネス一式をそのリポジトリにコピーし、mission.mdの対象と AGENTS.md の §0（そのリポジトリ固有のルール）を書き換える。

## 成果物1：改善提案レポート（`reports/proposal-YYYYMMDD.md`）
各提案に、次の6項目を必ず書く。
1. タイトル（何を変えるか、1行）
2. 場所（ファイルパスと行番号。例：`src/App.jsx:42`）
3. 今の状態（実物から引用、または観察した事実）
4. 変えるべき理由（根拠。公式ドキュメント、ビルド警告、表示確認の結果など）
5. 大きさ（小：1時間以内／中：半日／大：1日以上）
6. 確かさ（確認済み／推測。推測なら何を確かめれば確定するか）
提案は最大10件。重要な順に並べる。

## 成果物2：修正ブランチ
- ブランチ名：`feature/<タスクID>-<短い名前>`（例：`feature/T008-fix-alt-text`）。`develop` から切る（AGENTS.md §0 の git flow）。
- 1ブランチ＝1タスク。関係ない変更を混ぜない。
- コミットメッセージは日本語可。何を・なぜ変えたかを書く。
- 新しいnpmパッケージを足すときは、事前に作者の承認を取る。

## 役割の詳細
### 計画役
- 担当する：リポジトリを読む、改善点を探す、タスクを小さく分ける、手順を書く
- 担当しない：コードの変更、コミット、合否の判定
- 最初に読む：AGENTS.md → safety.md → progress.md → tasks.json → mission.md
- 使える道具：ファイルの読み取り、`git log`、`npm run build` / `npm run lint`（結果を見るだけ）、Web検索（公式ドキュメント確認用）
- 返す成果物：`reports/proposal-*.md` または `reports/plan-<タスクID>.md`、tasks.jsonへの追加案（追加は作者の承認後）
- 完了条件：レポートが上の6項目を満たし、作者が着手するものを選べる状態

### 実行役
- 担当する：tasks.jsonで `status: "todo"` かつ依存タスクが終わったタスクを1つ実装する
- 担当しない：タスクの追加・削除、合否の判定、push、プルリクエストの作成、develop・mainへのマージ
- 最初に読む：AGENTS.md → safety.md → progress.md → tasks.json → 該当の plan ファイル
- 使える道具：ファイルの編集、作業ブランチでの `git commit`（commit 前に `npm run lint` と `npm run build` を通す）、`npm run build` / `npm run lint` / `npm run preview`
- 返す成果物：コミット、ビルドとlintのログ（`reports/logs/<タスクID>-*.txt`）、変更内容の短い説明
- 完了条件：ビルドとlintが通り、ログを保存し、progress.mdを更新した（合否は評価役が決める）

### 評価役
- 担当するAI：原則 Codex。作る側（Claude Code）とは別の会社のAIなので、同じ見落としをしにくい。Codex は自動では動かないので、作者が起動して `docs/codex-review.md` の頼み方を貼る。
- Claude は評価役をしない。例外は、作者がその回に Claude へ評価役をはっきり頼んだときだけ。そのときも実行役とは別の新しいセッションで行い、自分が作成・実装したものは評価しない。
- 担当する：`evals/acceptance.md` に沿って合否を判定し、証拠を残す
- 担当しない：コードを直すこと（直すべき点は指摘だけ）、合格基準の変更
- 最初に読む：AGENTS.md → safety.md → evals/acceptance.md → 対象タスクの plan と差分
- 使える道具：ファイルの読み取り、`git diff`、`npm run build` / `npm run lint` の再実行、スクリーンショット確認
- 返す成果物：`reports/review-<評価対象のタスクID>.md`（合否・チェック表・証拠の場所。ファイル名は評価役タスクの task 欄に書かれたものを使う。例：T003 なら `reports/review-T002.md`）
- 変えてよいもの：評価レポートの作成、tasks.json の評価役タスクと評価対象タスクの `passes`・`evidence`、評価役タスクの `status`、progress.md の作業ログ1行（細かい決まりは `docs/codex-review.md`）
- 完了条件：全チェック項目に「合格／不合格／確認不可」と証拠が書かれている

## 仮定（実物で確認したら書き直す）
- my-site の package.json に `build` と `lint` のスクリプトがある（Vite＋Reactの標準テンプレートの場合）。`test` は無い可能性が高い。→ T002で確認する。
