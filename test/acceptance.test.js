// 仕様 第9章 受入テスト（採点モジュールで確認できる項目）
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, base, rep } = require('./helpers');

const allD = () => { const o = {}; C.QUESTIONS.forEach(q => { if (q.id !== 'Q10' && q.id !== 'Q15' && q.id !== 'Q11') o[q.id] = 'D'; }); return o; };

test('T01 全適用数値3点 → 6領域100・A、未来全Aなら100', () => {
  const A = base({ B3: 'C', B10: 'A', Q10: 'D', Q15: ['NONE'], FUT: 'answer' });
  assert.equal(A.Q11, 'A');
  const R = C.report(A);
  assert.deepEqual(R.errors, []);
  C.BASE_DOMAINS.forEach(d => { assert.equal(R.domains[d].score, 100, d); assert.equal(R.domains[d].level, 'high'); });
  assert.equal(R.overall.grade, 'A');
  assert.equal(R.grade.name, '経営基盤充実型');
  assert.equal(R.future.score, 100);
  assert.equal(R.matrix.name, '自律成長準備型');
});

test('T02 全数値0点（Q10=A、Q11=D、Q15=a,b,c,d）→ 6領域0・D', () => {
  const R = rep(Object.assign(allD(), { Q10: 'A', Q11: 'D', Q15: ['a', 'b', 'c', 'd'], FUT: 'answer', Q27: 'D', Q28: 'D', Q29: 'D' }));
  assert.deepEqual(R.errors, []);
  C.BASE_DOMAINS.forEach(d => assert.equal(R.domains[d].score, 0, d));
  assert.equal(R.overall.grade, 'D');
  assert.equal(R.future.score, 0);      // Q30は自動N、Q29の0点が残る
  assert.equal(R.future.n, 3);
  assert.equal(R.matrix.name, '構造確認型');
});

test('T03 d1=[3,2,1,U] → 67・coverage75%・確認・改善の余地', () => {
  const d1 = rep({ Q1: 'A', Q2: 'B', Q3: 'C', Q4: 'U' }).domains.d1;
  assert.equal(d1.score, 67); assert.equal(d1.coverage, 0.75); assert.equal(d1.status, 'judged'); assert.equal(d1.level, 'mid');
  assert.equal(d1.unknown, 1); assert.equal(d1.k, 3); assert.equal(d1.n, 4);
});

test('T04 d1=[3,3,U,U] → 参考100・coverage50%・保留、総合保留', () => {
  const R = rep({ Q1: 'A', Q2: 'A', Q3: 'U', Q4: 'U' });
  assert.equal(R.domains.d1.status, 'hold'); assert.equal(R.domains.d1.refScore, 100); assert.equal(R.domains.d1.coverage, 0.5);
  assert.equal(R.overall.status, 'hold'); assert.equal(R.overall.grade, 'HOLD'); assert.equal(R.grade.name, '情報確認型');
});

test('T05 B3=A → 社員関連N、d5対象外、F4〜6対象外、d4はQ16のみで判定（根拠1問）、Q14は自動にしない', () => {
  const A = base({ B3: 'A' });
  ['Q4', 'Q17', 'Q18', 'Q19', 'Q20', 'Q21', 'Q22'].forEach(id => assert.equal(A[id], 'N', id));
  assert.deepEqual(A.Q15, ['N']);
  assert.equal(A.Q14, 'A'); // 10.5：自動Nにしない
  const R = C.report(A);
  assert.deepEqual(R.errors, []);
  assert.equal(R.domains.d5.status, 'na');
  assert.equal(R.domains.d4.k, 1); assert.equal(R.domains.d4.status, 'judged');
  ['F4', 'F5', 'F6'].forEach(id => assert.equal(R.dependency.flags.find(f => f.id === id).state, 'na'));
  assert.equal(R.dependency.applicable, 3);
  assert.ok(C.isVisible(A, 'Q14'));
  assert.equal(C.validate(Object.assign({}, A, { Q14: 'N' })).length, 0); // 回答者がNを選べる
});

