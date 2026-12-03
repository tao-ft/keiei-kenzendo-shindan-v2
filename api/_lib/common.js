// API共通処理：設定の判定、リクエスト検証、レート制限（Upstash Redis）、ボット対策（Cloudflare Turnstile）
// ログには回答・メールアドレス・鍵を残さない（状態コードと種類だけ）。
'use strict';
const crypto = require('crypto');

/* ---------------- 申込条件（暫定・TAO承認前） ---------------- */
// 料金・条件を変更する場合は version も必ず変更する（申込時に記録される）。
const TERMS = {
  version: '2026-12-02-provisional',
  priceLabel: '33,000円（税込）',
  items: [
    'ご用意いただく基本資料（決算書など）の分析',
    'ヒアリング 90分',
    '分析報告書と報告面談 60分'
  ],
  credit: '報告面談から6か月以内に「企業DNA経営システム」を導入される場合、この料金は導入費用に全額充当します。'
};

/* ---------------- 環境変数 ---------------- */
function settings(env) {
  const e = env || process.env;
  const isTest = e.APP_ENV === 'test';        // 未設定は本番扱い（安全側）
  const redis = !!(e.UPSTASH_REDIS_REST_URL && e.UPSTASH_REDIS_REST_TOKEN);
  const turnstile = !!(e.TURNSTILE_SITE_KEY && e.TURNSTILE_SECRET_KEY);
  const dailyLimit = parseInt(e.AI_DAILY_LIMIT || '', 10);
  const aiBase = !!(e.ANTHROPIC_API_KEY && e.ANTHROPIC_MODEL);
  const applyBase = e.APPLY_ENABLED === 'true' && !!(e.GAS_WEBHOOK_URL && e.GAS_SECRET);
  return {
    isTest: isTest, redis: redis, turnstile: turnstile,
    dailyLimit: dailyLimit > 0 ? dailyLimit : null,
    // 日次上限（AI_DAILY_LIMIT）はテスト環境でも必須（r2：利用料の上限を確実にかけるため）。
    // 本番では共有ストア・ボット対策もそろうまでAI所見を無効にする。
    aiEnabled: aiBase && dailyLimit > 0 && (isTest || (redis && turnstile)),
    // 本番では共有ストア・ボット対策がそろうまで申込を無効にする
    applyEnabled: applyBase && (isTest || (redis && turnstile)),
    aiPerHour: parseInt(e.AI_RATE_PER_HOUR || '5', 10),
    applyPerHour: parseInt(e.APPLY_RATE_PER_HOUR || '3', 10)
  };
}

/* ---------------- リクエスト ---------------- */
function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(obj));
}

// POST・JSON・サイズ上限を確認し、本文（オブジェクト）を返す。不正なら応答して null を返す。
function readJson(req, res, maxBytes) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); send(res, 405, { error: 'method_not_allowed' }); return null; }
  const ct = String(req.headers['content-type'] || '');
  if (ct.indexOf('application/json') !== 0) { send(res, 415, { error: 'unsupported_media_type' }); return null; }
  const len = parseInt(req.headers['content-length'] || '0', 10);
  if (len > maxBytes) { send(res, 413, { error: 'too_large' }); return null; }
  let b = req.body;
  if (typeof b === 'string') { if (b.length > maxBytes) { send(res, 413, { error: 'too_large' }); return null; } try { b = JSON.parse(b); } catch (e) { send(res, 400, { error: 'bad_json' }); return null; } }
  if (!b || typeof b !== 'object' || Array.isArray(b)) { send(res, 400, { error: 'bad_request' }); return null; }
  if (Buffer.byteLength(JSON.stringify(b)) > maxBytes) { send(res, 413, { error: 'too_large' }); return null; }
  return b;
}

function clientIp(req) {
  const xf = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xf || String(req.headers['x-real-ip'] || '') || (req.socket && req.socket.remoteAddress) || 'unknown';
}
// IPはそのまま保存しない（ハッシュ化してレート制限のキーにだけ使う）
function ipKey(ip, env) {
  const salt = (env || process.env).RATE_LIMIT_SALT || 'keiei-health-v2';
  return crypto.createHash('sha256').update(salt + '|' + ip).digest('hex').slice(0, 32);
}

/* ---------------- レート制限 ---------------- */
const memory = new Map(); // テスト環境専用（APP_ENV=test）
async function hit(key, limit, windowSec, env, fetchImpl) {
  const s = settings(env);
  const e = env || process.env;
  const f = fetchImpl || fetch;
  if (s.redis) {
    const k = 'kh2:' + key;
    const r = await f(e.UPSTASH_REDIS_REST_URL.replace(/\/$/, '') + '/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + e.UPSTASH_REDIS_REST_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify([['SET', k, '0', 'EX', String(windowSec), 'NX'], ['INCR', k]])
    });
    if (!r.ok) throw new Error('rate_store_error');
    const j = await r.json();
    const count = Array.isArray(j) && j[1] && typeof j[1].result === 'number' ? j[1].result : NaN;
    if (!isFinite(count)) throw new Error('rate_store_error');
    return { ok: count <= limit, count: count };
  }
  if (!s.isTest) throw new Error('rate_store_missing'); // 本番でメモリ制限は使わない
  const now = Date.now();
  const cur = memory.get(key);
  if (!cur || cur.until < now) { memory.set(key, { n: 1, until: now + windowSec * 1000 }); return { ok: 1 <= limit, count: 1 }; }
  cur.n++;
  return { ok: cur.n <= limit, count: cur.n };
}
function resetMemory() { memory.clear(); }

/* ---------------- ボット対策（Cloudflare Turnstile） ---------------- */
async function verifyTurnstile(token, ip, env, fetchImpl) {
  const s = settings(env);
  const e = env || process.env;
  if (!s.turnstile) return s.isTest; // テスト環境で未設定なら確認を省略。本番では設定必須。
  if (!token || typeof token !== 'string' || token.length > 2048) return false;
  const f = fetchImpl || fetch;
  const body = new URLSearchParams({ secret: e.TURNSTILE_SECRET_KEY, response: token, remoteip: ip });
  try {
    const r = await f('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: body });
    const j = await r.json();
    return !!(j && j.success);
  } catch (err) { return false; }
}

function log(kind, detail) { console.log('[kh2]', kind, detail === undefined ? '' : detail); }

module.exports = { TERMS, settings, send, readJson, clientIp, ipKey, hit, resetMemory, verifyTurnstile, log };
