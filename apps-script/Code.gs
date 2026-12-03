/**
 * 経営健全度診断 Ver.2.0：高解像度経営分析の申し込み受付（テスト用スプレッドシートで検証してから本番へ）
 * - 申込ID（UUID）で1件1行。同じIDの再送では行を増やさない（LockServiceで同時実行を防止）
 * - 通知メール・自動返信メールの送信状態を別の列で管理し、失敗した分だけ再送できる
 * - 「受付済み」と「メール送信済み」を区別して返す
 * - 先頭が = + - @ などの値は、数式として解釈されないように ' を付けて記録する
 *
 * 旧版（Ver.1.0）のスプレッドシート・Apps Scriptは変更せず、新しいスプレッドシートにこのコードを貼り付けてください。
 */
const CONFIG = {
  SECRET: 'ここに長いランダムな文字列（VercelのGAS_SECRETと同じ値）',
  NOTIFY_EMAIL: 'ここに通知を受け取るメールアドレス',
  SENDER_NAME: 'TAO 経営健全度診断 事務局',
  SIGNATURE: [
    '──────────────────',
    'TAO 経営健全度診断 事務局',
    '（ここに屋号・お名前・連絡先を記入）',
    '──────────────────'
  ].join('\n'),
  SHEET_NAME: '申し込み_v2',
  SERVICE_NAME: '高解像度経営分析 ― 経営構造と自社の可能性を深く知るために ―'
};

const HEADERS = ['申込ID', '受付日時', '同意日時', '条件の版', '料金', '仕様', '会社名', '業種', '規模', 'お名前', 'メール', '電話', 'ご相談',
  '参考分類', '①顧客価値創出力', '②利益創出力', '③業務再現力', '④意思決定力', '⑤人材自律力', '⑥財務管理力', '⑦未来適応力(参考)',
  '社長依存', '確認ポイント', '診断結果要約', '回答データ(JSON)', '通知メール', '自動返信メール', '最終送信試行', '対応状況'];
const COL = {}; HEADERS.forEach(function (h, i) { COL[h] = i + 1; });

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_json' }); }
  if (!d || d.secret !== CONFIG.SECRET) return json_({ ok: false, error: 'forbidden' });
  if (!/^[0-9a-f-]{36}$/.test(String(d.applicationId || ''))) return json_({ ok: false, error: 'bad_id' });

  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (err) { return json_({ ok: false, error: 'busy' }); }
  let row, duplicate = false, sh;
  try {
    sh = sheet_();
    row = findRow_(sh, d.applicationId);
    if (row) duplicate = true;
    else {
      sh.appendRow(rowValues_(d).map(safe_));
      row = sh.getLastRow();
    }
    SpreadsheetApp.flush();
  } catch (err) {
    console.error('record_error');
    return json_({ ok: false, error: 'record_error' });
  } finally {
    lock.releaseLock();
  }
  // 記録後にメール送信（未送信・失敗の分だけ）
  const st = sendPending_(sh, row, d);
  return json_({ ok: true, recorded: true, duplicate: duplicate, applicationId: d.applicationId, notify: st.notify, reply: st.reply });
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) sh = ss.insertSheet(CONFIG.SHEET_NAME);
  if (sh.getLastRow() === 0) { sh.appendRow(HEADERS); sh.setFrozenRows(1); }
  return sh;
}

function findRow_(sh, id) {
  if (sh.getLastRow() < 2) return 0;
  const hit = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(id).matchEntireCell(true).findNext();
  return hit ? hit.getRow() : 0;
}

function rowValues_(d) {
  const tz = 'Asia/Tokyo';
  const fmt = function (iso) { return Utilities.formatDate(new Date(iso || Date.now()), tz, 'yyyy/MM/dd HH:mm:ss'); };
  const dom = {}; (d.domains || []).forEach(function (x) { dom[x.id] = x.value; });
  return [d.applicationId, fmt(d.receivedAt), fmt(d.consentAt), d.termsVersion, d.priceLabel, d.spec, d.company || '', d.industry, d.size,
    d.name, d.mail, d.tel || '', d.message || '', d.referenceClass,
    dom.d1, dom.d2, dom.d3, dom.d4, dom.d5, dom.d6, dom.d7,
    d.dependency, (d.gaps || []).join('、'), d.summary, JSON.stringify(d.answers || {}), '未送信', '未送信', '', '未対応'];
}

// 数式注入防止：先頭が = + - @ タブ 改行（全角を含む）の文字列には ' を付ける
function safe_(v) {
  return (typeof v === 'string' && /^[=+\-@\t\r\n＝＋－＠]/.test(v)) ? "'" + v : v;
}

