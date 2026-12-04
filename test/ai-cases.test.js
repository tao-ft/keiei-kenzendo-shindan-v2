// AI所見の確認用10ケースが、固定ルール上で意図した条件・分析視点になっていること（模擬APIで送信内容も確認）
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { C, base } = require('./helpers');
const insight = require('../api/insight.js');
const CASES = require('./fixtures/ai-cases.js');

test('AI確認用の架空企業は10ケース', () => assert.equal(CASES.length, 10));
for (const cs of CASES) {
  test(`AIケース${cs.no}：${cs.name}`, () => {
    const A = base(cs.over);
    assert.deepEqual(C.validate(A), [], 'ケースの回答が有効');
    const R = C.report(A);
    const e = cs.expect;
    if (e.perspective) assert.equal(R.balance.perspective, e.perspective);
    if (e.emotionalAverageAtLeast70) assert.ok(R.balance.items[1].average >= 70 && R.balance.items[1].level !== 'full');
    if (e.d5level) assert.equal(R.domains.d5.level, e.d5level);
    if (e.dependency) assert.equal(R.dependency.level, e.dependency);
    if (e.expertise) assert.equal(R.expertise.code, e.expertise);
    if (e.matrix) assert.equal(R.matrix.key, e.matrix);
    const req = insight.buildRequest(A, 'test-model');
    const user = req.body.messages[0].content;
    assert.ok(!/"Q\d+"|"G\d+"|"S[12]"|"B1"/.test(user), '設問番号・ギャップ番号のキーを送らない');
    assert.equal(JSON.parse(user).perspective.key, R.balance.perspective);
    assert.ok(Buffer.byteLength(user) < 12000, 'AIへの入力が大きすぎない');
  });
}