test('T06 B10=B → Q26=N、d6満点9 / B10=U → Q26=U', () => {
  const R = rep({ B10: 'B' });
  assert.equal(R.domains.d6.n, 3); assert.equal(R.domains.d6.sum, 9); assert.equal(R.domains.d6.score, 100);
  assert.equal(base({ B10: 'U' }).Q26, 'U');
});

test('T07 Q10=D→A：Q11の自動Aを消去し再回答必須、手動のAは選択不可', () => {
  let r = C.applyAuto({ Q10: 'D' }, []);
  assert.equal(r.answers.Q11, 'A');
  r = C.applyAuto(Object.assign(r.answers, { Q10: 'A' }), r.auto);
  assert.equal(r.answers.Q11, undefined);
  const A = base({ Q10: 'A', Q11: null });
  assert.ok(C.validate(A).some(e => e.id === 'Q11' && e.error === 'required'));
  assert.ok(C.validate(Object.assign({}, A, { Q11: 'A' })).some(e => e.id === 'Q11' && e.error === 'invalid'));
  assert.ok(!C.optionsFor(A, 'Q11').some(o => o.code === 'A'));
  assert.equal(base({ Q10: 'U' }).Q11, 'U');
});

test('T08 Q15：空配列はエラー、NONEは3点、a,b,cは0点、NONE+aはエラー', () => {
  assert.ok(C.validate(base({ Q15: [] })).some(e => e.id === 'Q15' && e.error === 'required'));
  assert.equal(C.scoreItem(base({ Q15: ['NONE'] }), 'Q15').points, 3);
  assert.equal(C.scoreItem(base({ Q15: ['a', 'b', 'c'] }), 'Q15').points, 0);
  assert.equal(C.scoreItem(base({ Q15: ['a'] }), 'Q15').points, 2);
  assert.equal(C.scoreItem(base({ Q15: ['a', 'b'] }), 'Q15').points, 1);
  assert.equal(C.scoreItem(base({ Q15: ['a', 'b', 'c', 'd'] }), 'Q15').points, 0);
  assert.ok(C.validate(base({ Q15: ['NONE', 'a'] })).some(e => e.id === 'Q15' && e.error === 'exclusive'));
  assert.ok(C.validate(base({ Q15: ['U', 'b'] })).some(e => e.id === 'Q15' && e.error === 'exclusive'));
  assert.equal(C.scoreItem(base({ Q15: ['U'] }), 'Q15').status, 'unknown');
});

test('T09 Q13=C → 専門性を表示、F3は非該当', () => {
  const R = rep({ Q13: 'C' });
  assert.equal(R.expertise.show, true); assert.equal(R.expertise.code, 'C');
  assert.equal(R.dependency.flags.find(f => f.id === 'F3').state, 'no');
  assert.equal(rep({ Q13: 'D' }).dependency.flags.find(f => f.id === 'F3').state, 'hit');
});

test('T10 Q8=U かつ Q5=A → G3発火、未試算と表示、赤字と断定しない', () => {
  const R = rep({ Q5: 'A', Q8: 'U' });
  const g = R.gaps.fired.find(x => x.id === 'G3');
  assert.ok(g);
  assert.match(g.reading, /未試算/);
  [g.reading, g.check, g.ask].forEach(t => assert.ok(!/赤字/.test(t)));
});

test('T11 Q29=D→A：Q30の自動Nを消去', () => {
  let r = C.applyAuto({ FUT: 'answer', Q29: 'D' }, []);
  assert.equal(r.answers.Q30, 'N');
  r = C.applyAuto(Object.assign(r.answers, { Q29: 'A' }), r.auto);
  assert.equal(r.answers.Q30, undefined);
  // 10.4：Q29=U のとき Q30 は表示して回答を求める
  const A = base({ FUT: 'answer', Q29: 'U', Q30: null });
  assert.ok(C.isVisible(A, 'Q30'));
  assert.ok(C.validate(A).some(e => e.id === 'Q30' && e.error === 'required'));
});

