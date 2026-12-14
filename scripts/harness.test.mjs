// harness.test.mjs — scripts/harness.mjs の確認。架空のリポジトリを一時フォルダに作って試す。
// 実行: node --test scripts/harness.test.mjs   （追加パッケージなし）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'harness.mjs');
const RULES = ['（試験用）'];

const T = (id, task, status, deps, evidence = [], passes = false) => ({ id, task, status, passes, evidence, dependencies: deps });
// 本物の T001〜T011 と同じ形（内容は短くした架空のもの）
function baseTasks() {
  return [
    T('T001', '[human] ハーネスのPRをマージする', 'done', [], ['確認: PR はマージ済み']),
    T('T002', '[計画役] 現状スナップショット', 'done', ['T001']),
    T('T003', '[評価役] T002を評価', 'todo', ['T002']),
    T('T004', '[計画役] 改善提案', 'todo', ['T003']),
    T('T005', '[評価役] T004を評価', 'todo', ['T004']),
    T('T006', '[human] 改善を1件選ぶ', 'todo', ['T005']),
    T('T007', '[計画役] 実装手順', 'todo', ['T006']),
    T('T008', '[実行役] 実装', 'todo', ['T007']),
    T('T009', '[評価役] T008を評価', 'todo', ['T008']),
    T('T010', '[human] マージを判断', 'todo', ['T009']),
    T('T011', '[計画役] 振り返り', 'todo', ['T010']),
  ];
}

