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
  assert.equal(R.gradeHeading, '健全度診断所見');
  assert.match(R.grade.text, /比較的整っている/);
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
  assert.equal(R.overall.status, 'hold'); assert.equal(R.overall.grade, 'HOLD'); assert.equal(R.grade.label, '判定保留');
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
  assert.equal(s.future.status, 'not_done'); assert.equal(s.matrix.status, 'not_done'); assert.equal(s.matrix.label, '未診断');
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
  assert.ok(n.ask && n.check && n.ref);
  assert.equal(n.confirmed, null); // r3：確認ポイントと同じ文章を繰り返さない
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


test('r3 強み候補（6領域・未来）を廃止し、結果・AI入力に含めない', () => {
  const R = rep({ FUT: 'answer' });
  assert.equal(R.strengths, undefined); assert.equal(R.futureStrength, undefined);
  assert.equal(C.STRENGTH, undefined); assert.equal(C.FUTURE_STRENGTH, undefined);
  const s = JSON.stringify(C.buildAIInput(base({ FUT: 'answer' }), R));
  assert.ok(!/strength/i.test(s));
});

test('r3 健全度診断所見：〇〇型の名称を使わず、所見文と領域数を返す', () => {
  const texts = { A: '回答からは、現在の経営を支える仕組みが比較的整っていると考えられます。今後は環境変化への適応についても確認してみましょう。', B: '経営基盤は一定程度整っていますが、一部に確認・改善の余地があります。', C: '経営の継続や成長を支える仕組みについて、優先的に確認したい領域が見つかりました。', D: '複数の経営領域に優先的に確認したい項目があります。それぞれの関連性や背景を確認することをおすすめします。', HOLD: '現時点では判断に必要な情報が不足しています。未把握の項目を確認することから始めましょう。' };
  Object.keys(texts).forEach(k => { assert.equal(C.GRADES[k].text, texts[k]); assert.equal(C.GRADES[k].name, undefined); });
  assert.equal(C.GRADE_HEADING, '健全度診断所見');
  const R = rep({ Q5: 'D', Q6: 'D', Q7: 'D', Q8: 'D', Q9: 'D', Q1: 'B', Q2: 'B', Q3: 'B', Q4: 'B' });
  assert.deepEqual([R.overall.H, R.overall.M, R.overall.L], [4, 1, 1]);
  const S = rep({ B3: 'A', Q23: 'U', Q24: 'U' });
  assert.deepEqual(S.overall.na, ['d5']); assert.deepEqual(S.overall.holds, ['d6']);
});

test('r3 未来適応力のマトリクス：4象限・未診断・判定保留', () => {
  const lowBase = { Q1: 'B', Q2: 'B', Q3: 'B', Q4: 'B' };     // A以外（d1=67）
  const lowFut = { Q27: 'D', Q28: 'D' };                       // 未来 50
  const cases = [
    [{ FUT: 'answer' }, 'HH', '自律成長準備型', 'right-top'],
    [Object.assign({ FUT: 'answer' }, lowBase), 'LH', '基盤整備型', 'left-top'],
    [Object.assign({ FUT: 'answer' }, lowFut), 'HL', '未来探索型', 'right-bottom'],
    [Object.assign({ FUT: 'answer' }, lowBase, lowFut), 'LL', '構造確認型', 'left-bottom']
  ];
  cases.forEach(([over, key, name, pos]) => {
    const M = rep(over).matrix;
    assert.equal(M.status, 'judged'); assert.equal(M.key, key); assert.equal(M.name, name); assert.equal(C.MATRIX[key].pos, pos);
    assert.ok(M.text.length > 20);
  });
  assert.match(C.MATRIX.LL.text, /自社が顧客に提供している価値/);
  assert.equal(rep({ FUT: 'skip' }).matrix.status, 'not_done');
  assert.equal(rep({ FUT: 'answer', Q27: 'U', Q28: 'U' }).matrix.status, 'hold');
  assert.equal(rep({ FUT: 'answer', Q1: 'U', Q2: 'U' }).matrix.status, 'hold');
  // 一人企業：既存仕様どおり、対象の5領域がすべて70以上なら経営基盤「高」
  assert.equal(rep({ B3: 'A', FUT: 'answer' }).matrix.key, 'HH');
});