test('T12 45時間・経営10%・希望30% → 4.5／13.5／9.0時間、年間432', () => {
  const T = rep({ T1: 'B', T2: { genba: 50, eigyo: 20, kanri: 20, keiei: 10 }, T3: 30 }).time;
  assert.equal(C.fmt1(T.currentHours), '4.5'); assert.equal(C.fmt1(T.targetHours), '13.5');
  assert.equal(C.fmt1(T.shortage), '9.0'); assert.equal(T.annual, 432);
  const U = rep({ T1: 'U', T2: { genba: 50, eigyo: 20, kanri: 20, keiei: 10 }, T3: 30 }).time;
  assert.equal(U.currentHours, undefined); assert.equal(U.ratioGap, 20);
  const N = rep({ T3: null }).time; assert.equal(N.targetPct, null); assert.equal(N.shortage, undefined);
});

test('T13 T2合計99／101はエラー、範囲外・小数もエラー', () => {
  assert.ok(C.validate(base({ T2: { genba: 39, eigyo: 30, kanri: 20, keiei: 10 } })).some(e => e.id === 'T2' && e.error === 'sum'));
  assert.ok(C.validate(base({ T2: { genba: 41, eigyo: 30, kanri: 20, keiei: 10 } })).some(e => e.id === 'T2' && e.error === 'sum'));
  assert.ok(C.validate(base({ T2: { genba: 39.5, eigyo: 30.5, kanri: 20, keiei: 10 } })).some(e => e.id === 'T2' && e.error === 'invalid'));
  assert.ok(C.validate(base({ T2: { genba: 120, eigyo: -20, kanri: 0, keiei: 0 } })).some(e => e.id === 'T2'));
  assert.ok(C.validate(base({ T3: 101 })).some(e => e.id === 'T3'));
});

test('T16 規模変更で隠れ回答を消去／未定義のキーは取り込まない', () => {
  let r = C.applyAuto(Object.assign({}, base({ B3: 'C', Q4: 'B', Q20: 'C' })), []);
  r = C.applyAuto(Object.assign(r.answers, { B3: 'A' }), r.auto);
  assert.equal(r.answers.Q4, 'N'); assert.equal(r.answers.Q20, 'N');
  r = C.applyAuto(Object.assign(r.answers, { B3: 'B' }), r.auto);
  assert.equal(r.answers.Q4, undefined); assert.equal(r.answers.Q20, undefined); // 再回答が必要
  assert.ok(C.validate(r.answers).some(e => e.id === 'Q4'));
  const N = C.normalize(Object.assign({}, base(), { B1: '株式会社テスト', mail: 'a@example.com', scores: { d1: 0 }, Q99: 'A' }));
  ['B1', 'mail', 'scores', 'Q99'].forEach(k => assert.equal(N[k], undefined, k));
});

test('T21 未来をスキップしても本体の結果に影響しない', () => {
  const s = rep({ FUT: 'skip' }), a = rep({ FUT: 'answer', Q27: 'D', Q28: 'D', Q29: 'D' });
  C.BASE_DOMAINS.forEach(d => assert.equal(s.domains[d].score, a.domains[d].score));
  assert.equal(s.overall.grade, a.overall.grade);
  assert.equal(s.future.status, 'not_done'); assert.equal(s.matrix, null);
  // 部分回答は不可（10.3）
  assert.ok(C.validate(base({ FUT: 'answer', Q27: 'A', Q28: null })).some(e => e.id === 'Q28'));
  assert.ok(C.validate(base({ FUT: null })).some(e => e.id === 'FUT'));
  // スキップ時は未来の回答を持たない
  assert.equal(base({ FUT: 'skip', Q27: 'A' }).Q27, undefined);
});

