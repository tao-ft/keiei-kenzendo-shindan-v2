// T15 境界値：70/40、coverage 75%、依存割合 1/3・2/3、総合 L/m=0.5、四捨五入
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, rep } = require('./helpers');

test('T15 判定閾値：70以上=基盤あり、40以上70未満=確認・改善の余地、40未満=優先確認', () => {
  assert.equal(C.levelOf(70), 'high'); assert.equal(C.levelOf(69), 'mid');
  assert.equal(C.levelOf(40), 'mid'); assert.equal(C.levelOf(39), 'low');
  assert.equal(C.levelOf(100), 'high'); assert.equal(C.levelOf(0), 'low');
});

test('T15 実際の回答で40ちょうど（d2：5問で計6点）は「確認・改善の余地」', () => {
  const d2 = rep({ Q5: 'B', Q6: 'B', Q7: 'B', Q8: 'D', Q9: 'D' }).domains.d2;
  assert.equal(d2.sum, 6); assert.equal(d2.k, 5); assert.equal(d2.score, 40); assert.equal(d2.level, 'mid');
  const d2b = rep({ Q5: 'B', Q6: 'B', Q7: 'C', Q8: 'D', Q9: 'D' }).domains.d2;
  assert.equal(d2b.score, 33); assert.equal(d2b.level, 'low');
});

test('T15 70ちょうどは回答の組み合わせでは生じない（判定関数で確認）／四捨五入は浮動小数と一致', () => {
  for (let k = 1; k <= 5; k++) for (let s = 0; s <= 3 * k; s++) {
    assert.equal(C.roundScore(s, k), Math.round(100 * s / (3 * k)), `s=${s},k=${k}`);
    assert.notEqual(C.roundScore(s, k), 70);
  }
});

test('T15 coverage：0.75ちょうどは判定、0.75未満は保留', () => {
  assert.equal(rep({ Q1: 'U' }).domains.d1.status, 'judged');              // 3/4
  assert.equal(rep({ Q5: 'U' }).domains.d2.status, 'judged');              // 4/5
  assert.equal(rep({ Q5: 'U', Q6: 'U' }).domains.d2.status, 'hold');       // 3/5=0.6
  const h = rep({ Q1: 'U', Q2: 'U', Q3: 'U', Q4: 'U' }).domains.d1;        // k=0
  assert.equal(h.status, 'hold'); assert.equal(h.refScore, null);
});

test('T15 依存割合：1/3ちょうど=中、2/3ちょうど=高、判定可能が75%未満は保留', () => {
  const dep = over => rep(over).dependency;
  // 6項目すべて判定可能
  assert.equal(dep({}).level, 'low');                                                        // 0/6
  assert.equal(dep({ B13: 'C' }).level, 'low');                                              // 1/6
  assert.equal(dep({ B13: 'C', Q13: 'D' }).level, 'mid');                                   // 2/6=1/3
  assert.equal(dep({ B13: 'C', Q13: 'D', Q18: 'D' }).level, 'mid');                         // 3/6
  assert.equal(dep({ B13: 'C', Q13: 'D', Q18: 'D', Q21: 'D' }).level, 'high');              // 4/6=2/3
  // 未把握1件：判定可能5/6≥75% → 判定、2件：4/6<75% → 保留
  assert.equal(dep({ B13: 'U' }).status, 'judged');
  assert.equal(dep({ B13: 'U', Q13: 'U' }).status, 'hold');
  // 一人企業：適用3、未把握1 → 2/3<75% → 保留
  assert.equal(dep({ B3: 'A' }).status, 'judged');
  assert.equal(dep({ B3: 'A', B13: 'U' }).status, 'hold');
  assert.equal(dep({ B3: 'A', B13: 'C' }).level, 'mid');                                    // 1/3
  // Q10=D → Q11自動A → F2非該当
  assert.equal(dep({}).flags.find(f => f.id === 'F2').state, 'no');
});

test('T15 総合：L/m=0.5ちょうどはD、未満でL≥1はC、L=0かつM≥1はB', () => {
  const low = { d1: { Q1: 'D', Q2: 'D', Q3: 'D', Q4: 'D' }, d2: { Q5: 'D', Q6: 'D', Q7: 'D', Q8: 'D', Q9: 'D' }, d6: { Q23: 'D', Q24: 'D', Q25: 'D', Q26: 'D' } };
  const R3 = rep(Object.assign({}, low.d1, low.d2, low.d6));
  assert.equal(R3.overall.m, 6); assert.equal(R3.overall.L, 3); assert.equal(R3.overall.grade, 'D');
  const R2 = rep(Object.assign({}, low.d1, low.d2));
  assert.equal(R2.overall.L, 2); assert.equal(R2.overall.grade, 'C');
  const RB = rep({ Q1: 'B', Q2: 'B', Q3: 'B', Q4: 'B' }); // d1=67
  assert.equal(RB.overall.grade, 'B');
  // 一人企業：m=5 → L=3(0.6)はD、L=2(0.4)はC
  const S3 = rep(Object.assign({ B3: 'A' }, low.d1, low.d2, low.d6));
  assert.equal(S3.overall.m, 5); assert.equal(S3.overall.grade, 'D');
  const S2 = rep(Object.assign({ B3: 'A' }, low.d1, low.d2));
  assert.equal(S2.overall.grade, 'C');
});

test('T15 マトリックスは全対象基盤領域と未来が判定可能な場合のみ', () => {
  assert.equal(rep({ FUT: 'answer', Q1: 'U', Q2: 'U' }).matrix.status, 'hold');
  assert.equal(rep({ FUT: 'answer', Q27: 'U', Q28: 'U' }).matrix.status, 'hold');
  assert.equal(rep({ FUT: 'answer', Q1: 'B', Q2: 'B', Q3: 'B', Q4: 'B' }).matrix.name, '基盤整備型');
  assert.equal(rep({ FUT: 'answer', Q27: 'D', Q28: 'D' }).matrix.name, '未来探索型');
  // Q30=N（Q29=D）は分母から除外し、Q29の0点は残る
  const R = rep({ FUT: 'answer', Q29: 'D' });
  assert.equal(R.future.n, 3); assert.equal(R.future.score, 67);
});