function sh(cwd, cmd, ...a) {
  return execFileSync(cmd, a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}
function harness(dir, ...a) {
  const r = spawnSync('node', [SCRIPT, ...a, '--dir', dir], { encoding: 'utf8' });
  return { out: r.stdout + r.stderr, code: r.status };
}
function writeTasks(dir, tasks) {
  writeFileSync(join(dir, 'tasks.json'), JSON.stringify({ rules: RULES, tasks }, null, 2) + '\n');
}
function readTasks(dir) {
  return Object.fromEntries(JSON.parse(readFileSync(join(dir, 'tasks.json'), 'utf8')).tasks.map((t) => [t.id, t]));
}
function commit(dir, msg) {
  sh(dir, 'git', 'add', '-A');
  sh(dir, 'git', 'commit', '-q', '-m', msg);
  return sh(dir, 'git', 'rev-parse', '--short', 'HEAD');
}
// 架空のリポジトリ：origin（裸）と作業用 clone。develop に T002 の成果物が入った状態
function setup() {
  const root = mkdtempSync(join(tmpdir(), 'harness-'));
  const origin = join(root, 'origin.git');
  const dir = join(root, 'work');
  sh(root, 'git', 'init', '-q', '--bare', '-b', 'develop', origin);
  sh(root, 'git', 'clone', '-q', origin, dir);
  sh(dir, 'git', 'config', 'user.email', 'test@example.invalid');
  sh(dir, 'git', 'config', 'user.name', 'test');
  sh(dir, 'git', 'switch', '-q', '-c', 'develop');
  mkdirSync(join(dir, 'reports'));
  writeFileSync(join(dir, 'progress.md'), '# progress\n\n## 作業ログ（新しいものが上）\n- 古いメモ：T002 のPRはマージ待ち\n');
  writeFileSync(join(dir, 'reports/snapshot.md'), '# snapshot v1\n');
  writeTasks(dir, baseTasks());
  const c0 = commit(dir, 'base');
  const tasks = baseTasks();
  tasks[1].evidence.push(`提出: ${c0}（対象: reports/snapshot.md）`);
  writeTasks(dir, tasks);
  commit(dir, 'T002 提出');
  sh(dir, 'git', 'push', '-q', 'origin', 'develop');
  sh(dir, 'git', 'fetch', '-q', 'origin');
  return { root, origin, dir, snap: c0 };
}
function writeReport(dir, { target, reviewTask, commit: c, files, verdict }) {
  writeFileSync(join(dir, `reports/review-${target}.md`), [
    `- 評価タスク: ${reviewTask ?? 'なし'}`, `- 対象タスク: ${target}`, `- 対象commit: ${c}`,
    `- 対象ファイル: ${files}`, '- 条件の版: evals/acceptance.md @ abc1234', '- 評価者: 架空の評価役', `- 判定: ${verdict}`, '', '## チェック表', '',
  ].join('\n'));
}
// 改善前のルール：「依存先がすべて done かつ passes:true」
function oldRuleStartable(tasks) {
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  return tasks.filter((t) => t.status === 'todo' && t.dependencies.every((d) => byId[d].status === 'done' && byId[d].passes === true)).map((t) => t.id);
}

test('ケース1: T001は本人がマージ、T002は提出済み・未評価 → T003だけ始められる。T004には進まない', () => {
  const { dir } = setup();
  assert.deepEqual(oldRuleStartable(baseTasks()), [], '改善前：どのタスクも始められない（行き止まり）');
  const { out } = harness(dir, 'next');
  assert.match(out, /T003［評価役］T002 を評価する/);
  assert.doesNotMatch(out, /T004/);
  assert.match(out, /取り込み済み/);
});

test('ケース2: 不合格 → 差し戻しで計画役が直す。確認不可 → 合格にせず証拠待ち', () => {
  const { dir, snap } = setup();
  writeReport(dir, { target: 'T002', reviewTask: 'T003', commit: snap, files: 'reports/snapshot.md', verdict: '不合格' });
  harness(dir, 'record', 'reports/review-T002.md');
  let t = readTasks(dir);
  assert.equal(t.T002.passes, false);
  assert.equal(t.T002.status, 'in_progress');
  let { out } = harness(dir, 'next');
  assert.match(out, /T002［計画役］続きをする（差し戻し/);
  assert.doesNotMatch(out, /T004/);

  const b = setup();
  writeReport(b.dir, { target: 'T002', reviewTask: 'T003', commit: b.snap, files: 'reports/snapshot.md', verdict: '確認不可' });
  harness(b.dir, 'record', 'reports/review-T002.md');
  t = readTasks(b.dir);
  assert.equal(t.T002.passes, false);
  assert.equal(t.T002.status, 'done');
  ({ out } = harness(b.dir, 'next'));
  assert.match(out, /確認不可/);
  assert.doesNotMatch(out, /T004/);
});

test('ケース3: 合格のあとで中身を変えた → 古い判定では T004 に進めない', () => {
  const { dir, snap } = setup();
  writeReport(dir, { target: 'T002', reviewTask: 'T003', commit: snap, files: 'reports/snapshot.md', verdict: '合格' });
  harness(dir, 'record', 'reports/review-T002.md');
  commit(dir, '記録');
  assert.match(harness(dir, 'next').out, /T004［計画役］始められる/);
  appendFileSync(join(dir, 'reports/snapshot.md'), '書き足し\n');
  commit(dir, 'スナップショットを変更');
  const { out } = harness(dir, 'next');
  assert.doesNotMatch(out, /T004［計画役］/);
  assert.match(out, /前の合格は無効|再評価/);
  const c = harness(dir, 'check');
  assert.equal(c.code, 1, 'CI でも止まる');
});

test('ケース4: 評価記録だけ追記 → 対象が同じなら再評価をくり返さない', () => {
  const { dir, snap } = setup();
  writeReport(dir, { target: 'T002', reviewTask: 'T003', commit: snap, files: 'reports/snapshot.md', verdict: '合格' });
  harness(dir, 'record', 'reports/review-T002.md');
  commit(dir, '記録');
  appendFileSync(join(dir, 'reports/review-T002.md'), '\n補足：証拠の場所を追記\n');
  appendFileSync(join(dir, 'progress.md'), '- 追記\n');
  commit(dir, '記録だけ追記');
  const again = harness(dir, 'record', 'reports/review-T002.md');
  assert.match(again.out, /記録済み/);
  const { out } = harness(dir, 'next');
  assert.match(out, /T004［計画役］始められる/);
  assert.doesNotMatch(out, /評価する/);
  assert.equal(harness(dir, 'check').code, 0);
});

test('ケース5: 本人がマージ済みで進捗メモは古い → 実物から再開し、同じPRを作り直さない', () => {
  const { dir } = setup();
  // T004 の作業ブランチを push した（PRは開いている想定）。progress.md は古いまま
  sh(dir, 'git', 'switch', '-q', '-c', 'feature/T004-proposal');
  const tasks = Object.values(readTasks(dir));
  writeFileSync(join(dir, 'reports/proposal.md'), '# 提案\n');
  commit(dir, '提案（途中）');
  sh(dir, 'git', 'push', '-q', 'origin', 'feature/T004-proposal');
  sh(dir, 'git', 'switch', '-q', 'develop');
  sh(dir, 'git', 'fetch', '-q', 'origin');
  const { out } = harness(dir, 'next');
  assert.match(out, /T002 の提出 [0-9a-f]+（origin\/develop に取り込み済み）/, 'マージ済みは実物から分かる');
  assert.match(out, /ブランチ origin\/feature\/T004-proposal：未マージ.*作り直さない/);
  assert.ok(tasks.length === 11);
});

test('ケース6: Codexが使えない・応答がない → 合格を捏造しない。未評価の対象と再開の一文が残る', () => {
  const { dir } = setup();
  let { out } = harness(dir, 'next');
  assert.match(out, /T003［評価役］/);
  assert.match(out, /評価だけ進めて。コードは直さないで。/);
  // だれかが評価レポート無しで passes:true にした（捏造）
  const t = Object.values(readTasks(dir));
  t[1].passes = true;
  writeTasks(dir, t);
  const c = harness(dir, 'check');
  assert.equal(c.code, 1);
  assert.match(c.out, /T002: passes:true なのに「合格」の評価レポートが無い/);
  ({ out } = harness(dir, 'next'));
  assert.doesNotMatch(out, /T004［計画役］始められる/, '捏造した passes では先に進まない');
});

test('ケース7: 会話を切って別のAIへ → 新しい clone で next だけで対象が分かる', () => {
  const { root, origin } = setup();
  const fresh = join(root, 'fresh');
  sh(root, 'git', 'clone', '-q', '-b', 'develop', origin, fresh);
  const { out } = harness(fresh, 'next');
  assert.match(out, /T003［評価役］T002 を評価する/);
  assert.match(out, /対象: T002 の提出 [0-9a-f]{7,}（origin\/develop に取り込み済み） ファイル: reports\/snapshot\.md/);
});

test('ケース8: 2件目の改善 → 初期導入をやり直さず、前の履歴が残る', () => {
  const { dir, snap } = setup();
  // 1周目を全部終えた状態を作る
  const done = (id, over = {}) => Object.assign(readTasks(dir)[id], over);
  writeReport(dir, { target: 'T002', reviewTask: 'T003', commit: snap, files: 'reports/snapshot.md', verdict: '合格' });
  harness(dir, 'record', 'reports/review-T002.md');
  let t = readTasks(dir);
  writeFileSync(join(dir, 'reports/proposal.md'), '# 提案\n');
  const cp = commit(dir, 'T004');
  for (const id of ['T004', 'T007', 'T008', 'T011']) { t[id].status = 'done'; t[id].evidence.push(`提出: ${cp}（対象: reports/proposal.md）`); }
  for (const id of ['T006', 'T010']) t[id].status = 'done';
  writeTasks(dir, Object.values(t));
  for (const [target, rt] of [['T004', 'T005'], ['T007', null], ['T008', 'T009'], ['T011', null]]) {
    writeReport(dir, { target, reviewTask: rt, commit: cp, files: 'reports/proposal.md', verdict: '合格' });
    harness(dir, 'record', `reports/review-${target}.md`);
  }
  commit(dir, '1周目おわり');
  const before = JSON.parse(readFileSync(join(dir, 'tasks.json'), 'utf8'));
  // 2周目：作者の承認を得て T012・T013 を追加（評価は各タスクの中で行う形）
  t = readTasks(dir);
  t.T012 = T('T012', '[計画役] 2件目の手順', 'todo', ['T010']);
  t.T013 = T('T013', '[実行役] 2件目の実装', 'todo', ['T012']);
  writeTasks(dir, Object.values(t));
  const base = commit(dir, 'T012・T013 を追加');
  let { out } = harness(dir, 'next');
  assert.match(out, /T012［計画役］始められる/);
  assert.doesNotMatch(out, /T00[1-9]|T01[01]/, '1周目のタスクは出てこない（やり直さない）');
  writeFileSync(join(dir, 'reports/plan2.md'), '# 手順2\n');
  const c2 = commit(dir, 'T012 の成果物');
  t = readTasks(dir);
  t.T012.status = 'done';
  t.T012.evidence.push(`提出: ${c2}（対象: reports/plan2.md）`);
  writeTasks(dir, Object.values(t));
  ({ out } = harness(dir, 'next'));
  assert.match(out, /T012［評価役］提出済み・未評価/);
  writeReport(dir, { target: 'T012', commit: c2, files: 'reports/plan2.md', verdict: '合格' });
  harness(dir, 'record', 'reports/review-T012.md');
  ({ out } = harness(dir, 'next'));
  assert.match(out, /T013［実行役］始められる/);
  const c = harness(dir, 'check', '--base', base);
  assert.equal(c.code, 0, c.out);
  const after = readTasks(dir);
  for (const o of before.tasks) for (const e of o.evidence) assert.ok(after[o.id].evidence.includes(e), `${o.id} の履歴が残る`);
  void done;
});

test('check: タスクの削除・内容の書き換え・evidence の削除を見つける', () => {
  const { dir } = setup();
  const base = sh(dir, 'git', 'rev-parse', 'HEAD');
  const t = Object.values(readTasks(dir)).filter((x) => x.id !== 'T011');
  t[0].task = '[human] 書き換えた';
  t[1].evidence = [];
  writeTasks(dir, t);
  const c = harness(dir, 'check', '--base', base);
  assert.equal(c.code, 1);
  assert.match(c.out, /T011: タスクが削除された/);
  assert.match(c.out, /T001: task（内容）が書き換えられた/);
  assert.match(c.out, /T002: evidence の既存の行が消えた/);
});

test('未マージのブランチ（開いているPR）の上の提出も、評価待ちとして出る', () => {
  const { dir } = setup();
  const t = readTasks(dir);
  t.T002.status = 'in_progress';
  writeTasks(dir, Object.values(t));
  commit(dir, 'T002 を差し戻し');
  sh(dir, 'git', 'push', '-q', 'origin', 'develop');
  sh(dir, 'git', 'switch', '-q', '-c', 'feature/T002-fix');
  writeFileSync(join(dir, 'reports/snapshot.md'), '# snapshot v2\n');
  const c = commit(dir, '直した');
  const u = readTasks(dir);
  u.T002.status = 'done';
  u.T002.evidence.push(`提出: ${c}（対象: reports/snapshot.md）`);
  writeTasks(dir, Object.values(u));
  commit(dir, '再提出');
  sh(dir, 'git', 'push', '-q', 'origin', 'feature/T002-fix');
  sh(dir, 'git', 'switch', '-q', 'develop');
  sh(dir, 'git', 'fetch', '-q', 'origin');
  const { out } = harness(dir, 'next');
  assert.match(out, /T003［評価役］T002 を評価する（ブランチ origin\/feature\/T002-fix の上で）/);
});