test('T22 不当な減点がない：Q8の説明、価格維持で採算確保Q6=A、長期技能育成Q14=A', () => {
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.match(html, /役員報酬のうち現場労働に相当する分を利益に戻し/);
  assert.match(html, /二重に差し引かないでください/);
  assert.equal(C.QMAP.Q6.options[0].label, '価格・条件を見直すか現行条件で採算を確認');
  assert.equal(C.scoreItem(base({ Q6: 'A' }), 'Q6').points, 3);
  assert.equal(C.scoreItem(base({ Q14: 'A' }), 'Q14').points, 3);
  assert.ok(!C.QMAP.Q14.options.some(o => /年/.test(o.label))); // 習得年数で評価しない
});

test('強み候補（10.2）：70以上を点数順に2件、2件目と同点は含める、3点回答がなければ生成しない', () => {
  // d1=100, d2=93, d3=100 … 2件目と同点（100）が複数
  const R = rep({ Q9: 'B' });
  const ids = R.strengths.map(s => s.domain);
  assert.ok(ids.length >= 2);
  assert.ok(!ids.includes('d2'));
  // 1領域だけ70以上
  const one = rep(Object.assign(allD(), { Q10: 'A', Q11: 'D', Q15: ['a', 'b', 'c', 'd'], Q5: 'A', Q6: 'A', Q7: 'A', Q8: 'A', Q9: 'A' }));
  assert.deepEqual(one.strengths.map(s => s.domain), ['d2']);
  const s = one.strengths[0];
  assert.ok(s.facts.length === 5 && s.meaning.length === 2 && s.further.length === 2);
  assert.match(s.meaning[0], /利益を意識した経営判断/);
  assert.equal(rep(Object.assign(allD(), { Q10: 'A', Q11: 'D', Q15: ['a', 'b', 'c', 'd'] })).strengths.length, 0);
  // Q15 NONE は3点相当として根拠に使える
  const q15 = rep(Object.assign(allD(), { Q10: 'A', Q11: 'D', Q15: ['NONE'], Q16: 'A', Q17: 'A', Q18: 'A' }));
  assert.ok(q15.strengths[0].facts.some(f => f.id === 'Q15'));
});

test('資金に関する案内（10.8）：B11=Dだけでは懸念と判断しない', () => {
  const onlyInterest = rep({ B11: 'D' });
  assert.equal(onlyInterest.finance.notes.length, 0);
  assert.equal(onlyInterest.nextActions[0].title, '⑥財務管理力'); // 資金管理の確認事項を先頭に
  assert.ok(rep({ Q24: 'C' }).finance.notes.some(n => n.kind === 'consult'));
  assert.ok(rep({ Q24: 'U' }).finance.notes.some(n => n.kind === 'info'));
  const low = rep({ Q23: 'D', Q24: 'D', Q25: 'D', Q26: 'D' });
  assert.ok(low.finance.notes.some(n => n.kind === 'consult'));
  const hold = rep({ Q23: 'U', Q24: 'U', Q25: 'A', Q26: 'A' });
  assert.equal(hold.domains.d6.status, 'hold');
  assert.equal(hold.finance.notes.length, 1); assert.equal(hold.finance.notes[0].kind, 'info');
  const both = rep({ Q24: 'D', Q23: 'U', Q25: 'U' }); // Q24=D かつ d6保留 → 併記
  assert.deepEqual(both.finance.notes.map(n => n.kind), ['consult', 'info']);
  [onlyInterest, low, both].forEach(R => R.finance.notes.forEach(n => assert.ok(!/危機です|資金不足です/.test(n.text))));
});