test('r3 経営基盤のバランス：平均は参考値、評価は各領域の状態で決める', () => {
  // 業務再現力90・意思決定力90・人材自律力40相当でも「基盤充実」にしない
  const R = rep({ Q19: 'C', Q20: 'C', Q21: 'C', Q22: 'B' }); // d5=(1+1+1+2)/12=42
  const emo = R.balance.items[1];
  assert.equal(emo.status, 'judged'); assert.equal(emo.level, 'mid'); assert.ok(emo.average >= 70, '平均' + emo.average);
  assert.deepEqual(emo.flagged.map(f => f.id), ['d5']);
  const low = rep({ Q19: 'D', Q20: 'D', Q21: 'D', Q22: 'D' }).balance.items[1];
  assert.equal(low.level, 'low');
  assert.equal(rep({}).balance.items[0].level, 'full');
  // 判定保留の領域があれば基盤も保留、0点として扱わない
  const hold = rep({ Q23: 'U', Q24: 'U' }).balance.items[0];
  assert.equal(hold.status, 'hold'); assert.deepEqual(hold.holdIds, ['d6']); assert.equal(hold.average, 100); assert.equal(hold.judgedCount, 2);
  // 一人企業：情緒的経営基盤は総合スコアなし、比較もしない
  const solo = rep({ B3: 'A' }).balance;
  assert.equal(solo.items[1].status, 'solo'); assert.equal(solo.items[1].average, null); assert.equal(solo.perspective, 'solo');
  assert.equal(solo.items[0].status, 'judged');
  // AI所見の視点
  assert.equal(rep({}).balance.perspective, 'func_high_emo_high');
  assert.equal(rep({ Q19: 'C', Q20: 'C' }).balance.perspective, 'func_high_emo_low');
  assert.equal(rep({ Q5: 'D', Q6: 'D', Q7: 'C' }).balance.perspective, 'func_low_emo_high'); // d2=7/15=47
  assert.equal(rep({ Q5: 'D', Q6: 'D', Q7: 'C', Q19: 'C', Q20: 'C' }).balance.perspective, 'func_low_emo_low'); // d2=47, d5=67
  assert.equal(rep({ Q12: 'U', Q13: 'U' }).balance.perspective, 'hold');
  // A〜D・マトリクスは変えない
  assert.equal(R.overall.grade, 'B');
});

test('r3 組織の自律性：社長依存×人材自律力の9通り、判定保留・対象外では比較しない', () => {
  const dep = { low: {}, mid: { B13: 'C', Q13: 'D' }, high: { B13: 'C', Q13: 'D', Q18: 'D', Q21: 'D' } };
  const staff = { high: {}, mid: { Q19: 'C', Q20: 'C' }, low: { Q19: 'D', Q20: 'D', Q22: 'D' } };
  const seen = new Set();
  Object.keys(dep).forEach(dk => Object.keys(staff).forEach(sk => {
    const R = rep(Object.assign({}, dep[dk], staff[sk]));
    assert.equal(R.dependency.level, dk, dk + sk); assert.equal(R.domains.d5.level, sk, dk + sk);
    const c = R.autonomy.comparison;
    assert.equal(c.dep, dk); assert.equal(c.staff, sk); assert.equal(c.text, C.AUTONOMY_TEXT[dk][sk]);
    seen.add(c.text);
    assert.ok(!/自律しています|自律している組織です|やりがいがない|浸透していない/.test(c.text));
  }));
  assert.equal(seen.size, 9);
  assert.equal(C.AUTONOMY_TEXT.low.mid, '社長への依存傾向は低いものの、社員の自律を支える経営基盤には確認・改善の余地があります。社員は、決められた仕事を遂行するだけでなく、仕事の目的を理解し、顧客のために自ら考え、判断することができているでしょうか。');
  // 社長依存が低くても、社員が自律していると断定しない
  assert.match(C.AUTONOMY_TEXT.low.low, /同じとは限りません/);
  // 判定保留・対象外
  assert.equal(rep({ Q19: 'U', Q20: 'U' }).autonomy.comparison, null);
  assert.equal(rep({ B13: 'U', Q13: 'U' }).autonomy.comparison, null);
  const solo = rep({ B3: 'A' }).autonomy;
  assert.equal(solo.staff.status, 'na'); assert.match(solo.staff.reason, /対象外/); assert.equal(solo.comparison, null);
  // 根拠の設問と回答
  const ev = rep({ Q19: 'C' }).autonomy.staff.evidence;
  assert.deepEqual(ev.map(e => e.id), ['Q19', 'Q20', 'Q21', 'Q22']); assert.equal(ev[0].answer, '提案のみ');
});

