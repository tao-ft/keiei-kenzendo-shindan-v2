// T23 架空ケース（実在企業データなし）：一人企業・職人型・成長型・不振型・組織化型
// 入力・期待値・実測・合否を test-output/t23-cases.json に書き出す。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { C, base } = require('./helpers');

const CASES = [
  { name: '一人企業（社長のみ・専門職）', input: { B2: '専門サービス（士業・コンサルなど）', B3: 'A', B8: 'B', B9: 'B', B10: 'B', B11: 'E', B13: 'B', B14: 'B', T1: 'C', T2: { genba: 60, eigyo: 20, kanri: 15, keiei: 5 }, T3: 20,
      Q1: 'B', Q2: 'C', Q3: 'B', Q5: 'C', Q6: 'B', Q7: 'B', Q8: 'B', Q9: 'C', Q10: 'A', Q11: 'C', Q12: 'C', Q13: 'C', Q14: 'N', Q16: 'C', Q23: 'B', Q24: 'C', Q25: 'C', FUT: 'skip' },
    expect: { d5: 'na', d4k: 1, F4: 'na', F5: 'na', F6: 'na', depApplicable: 3, expertise: 'C', Q26: 'N', interest: ['d3', 'd4'] } },
  { name: '職人型（技能集中・社員少数）', input: { B2: '製造業', B3: 'B', B8: 'B', B9: 'C', B10: 'A', B11: 'C', B13: 'A', B14: 'B', T1: 'D', T2: { genba: 70, eigyo: 10, kanri: 15, keiei: 5 },
      Q1: 'B', Q2: 'B', Q3: 'A', Q4: 'C', Q5: 'C', Q6: 'C', Q7: 'C', Q8: 'C', Q9: 'C', Q10: 'B', Q11: 'C', Q12: 'C', Q13: 'B', Q14: 'B', Q15: ['a', 'b'], Q16: 'C', Q17: 'C', Q18: 'B',
      Q19: 'C', Q20: 'C', Q21: 'C', Q22: 'C', Q23: 'B', Q24: 'B', Q25: 'C', Q26: 'B', FUT: 'answer', Q27: 'B', Q28: 'B', Q29: 'C', Q30: 'D' },
    expect: { expertise: 'B', F3: 'no', grade: 'C', d1level: 'mid' } }, // d1=(2+2+3+1)/12=67
  { name: '成長型（売上・利益増加、未来の確認は弱い）', input: { B2: 'IT・情報通信', B3: 'D', B8: 'A', B9: 'A', B10: 'A', B11: 'F', B13: 'A', B14: 'A', T1: 'C', T2: { genba: 30, eigyo: 30, kanri: 20, keiei: 20 }, T3: 40,
      Q1: 'A', Q2: 'B', Q3: 'A', Q4: 'B', Q5: 'A', Q6: 'A', Q7: 'B', Q8: 'B', Q9: 'B', Q10: 'A', Q11: 'B', Q12: 'B', Q13: 'B', Q14: 'B', Q15: ['a'], Q16: 'B', Q17: 'B', Q18: 'B',
      Q19: 'B', Q20: 'B', Q21: 'B', Q22: 'B', Q23: 'A', Q24: 'B', Q25: 'B', Q26: 'A', FUT: 'answer', Q27: 'C', Q28: 'B', Q29: 'B', Q30: 'C' },
    expect: { gapsInclude: ['G13', 'G14'], grade: 'B', perspective: 'func_high_emo_low' } }, // 機能的①83②80⑥83＝基盤充実、③67
  { name: '不振型（売上・利益減少、財務の見通しが弱い）', input: { B2: '小売業', B3: 'C', B8: 'C', B9: 'C', B10: 'A', B11: 'D', B13: 'C', B14: 'B', T1: 'D', T2: { genba: 60, eigyo: 20, kanri: 15, keiei: 5 },
      Q1: 'C', Q2: 'D', Q3: 'D', Q4: 'D', Q5: 'D', Q6: 'D', Q7: 'D', Q8: 'U', Q9: 'D', Q10: 'C', Q11: 'D', Q12: 'D', Q13: 'D', Q14: 'D', Q15: ['a', 'b', 'c'], Q16: 'D', Q17: 'D', Q18: 'D',
      Q19: 'D', Q20: 'D', Q21: 'D', Q22: 'D', Q23: 'D', Q24: 'D', Q25: 'D', Q26: 'B', FUT: 'skip' },
    expect: { grade: 'D', depLevel: 'high', financeConsult: true, gapsInclude: ['G10', 'S2'], perspective: 'func_low_emo_low' } },
  { name: '組織化型（仕組み・権限・財務が整う）', input: { B2: '建設業', B3: 'E', B8: 'A', B9: 'A', B10: 'A', B11: 'G', B13: 'A', B14: 'A', T1: 'B', T2: { genba: 10, eigyo: 20, kanri: 20, keiei: 50 }, T3: 50,
      FUT: 'answer', Q10: 'D', Q15: ['NONE'] },
    expect: { grade: 'A', matrix: '自律成長準備型', depLevel: 'low', gapsCount: 0 } }
];

