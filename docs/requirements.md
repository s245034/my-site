# requirements.md — 成果物の形式と役割の詳細

## 対象リポジトリ
- 最初の対象：このリポジトリ（my-site。Vite＋React、Vercelで公開）
- 他のリポジトリに使うときは、このハーネス一式をコピーし、下の「案件ごとに書き換えるところ」だけを書き換える。ファイルや役割は増やさない。

| 層 | 中身 | 置き場所 |
|---|---|---|
| どの案件でも同じ | 権限、状態の管理、証拠、再開、失敗からの改善 | safety.md、tasks.json の rules、scripts/harness.mjs、lessons.md |
| 個人開発で共通 | 変更範囲、ビルド、テスト、PRの評価 | requirements.md、acceptance.md の S・R・C1〜C4・C6・C7、`.github/workflows/ci.yml` |
| 案件ごとに書き換えるところ | 実際のコマンド、ブランチ運用、画面遷移、スマホ表示、固有の動き | AGENTS.md の §0 と Code Review Rules、mission.md、acceptance.md の C5・C8、ci.yml のコマンド |

## 1周の流れ
1. 実行役（または計画役）が作業ブランチで作り、ローカルで `npm run lint` と `npm run build` を通す。
2. 作者が差分を見て、push と PR 作成を1回の質問で承認する。
3. PR の上で、GitHub Actions（lint・build・ハーネスの check）が自動で動く。Codex の GitHub 自動レビューを有効にしていれば、重大な問題（P0・P1）だけを自動で指摘する。
4. 評価役（Codex）が acceptance.md で判定し、評価レポートと記録を同じブランチに足す（作者は一文を貼るだけ）。
5. 作者がマージを決める。
- 自動の指摘が無かったことは合格の理由にならない。合否は手順4の評価レポートだけで決まる。

## 成果物1：改善提案レポート（`reports/proposal-YYYYMMDD.md`）
各提案に、次の6項目を必ず書く。
1. タイトル（何を変えるか、1行）
2. 場所（ファイルパスと行番号。例：`src/App.jsx:42`）
3. 今の状態（実物から引用、または観察した事実）
4. 変えるべき理由（根拠。公式ドキュメント、ビルド警告、表示確認の結果など）
5. 大きさ（小：1時間以内／中：半日／大：1日以上）
6. 確かさ（確認済み／推測。推測なら何を確かめれば確定するか）
7. 利用者の困りごと（だれが、何に困るか）
8. 期待できる効果（数字が出せるなら数字）
9. 確認方法（直ったことを何で確かめるか）
提案は最大10件。重要な順に並べる。
新しい案件では、現状の調査と改善提案を1つのレポートにまとめて出してよい（既に承認済みのタスクは勝手にまとめない）。

## 成果物2：修正ブランチ
- ブランチ名：`feature/<タスクID>-<短い名前>`（例：`feature/T008-fix-alt-text`）。`develop` から切る（AGENTS.md §0 の git flow）。
- 1ブランチ＝1タスク。関係ない変更を混ぜない。
- コミットメッセージは日本語可。何を・なぜ変えたかを書く。
- 新しいnpmパッケージを足すときは、事前に作者の承認を取る。

## 役割の詳細
### 計画役
- 担当する：リポジトリを読む、改善点を探す、タスクを小さく分ける、手順を書く
- 担当しない：コードの変更、合否の判定
- コミットしてよいのは、作業ブランチ上の `reports/` の自分の成果物と、tasks.json の evidence・progress.md の作業ログだけ（push は作者の承認後）
- 最初に読む：AGENTS.md → safety.md → progress.md → tasks.json → mission.md
- 使える道具：ファイルの読み取り、`git log`、`npm run build` / `npm run lint`（結果を見るだけ）、Web検索（公式ドキュメント確認用）
- 返す成果物：`reports/proposal-*.md` または `reports/plan-<タスクID>.md`、tasks.jsonへの追加案（追加は作者の承認後）
- 完了条件：レポートが上の6項目を満たし、作者が着手するものを選べる状態

### 実行役
- 担当する：tasks.jsonで `status: "todo"` かつ依存タスクが終わったタスクを1つ実装する
- 担当しない：タスクの追加・削除、合否の判定、push、プルリクエストの作成、develop・mainへのマージ
- 最初に読む：AGENTS.md → safety.md → progress.md → tasks.json → 該当の plan ファイル
- 使える道具：ファイルの編集、作業ブランチでの `git commit`（commit 前に `npm run lint` と `npm run build` を通す）、`npm run build` / `npm run lint` / `npm run preview`
- 返す成果物：コミット、ビルドとlintの結果の要点（コマンド、終了コード、エラー数、最後の数行）、変更内容の短い説明
- ログの全文はコミットしない（公開リポジトリなので、必要な証拠だけを残す）。全文が要るときは GitHub Actions の実行記録を見る。記録の保存期限が切れていたら、同じ commit で build・lint をやり直す
- 完了条件：ビルドとlintが通り、tasks.json の evidence に「提出: <commit>（対象: <ファイル>）」と結果の要点を書いた（合否は評価役が決める）

### 評価役
- 担当するAI：原則 Codex。作る側（Claude Code）とは別の会社のAIなので、同じ見落としをしにくい。作者が Codex に一文を貼ると、`docs/codex-review.md` の手順で進める。
- Claude は評価役をしない。例外は、作者がその回に Claude へ評価役をはっきり頼んだときだけ。そのときも実行役とは別の新しいセッションで行い、自分が作成・実装したものは評価しない。
- 担当する：`evals/acceptance.md` に沿って合否を判定し、証拠を残す
- 担当しない：コードを直すこと（直すべき点は指摘だけ）、合格基準の変更
- 最初に読む：AGENTS.md → safety.md → evals/acceptance.md → 対象タスクの plan と差分
- 使える道具：ファイルの読み取り、`git diff`、`npm run build` / `npm run lint` の再実行、スクリーンショット確認
- 返す成果物：`reports/review-<評価対象のタスクID>.md`（合否・チェック表・証拠の場所。ファイル名は評価役タスクの task 欄に書かれたものを使う。例：T003 なら `reports/review-T002.md`）
- 変えてよいもの：評価レポートの作成だけ。tasks.json と progress.md への反映は `node scripts/harness.mjs record` が行う（手で passes を書かない）。ソースコードを変える権限は要らない（細かい決まりは `docs/codex-review.md`）
- 完了条件：全チェック項目に「合格／不合格／確認不可」と証拠が書かれている

## 確認済みの前提（2026-12-14）
- my-site の package.json には `build` と `lint` があり、`test` は無い。テストが無いことは「合格」ではなく「テスト未導入」として扱う。
