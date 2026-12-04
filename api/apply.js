// 高解像度経営分析の申し込み受付（APPLY_ENABLED=true のときだけ有効）
// サーバーで回答を再計算し、申込ID（UUID）・条件の版・同意日時とともに Google Apps Script へ中継する。
// 環境変数：APPLY_ENABLED、GAS_WEBHOOK_URL、GAS_SECRET
'use strict';
const C = require('../public/assessment-core.js');
const { TERMS, settings, send, readJson, clientIp, ipKey, hit, verifyTurnstile, log } = require('./_lib/common');

const MAX_BODY = 32 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const MAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

function text(v, max) {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string') return null;
  const t = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return t.length > max ? null : t;
}

// スタッフ向けの要約（サーバーで再計算した結果から作る）
function summaryOf(A, R) {
  const L = [];
  const size = C.answerLabel(A, 'B3');
  L.push('【業種・規模】' + A.B2 + '／社長以外' + size);
  L.push('【健全度診断所見】' + (R.overall.grade === 'HOLD' ? '判定保留' : R.overall.grade) + '：' + R.grade.text);
  L.push('【6領域】');
  C.BASE_DOMAINS.forEach(function (d) { L.push('　' + C.domainLine(R.domains[d])); });
  L.push('【未来適応力（参考）】' + (R.future.done ? C.domainLine(R.future) : '未実施') + '／参考マトリクス：' + (R.matrix.status === 'judged' ? R.matrix.name : R.matrix.label));
  L.push('【経営基盤のバランス】' + R.balance.items.map(function (b) { return b.name + '：' + (b.level ? C.BALANCE_LEVELS[b.level].label : { hold: '判定保留', solo: '一人企業のため総合評価なし', partial: '一部対象外' }[b.status]) + (b.average != null && b.status !== 'solo' ? '（平均' + b.average + '点・参考）' : ''); }).join('／'));
  L.push('【社員自律（⑤人材自律力）】' + (R.autonomy.staff.status === 'judged' ? R.autonomy.staff.score + '点・' + C.LEVELS[R.autonomy.staff.level].label : R.autonomy.staff.status === 'na' ? '対象外' : '判定保留'));
  const Dp = R.dependency;
  L.push('【社長依存】' + (Dp.status === 'judged' ? { low: '低', mid: '中', high: '高' }[Dp.level] : '保留') + '（該当' + Dp.hits + '／判定可能' + Dp.determinable + '、対象外' + Dp.na + '・未把握' + Dp.unknown + '）');
  if (R.expertise.show) L.push('【専門性】問13=' + R.expertise.code);
  const T = R.time;
  L.push('【時間】' + (T.hoursKnown ? '週約' + T.hours + '時間、経営' + T.keieiPct + '%（週' + C.fmt1(T.currentHours) + '時間）' : '労働時間不明、経営' + T.keieiPct + '%') + (T.targetPct != null ? '、希望' + T.targetPct + '%' : ''));
  L.push('【確認ポイント】' + (R.gaps.fired.length ? R.gaps.fired.map(function (g) { return g.id + ' ' + g.name; }).join('、') : 'なし'));
  L.push('【未把握】' + (R.unknowns.length ? R.unknowns.map(function (u) { return u.id; }).join('、') : 'なし'));
  L.push('【関心】' + (R.interest ? R.interest.label : '—'));
  return L.join('\n');
}

async function handler(req, res, deps) {
  const d = deps || {};
  const env = d.env || process.env;
  const f = d.fetch || fetch;
  const s = settings(env);
  const b = readJson(req, res, MAX_BODY);
  if (!b) return;
  if (!s.applyEnabled) return send(res, 503, { error: 'not_configured' });
  // 迷惑送信対策：人には見えない欄に値があれば、受け付けたふりをして破棄
  if (b.hp) return send(res, 200, { ok: true, recorded: true, reply: 'sent', applicationId: typeof b.applicationId === 'string' ? b.applicationId.slice(0, 36) : '' });
  if (b.consent !== true) return send(res, 400, { error: 'consent_required' });
  if (b.spec !== C.SPEC_VERSION) return send(res, 400, { error: 'version_mismatch' });
  if (b.termsVersion !== TERMS.version) return send(res, 409, { error: 'terms_changed' });
  if (typeof b.applicationId !== 'string' || !UUID_RE.test(b.applicationId)) return send(res, 400, { error: 'bad_application_id' });

  const c = b.contact && typeof b.contact === 'object' ? b.contact : {};
  const contact = { name: text(c.name, 100), mail: text(c.mail, 200), company: text(c.company, 200), tel: text(c.tel, 50), message: text(c.message, 2000) };
  if (Object.keys(contact).some(function (k) { return contact[k] === null; }) || !contact.name || !MAIL_RE.test(contact.mail) || (contact.tel && !/^[0-9０-９+\-−ー() ]{0,50}$/.test(contact.tel))) return send(res, 400, { error: 'bad_contact' });

  const ip = clientIp(req);
  if (!(await verifyTurnstile(b.turnstileToken, ip, env, f))) return send(res, 403, { error: 'bot_check_failed' });
  try {
    const r1 = await hit('apply:' + ipKey(ip, env), s.applyPerHour, 3600, env, f);
    if (!r1.ok) return send(res, 429, { error: 'rate_limited' });
  } catch (e) { log('rate_store_error'); return send(res, 503, { error: 'not_configured' }); }

  const A = C.normalize(b.answers);
  const errors = C.validate(A);
  if (errors.length) return send(res, 400, { error: 'invalid_answers', fields: errors.map(function (x) { return x.id; }).slice(0, 40) });
  const R = C.report(A);
  const now = new Date().toISOString();
  const payload = {
    secret: env.GAS_SECRET,
    applicationId: b.applicationId,
    receivedAt: now, consentAt: now,
    termsVersion: TERMS.version, priceLabel: TERMS.priceLabel, termsItems: TERMS.items, termsCredit: TERMS.credit,
    spec: C.SPEC_VERSION,
    name: contact.name, mail: contact.mail, company: contact.company, tel: contact.tel, message: contact.message,
    industry: A.B2, size: C.answerLabel(A, 'B3'),
    referenceClass: R.overall.grade === 'HOLD' ? '判定保留' : R.overall.grade,
    domains: C.BASE_DOMAINS.concat(['d7']).map(function (x) { const r = R.domains[x]; return { id: x, name: C.DMAP[x].name, value: r.status === 'judged' ? r.score : r.status === 'hold' ? '保留' : r.status === 'na' ? '対象外' : '未実施' }; }),
    dependency: R.dependency.status === 'judged' ? { low: '低', mid: '中', high: '高' }[R.dependency.level] : '保留',
    gaps: R.gaps.fired.map(function (g) { return g.id + ' ' + g.name; }),
    summary: summaryOf(A, R),
    answers: A
  };
  try {
    const r = await f(env.GAS_WEBHOOK_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), redirect: 'follow' });
    const t = await r.text();
    let j = {}; try { j = JSON.parse(t); } catch (e) { j = {}; }
    if (!r.ok || !j.ok || !j.recorded) { log('gas_error', r.status); return send(res, 502, { error: 'upstream_error' }); }
    return send(res, 200, { ok: true, recorded: true, duplicate: !!j.duplicate, applicationId: b.applicationId, notify: j.notify || 'unknown', reply: j.reply || 'unknown' });
  } catch (e) {
    log('server_error'); return send(res, 500, { error: 'server_error' });
  }
}

module.exports = function (req, res) { return handler(req, res); };
module.exports.handler = handler;
module.exports.summaryOf = summaryOf;
