// r3 の採点結果が r2 と一致することの確認（ランダムに作った有効な回答 3,000 件＋境界ケース）
// 比較対象：6領域と未来の点数・状態、A〜D判定、マトリクスの分類、社長依存、ギャップ16件の状態と並び順
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C3 = require('../public/assessment-core.js');
const C2 = require('./fixtures/r2-reference/assessment-core.js');

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }
function randomAnswers(r) {
  const A = {
    B2: pick(r, C3.INDUSTRIES), B3: pick(r, ['A', 'B', 'C', 'D', 'E', 'F']), B8: pick(r, ['A', 'B', 'C', 'U']), B9: pick(r, ['A', 'B', 'C', 'U']),
    B10: pick(r, ['A', 'B', 'U']), B11: pick(r, ['A', 'B', 'C', 'D', 'E', 'F', 'G']), B13: pick(r, ['A', 'B', 'C', 'U']), B14: pick(r, ['A', 'B', 'U']),
    T1: pick(r, ['A', 'B', 'C', 'D', 'U']), FUT: pick(r, ['answer', 'skip'])
  };
  const a = Math.floor(r() * 101), b = Math.floor(r() * (101 - a)), c = Math.floor(r() * (101 - a - b));
  A.T2 = { genba: a, eigyo: b, kanri: c, keiei: 100 - a - b - c };
  if (r() < 0.6) A.T3 = Math.floor(r() * 101);
  // 「分からない」を多めにする回と少なめにする回を混ぜる
  const uRate = pick(r, [0, 0.05, 0.2, 0.5]);
  const highBias = r() < 0.25; // 高得点寄りのケースも混ぜる（A判定を含めるため）
  C3.QUESTIONS.forEach(q => {
    if (q.id === 'Q15') {
      const x = r();
      A.Q15 = x < uRate ? ['U'] : (x < 0.3 || highBias) ? ['NONE'] : ['a', 'b', 'c', 'd'].filter(() => r() < 0.5);
      if (!A.Q15.length) A.Q15 = ['NONE'];
      return;
    }
    let opts = C3.optionsFor(A, q.id).map(o => o.code).filter(c => c !== 'U');
    A[q.id] = r() < uRate ? 'U' : highBias && opts[0] !== undefined && r() < 0.9 ? opts[0] : pick(r, opts);
  });
  return A;
}
function summary(C, A) {
  const R = C.report(A);
  const m = R.matrix;
  return {
    errors: R.errors.length,
    domains: Object.fromEntries(['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'].map(d => [d, [R.domains[d].status, R.domains[d].score === undefined ? null : R.domains[d].score, R.domains[d].level || null]])),
    grade: R.overall.grade, m: R.overall.m, L: R.overall.L, M: R.overall.M,
    matrix: m && (m.status === undefined || m.status === 'judged') ? m.key : null,
    dependency: [R.dependency.status, R.dependency.level, R.dependency.hits, R.dependency.determinable],
    gaps: R.gaps.all.map(g => g.id + ':' + String(g.state)), fired: R.gaps.fired.map(g => g.id),
    flags: R.dependency.flags.map(f => f.state)
  };
}

test('r3 の採点・判定は r2 と一致する（ランダム3,000件）', () => {
  const r = rng(20261203);
  let checked = 0;
  const grades = {};
  for (let i = 0; i < 3000; i++) {
    const raw = randomAnswers(r);
    const A3 = C3.normalize(raw), A2 = C2.normalize(raw);
    if (C3.validate(A3).length) continue;
    const s3 = summary(C3, A3), s2 = summary(C2, A2);
    assert.deepEqual(s3, s2, 'case ' + i + ' ' + JSON.stringify(raw));
    grades[s3.grade] = (grades[s3.grade] || 0) + 1;
    checked++;
  }
  assert.ok(checked > 2500, '有効ケース数 ' + checked);
  ['A', 'B', 'C', 'D', 'HOLD'].forEach(g => assert.ok(grades[g] > 0, 'A〜D・保留のすべてを含む：' + g));
});

test('Q5 は質問文だけが変わり、選択肢・コード・配点は r2 と同じ', () => {
  const q3 = C3.QMAP.Q5, q2 = C2.QMAP.Q5;
  assert.equal(q3.question, '商品・案件・顧客別の粗利を、どの程度把握・活用していますか？');
  assert.equal(q2.question, '商品・案件・顧客別の粗利をどう使っていますか？');
  assert.deepEqual(q3.options, q2.options);
  C3.QUESTIONS.forEach((q, i) => { if (q.id !== 'Q5') assert.deepEqual(q, C2.QUESTIONS[i], q.id); });
});