const results = [];
for (const cs of CASES) {
  test('T23 ' + cs.name, () => {
    const A = base(cs.input);
    const R = C.report(A);
    const actual = {
      errors: R.errors.length, grade: R.overall.grade, gradeText: R.grade.text,
      domains: Object.fromEntries(C.BASE_DOMAINS.concat(['d7']).map(d => [d, R.domains[d].status === 'judged' ? R.domains[d].score : R.domains[d].status])),
      dependency: R.dependency.status === 'judged' ? R.dependency.level : 'hold', depApplicable: R.dependency.applicable,
      flags: Object.fromEntries(R.dependency.flags.map(f => [f.id, f.state])),
      expertise: R.expertise.show ? R.expertise.code : null, gaps: R.gaps.fired.map(g => g.id), matrix: R.matrix.status === 'judged' ? R.matrix.name : R.matrix.label,
      balance: R.balance.items.map(b => b.name + ':' + (b.level || b.status)), perspective: R.balance.perspective, autonomy: R.autonomy.comparison ? R.autonomy.comparison.dep + '/' + R.autonomy.comparison.staff : null,
      finance: R.finance.notes.map(n => n.kind), interest: R.interest && R.interest.domains
    };
    const checks = [];
    const ck = (label, ok) => { checks.push({ label, ok }); };
    const e = cs.expect;
    ck('入力が有効', actual.errors === 0);
    if (e.d5) ck('d5=' + e.d5, R.domains.d5.status === e.d5);
    if (e.d4k) ck('d4根拠' + e.d4k + '問', R.domains.d4.k === e.d4k);
    ['F3', 'F4', 'F5', 'F6'].forEach(f => { if (e[f]) ck(f + '=' + e[f], actual.flags[f] === e[f]); });
    if (e.depApplicable) ck('依存の適用数=' + e.depApplicable, actual.depApplicable === e.depApplicable);
    if (e.expertise) ck('専門性=' + e.expertise, actual.expertise === e.expertise);
    if (e.Q26) ck('Q26=' + e.Q26, A.Q26 === e.Q26);
    if (e.interest) ck('関心領域', JSON.stringify(actual.interest) === JSON.stringify(e.interest));
    if (e.grade) ck('参考分類=' + e.grade, actual.grade === e.grade);
    if (e.d1level) ck('d1=' + e.d1level, R.domains.d1.level === e.d1level);
    if (e.gapsInclude) ck('ギャップ含む ' + e.gapsInclude.join(','), e.gapsInclude.every(g => actual.gaps.includes(g)));
    if (e.gapsCount !== undefined) ck('ギャップ件数=' + e.gapsCount, actual.gaps.length === e.gapsCount);
    if (e.perspective) ck('AI所見の視点=' + e.perspective, actual.perspective === e.perspective);
    if (e.depLevel) ck('依存=' + e.depLevel, actual.dependency === e.depLevel);
    if (e.financeConsult) ck('専門家相談の案内', actual.finance.includes('consult'));
    if (e.matrix) ck('マトリックス=' + e.matrix, actual.matrix === e.matrix);
    const pass = checks.every(c => c.ok);
    results.push({ name: cs.name, input: cs.input, expected: e, actual, checks, pass });
    checks.forEach(c => assert.ok(c.ok, cs.name + '：' + c.label));
  });
}
test.after(() => {
  const dir = path.join(__dirname, '..', 'test-output');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 't23-cases.json'), JSON.stringify(results, null, 1));
});