function sendPending_(sh, row, d) {
  const lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (err) { return { notify: 'busy', reply: 'busy' }; }
  try {
    const out = {};
    const tasks = [
      { col: COL['通知メール'], key: 'notify', fn: function () { sendNotify_(d); } },
      { col: COL['自動返信メール'], key: 'reply', fn: function () { sendReply_(d); } }
    ];
    tasks.forEach(function (t) {
      const cur = String(sh.getRange(row, t.col).getValue());
      if (cur === '送信済') { out[t.key] = 'sent'; return; }
      try { t.fn(); sh.getRange(row, t.col).setValue('送信済'); out[t.key] = 'sent'; }
      catch (err) { sh.getRange(row, t.col).setValue(safe_('失敗：' + String(err && err.message || err).slice(0, 80))); out[t.key] = 'failed'; }
    });
    sh.getRange(row, COL['最終送信試行']).setValue(Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy/MM/dd HH:mm:ss'));
    return out;
  } finally { lock.releaseLock(); }
}

function sendNotify_(d) {
  MailApp.sendEmail({
    to: CONFIG.NOTIFY_EMAIL,
    subject: '【新規申し込み】' + (d.company || '（会社名未入力）') + '（' + d.referenceClass + '）',
    name: CONFIG.SENDER_NAME,
    replyTo: d.mail,
    body: [
      CONFIG.SERVICE_NAME + 'の申し込みがありました。',
      '',
      '申込ID：' + d.applicationId,
      '会社名：' + (d.company || '—') + '（' + d.industry + '／社長以外' + d.size + '）',
      'お名前：' + d.name,
      'メール：' + d.mail,
      '電話：' + (d.tel || '—'),
      'ご相談：' + (d.message || '—'),
      '条件の版：' + d.termsVersion + '（' + d.priceLabel + '）',
      '',
      d.summary,
      '',
      '記録先：' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
    ].join('\n')
  });
}

function sendReply_(d) {
  MailApp.sendEmail({
    to: d.mail,
    subject: '【経営健全度診断】' + '高解像度経営分析のお申し込みを受け付けました',
    name: CONFIG.SENDER_NAME,
    replyTo: CONFIG.NOTIFY_EMAIL,
    body: [
      d.name + ' 様',
      '',
      'このたびは「' + CONFIG.SERVICE_NAME + '」にお申し込みいただき、ありがとうございます。',
      '以下の内容でお申し込みを受け付けました。',
      '',
      '■受付番号',
      d.applicationId,
      '',
      '■お申し込み内容',
      '高解像度経営分析　' + d.priceLabel,
      (d.termsItems || []).map(function (x) { return '・' + x; }).join('\n'),
      '',
      '■今後の流れ',
      '1. 担当者がお申し込み内容を確認し、お支払い方法とヒアリングの日程について、改めてご連絡いたします。',
      '2. ご用意いただく資料も、あわせてご案内いたします。',
      '3. ヒアリングのあと、分析報告書をお届けし、報告面談でご説明します。',
      '',
      d.termsCredit || '',
      '',
      '■今回の診断結果（自己申告にもとづく仮の診断です）',
      d.summary,
      '',
      '※このメールは自動送信です。ご不明な点は、このメールにそのままご返信ください。',
      '',
      CONFIG.SIGNATURE
    ].join('\n')
  });
}

/** 運用用：メールが「失敗」「未送信」の行を探して再送する（Apps Script の画面から実行）
 *  通常の再送は画面の「確認メールを再送する」（同じ申込IDでの再送信）で行われます。
 *  この関数で再送した自動返信には、料金の内訳と充当条件の文面が含まれません。 */
function retryPendingMails() {
  const sh = sheet_();
  const last = sh.getLastRow();
  for (let r = 2; r <= last; r++) {
    const v = sh.getRange(r, 1, 1, HEADERS.length).getValues()[0];
    if (v[COL['通知メール'] - 1] === '送信済' && v[COL['自動返信メール'] - 1] === '送信済') continue;
    const d = {
      applicationId: v[0], termsVersion: v[3], priceLabel: v[4], company: v[6], industry: v[7], size: v[8], name: v[9], mail: v[10], tel: v[11], message: v[12],
      referenceClass: v[13], summary: v[23], termsItems: [], termsCredit: ''
    };
    sendPending_(sh, r, d);
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** 設定確認用：Apps Script の画面でこの関数を実行すると、自分宛てにテストメールが届きます */
function testNotify() {
  MailApp.sendEmail(CONFIG.NOTIFY_EMAIL, '【テスト】経営健全度診断 Ver.2.0 通知設定の確認', 'このメールが届いていれば、通知の設定は完了しています。');
}
