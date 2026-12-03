// T19（GAS側）：apps-script/Code.gs を Node の vm で、SpreadsheetApp・LockService・MailApp などの模擬環境に載せて検証する。
// 実際の Google 環境（LockService の排他、Gmail の送信）は TAO のテスト用スプレッドシートで別途確認が必要。
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'Code.gs'), 'utf8');

function makeEnv(opt) {
  const o = opt || {};
  const rows = [];
  const mails = [];
  let lockHeld = 0;
  const sheet = {
    appendRow(v) { rows.push(v.slice()); },
    getLastRow() { return rows.length; },
    setFrozenRows() {},
    getRange(r, c, nr, nc) {
      return {
        createTextFinder(text) { return { matchEntireCell() { return this; }, findNext() { for (let i = r - 1; i < r - 1 + nr; i++) if (String(rows[i][c - 1]) === text) return { getRow: () => i + 1 }; return null; } }; },
        getValue() { return rows[r - 1][c - 1]; },
        setValue(v) { rows[r - 1][c - 1] = v; },
        getValues() { return [rows[r - 1].slice(c - 1, c - 1 + nc)]; }
      };
    }
  };
  const ctx = {
    console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet, insertSheet: () => sheet, getUrl: () => 'https://docs.example/sheet' }), flush() {} },
    LockService: { getScriptLock: () => ({ waitLock() { lockHeld++; }, releaseLock() { lockHeld--; } }) },
    MailApp: { sendEmail(m) { if (o.failTo && m.to === o.failTo()) throw new Error('quota'); mails.push(m); } },
    Utilities: { formatDate: (d) => d.toISOString() },
    ContentService: { createTextOutput: (s) => ({ s, setMimeType() { return JSON.parse(s); } }), MimeType: { JSON: 'json' } }
  };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.doPost = doPost; this.CONFIG = CONFIG; this.safe_ = safe_; this.retryPendingMails = retryPendingMails;', ctx);
  ctx.CONFIG.SECRET = 'secret'; ctx.CONFIG.NOTIFY_EMAIL = 'staff@example.com';
  return { ctx, rows, mails, lock: () => lockHeld };
}
const post = (env, d) => env.ctx.doPost({ postData: { contents: JSON.stringify(d) } });
const DATA = (over) => Object.assign({ secret: 'secret', applicationId: '3f1c2b9e-8d7a-4c3b-9a1e-0f2d3c4b5a69', receivedAt: '2026-12-02T03:00:00Z', consentAt: '2026-12-02T03:00:00Z',
  termsVersion: 'v', priceLabel: '33,000円（税込）', termsItems: ['a'], termsCredit: 'c', spec: 'TAO-BHA-2.0 r1', company: '', industry: '製造業', size: '5〜9人',
  name: '山田', mail: 'taro@example.com', tel: '', message: '', referenceClass: 'B：部分見直し型', domains: [{ id: 'd1', value: 67 }], dependency: '低', gaps: [], summary: 's', answers: { Q1: 'A' } }, over || {});

test('GAS：初回は1行記録し、通知と自動返信を送信', () => {
  const env = makeEnv();
  const r = post(env, DATA());
  assert.deepEqual([r.ok, r.recorded, r.duplicate, r.notify, r.reply], [true, true, false, 'sent', 'sent']);
  assert.equal(env.rows.length, 2); // 見出し＋1行
  assert.equal(env.mails.length, 2);
  assert.ok(!/精密検査/.test(env.mails.map(m => m.subject + m.body).join('')));
  assert.equal(env.lock(), 0);
});

test('T19 GAS：同一申込IDの再送で行は増えず、送信済みのメールは再送しない', () => {
  const env = makeEnv();
  post(env, DATA());
  const r = post(env, DATA());
  assert.equal(r.duplicate, true);
  assert.equal(env.rows.length, 2);
  assert.equal(env.mails.length, 2);
});

test('T19 GAS：自動返信の失敗を記録し、同じIDの再送で失敗した分だけ再送', () => {
  let fail = 'taro@example.com';
  const env = makeEnv({ failTo: () => fail });
  const r1 = post(env, DATA());
  assert.equal(r1.notify, 'sent'); assert.equal(r1.reply, 'failed');
  const hdr = env.rows[0];
  assert.match(String(env.rows[1][hdr.indexOf('自動返信メール')]), /^失敗/);
  fail = null;
  const r2 = post(env, DATA());
  assert.equal(r2.reply, 'sent'); assert.equal(r2.duplicate, true);
  assert.equal(env.mails.filter(m => m.to === 'staff@example.com').length, 1); // 通知は再送しない
  assert.equal(env.rows[1][hdr.indexOf('自動返信メール')], '送信済');
});

test('GAS：秘密値違い・不正IDは記録しない', () => {
  const env = makeEnv();
  assert.equal(post(env, DATA({ secret: 'x' })).error, 'forbidden');
  assert.equal(post(env, DATA({ applicationId: '=1+1' })).error, 'bad_id');
  assert.equal(env.rows.length, 0);
});

test('GAS：数式注入防止（= + - @ タブ・全角も）', () => {
  const env = makeEnv();
  post(env, DATA({ name: '=HYPERLINK("http://x","y")', message: '+cmd', company: '@SUM(A1)', tel: '-1', industry: '＝1' }));
  const hdr = env.rows[0], row = env.rows[1];
  assert.equal(row[hdr.indexOf('お名前')], '\'=HYPERLINK("http://x","y")');
  assert.equal(row[hdr.indexOf('ご相談')], "'+cmd");
  assert.equal(row[hdr.indexOf('会社名')], "'@SUM(A1)");
  assert.equal(row[hdr.indexOf('電話')], "'-1");
  assert.equal(row[hdr.indexOf('業種')], "'＝1");
  assert.equal(env.ctx.safe_('\tx'), "'\tx");
  assert.equal(env.ctx.safe_('普通の文字'), '普通の文字');
  assert.equal(env.ctx.safe_(12), 12);
});
