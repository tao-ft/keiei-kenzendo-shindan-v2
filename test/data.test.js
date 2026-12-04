// 設問定義の整合性：仕様書（design-v2.md）・questions-v2.json・生成ファイル・採点モジュール
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { C } = require('./helpers');

const root = path.join(__dirname, '..');
const json = JSON.parse(fs.readFileSync(path.join(root, 'data', 'questions-v2.json'), 'utf8'));
const md = fs.readFileSync(path.join(root, 'docs', 'design-v2.md'), 'utf8');

test('生成ファイル assessment-data.js が questions-v2.json と一致する', () => {
  execFileSync(process.execPath, [path.join(root, 'scripts', 'build-data.js'), '--check']);
  assert.deepEqual(C.QUESTIONS, json);
});

test('仕様書の全30問（文言・コード・点数）が JSON と一致する', () => {
  const re = /\*\*(Q\d+) (.+?)\*\*\n\n(.+?)\n/g;
  const found = {};
  let m;
  while ((m = re.exec(md))) found[m[1]] = { t: m[2], o: m[3] };
  assert.equal(Object.keys(found).length, 30);
  json.forEach(q => {
    const f = found[q.id];
    assert.ok(f, q.id);
    assert.equal(f.t, q.question, q.id + ' 文言');
    const opts = f.o.split(' / ').map(s => s.trim());
    assert.equal(opts.length, q.options.length, q.id + ' 選択肢数');
    opts.forEach((s, i) => {
      const mm = s.match(/^(\w+)：(.+?)(?:（(\d)点）)?$/);
      assert.equal(mm[1], q.options[i].code, q.id);
      assert.equal(mm[2], q.options[i].label, q.id);
      assert.equal(mm[3] ? Number(mm[3]) : null, q.options[i].points, q.id);
    });
  });
});

test('Q7のAは確認回答どおりに修正されている', () => {
  const a = json.find(q => q.id === 'Q7').options[0];
  assert.equal(a.label, '採算の悪い仕事はない（確認済み）、または目的・期限・上限を管理');
  assert.equal(a.points, 3);
  assert.ok(!md.includes('採算確認済みでない'));
});

test('30問・7領域、A/B/C/D=3/2/1/0（Q10・Q15を除く）、U/Nは点なし', () => {
  assert.equal(json.length, 30);
  const per = {}; json.forEach(q => { per[q.domain] = (per[q.domain] || 0) + 1; });
  assert.deepEqual(per, { 1: 4, 2: 5, 3: 5, 4: 4, 5: 4, 6: 4, 7: 4 });
  json.forEach(q => {
    q.options.forEach(o => {
      if (q.id === 'Q10' || q.id === 'Q15') { assert.equal(o.points, null); return; }
      const exp = { A: 3, B: 2, C: 1, D: 0, U: null, N: null }[o.code];
      assert.equal(o.points, exp, q.id + o.code);
    });
  });
});

test('仕様書に第10章（確認回答）と変更履歴がある', () => {
  assert.ok(md.includes('## 10. 追加・修正仕様'));
  assert.ok(md.includes('## 11. 変更履歴'));
  assert.ok(md.includes('TAO-BHA-2.0 r1'));
  assert.ok(md.includes('## 12. 追加・修正仕様（r2）'));
  assert.ok(md.includes('TAO-BHA-2.0 r2'));
  assert.ok(md.includes('## 13. 表示の変更（r3）'));
  assert.ok(md.includes('## 14. 経営基盤のバランスとAI所見の再設計（r3）'));
  assert.equal(C.SPEC_VERSION, 'TAO-BHA-2.0 r3');
});

test('健全度診断所見・副題の文言が確認回答どおり', () => {
  assert.equal(C.GRADE_HEADING, '健全度診断所見'); // r3：〇〇型の名称は廃止
  assert.equal(C.GRADES.C.text, '経営の継続や成長を支える仕組みについて、優先的に確認したい領域が見つかりました。');
  assert.equal(C.GRADES.HOLD.label, '判定保留');
  assert.match(C.GRADE_NOTE, /企業の優劣、財務健全性、将来の業績を判定するものではありません/);
  assert.equal(C.DMAP.d6.sub, '経営判断に必要な数字を把握し、活用できているか');
  assert.equal(C.DMAP.d7.sub, '時代が変わっても、新たな顧客価値を生み出せるか');
});

test('画面・APIに医療的表現（精密検査・治療）や旧版の保存キーが残っていない', () => {
  const files = ['public/index.html', 'public/assessment-core.js', 'api/apply.js', 'api/insight.js', 'api/_lib/common.js', 'apps-script/Code.gs'];
  files.forEach(f => {
    const s = fs.readFileSync(path.join(root, f), 'utf8');
    assert.ok(!/精密検査|治療/.test(s), f);
  });
  const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  assert.ok(!/localStorage\.(getItem|setItem)\(['"]keiei-saigensei-v1/.test(html));
  assert.ok(!/https?:\/\/(?!challenges\.cloudflare\.com)[a-z]/i.test(html.replace(/https:\/\/challenges\.cloudflare\.com[^'"`\s]*/g, '')), '外部URLは Turnstile 以外に含めない');
});

test('r3最終調整 関連する無料診断の説明文が指示どおり', () => {
  const html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  ['なぜ、いつまでも自分がやらなければならないのか？',
   '社員への指示や確認、手直し、調整など、日常の当たり前になっている出来事から、組織の自律性を妨げている可能性のある要因に気づくための診断です。',
   '御社ならではの価値は、正しく伝わっているでしょうか？',
   '公開されている企業情報をもとに、自社の強みや思想、顧客に提供する価値がAIにどのように理解されるかを確認する診断です。',
   'いずれも任意の無料診断です。今回の結果の原因を確定するものではありません。'].forEach(t => assert.ok(html.includes(t), t));
});
