'use strict';
const C = require('../public/assessment-core.js');

// 基準となる回答（社員あり・全数値3点・未来スキップ）。over で上書きし、null を渡すと未回答にする。
function base(over) {
  const A = Object.assign({
    B2: '製造業', B3: 'C', B8: 'B', B9: 'B', B10: 'A', B11: 'G', B13: 'A', B14: 'B',
    T1: 'B', T2: { genba: 40, eigyo: 30, kanri: 20, keiei: 10 }, FUT: 'skip', Q10: 'D', Q15: ['NONE']
  }, over || {});
  C.QUESTIONS.forEach(function (q) {
    if (Object.prototype.hasOwnProperty.call(A, q.id)) return;
    if (C.FUTURE_QS.indexOf(q.id) >= 0) { if (A.FUT === 'answer') A[q.id] = 'A'; return; }
    if (q.id === 'Q11') { A.Q11 = A.Q10 === 'D' ? 'A' : 'B'; return; }
    A[q.id] = 'A';
  });
  Object.keys(A).forEach(function (k) { if (A[k] === null) delete A[k]; });
  return C.normalize(A);
}
function rep(over) { return C.report(base(over)); }

// テスト用の擬似 req/res
function mockRes() {
  return {
    statusCode: 200, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(b) { this.body = b ? JSON.parse(b) : null; }
  };
}
function mockReq(body, opt) {
  const o = opt || {};
  const raw = JSON.stringify(body);
  return {
    method: o.method || 'POST',
    headers: Object.assign({ 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(raw)), 'x-forwarded-for': o.ip || '203.0.113.10' }, o.headers || {}),
    body: o.rawBody !== undefined ? o.rawBody : body
  };
}

module.exports = { C, base, rep, mockReq, mockRes };
