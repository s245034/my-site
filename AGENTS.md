# AGENTS.md — このリポジトリでAIが働くための地図

このファイルは「地図」です。§0 の my-site 固有のルールを除き、細かいルールは書かず、どこを読めばいいかだけを示します。
Claude Code・Codex・その他のAIは、作業の前に必ずこの順で読んでください。

## 0. my-site のルール（全AI共通。元の CLAUDE.md の内容をそのまま移したもの）

なましかの自己紹介・ポートフォリオサイト。企業に見せることもある。
構成・コマンド・作品の追加方法は README.md を参照する。

### ブランチ運用（git flow）

- main に直接 commit しない。作業は develop から `feature/*` を切って行う
- `feature/*` → develop は PR（merge commit）。develop → main も PR（merge commit）。release ブランチは使わない
- マージ済みの `feature/*` は削除する
- back-merge はリリースのたびではなく、作業開始時に確認して必要なときだけ行う。
  develop → main を merge commit で入れている限り、main にしかないのはマージコミットだけで中身は同じため

作業開始時：

```powershell
git switch develop
git pull
git log --oneline develop..origin/main  # 何か出たときだけ次の2行
git merge origin/main
git push
```

### 複数の PC で作業する

- 作業前に develop を pull してから feature ブランチを切る
- PC を離れる前に、途中でも feature ブランチを push しておく
- pull で `package.json` / `package-lock.json` が変わったら `npm install` する

### 作業の進め方

- 作者は学びながら進めている。初めて使う git 操作は、実行前に目的と各コマンドの意味を説明する
- push・ブランチ削除の前は毎回確認する
- commit 前に `npm run lint` と `npm run build` を通す

### 注意点

- React Router は v7 を使っている。v8 は Node.js 22.22.0 以上が必要で、開発環境（Node 22.16.0）では入らないため。書き方（Declarative Mode）は v7 と v8 で同じ
- `SolarSystem.tsx` 冒頭の「調整済みの数値」は、動きの手触りを調整した結果なので変更しない
- ページを追加したら、直接アクセスしても 404 にならないことを Vercel の Preview で確認する（`vercel.json` の rewrites に依存している）

## 1. 最初に読む（毎回・この順番）
1. `docs/safety.md` — やってはいけないこと、人間の承認が要ること（最優先）
2. `git fetch origin` のあと `node scripts/harness.mjs next` を実行する — 今の状態と次の作業が、実物（tasks.json・評価レポート・git）から出る。開いているブランチ（PR）も見るので、同じPRを作り直さない
3. `tasks.json` — タスク一覧と状態（状態の正本）
4. 自分の役割の欄（下の「3. 役割」）

作者の一言で再開する：
- 「my-siteの続きを進めて」→ `next` の結果から、自分の役割で進められるものを1件だけ進める。
- 「my-siteの未検品の成果物を特定して、対象の版と証拠を確認し、評価だけ進めて。コードは直さないで。」→ 評価役として `docs/codex-review.md` の手順で進める。

## 2. 必要になったら読む
- `docs/mission.md` — 何のためにやっているか、誰のためか
- `docs/requirements.md` — 成果物（改善提案レポート・修正ブランチ）の形式
- `docs/voice.md` — 文章の書き方（作者への報告、レポート）
- `evals/acceptance.md` — 合格条件（評価役は必読）
- `docs/lessons.md` — 過去の失敗から作ったルール
- `docs/codex-review.md` — 評価役（Codex）の手順と、作者が貼る一文

## 3. 役割（同時に2つの役をしない）
| 役 | 担当 | 成果物 |
|---|---|---|
| 計画役 | 調べて、タスクと手順を決める。コードは書かない | `reports/` の計画・提案、`tasks.json` への追加案 |
| 実行役 | 決まったタスクを1つだけ実装する | 作業ブランチのコミット、ビルド・lintのログ |
| 評価役 | `evals/acceptance.md` で合否を判定する。直さない | `reports/review-*.md`（合否と証拠） |
評価役は原則 Codex が担当する。作者が Codex に一文を貼ると、Codex は `docs/codex-review.md` の手順で進める。Claude は評価役をしない（例外は `docs/requirements.md` の「評価役」の欄）。
詳細は `docs/requirements.md` の「役割」の章。

## 4. 正しい情報源（食い違ったらこの順で優先）
1. 作者が会話で言ったこと（最新のもの）
2. リポジトリの実物（ソースコード、`package.json`、`git log`）
3. `docs/` と `evals/` の文書
4. `tasks.json`（状態の正本）と `progress.md`（作業ログ）。どちらも実物と違えば実物が正しい
5. AI自身の記憶や推測（情報源として使わない）

## 5. 作業の基本ルール（詳細は各ファイル）
- `main`・`develop` ブランチで直接作業しない。§0 のとおり `develop` から `feature/<タスクID>-<短い名前>` ブランチを作る。
- 1回の作業で扱うタスクは1つだけ。
- 「完成しました」という発言は合格の理由にならない。証拠を `tasks.json` の `evidence` に書く。
- 成果物を出したら、tasks.json の evidence に「提出: <commit>（対象: <ファイル>）」を書き、`progress.md` の作業ログに1行足す。「現在地」は手で書かない（`next` で出す）。
- わからないことは推測で埋めず、「仮定」と書くか、作者に1つだけ質問する。

## Code Review Rules
（Codex の GitHub 自動レビューが読む欄。lint・build の機械的なチェックは GitHub Actions に任せる）

### 個人情報と秘密
- 作者の本名・学校・住んでいる地域・メールアドレスなどの個人情報や、APIキー・トークン・`.env` の中身が差分に入っていたら P0 として指摘する。

### 太陽系の動き
- `src/components/SolarSystem.tsx` 冒頭の「調整済みの数値」が変わっていたら P1 として指摘する（作者が手触りを調整した値）。

### ルーティングと公開
- `react-router` を v8 に上げる変更は P1（開発環境の Node.js 22.16.0 では入らない）。
- `vercel.json` の rewrites を消す・狭める変更は P1（ページを直接開くと 404 になる）。

### ハーネス
- `tasks.json` で id・task・dependencies の書き換え、タスクの削除、evidence の既存の行の削除があれば P1。
- `evals/acceptance.md` の合格基準を緩める変更は P1（作者の承認が要る）。
