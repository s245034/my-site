#!/usr/bin/env node
// harness.mjs — ハーネスの「今どこ？」「次は何？」を実物（tasks.json・評価レポート・git）から出す道具。
// 追加パッケージなし（Node.js だけで動く）。
//
//   node scripts/harness.mjs next              次にできる作業を出す（読むだけ。ファイルを変えない）
//   node scripts/harness.mjs check [--base 参照] ルール違反を探す（CI用。違反があれば終了コード1）
//   node scripts/harness.mjs record レポート    評価レポートの判定を tasks.json と progress.md に写す
//
// 共通オプション: --dir フォルダ（既定は今いるフォルダ）、--ref 比べる版（既定は HEAD）

import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : def;
};
const cmd = args[0];
const DIR = opt('--dir', process.cwd());
const REF = opt('--ref', 'HEAD');

// 評価の記録だけのファイル。ここが変わっても「対象が変わった」とは数えない（再評価のくり返しを防ぐ）。
const RECORD_FILES = ['tasks.json', 'progress.md'];
const isRecordFile = (f) => RECORD_FILES.includes(f) || /^reports\/review-[^/]+\.md$/.test(f);

function git(...a) {
  return execFileSync('git', ['-C', DIR, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
}
function gitOk(...a) {
  try { git(...a); return true; } catch { return false; }
}

// src が null なら作業フォルダ、文字列なら git の版（例 origin/feature/T008-x）から読む
function readText(src, path) {
  return src ? git('show', `${src}:${path}`) : readFileSync(join(DIR, path), 'utf8');
}
function loadTasks(text, src = null) {
  return JSON.parse(text ?? readText(src, 'tasks.json'));
}

export function roleOf(task) {
  const m = /^\[([^\]]+)\]/.exec(task.task);
  if (!m) return 'other';
  return { human: 'human', 計画役: 'plan', 実行役: 'exec', 評価役: 'review' }[m[1]] ?? 'other';
}

// evidence の「提出: <commit>（対象: a、b）」の最後の1行
function lastSubmission(task) {
  let sub = null;
  for (const line of task.evidence) {
    const m = /^提出: ([0-9a-f]{7,40})(?:（対象: (.+)）)?/.exec(line);
    if (m) sub = { commit: m[1], files: m[2] ? m[2].split('、').map((s) => s.trim()) : [] };
  }
  return sub;
}

// reports/review-*.md の先頭の「- 項目: 値」を読む
export function parseReport(text) {
  const h = {};
  for (const line of text.split('\n').slice(0, 30)) {
    const m = /^- (評価タスク|対象タスク|対象commit|対象ファイル|条件の版|評価者|判定): (.+)$/.exec(line.trim());
    if (m) h[m[1]] = m[2].trim();
  }
  return h;
}

function loadReports(src = null) {
  let names;
  if (src) names = gitOk('ls-tree', '--name-only', `${src}:reports`) ? git('ls-tree', '--name-only', `${src}:reports`).split('\n') : [];
  else names = existsSync(join(DIR, 'reports')) ? readdirSync(join(DIR, 'reports')) : [];
  return names
    .filter((f) => /^review-.+\.md$/.test(f))
    .map((f) => ({ path: `reports/${f}`, h: parseReport(readText(src, `reports/${f}`)) }))
    .filter((r) => r.h['対象タスク'] && r.h['判定']);
}

// 判定が今も有効か：対象commit から REF までに、対象ファイル（記録用ファイルを除く）が変わっていないか
function isFresh(h, ref = REF) {
  const commit = h['対象commit'];
  if (!commit || !gitOk('cat-file', '-e', `${commit}^{commit}`)) return { ok: false, why: `対象commit ${commit} が見つからない` };
  const files = (h['対象ファイル'] ?? '').split('、').map((s) => s.trim()).filter((f) => f && !isRecordFile(f));
  if (files.length === 0) return { ok: false, why: '対象ファイルが書かれていない' };
  const changed = git('diff', '--name-only', commit, ref, '--', ...files).split('\n').filter(Boolean);
  return changed.length ? { ok: false, why: `判定のあとで変更あり: ${changed.join(', ')}` } : { ok: true };
}

// タスクごとの評価結果（いちばん新しい記録を使う）
function verdictOf(task, reports, ref) {
  // tasks.json に写した「判定:」行の最後のものを優先し、無ければレポートを見る
  let rec = null;
  for (const line of task.evidence) {
    const m = /^判定: (合格|不合格|確認不可) \/ (reports\/[^ ]+) \/ 対象 ([0-9a-f]{7,40})/.exec(line);
    if (m) rec = { v: m[1], path: m[2], commit: m[3] };
  }
  const report = rec ? reports.find((r) => r.path === rec.path) : reports.filter((r) => r.h['対象タスク'] === task.id).at(-1);
  if (!report) return rec ? { v: rec.v, recorded: true, fresh: { ok: false, why: `${rec.path} が無い` } } : null;
  return { v: report.h['判定'], recorded: Boolean(rec), report, fresh: isFresh(report.h, ref) };
}

export function analyze(src = null) {
  const ref = src ?? REF;
  const data = loadTasks(undefined, src);
  const tasks = data.tasks;
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const reports = loadReports(src);
  const info = {};
  for (const t of tasks) info[t.id] = { role: roleOf(t), verdict: verdictOf(t, reports, ref), sub: lastSubmission(t) };

  // 「完了」の意味は役割で変わる
  const complete = (id) => {
    const t = byId[id], i = info[id];
    if (!t || t.status === 'cancelled') return t?.status === 'cancelled';
    if (i.role === 'human') return t.status === 'done'; // 人の作業は、実物の記録（マージ等）を evidence に書いて done
    if (i.role === 'review') return t.status === 'done' && t.dependencies.every((d) => passedFresh(d));
    return t.status === 'done' && passedFresh(id);
  };
  // 合格のあとで中身が変わっても、次の工程（評価役以外の後続タスク）がもう始まっていれば履歴として扱う
  const downstreamStarted = (id) => tasks.some((x) => roleOf(x) !== 'review' && x.status !== 'todo' && x.status !== 'cancelled' &&
    x.dependencies.some((d) => d === id || (roleOf(byId[d] ?? { task: '' }) === 'review' && byId[d].dependencies.includes(id))));
  const passedFresh = (id) => {
    const t = byId[id], v = info[id].verdict;
    return t.passes === true && v?.v === '合格' && (v.fresh.ok || downstreamStarted(id));
  };
  const canStart = (t) => {
    if (info[t.id].role === 'review') return t.dependencies.every((d) => byId[d]?.status === 'done'); // 評価役は「提出済み」で始めてよい
    return t.dependencies.every(complete);
  };

  const items = [];
  for (const t of tasks) {
    const i = info[t.id];
    const v = i.verdict;
    if (t.status === 'cancelled') continue;
    if (complete(t.id)) continue;
    if (i.role === 'review') {
      const targets = t.dependencies.map((d) => byId[d]);
      if (targets.every((x) => x && passedFresh(x.id))) {
        items.push({ id: t.id, kind: 'record', who: '記録（スクリプト）', text: `評価は合格済み。${t.id} の status を done にする（record）` });
      } else if (canStart(t)) {
        const stale = targets.find((x) => info[x.id].verdict?.v === '合格' && !info[x.id].verdict.fresh.ok);
        const failed = targets.find((x) => ['不合格', '確認不可'].includes(info[x.id].verdict?.v) && info[x.id].verdict.fresh.ok);
        if (failed) items.push({ id: t.id, kind: 'wait', who: failed.status === 'done' ? '評価役（証拠がそろったら）' : roleName(info[failed.id].role), text: `${failed.id} は「${info[failed.id].verdict.v}」。${failed.status === 'done' ? '足りない証拠をそろえて再評価' : '直して再提出'}` });
        else items.push({ id: t.id, kind: 'review', who: '評価役', text: `${targets.map((x) => x.id).join(', ')} を評価する${stale ? `（前の合格は無効：${info[stale.id].verdict.fresh.why}）` : ''}`, target: targets.map((x) => ({ id: x.id, sub: info[x.id].sub })) });
      }
      continue;
    }
    if (t.status === 'done') {
      if (i.role === 'human') continue;
      // 提出済みで合格していない
      const hasReviewTask = tasks.some((x) => roleOf(x) === 'review' && x.dependencies.includes(t.id));
      if (v && v.v === '合格' && !v.fresh.ok && !downstreamStarted(t.id)) items.push({ id: t.id, kind: 'review', who: '評価役', text: `合格のあとで中身が変わった（${v.fresh.why}）。再評価が必要`, target: [{ id: t.id, sub: i.sub }] });
      else if (v && v.v === '合格' && !v.recorded) items.push({ id: t.id, kind: 'record', who: '記録（スクリプト）', text: `${v.report.path} の判定を記録する（record）` });
      else if (v && v.v !== '合格' && v.fresh.ok && !v.recorded) items.push({ id: t.id, kind: 'record', who: '記録（スクリプト）', text: `${v.report.path} の判定「${v.v}」を記録する（record）` });
      else if (v && v.v === '確認不可' && v.fresh.ok) items.push({ id: t.id, kind: 'wait', who: '評価役（証拠がそろったら）', text: '確認不可の項目がある。証拠をそろえて再評価' });
      else if (!hasReviewTask && !(v?.v === '合格')) items.push({ id: t.id, kind: 'review', who: '評価役', text: '提出済み・未評価', target: [{ id: t.id, sub: i.sub }] });
      continue;
    }
    if (canStart(t)) {
      const back = v && v.v === '不合格' ? '（差し戻し：評価レポートの指摘を直す）' : '';
      items.push({ id: t.id, kind: i.role === 'human' ? 'human' : 'work', who: roleName(i.role), text: `${t.status === 'in_progress' ? '続きをする' : '始められる'}${back}` });
    }
  }
  return { tasks, info, items, reports, byId, downstreamStarted };
}

function roleName(r) {
  return { human: '作者', plan: '計画役', exec: '実行役', review: '評価役', other: '担当未定' }[r];
}

// 提出commitが develop に入っているか（＝PRはマージ済み。作り直さない）
function whereIs(commit) {
  if (!commit || !gitOk('cat-file', '-e', `${commit}^{commit}`)) return '（このcloneに無い。git fetch が必要）';
  for (const ref of ['origin/develop', 'develop']) {
    if (gitOk('rev-parse', '--verify', ref) && gitOk('merge-base', '--is-ancestor', commit, ref)) return `${ref} に取り込み済み`;
  }
  const br = gitOk('branch', '-r', '--contains', commit) ? git('branch', '-r', '--contains', commit) : '';
  return br ? `未マージ（${br.split('\n')[0].trim()} にある。PRを作り直さない）` : '未マージ・リモートに無い';
}

function cmdNext() {
  const { items, info } = analyze();
  const dirty = gitOk('status', '--porcelain') ? execFileSync('git', ['-C', DIR, 'status', '--porcelain'], { encoding: 'utf8' }).replace(/\n+$/, '') : '';
  const out = [];
  if (dirty) out.push(`! コミットしていない変更があります（前回の続きかもしれない）:\n${dirty.split('\n').map((l) => '    ' + l).join('\n')}`);
  if (items.length === 0) out.push('次にできる作業はありません（全部完了か、作者の判断待ち）。');
  // 優先順：記録 → 評価 → 作者 → 作業
  const order = { record: 0, review: 1, wait: 2, human: 3, work: 4 };
  for (const it of [...items].sort((a, b) => order[a.kind] - order[b.kind] || a.id.localeCompare(b.id))) {
    out.push(`- ${it.id}［${it.who}］${it.text}`);
    for (const tg of it.target ?? []) {
      if (tg.sub) out.push(`    対象: ${tg.id} の提出 ${tg.sub.commit}（${whereIs(tg.sub.commit)}）${tg.sub.files.length ? ' ファイル: ' + tg.sub.files.join('、') : ''}`);
      else out.push(`    対象: ${tg.id}（evidence に「提出: commit」が無い。提出した側が書き足す）`);
    }
  }
  // develop にまだ入っていないブランチ（＝開いているPRの候補）も見る。PRを作り直さないため
  const base = gitOk('rev-parse', '--verify', 'origin/develop') ? 'origin/develop' : null;
  if (base) {
    const branches = git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin/feature/').split('\n').filter(Boolean)
      .filter((b) => !gitOk('merge-base', '--is-ancestor', b, base));
    for (const b of branches) {
      let bi;
      try { bi = analyze(b); } catch { out.push(`- ブランチ ${b}：tasks.json を読めない（作業中）。PRを作り直さない`); continue; }
      const baseItems = new Set(items.map((x) => x.id + x.kind));
      const extra = bi.items.filter((x) => !baseItems.has(x.id + x.kind) && x.kind !== 'work');
      if (extra.length === 0) out.push(`- ブランチ ${b}：未マージ。新しい提出は無い（PRを作り直さない）`);
      for (const it of extra) {
        out.push(`- ${it.id}［${it.who}］${it.text}（ブランチ ${b} の上で）`);
        for (const tg of it.target ?? []) if (tg.sub) out.push(`    対象: ${tg.id} の提出 ${tg.sub.commit}${tg.sub.files.length ? ' ファイル: ' + tg.sub.files.join('、') : ''}`);
        items.push(it);
      }
    }
  }
  const reviews = items.filter((i) => i.kind === 'review');
  if (reviews.length > 1) out.push(`※ 評価待ちが${reviews.length}件。ID の小さい順（依存の早い順）に1件ずつ。`);
  if (reviews.length) out.push('評価役への一文: 「my-siteの未検品の成果物を特定して、対象の版と証拠を確認し、評価だけ進めて。コードは直さないで。」');
  console.log(out.join('\n'));
  void info;
}

function cmdCheck() {
  const errors = [], warns = [];
  const { tasks, info, byId, downstreamStarted } = analyze();
  for (const t of tasks) {
    const i = info[t.id];
    if (t.passes === true) {
      if (i.role === 'human') errors.push(`${t.id}: 人の作業に passes:true は付けない（done だけで完了）`);
      else if (i.role === 'review') errors.push(`${t.id}: 評価役タスクに passes は付けない（判定は対象タスクに付く）`);
      else if (!i.verdict || i.verdict.v !== '合格') errors.push(`${t.id}: passes:true なのに「合格」の評価レポートが無い`);
      else if (!i.verdict.fresh.ok && !downstreamStarted(t.id)) errors.push(`${t.id}: 合格のあとで変更あり（${i.verdict.fresh.why}）。再評価するまで次に進めない`);
    }
    for (const d of t.dependencies) if (!byId[d]) errors.push(`${t.id}: 依存先 ${d} が存在しない`);
  }
  const base = opt('--base');
  if (base) {
    let old;
    try { old = loadTasks(git('show', `${base}:tasks.json`)); } catch { old = null; }
    if (old) {
      const now = Object.fromEntries(tasks.map((t) => [t.id, t]));
      for (const o of old.tasks) {
        const n = now[o.id];
        if (!n) { errors.push(`${o.id}: タスクが削除された（禁止）`); continue; }
        if (n.task !== o.task) errors.push(`${o.id}: task（内容）が書き換えられた（禁止）`);
        if (JSON.stringify(n.dependencies) !== JSON.stringify(o.dependencies)) errors.push(`${o.id}: dependencies が書き換えられた（禁止）`);
        if (!o.evidence.every((e) => n.evidence.includes(e))) errors.push(`${o.id}: evidence の既存の行が消えた（追記だけ可）`);
      }
      const added = tasks.filter((t) => !old.tasks.some((o) => o.id === t.id)).map((t) => t.id);
      if (added.length) warns.push(`タスクが追加された: ${added.join(', ')}（作者の承認が要る）`);
      if (JSON.stringify(old.rules) !== JSON.stringify(loadTasks().rules)) warns.push('tasks.json の rules が変わった（作者の承認が要る）');
    }
  }
  for (const w of warns) console.log('注意: ' + w);
  for (const e of errors) console.log('違反: ' + e);
  console.log(errors.length ? `check: 違反 ${errors.length}件` : 'check: 違反なし');
  process.exitCode = errors.length ? 1 : 0;
}

function cmdRecord() {
  const path = args[1];
  if (!path) throw new Error('使い方: record reports/review-XXXX.md');
  const h = parseReport(readFileSync(join(DIR, path), 'utf8'));
  for (const k of ['対象タスク', '対象commit', '対象ファイル', '条件の版', '判定']) if (!h[k]) throw new Error(`レポートの先頭に「- ${k}: …」が無い`);
  if (!['合格', '不合格', '確認不可'].includes(h['判定'])) throw new Error('判定は 合格／不合格／確認不可 のどれか');
  const text = readFileSync(join(DIR, 'tasks.json'), 'utf8');
  const data = JSON.parse(text);
  const byId = Object.fromEntries(data.tasks.map((t) => [t.id, t]));
  const target = byId[h['対象タスク']];
  if (!target) throw new Error(`対象タスク ${h['対象タスク']} が無い`);
  if (roleOf(target) === 'human' || roleOf(target) === 'review') throw new Error('人の作業と評価役タスクは評価の対象にしない');
  if (target.status !== 'done') throw new Error(`${target.id} は提出済み（done）ではない`);
  const line = `判定: ${h['判定']} / ${path} / 対象 ${h['対象commit']} / 条件 ${h['条件の版']}`;
  if (target.evidence.includes(line)) { console.log('記録済み。変更なし。'); return; }
  target.evidence.push(line);
  target.passes = h['判定'] === '合格';
  if (h['判定'] === '不合格') target.status = 'in_progress'; // 差し戻し
  const rt = h['評価タスク'] && byId[h['評価タスク']];
  if (rt) {
    if (!rt.evidence.includes(line)) rt.evidence.push(line);
    rt.status = 'done'; // 評価を実施した（合否は対象タスクの passes で表す）
  }
  writeFileSync(join(DIR, 'tasks.json'), JSON.stringify(data, null, 2) + '\n');
  const pp = join(DIR, 'progress.md');
  if (existsSync(pp)) {
    const p = readFileSync(pp, 'utf8');
    const day = new Date().toISOString().slice(0, 10);
    const log = `- ${day} ／ ${rt ? rt.id + '→' : ''}${target.id} ／ 判定「${h['判定']}」（${path}、対象 ${h['対象commit']}）`;
    const marker = '## 作業ログ（新しいものが上）\n';
    if (p.includes(marker) && !p.includes(log)) writeFileSync(pp, p.replace(marker, marker + log + '\n'));
  }
  console.log(`記録した: ${target.id} passes=${target.passes} status=${target.status}${rt ? `、${rt.id} status=done` : ''}`);
}

const isMain = import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('harness.mjs');
if (isMain) {
  try {
    if (cmd === 'next') cmdNext();
    else if (cmd === 'check') cmdCheck();
    else if (cmd === 'record') cmdRecord();
    else console.log('使い方: node scripts/harness.mjs next | check [--base 参照] | record reports/review-XXXX.md');
  } catch (e) {
    console.error('エラー: ' + e.message);
    process.exitCode = 2;
  }
}
