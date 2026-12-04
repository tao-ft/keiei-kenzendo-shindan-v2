// T14 認識のズレ・構造パターン 全16件：真・偽・判定不能（U/N/未回答）と、全件表示・順序
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, rep } = require('./helpers');

const FUT = { FUT: 'answer' };
const d3low = { Q10: 'A', Q11: 'D', Q12: 'D', Q13: 'D', Q14: 'D' };
// t=該当、f=非該当（条件不成立が確定）、u=判定不能（未把握・判定保留）、n=対象外（N・未来未実施）
const CASES = {
  G1: { t: [{ Q16: 'A', Q18: 'C' }, { Q16: 'B', Q18: 'D' }], f: [{ Q16: 'C', Q18: 'C' }, { Q16: 'A', Q18: 'B' }, { Q16: 'C', Q18: 'U' }], u: [{ Q16: 'U', Q18: 'C' }, { Q16: 'A', Q18: 'U' }], n: [{ Q16: 'A', Q18: 'N' }, { B3: 'A' }] },
  G2: { t: [{ Q4: 'A', Q3: 'C' }, { Q4: 'A', Q3: 'D' }], f: [{ Q4: 'B', Q3: 'C' }, { Q4: 'A', Q3: 'B' }], u: [{ Q4: 'U', Q3: 'D' }], n: [{ Q4: 'A', Q3: 'N' }, { B3: 'A', Q3: 'C' }] },
  G3: { t: [{ Q5: 'A', Q8: 'U' }, { Q5: 'B', Q8: 'C' }, { Q5: 'A', Q8: 'D' }], f: [{ Q5: 'C', Q8: 'D' }, { Q5: 'A', Q8: 'B' }, { Q5: 'D', Q8: 'N' }], u: [{ Q5: 'U', Q8: 'C' }], n: [{ Q5: 'A', Q8: 'N' }] },
  G4: { t: [{ Q7: 'A', Q5: 'C' }, { Q7: 'A', Q5: 'D' }], f: [{ Q7: 'B', Q5: 'D' }, { Q7: 'A', Q5: 'B' }], u: [{ Q7: 'U', Q5: 'C' }, { Q7: 'A', Q5: 'U' }], n: [] },
  G5: { t: [{ Q20: 'A', Q15: ['a', 'b', 'c'] }, { Q20: 'A', Q15: ['a', 'b', 'c', 'd'] }], f: [{ Q20: 'A', Q15: ['a', 'b'] }, { Q20: 'B', Q15: ['a', 'b', 'c'] }, { Q20: 'A', Q15: ['NONE'] }, { Q20: 'B', Q15: ['U'] }], u: [{ Q20: 'A', Q15: ['U'] }, { Q20: 'U', Q15: ['a', 'b', 'c'] }], n: [{ B3: 'A' }] },
  G6: { t: [{ Q21: 'A', Q10: 'A', Q11: 'D' }], f: [{ Q21: 'B', Q10: 'A', Q11: 'D' }, { Q21: 'A', Q10: 'A', Q11: 'C' }, { Q21: 'A', Q10: 'D' }], u: [{ Q21: 'A', Q10: 'U' }, { Q21: 'U', Q10: 'A', Q11: 'D' }], n: [{ B3: 'A', Q10: 'A', Q11: 'D' }] },
  G7: { t: [{ Q10: 'D', Q13: 'C' }, { Q10: 'D', Q13: 'D' }], f: [{ Q10: 'B', Q11: 'B', Q13: 'C' }, { Q10: 'D', Q13: 'B' }, { Q10: 'U', Q13: 'A' }], u: [{ Q10: 'U', Q13: 'D' }, { Q10: 'D', Q13: 'U' }], n: [] },
  G8: { t: [{ Q12: 'A', Q14: 'C' }, { Q12: 'A', Q14: 'D' }], f: [{ Q12: 'B', Q14: 'D' }, { Q12: 'A', Q14: 'B' }, { Q12: 'C', Q14: 'N' }], u: [{ Q12: 'U', Q14: 'C' }], n: [{ Q12: 'A', Q14: 'N' }] },
  G9: { t: [{ Q22: 'B', Q19: 'D' }, { Q22: 'A', Q19: 'D' }], f: [{ Q22: 'C', Q19: 'D' }, { Q22: 'A', Q19: 'C' }], u: [{ Q22: 'U', Q19: 'D' }], n: [{ Q22: 'A', Q19: 'N' }, { B3: 'A' }] },
  G10: { t: [{ Q26: 'A', Q24: 'C', Q23: 'A' }, { Q26: 'B', Q24: 'U', Q23: 'D' }, { Q26: 'B', Q24: 'D', Q23: 'U' }], f: [{ Q26: 'A', Q24: 'A', Q23: 'B' }, { Q26: 'C', Q24: 'D', Q23: 'D' }, { B10: 'U', Q24: 'A', Q23: 'A' }], u: [{ Q26: 'A', Q24: 'U', Q23: 'A' }, { B10: 'U', Q24: 'D' }], n: [{ B10: 'B', Q24: 'D' }] },
  G11: { t: [Object.assign({ Q28: 'A', Q3: 'C' }, FUT), Object.assign({ Q28: 'B', Q3: 'D' }, FUT)], f: [Object.assign({ Q28: 'C', Q3: 'C' }, FUT), Object.assign({ Q28: 'A', Q3: 'A' }, FUT), { Q3: 'A', FUT: 'skip' }], u: [Object.assign({ Q28: 'U', Q3: 'C' }, FUT)], n: [{ Q3: 'C', FUT: 'skip' }] },
  G12: { t: [{ Q3: 'C', Q6: 'D' }], f: [Object.assign({ Q3: 'C', Q6: 'D' }, d3low), { Q3: 'B', Q6: 'D' }, { Q3: 'B', Q6: 'D', Q12: 'U', Q13: 'U' }], u: [{ Q3: 'U', Q6: 'C' }, { Q3: 'C', Q6: 'D', Q12: 'U', Q13: 'U' }], n: [{ Q3: 'C', Q6: 'N' }] },
  G13: { t: [Object.assign({ B8: 'A', B9: 'A', Q27: 'C' }, FUT)], f: [Object.assign({ B8: 'B', B9: 'A', Q27: 'C' }, FUT), Object.assign({ B8: 'A', B9: 'A', Q27: 'B' }, FUT), { B8: 'B', FUT: 'skip' }], u: [Object.assign({ B8: 'U', B9: 'A', Q27: 'C' }, FUT), Object.assign({ B8: 'A', B9: 'A', Q27: 'U' }, FUT)], n: [{ B8: 'A', B9: 'A', FUT: 'skip' }] },
  G14: { t: [{ B14: 'A', T3: 30 }], f: [{ B14: 'A', T3: 10 }, { B14: 'A', T3: null }, { B14: 'B', T3: 30 }], u: [{ B14: 'U', T3: 30 }], n: [] },
  S1: { t: [{ B8: 'A', B9: 'B', T1: 'D' }, { B8: 'A', B9: 'C', T1: 'D' }], f: [{ B8: 'A', B9: 'B', T1: 'C' }, { B8: 'A', B9: 'A', T1: 'D' }, { B8: 'C', B9: 'U', T1: 'U' }], u: [{ B8: 'A', B9: 'B', T1: 'U' }, { B8: 'A', B9: 'U', T1: 'D' }], n: [] },
  S2: { t: [{ Q2: 'C', Q6: 'D' }, { Q2: 'D', Q6: 'C' }], f: [{ Q2: 'B', Q6: 'D' }, { Q2: 'C', Q6: 'B' }, { Q2: 'A', Q6: 'N' }], u: [{ Q2: 'U', Q6: 'C' }], n: [{ Q2: 'D', Q6: 'N' }] }
};