test('次の行動（10.9）：3段構成、ギャップがない場合は未把握・未来・関心から', () => {
  const R = rep({ Q16: 'A', Q18: 'C' });
  const n = R.nextActions.find(x => x.basis === 'G1');
  assert.ok(n.confirmed && n.ask && n.check);
  const none = rep({ Q1: 'U', B11: 'B' });
  assert.equal(none.gaps.fired.length, 0);
  const kinds = none.nextActions.map(x => x.kind);
  assert.ok(kinds.includes('unknown')); assert.ok(kinds.includes('future'));
  assert.ok(none.nextActions.some(x => x.title === '②利益創出力'));
});

test('関心の対応（第7章）：C=d5（単独はd3）、E=d3/d4、F=d7、G=なし', () => {
  assert.deepEqual(rep({ B11: 'C' }).interest.domains, ['d5']);
  assert.deepEqual(rep({ B11: 'C', B3: 'A' }).interest.domains, ['d3']);
  assert.deepEqual(rep({ B11: 'E' }).interest.domains, ['d3', 'd4']);
  assert.deepEqual(rep({ B11: 'F' }).interest.domains, ['d7']);
  assert.deepEqual(rep({ B11: 'G' }).interest.domains, []);
});

test('基本情報（10.10）：B12は任意・複数・なし排他、B2/B13/B14必須', () => {
  assert.equal(C.validate(base({ B12: ['A', 'C'] })).length, 0);
  assert.equal(C.validate(base({ B12: null })).length, 0);
  assert.ok(C.validate(base({ B12: ['NONE', 'A'] })).some(e => e.id === 'B12' && e.error === 'exclusive'));
  ['B2', 'B13', 'B14', 'B3', 'B8', 'B9', 'B10', 'B11'].forEach(id => assert.ok(C.validate(base({ [id]: null })).some(e => e.id === id), id));
  assert.equal(C.validate(base({ B2: '回答しない', B13: 'U', B14: 'U' })).length, 0);
  assert.equal(C.validate(base({ B4: null })).length, 0);
});

test('r2 未来への取り組みに見られる強み候補：別枠1件、選択順序 Q30→Q29→Q28→Q27', () => {
  const all = rep({ FUT: 'answer' });
  const F = all.futureStrength;
  assert.equal(F.lead, 'Q30');
  assert.deepEqual(F.facts.map(f => f.id), ['Q30', 'Q29', 'Q28', 'Q27']);
  assert.equal(F.meaning.length, 1); assert.equal(F.further.length, 1);
  assert.ok(!all.strengths.some(s => s.domain === 'd7'));         // 6領域の強み候補の順位に含めない
  assert.equal(rep({ FUT: 'answer', Q30: 'B' }).futureStrength.lead, 'Q29');
  assert.equal(rep({ FUT: 'answer', Q30: 'B', Q29: 'B' }).futureStrength.lead, 'Q28'); // 10/12=83
  assert.equal(rep({ FUT: 'answer', Q29: 'D' }).futureStrength, null); // 6/9=67（70未満）
  assert.equal(rep({ FUT: 'answer', Q27: 'U', Q28: 'U' }).futureStrength, null); // 判定保留
  assert.equal(rep({ FUT: 'skip' }).futureStrength, null);
});

test('r2 経営基盤の評価が低くても、未来の強み候補は表示し、否定しない', () => {
  const R = rep(Object.assign(allD(), { Q10: 'A', Q11: 'D', Q15: ['a', 'b', 'c', 'd'], FUT: 'answer', Q27: 'B', Q28: 'A', Q29: 'A', Q30: 'A' }));
  assert.equal(R.overall.grade, 'D');
  assert.equal(R.strengths.length, 0);
  assert.ok(R.futureStrength);
  assert.match(R.futureStrength.note, /経営基盤の評価にかかわらず/);
  assert.equal(R.overall.grade, rep(Object.assign(allD(), { Q10: 'A', Q11: 'D', Q15: ['a', 'b', 'c', 'd'], FUT: 'skip' })).overall.grade); // 総合判定に混ぜない
});