test('r3 関連する無料診断：固定ルール（判定不能・対象外は該当にしない、一人企業はストレス診断なし）', () => {
  assert.deepEqual(rep({}).related, { stress: false, aiMatching: false });
  assert.equal(rep({ Q19: 'C', Q20: 'C' }).related.stress, true);            // d5<70
  assert.equal(rep({ B13: 'C', Q13: 'D' }).related.stress, true);            // 依存「中」
  assert.equal(rep({ Q19: 'U', Q20: 'U', Q21: 'U' }).related.stress, false);  // d5判定保留は該当にしない
  assert.equal(rep({ B3: 'A', Q12: 'C', Q13: 'D' }).related.stress, false);  // 一人企業
  assert.equal(rep({ Q1: 'C', Q2: 'C' }).related.aiMatching, true);           // d1=8/12=67<70
  assert.equal(rep({ Q4: 'A', Q3: 'C' }).related.aiMatching, true);           // G2
  assert.equal(rep({ Q1: 'U', Q2: 'U' }).related.aiMatching, false);          // d1判定保留
  assert.equal(rep({ Q3: 'C', Q4: 'B', Q6: 'D', Q12: 'U', Q13: 'U' }).related.aiMatching, false); // d1=75、G2非該当、G12は判定不能 → 該当にしない
  assert.equal(rep({ Q3: 'C', Q4: 'B', Q6: 'D' }).related.aiMatching, true); // G12だけが該当
});

test('r3最終調整 組織の自律性の所見：自律の視点を含み、断定しない', () => {
  const T = C.AUTONOMY_TEXT;
  // 社長依存 低×人材自律力 優先確認：決められた仕事の遂行と自律の違いを明確に
  assert.match(T.low.low, /決められた仕事を決められたとおりに進めること/);
  assert.match(T.low.low, /お客様のために自ら考えて判断すること/);
  assert.match(T.low.low, /違いがあります/);
  // 社長依存 高×人材自律力 基盤あり：専門性による必要な判断と、任せられる判断の区別
  assert.match(T.high.high, /高度な専門性が必要で社長が担う必要のある判断と、社員に任せられる判断/);
  // 4つの視点がいずれかの所見に含まれる
  const all = Object.values(T).flatMap(o => Object.values(o)).join('');
  [/仕事の目的を理解/, /お客様の何に役立っているか|お客様にどのような価値を提供しているか/, /自ら考え|自ら判断/, /意味ややりがい|意味を感じられ/].forEach(re => assert.match(all, re));
  // 指示書の文面（低×確認・改善の余地）は維持
  assert.equal(T.low.mid, '社長への依存傾向は低いものの、社員の自律を支える経営基盤には確認・改善の余地があります。社員は、決められた仕事を遂行するだけでなく、仕事の目的を理解し、顧客のために自ら考え、判断することができているでしょうか。');
  // 断定しない
  Object.values(T).flatMap(o => Object.values(o)).forEach(t => assert.ok(!/やりがいがない|やりがいを感じていません|自律しています|理解していません|浸透していない/.test(t), t));
});