test('16件すべてにテストケースがある', () => {
  assert.deepEqual(Object.keys(CASES).sort(), C.GAPS.map(g => g.id).sort());
  assert.equal(C.GAPS.length, 16);
});

for (const id of Object.keys(CASES)) {
  test(`T14 ${id}：該当・非該当・判定不能・対象外`, () => {
    const st = over => { const R = rep(over); assert.deepEqual(R.errors, [], JSON.stringify(over)); return R.gaps.all.find(g => g.id === id).state; };
    CASES[id].t.forEach(o => assert.equal(st(o), true, '真 ' + JSON.stringify(o)));
    CASES[id].f.forEach(o => assert.equal(st(o), false, '偽 ' + JSON.stringify(o)));
    CASES[id].u.forEach(o => assert.equal(st(o), 'unknown', '判定不能 ' + JSON.stringify(o)));
    CASES[id].n.forEach(o => assert.equal(st(o), 'na', '対象外 ' + JSON.stringify(o)));
    const R = rep(CASES[id].t[0]);
    const g = R.gaps.fired.find(x => x.id === id);
    assert.ok(g.evidence.length >= 2 && g.check && g.ask && g.reading && g.hypo, '根拠回答・仮説・問い・次の確認事項');
    assert.notEqual(g.reading, g.hypo, '確認できたことと仮説を区別');
  });
}

test('T14 並び順：優先度1→2→3、同順位はG番号昇順→S番号、上位3件を展開し残りも全件', () => {
  const sorted = C.GAPS.slice().sort((a, b) => a.p - b.p || (a.id[0] === b.id[0] ? Number(a.id.slice(1)) - Number(b.id.slice(1)) : a.id[0] === 'G' ? -1 : 1)).map(g => g.id);
  assert.deepEqual(sorted, ['G3', 'G5', 'G6', 'G1', 'G4', 'G7', 'G10', 'G12', 'G13', 'G14', 'S1', 'S2', 'G2', 'G8', 'G9', 'G11']);
  const R = rep({ Q16: 'A', Q18: 'C', Q4: 'A', Q3: 'C', Q5: 'A', Q8: 'U', Q2: 'C', Q6: 'D', Q22: 'B', Q19: 'D', B8: 'A', B9: 'B', T1: 'D' });
  assert.deepEqual(R.gaps.fired.map(g => g.id), ['G3', 'G1', 'G12', 'S1', 'S2', 'G2', 'G9']);
  assert.deepEqual(R.gaps.top.map(g => g.id), ['G3', 'G1', 'G12']);
  assert.deepEqual(R.gaps.rest.map(g => g.id), ['S1', 'S2', 'G2', 'G9']);
});

test('ギャップの名称・文面に断定的な表現を使わない', () => {
  C.GAPS.forEach(g => {
    const texts = [g.name, g.ask].concat(typeof g.reading === 'string' ? [g.reading, g.check] : Object.values(g.reading).concat(Object.values(g.check)));
    texts.forEach(t => assert.ok(!/つもり|赤字です|倒産|危機/.test(t), g.id + ':' + t));
  });
});

test('r2 G12：業務再現力が判定保留なら判定不能、他の条件で不成立が確定すれば非該当', () => {
  const st = over => rep(over).gaps.all.find(g => g.id === 'G12').state;
  const hold = { Q12: 'U', Q13: 'U' };
  assert.equal(rep(hold).domains.d3.status, 'hold');
  assert.equal(st(Object.assign({ Q3: 'C', Q6: 'D' }, hold)), 'unknown');
  assert.equal(st(Object.assign({ Q3: 'A', Q6: 'D' }, hold)), false);
  assert.equal(st(Object.assign({ Q3: 'C', Q6: 'N' }, hold)), 'na');
  const R = rep(Object.assign({ Q3: 'C', Q6: 'D' }, hold));
  assert.ok(R.gaps.undetermined.some(g => g.id === 'G12'));
});

test('r2 判定不能と対象外を一覧で区別して返す', () => {
  const R = rep({ B3: 'A', Q16: 'U' });
  const un = R.gaps.undetermined.map(g => g.id), na = R.gaps.notApplicable.map(g => g.id);
  assert.ok(un.includes('G1') === false && na.includes('G1')); // Q18=N（一人企業）→ 対象外が優先
  assert.ok(na.includes('G5') && na.includes('G9'));
  // 未来スキップでも、Q3=A・B8=B で条件不成立が確定する G11・G13 は「非該当」（対象外にはしない）
  assert.equal(R.gaps.all.find(g => g.id === 'G11').state, false);
  assert.equal(R.gaps.all.find(g => g.id === 'G13').state, false);
  assert.ok(!un.some(id => na.includes(id)));
  const R2 = rep({ Q24: 'U', Q26: 'A', Q23: 'A' });
  assert.ok(R2.gaps.undetermined.some(g => g.id === 'G10'));
});

test('r2 表示文：経営者を責める・断定する表現がない', () => {
  const texts = [];
  C.GAPS.forEach(g => { [g.reading, g.check, g.ask, C.GAP_HYPO[g.id]].forEach(t => texts.push(...(typeof t === 'string' ? [t] : Object.values(t)))); });
  Object.values(C.AUTONOMY_TEXT).forEach(o => texts.push(...Object.values(o)));
  Object.values(C.MATRIX).forEach(m => texts.push(m.text));
  Object.values(C.GRADES).forEach(g => texts.push(g.text));
  texts.forEach(t => assert.ok(!/すべき|べきです|怠|責任|失敗|問題があります|課題が見られ|未整備です|危機|倒産/.test(t), t));
  Object.values(C.GAP_HYPO).forEach(h => (typeof h === 'string' ? [h] : Object.values(h)).forEach(t => assert.match(t, /可能性|場合も/)));
});
