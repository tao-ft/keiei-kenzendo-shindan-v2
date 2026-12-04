/* ============================================================
   TAO 経営健全度診断 Ver.2.0 採点モジュール（仕様 TAO-BHA-2.0 r3）
   ブラウザ（window.TAOCore）と Node（require）で共用する純粋関数。
   処理順：normalize → validate → score → flags → gaps → report
   採点・判定はすべてこのファイルで行い、画面とサーバーは結果を表示・利用するだけ。
   AIは採点しない。
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./assessment-data.js'));
  else root.TAOCore = factory(root.TAO_QUESTIONS);
})(typeof self !== 'undefined' ? self : this, function (QUESTIONS) {
  'use strict';

  const SPEC_VERSION = 'TAO-BHA-2.0 r3';
  const APP_VERSION = '2.0.4';

  /* ---------------- 設問・基本情報の定義 ---------------- */
  const QMAP = {};
  QUESTIONS.forEach(function (q) { QMAP[q.id] = q; });

  const DOMAINS = [
    { id: 'd1', no: '①', name: '顧客価値創出力', sub: 'なぜ、お客様は御社を選ぶのか' },
    { id: 'd2', no: '②', name: '利益創出力', sub: '提供している価値に見合った利益を得られているか' },
    { id: 'd3', no: '③', name: '業務再現力', sub: '自社の能力を継続・継承できる仕組みがあるか' },
    { id: 'd4', no: '④', name: '意思決定力', sub: '会社としての判断基準が機能しているか' },
    { id: 'd5', no: '⑤', name: '人材自律力', sub: '社員が仕事の目的を理解し、自ら考え行動できるか' },
    { id: 'd6', no: '⑥', name: '財務管理力', sub: '経営判断に必要な数字を把握し、活用できているか' },
    { id: 'd7', no: '⑦', name: '未来適応力', sub: '時代が変わっても、新たな顧客価値を生み出せるか', future: true }
  ];
  DOMAINS.forEach(function (d) {
    d.qs = QUESTIONS.filter(function (q) { return 'd' + q.domain === d.id; }).map(function (q) { return q.id; });
  });
  const DMAP = {};
  DOMAINS.forEach(function (d) { DMAP[d.id] = d; });
  const BASE_DOMAINS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6'];
  const FUTURE_QS = ['Q27', 'Q28', 'Q29', 'Q30'];
  const UNSCORED = { Q10: true };            // Q10は単一選択・無採点（適用数にも含めない）
  const Q15_POINTS = [3, 2, 1, 0, 0];         // Q15：a〜dの選択数 0/1/2/3/4 → 点
  const Q15_ITEMS = ['a', 'b', 'c', 'd'];

  const INDUSTRIES = ['製造業', '建設業', '運輸・物流', '卸売業', '小売業', '飲食・宿泊', '医療・福祉', '美容・生活関連サービス',
    '専門サービス（士業・コンサルなど）', 'IT・情報通信', '不動産', 'その他', '回答しない'];
  const U_LABEL = '分からない・確認できていない';
  const BASIC = [
    { id: 'B1', t: '会社名', type: 'text', optional: true, note: '入力は任意です。この端末の画面とPDFにだけ表示され、保存・送信はしません。' },
    { id: 'B2', t: '業種', type: 'select', o: INDUSTRIES },
    { id: 'B3', t: '社長以外に実際に業務を担う人数', note: '家族・パートを含みます。外注先だけの場合は含めません。', o: [['A', '社長のみ'], ['B', '1〜4人'], ['C', '5〜9人'], ['D', '10〜19人'], ['E', '20〜49人'], ['F', '50人以上']] },
    { id: 'B4', t: '設立からの年数', optional: true, o: [['A', '5年未満'], ['B', '5〜20年未満'], ['C', '20〜50年未満'], ['D', '50年以上']] },
    { id: 'B8', t: '直近3年の売上の傾向', o: [['A', '増加'], ['B', '横ばい'], ['C', '減少'], ['U', '不明・期間不足']] },
    { id: 'B9', t: '直近3年の利益の傾向', o: [['A', '増加'], ['B', '横ばい'], ['C', '減少'], ['U', '不明・期間不足']] },
    { id: 'B10', t: '借入', o: [['A', 'あり'], ['B', 'なし'], ['U', '分からない']] },
    { id: 'B11', t: 'いま最も関心のあること', o: [['A', '売上'], ['B', '利益'], ['C', '人'], ['D', '資金'], ['E', '時間'], ['F', '将来'], ['G', '特になし']] },
    { id: 'B12', t: '新規依頼の主な経路', type: 'multi', optional: true, note: '複数選択可・任意（採点には使いません）。', o: [['A', '社長個人'], ['B', '紹介・既存顧客'], ['C', 'ウェブ'], ['D', '社員'], ['E', 'その他'], ['NONE', 'なし']] },
    { id: 'B13', t: '社長個人の関係がなくても、新規依頼が続くと言える根拠はありますか？', note: '採点には使いません（社長依存の確認に使います）。', o: [['A', 'ある'], ['B', '一部ある'], ['C', 'ない'], ['U', '分からない']] },
    { id: 'B14', t: '経営方針を実行し、その結果を検証する計画はありますか？', note: '採点には使いません。', o: [['A', 'ある'], ['B', 'ない'], ['U', '分からない']] }
  ];
  const BMAP = {};
  BASIC.forEach(function (b) { BMAP[b.id] = b; });

  const HOURS = [['A', '40時間未満', 35], ['B', '40〜50時間未満', 45], ['C', '50〜60時間未満', 55], ['D', '60時間以上', 65], ['U', '分からない', null]];
  const TIME_KEYS = [
    { k: 'genba', n: '現場', d: '製造・施工・配達・施術などの実作業' },
    { k: 'eigyo', n: '営業', d: '顧客対応・見積もり・商談' },
    { k: 'kanri', n: '管理', d: '支払い・承認・勤怠・トラブル処理' },
    { k: 'keiei', n: '経営', d: '顧客価値・事業の方向・人材・投資・将来の計画を考える' }
  ];
  const WEEKS_PER_YEAR = 48; // 年間換算の仮定

  const INTEREST = {
    A: { label: '売上', d: ['d1'] }, B: { label: '利益', d: ['d2'] }, C: { label: '人', d: ['d5'] },
    D: { label: '資金', d: ['d6'] }, E: { label: '時間', d: ['d3', 'd4'] }, F: { label: '将来', d: ['d7'] }, G: { label: '特になし', d: [] }
  };

  const LEVELS = {
    high: { label: '基盤あり', short: '基盤あり' },
    mid: { label: '確認・改善の余地', short: '確認・改善の余地' },
    low: { label: '優先確認', short: '優先確認' }
  };
  const THRESHOLDS = { high: 70, mid: 40, coverage: 0.75 };

  // r3：A〜Dの横の名称（〇〇型）は廃止し、共通の見出し「健全度診断所見」の下に所見文を表示する。
  const GRADE_HEADING = '健全度診断所見';
  const GRADES = {
    A: { label: 'A', text: '回答からは、現在の経営を支える仕組みが比較的整っていると考えられます。今後は環境変化への適応についても確認してみましょう。' },
    B: { label: 'B', text: '経営基盤は一定程度整っていますが、一部に確認・改善の余地があります。' },
    C: { label: 'C', text: '経営の継続や成長を支える仕組みについて、優先的に確認したい領域が見つかりました。' },
    D: { label: 'D', text: '複数の経営領域に優先的に確認したい項目があります。それぞれの関連性や背景を確認することをおすすめします。' },
    HOLD: { label: '判定保留', text: '現時点では判断に必要な情報が不足しています。未把握の項目を確認することから始めましょう。' }
  };
  const GRADE_NOTE = 'A〜Dは現在の経営基盤に関する参考分類であり、企業の優劣、財務健全性、将来の業績を判定するものではありません。';

  // 位置：横軸＝現在の経営基盤（左が低・右が高）、縦軸＝未来適応力（下が低・上が高）
  const MATRIX = {
    LH: { name: '基盤整備型', pos: 'left-top', text: '未来への取り組みを支える経営基盤に確認・改善の余地があります。現在の取り組みを継続できる仕組みについて考えてみましょう。' },
    HH: { name: '自律成長準備型', pos: 'right-top', text: '現在の経営基盤と未来への取り組みが比較的整っていると考えられます。新たな顧客価値の仮説を実際に検証してみましょう。' },
    LL: { name: '構造確認型', pos: 'left-bottom', text: '現在の経営基盤と未来への適応準備の両面に、確認したい項目があります。まずは、自社が顧客に提供している価値と、その価値を生み出している経営の仕組みを整理してみましょう。' },
    HL: { name: '未来探索型', pos: 'right-bottom', text: '現在の経営基盤を生かし、環境変化や新たな顧客価値について探索することをおすすめします。' }
  };

  /* ---------------- 自動分岐 ---------------- */
  const SOLO_N = ['Q4', 'Q15', 'Q17', 'Q18', 'Q19', 'Q20', 'Q21', 'Q22'];
  const AUTO_IDS = SOLO_N.concat(['Q11', 'Q26', 'Q30']);

  // 現在の回答から、自動で決まる設問とその値を返す
  function autoTargets(A) {
    const t = {};
    if (A.B3 === 'A') SOLO_N.forEach(function (id) { t[id] = id === 'Q15' ? ['N'] : 'N'; });
    if (A.B10 === 'B') t.Q26 = 'N';
    else if (A.B10 === 'U') t.Q26 = 'U';
    if (A.Q10 === 'D') t.Q11 = 'A';
    else if (A.Q10 === 'U') t.Q11 = 'U';
    if (A.FUT === 'answer' && A.Q29 === 'D') t.Q30 = 'N';
    return t;
  }

  // 画面用：自動値を設定し、条件が外れた自動値は消去する（消去された設問は再回答が必要）
  function applyAuto(input, prevAuto) {
    const A = clone(input);
    const auto = {};
    (prevAuto || []).forEach(function (id) { auto[id] = true; });
    const t = autoTargets(A);
    AUTO_IDS.forEach(function (id) {
      if (Object.prototype.hasOwnProperty.call(t, id)) { A[id] = clone(t[id]); auto[id] = true; }
      else if (auto[id]) { delete A[id]; delete auto[id]; }
    });
    if (A.FUT !== 'answer') FUTURE_QS.forEach(function (id) { delete A[id]; delete auto[id]; });
    return { answers: A, auto: Object.keys(auto) };
  }

  function isAutoTarget(A, id) { return Object.prototype.hasOwnProperty.call(autoTargets(A), id); }

  // 画面に表示する設問か（自動で決まる設問は表示しない）
  function isVisible(A, id) {
    if (FUTURE_QS.indexOf(id) >= 0 && A.FUT !== 'answer') return false;
    return !isAutoTarget(A, id);
  }

  // 画面に出す選択肢（Q11のAは Q10=D のときの自動値専用なので、手動では選べない）
  function optionsFor(A, id) {
    const q = QMAP[id];
    if (!q) return [];
    return q.options.filter(function (o) { return !(id === 'Q11' && o.code === 'A'); });
  }

  /* ---------------- normalize ---------------- */
  const STR_IDS = ['B2', 'B3', 'B4', 'B8', 'B9', 'B10', 'B11', 'B13', 'B14', 'T1', 'FUT'];
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  function str(v) { return typeof v === 'string' ? v.trim() : (v === null || v === undefined ? undefined : String(v).trim()); }
  function intOrNull(v) {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v) ? Number(v) : NaN);
    return n;
  }
  function canonArray(v, order) {
    if (!Array.isArray(v)) return v === undefined || v === null ? undefined : v; // 型違いは validate でエラー
    const seen = {};
    const out = [];
    v.forEach(function (x) { if (typeof x === 'string' && !seen[x]) { seen[x] = true; out.push(x); } else if (typeof x !== 'string') out.push(x); });
    return out.sort(function (a, b) {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }

  // 許可リストにある項目だけを取り出し、型を整え、自動分岐を確定する。会社名（B1）は含めない。
  function normalize(raw) {
    const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const A = {};
    STR_IDS.forEach(function (id) { const v = str(r[id]); if (v !== undefined && v !== '') A[id] = v; });
    if (r.B12 !== undefined && r.B12 !== null) A.B12 = canonArray(r.B12, ['A', 'B', 'C', 'D', 'E', 'NONE']);
    QUESTIONS.forEach(function (q) {
      if (q.id === 'Q15') { if (r.Q15 !== undefined && r.Q15 !== null) A.Q15 = canonArray(r.Q15, ['a', 'b', 'c', 'd', 'NONE', 'U', 'N']); return; }
      const v = str(r[q.id]); if (v !== undefined && v !== '') A[q.id] = v;
    });
    if (r.T2 && typeof r.T2 === 'object' && !Array.isArray(r.T2)) {
      A.T2 = {};
      TIME_KEYS.forEach(function (x) { A.T2[x.k] = intOrNull(r.T2[x.k]); });
    } else if (r.T2 !== undefined && r.T2 !== null) A.T2 = r.T2;
    const t3 = intOrNull(r.T3);
    if (t3 !== null) A.T3 = t3;
    if (A.FUT !== 'answer') FUTURE_QS.forEach(function (id) { delete A[id]; });
    const t = autoTargets(A);
    Object.keys(t).forEach(function (id) { A[id] = clone(t[id]); });
    return A;
  }

  /* ---------------- validate ---------------- */
  function isInt(n) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n; }

  // 1つの設問の回答が妥当かを返す（null＝妥当、文字列＝エラーの種類）
  function checkQuestion(A, id) {
    const q = QMAP[id];
    const v = A[id];
    const t = autoTargets(A);
    const hasAuto = Object.prototype.hasOwnProperty.call(t, id);
    if (id === 'Q15') {
      if (v === undefined) return 'required';
      if (!Array.isArray(v)) return 'invalid';
      if (v.length === 0) return 'required';
      if (hasAuto) return JSON.stringify(v) === JSON.stringify(t[id]) ? null : 'invalid';
      const allowed = ['a', 'b', 'c', 'd', 'NONE', 'U'];
      if (v.some(function (x) { return allowed.indexOf(x) < 0; })) return 'invalid';
      if ((v.indexOf('NONE') >= 0 || v.indexOf('U') >= 0) && v.length > 1) return 'exclusive';
      return null;
    }
    if (v === undefined) return 'required';
    if (typeof v !== 'string') return 'invalid';
    if (hasAuto) return v === t[id] ? null : 'invalid';
    const codes = q.options.map(function (o) { return o.code; });
    if (codes.indexOf(v) < 0) return 'invalid';
    if (id === 'Q11' && v === 'A') return 'invalid'; // Q10=D以外ではAは選択不可
    return null;
  }

  function validate(A) {
    const errors = [];
    const err = function (id, e) { errors.push({ id: id, error: e }); };
    // 基本情報
    if (!A.B2) err('B2', 'required'); else if (INDUSTRIES.indexOf(A.B2) < 0) err('B2', 'invalid');
    ['B3', 'B8', 'B9', 'B10', 'B11', 'B13', 'B14'].forEach(function (id) {
      const codes = BMAP[id].o.map(function (o) { return o[0]; });
      if (!A[id]) err(id, 'required'); else if (codes.indexOf(A[id]) < 0) err(id, 'invalid');
    });
    if (A.B4 !== undefined && BMAP.B4.o.map(function (o) { return o[0]; }).indexOf(A.B4) < 0) err('B4', 'invalid');
    if (A.B12 !== undefined) {
      const codes = BMAP.B12.o.map(function (o) { return o[0]; });
      if (!Array.isArray(A.B12) || A.B12.some(function (x) { return codes.indexOf(x) < 0; })) err('B12', 'invalid');
      else if (A.B12.indexOf('NONE') >= 0 && A.B12.length > 1) err('B12', 'exclusive');
    }
    // 6領域
    QUESTIONS.forEach(function (q) {
      if (FUTURE_QS.indexOf(q.id) >= 0) return;
      const e = checkQuestion(A, q.id); if (e) err(q.id, e);
    });
    // 時間
    if (!A.T1) err('T1', 'required'); else if (HOURS.map(function (h) { return h[0]; }).indexOf(A.T1) < 0) err('T1', 'invalid');
    if (!A.T2 || typeof A.T2 !== 'object') err('T2', 'required');
    else {
      const ok = TIME_KEYS.every(function (x) { return isInt(A.T2[x.k]) && A.T2[x.k] >= 0 && A.T2[x.k] <= 100; });
      if (!ok) err('T2', 'invalid');
      else if (TIME_KEYS.reduce(function (s, x) { return s + A.T2[x.k]; }, 0) !== 100) err('T2', 'sum');
    }
    if (A.T3 !== undefined && A.T3 !== null && !(isInt(A.T3) && A.T3 >= 0 && A.T3 <= 100)) err('T3', 'invalid');
    // 未来（回答する／まとめてスキップの二択）
    if (A.FUT !== 'answer' && A.FUT !== 'skip') err('FUT', A.FUT ? 'invalid' : 'required');
    else if (A.FUT === 'answer') FUTURE_QS.forEach(function (id) { const e = checkQuestion(A, id); if (e) err(id, e); });
    return errors;
  }

  /* ---------------- score ---------------- */
  // round(100×sum/(3k)) を整数演算で求める（浮動小数の誤差を避ける）
  function roundScore(sum, k) { return Math.floor((200 * sum + 3 * k) / (6 * k)); }
  function levelOf(score) { return score >= THRESHOLDS.high ? 'high' : score >= THRESHOLDS.mid ? 'mid' : 'low'; }

  function q15Count(v) { return Array.isArray(v) ? v.filter(function (x) { return Q15_ITEMS.indexOf(x) >= 0; }).length : 0; }

  // 1問の採点：status は 'scored' | 'unknown' | 'na'
  function scoreItem(A, id) {
    const v = A[id];
    if (id === 'Q15') {
      if (!Array.isArray(v)) return { status: 'missing' };
      if (v[0] === 'N') return { status: 'na' };
      if (v[0] === 'U') return { status: 'unknown' };
      return { status: 'scored', points: Q15_POINTS[q15Count(v)] };
    }
    if (v === undefined) return { status: 'missing' };
    if (v === 'N') return { status: 'na' };
    if (v === 'U') return { status: 'unknown' };
    const o = QMAP[id].options.filter(function (x) { return x.code === v; })[0];
    if (!o || typeof o.points !== 'number') return { status: 'missing' };
    return { status: 'scored', points: o.points };
  }

  function scoreDomain(A, did) {
    const d = DMAP[did];
    let n = 0, k = 0, sum = 0;
    const items = [];
    d.qs.forEach(function (id) {
      if (UNSCORED[id]) return;
      const s = scoreItem(A, id);
      items.push({ id: id, code: A[id], status: s.status, points: s.points });
      if (s.status === 'na' || s.status === 'missing') return;
      n++;
      if (s.status === 'scored') { k++; sum += s.points; }
    });
    const r = { id: did, n: n, k: k, sum: sum, unknown: n - k, items: items, coverage: n ? k / n : null };
    if (n === 0) { r.status = 'na'; r.score = null; r.level = null; return r; }
    r.score = k > 0 ? roundScore(sum, k) : null;
    if (k === 0 || k < THRESHOLDS.coverage * n) { r.status = 'hold'; r.level = null; r.refScore = r.score; return r; }
    r.status = 'judged';
    r.level = levelOf(r.score);
    return r;
  }

  function overallOf(domains) {
    const applicable = BASE_DOMAINS.filter(function (d) { return domains[d].status !== 'na'; });
    const holds = applicable.filter(function (d) { return domains[d].status === 'hold'; });
    const judged = applicable.filter(function (d) { return domains[d].status === 'judged'; });
    const m = judged.length;
    const L = judged.filter(function (d) { return domains[d].level === 'low'; }).length;
    const M = judged.filter(function (d) { return domains[d].level === 'mid'; }).length;
    const o = { m: m, L: L, M: M, H: m - L - M, holds: holds, applicable: applicable, na: BASE_DOMAINS.filter(function (d) { return domains[d].status === 'na'; }) };
    if (holds.length > 0 || m === 0) { o.status = 'hold'; o.grade = 'HOLD'; return o; }
    o.status = 'judged';
    if (L * 2 >= m) o.grade = 'D';
    else if (L >= 1) o.grade = 'C';
    else if (M >= 1) o.grade = 'B';
    else o.grade = 'A';
    return o;
  }

  /* ---------------- 社長依存フラグ（F1〜F6） ---------------- */
  const FLAGS = [
    { id: 'F1', t: '新規依頼が社長個人の関係に依存している可能性', src: 'B13', f: function (A) { return tri(A.B13, function (v) { return v === 'C'; }, true); } },
    { id: 'F2', t: '社長の不在で、短期間（1〜3日）に支障が出る', src: 'Q11', f: function (A) { return tri(A.Q11, function (v) { return v === 'D'; }); } },
    { id: 'F3', t: '日常業務が特定の人に集中し、代替の備えがまだない', src: 'Q13', f: function (A) { return tri(A.Q13, function (v) { return v === 'D'; }); } },
    { id: 'F4', t: '日常的な判断の多く（3項目以上）が社長確認を必要としている', src: 'Q15', f: function (A) {
      const v = A.Q15; if (!Array.isArray(v) || !v.length) return 'unknown';
      if (v[0] === 'N') return 'na'; if (v[0] === 'U') return 'unknown';
      return q15Count(v) >= 3 ? 'hit' : 'no';
    } },
    { id: 'F5', t: '通常の権限内の仕事が、ほぼ毎日社長の判断待ちで止まる', src: 'Q18', f: function (A) { return tri(A.Q18, function (v) { return v === 'D'; }); } },
    { id: 'F6', t: '社長不在時の主要機能の担当が決まっていない', src: 'Q21', f: function (A) { return tri(A.Q21, function (v) { return v === 'D'; }); } }
  ];
  function tri(v, pred) {
    if (v === undefined || v === 'U') return 'unknown';
    if (v === 'N') return 'na';
    return pred(v) ? 'hit' : 'no';
  }

  function dependencyOf(A) {
    const flags = FLAGS.map(function (f) { return { id: f.id, t: f.t, src: f.src, state: f.f(A) }; });
    const na = flags.filter(function (f) { return f.state === 'na'; }).length;
    const unknown = flags.filter(function (f) { return f.state === 'unknown'; }).length;
    const hits = flags.filter(function (f) { return f.state === 'hit'; }).length;
    const applicable = flags.length - na;
    const determinable = applicable - unknown;
    const r = { flags: flags, hits: hits, determinable: determinable, applicable: applicable, unknown: unknown, na: na };
    if (applicable === 0 || determinable === 0 || determinable * 4 < applicable * 3) { r.status = 'hold'; r.level = null; return r; }
    r.status = 'judged';
    r.level = hits * 3 < determinable ? 'low' : hits * 3 < determinable * 2 ? 'mid' : 'high';
    return r;
  }

  /* ---------------- 専門性（Q13=B/C） ---------------- */
  function expertiseOf(A) {
    if (A.Q13 === 'B') return { show: true, code: 'B', text: '高度な専門性が特定の人に集中しており、継承・代替策を実施中との回答です。専門性は御社の顧客価値の源泉である可能性があります。継承・代替策の進み具合を確認してください。' };
    if (A.Q13 === 'C') return { show: true, code: 'C', text: '高度な専門性が特定の人に集中しており、継承・代替の備えはまだ整っていないとの回答です。専門性そのものを否定するものではありません。その専門性を会社としてどう継承・代替するかを確認してください。' };
    return { show: false };
  }

  /* ---------------- 時間 ---------------- */
  function timeOf(A) {
    const h = HOURS.filter(function (x) { return x[0] === A.T1; })[0];
    const hours = h ? h[2] : null;
    const keiei = A.T2 && isInt(A.T2.keiei) ? A.T2.keiei : null;
    const t3 = isInt(A.T3) ? A.T3 : null;
    const r = { hours: hours, keieiPct: keiei, targetPct: t3, hoursKnown: hours !== null };
    if (hours !== null && keiei !== null) r.currentHours = hours * keiei / 100;
    if (t3 !== null && keiei !== null) {
      r.ratioGap = Math.max(0, t3 - keiei);
      if (hours !== null) {
        r.targetHours = hours * t3 / 100;
        r.shortage = Math.max(0, r.targetHours - r.currentHours);
        r.annual = r.shortage * WEEKS_PER_YEAR;
      }
    }
    return r;
  }
  function fmt1(x) { return (Math.round(x * 10) / 10).toFixed(1); }

  /* ---------------- 認識のズレ・構造パターン（16件） ---------------- */
  // 四値：true（該当）／false（非該当＝条件不成立が確定）／'unknown'（判定不能＝未把握・判定保留など情報不足）／'na'（対象外＝N・未来未実施など）
  const UNK = 'unknown', NA = 'na';
  function inSet(A, id, set) {
    if (FUTURE_QS.indexOf(id) >= 0 && A.FUT !== 'answer') return NA; // 未来の設問を実施していない
    const v = A[id];
    if (v === undefined) return UNK;
    if (set.indexOf(v) >= 0) return true;  // 明示したU条件（G3）はここで真になる
    if (v === 'U') return UNK;
    if (v === 'N') return NA;
    return false;
  }
  // AND：非該当が1つでもあれば非該当。次に対象外、次に判定不能。
  function AND() {
    const xs = Array.prototype.slice.call(arguments);
    if (xs.some(function (x) { return x === false; })) return false;
    if (xs.some(function (x) { return x === NA; })) return NA;
    if (xs.some(function (x) { return x === UNK; })) return UNK;
    return true;
  }
  // OR：該当が1つでもあれば該当。次に判定不能。すべて対象外なら対象外。それ以外は非該当。
  function OR() {
    const xs = Array.prototype.slice.call(arguments);
    if (xs.some(function (x) { return x === true; })) return true;
    if (xs.some(function (x) { return x === UNK; })) return UNK;
    if (xs.every(function (x) { return x === NA; })) return NA;
    return false;
  }
  function q15AtLeast3(A) {
    const v = A.Q15;
    if (!Array.isArray(v) || !v.length) return UNK;
    if (v[0] === 'N') return NA;
    if (v[0] === 'U') return UNK;
    return q15Count(v) >= 3;
  }
  // 領域の判定結果を条件に使う場合：判定保留＝判定不能、対象外＝対象外
  function domainAtLeast(d, th) {
    if (d.status === 'na') return NA;
    if (d.status !== 'judged') return UNK;
    return d.score >= th;
  }

  const GAPS = [
    { id: 'G1', p: 2, name: '判断基準と実践', ids: ['Q16', 'Q18'],
      f: function (A) { return AND(inSet(A, 'Q16', ['A', 'B']), inSet(A, 'Q18', ['C', 'D'])); },
      reading: '仕事を受ける・断る基準はあると回答されていますが、通常の権限内の仕事が社長の判断待ちで止まる頻度も比較的高くなっています。',
      check: '通常の判断が止まる理由と、基準の適用範囲を確認してください。',
      ask: '止まっている判断は、今ある基準で判断できるものでしょうか。それとも基準の外にあるものでしょうか。' },
    { id: 'G2', p: 3, name: '社内認識と顧客評価', ids: ['Q4', 'Q3'],
      f: function (A) { return AND(inSet(A, 'Q4', ['A']), inSet(A, 'Q3', ['C', 'D'])); },
      reading: '担当者は自社の提供価値を踏まえて説明できると回答されていますが、選ばれた理由を顧客の声から確認した事例は限られています。',
      check: '顧客の実際の評価を追加で確認してください。',
      ask: '社内で語られている「選ばれる理由」は、お客様自身の言葉と一致しているでしょうか。' },
    { id: 'G3', p: 1, name: '粗利と実質採算', ids: ['Q5', 'Q8'],
      f: function (A) { return AND(inSet(A, 'Q5', ['A', 'B']), inSet(A, 'Q8', ['C', 'D', 'U'])); },
      variant: function (A) { return A.Q8 === 'U' ? 'U' : 'CD'; },
      reading: { U: '粗利は定期的に把握されていますが、社長の現場労働を代替人件費に置き換えた試算は、まだ確認できていません（未試算）。',
        CD: '粗利は定期的に把握されていますが、社長の現場労働を代替人件費に置き換えた試算では、利益がほとんど残らない、または不足するとの回答です。' },
      check: { U: '社長の現場労働を、同等の代替人件費（法定福利費等を含む）に置き換えた実質採算を一度試算してください。',
        CD: '代替人件費を差し引いた後の採算余力と、その背景（価格・作業量・役割分担）を確認してください。' },
      ask: '社長が現場で担っている仕事のうち、価格に反映されていない価値はあるでしょうか。' },
    { id: 'G4', p: 2, name: '採算認識と把握', ids: ['Q7', 'Q5'],
      f: function (A) { return AND(inSet(A, 'Q7', ['A']), inSet(A, 'Q5', ['C', 'D'])); },
      reading: '採算の悪い仕事はない、または管理できていると回答されていますが、商品・案件・顧客別の粗利は概算または未把握です。',
      check: '案件別の採算の根拠を確認してください。',
      ask: '「採算が悪くない」と判断した根拠は、どの数字にもとづいているでしょうか。' },
    { id: 'G5', p: 1, name: '権限と判断集中', ids: ['Q20', 'Q15'],
      f: function (A) { return AND(inSet(A, 'Q20', ['A']), q15AtLeast3(A)); },
      reading: '社員が自分で決めてよい範囲は明確で、実際に判断した事例もあるとの回答ですが、日常的な判断の多く（3項目以上）が社長確認を必要としています。',
      check: '通常権限の範囲と、例外承認の扱いを確認してください。',
      ask: '社長確認が必要になっている判断は、本当に例外的なものでしょうか。' },
    { id: 'G6', p: 1, name: '代替体制と継続', ids: ['Q21', 'Q11'],
      f: function (A) { return AND(inSet(A, 'Q21', ['A']), inSet(A, 'Q11', ['D'])); },
      reading: '社長不在時の主要機能は代替を確認済みとの回答ですが、社長が不在になると1〜3日で支障が出るとの回答もあります。',
      check: '代替できていない機能が何かを確認してください。',
      ask: '代替を確認したのはどの機能で、1〜3日で支障が出るのはどの仕事でしょうか。' },
    { id: 'G7', p: 2, name: '短期継続と集中', ids: ['Q10', 'Q13'],
      f: function (A) { return AND(inSet(A, 'Q10', ['D']), inSet(A, 'Q13', ['C', 'D'])); },
      reading: '社長が30日間不在でも重大な支障はないとの回答ですが、特定の人にしかできない仕事への備えは、まだ整っていないとの回答です。',
      check: '30日を超えた場合の影響や、受注を制限する必要が出ないかを確認してください。',
      ask: '特定の人が長く不在になった場合、どの仕事から影響が出るでしょうか。' },
    { id: 'G8', p: 3, name: '手順と技能継承', ids: ['Q12', 'Q14'],
      f: function (A) { return AND(inSet(A, 'Q12', ['A']), inSet(A, 'Q14', ['C', 'D'])); },
      reading: '主要業務の手順や品質基準は使われ更新されていますが、技能を身につける過程は担当者の経験に任せる部分が多い、または定まっていません。',
      check: '指導の方法と到達基準を確認してください（習得にかかる年数そのものは評価しません）。',
      ask: '手順書だけでは伝わらない判断やコツは、どのように引き継がれているでしょうか。' },
    { id: 'G9', p: 3, name: '方針と改善行動', ids: ['Q22', 'Q19'],
      f: function (A) { return AND(inSet(A, 'Q22', ['A', 'B']), inSet(A, 'Q19', ['D'])); },
      reading: '社員は会社の方針と自分の仕事の関係を説明できるとの回答ですが、直近6か月に社員発の業務改善の事例はありません。',
      check: '改善の機会があったか、提案以外の形での実践がないかを確認してください。',
      ask: '方針を理解した社員が行動に移すうえで、何が妨げになっているでしょうか。' },
    { id: 'G10', p: 2, name: '返済計画と資金把握', ids: ['Q26', 'Q24', 'Q23'],
      f: function (A) { return AND(inSet(A, 'Q26', ['A', 'B']), OR(inSet(A, 'Q24', ['C', 'D']), inSet(A, 'Q23', ['D']))); },
      reading: '借入の返済計画は説明できるとの回答ですが、6か月先の資金の見通し、または月次収支の確認は十分とは言えない状態です。',
      check: '返済原資と、月次の資金の動きの根拠を確認してください。',
      ask: '返済計画の前提となる売上や入出金は、どの資料で確かめているでしょうか。' },
    { id: 'G11', p: 3, name: '能力認識と顧客根拠', ids: ['Q28', 'Q3'],
      f: function (A) { return AND(inSet(A, 'Q28', ['A', 'B']), inSet(A, 'Q3', ['C', 'D'])); },
      reading: '主力商品以外にも活用できる能力を説明できるとの回答ですが、選ばれた理由を顧客の声から確認した事例は限られています。',
      check: '能力についての仮説を、顧客の声で検証してください。',
      ask: 'その能力を、お客様はどのような言葉で評価しているでしょうか。' },
    { id: 'G12', p: 2, name: '業務整備と価値創造', ids: ['d3', 'Q3', 'Q6'],
      f: function (A, ctx) {
        // r2：d3が判定保留なら判定不能（他の条件で非該当が確定する場合は非該当）
        return AND(domainAtLeast(ctx.domains.d3, THRESHOLDS.high), inSet(A, 'Q3', ['C', 'D']), inSet(A, 'Q6', ['C', 'D']));
      },
      reading: '業務再現力は「基盤あり」と判定されました。一方、選ばれた理由を顧客の声から確認した事例は限られており、コスト上昇時は自社負担での吸収、または対応が難しかったとの回答です。',
      check: '効率以外の価値と、取引条件を確認してください。',
      ask: '整った業務の仕組みは、お客様にとってどのような価値として届いているでしょうか。' },
    { id: 'G13', p: 2, name: '業績と未来準備', ids: ['B8', 'B9', 'Q27'],
      f: function (A) { return AND(inSet(A, 'B8', ['A']), inSet(A, 'B9', ['A']), inSet(A, 'Q27', ['C', 'D'])); },
      reading: '直近3年は売上・利益とも増加との回答です。一方、顧客の要望・行動の変化については、一部を感じている、または確認できていないとの回答です。',
      check: '需要の変化をどのように把握するかを確認してください。',
      ask: '現在の好調を支えている需要は、3年後も続くと言えるでしょうか。' },
    { id: 'G14', p: 2, name: '計画と経営時間', ids: ['B14', 'T3', 'T2'],
      f: function (A) {
        const t3 = isInt(A.T3) ? A.T3 : null;
        const kei = A.T2 && isInt(A.T2.keiei) ? A.T2.keiei : null;
        // T3は任意。未入力は「比較しない」＝非該当（r1で承認）
        return AND(inSet(A, 'B14', ['A']), t3 !== null, t3 !== null && kei !== null ? t3 > kei : false);
      },
      reading: '経営方針の実行・検証計画はあるとの回答ですが、現在、経営に使っている時間の割合は希望より少なくなっています。',
      check: '計画を実行する時間と、時間配分を確認してください。',
      ask: '計画の実行・検証に必要な時間は、今の時間配分の中で確保できているでしょうか。' },
    { id: 'S1', p: 2, name: '売上と利益の伸びの差', ids: ['B8', 'B9', 'T1'],
      f: function (A) { return AND(inSet(A, 'B8', ['A']), inSet(A, 'B9', ['B', 'C']), inSet(A, 'T1', ['D'])); },
      reading: '直近3年、売上は増加している一方で利益は横ばいまたは減少しており、社長の労働時間は週60時間以上です。',
      check: '原価・価格・稼働・時間など、複数の要因を確認してください。',
      ask: '売上の増加分は、どこで吸収されているでしょうか。' },
    { id: 'S2', p: 2, name: '顧客集中と採算対応', ids: ['Q2', 'Q6'],
      f: function (A) { return AND(inSet(A, 'Q2', ['C', 'D']), inSet(A, 'Q6', ['C', 'D'])); },
      reading: '最大顧客の売上比率が30%以上で、コスト上昇時の採算確保は自社負担での吸収、または対応できなかったとの回答です。',
      check: '取引条件・契約内容・代替となる顧客を確認してください。',
      ask: '最大顧客との取引条件は、コスト上昇を反映できる形になっているでしょうか。' }
  ];

  // 考えられる背景（仮説）：回答から確認できたこととは区別して表示する。原因を断定せず、複数の可能性を示す。
  const GAP_HYPO = {
    G1: '基準が日常の判断場面まで具体化されていない、例外の扱いが決まっていない、判断に必要な情報が社長に集まっている、などの可能性が考えられます。',
    G2: '社内で共有している価値と、お客様が実際に評価している点が異なる、またはお客様の声を確かめる機会が少ない、などの可能性が考えられます。',
    G3: { U: '社長の現場労働が費用として見えにくい構造である可能性があります。試算してみると、十分な利益が残っている場合もあります。',
      CD: '社長の現場労働の価値が価格に十分反映されていない、社長が担う作業量が多い、などの可能性が考えられます。専門性の高い仕事ほど、代替の人件費が高く見積もられることもあります。' },
    G4: '経験にもとづく判断が的確な場合もありますが、数字の裏付けを確かめる機会がまだない可能性も考えられます。',
    G5: '権限は決まっていても、値引きやクレームなどの日常の判断が例外として扱われている、判断の結果を振り返る仕組みがない、などの可能性が考えられます。',
    G6: '代替を確認した機能と、短期間で支障が出る仕事が別のものである可能性があります。',
    G7: '30日以内は対応できても、特定の人の不在が長引くと影響が出る構造である可能性があります。高度な専門性の集中そのものは、御社の強みである場合もあります。',
    G8: '手順書にできる部分は整っている一方で、経験の中で身につく判断やコツの継承が、個人の工夫に任されている可能性があります。',
    G9: '改善の機会が少なかった、提案を形にする時間や仕組みがない、日々の工夫が「改善」として認識されていない、などの可能性が考えられます。',
    G10: '返済計画は立てられていても、日々の資金の動きとまだ結びつけて確認されていない可能性があります。',
    G11: '能力の認識が社内の視点にもとづいている可能性があります。お客様の言葉で確かめると、別の価値が見つかることもあります。',
    G12: '業務の効率や品質は整っている一方で、その価値がお客様への説明や価格に十分に表れていない可能性があります。',
    G13: '現在の需要が好調なため、変化を確かめる必要を感じにくい状況である可能性があります。',
    G14: '日常の業務に時間が使われ、計画の実行・検証に時間を割きにくい状況である可能性があります。',
    S1: '原価の上昇、価格の据え置き、稼働の増加など、複数の要因が重なっている可能性があります。',
    S2: '最大顧客との関係や契約条件により、コストの上昇を価格に反映しにくい状況である可能性があります。'
  };
  function gapOrder(a, b) {
    if (a.p !== b.p) return a.p - b.p;
    const ta = a.id[0] === 'G' ? 0 : 1, tb = b.id[0] === 'G' ? 0 : 1;
    if (ta !== tb) return ta - tb;
    return Number(a.id.slice(1)) - Number(b.id.slice(1));
  }

  /* ---------------- 回答ラベル ---------------- */
  function answerLabel(A, id) {
    const v = A[id];
    if (id === 'Q15') {
      if (!Array.isArray(v)) return '未回答';
      if (v[0] === 'N') return '対象外（社員なし）';
      return v.map(function (c) { const o = QMAP.Q15.options.filter(function (x) { return x.code === c; })[0]; return o ? o.label : c; }).join('、');
    }
    if (v === undefined) return '未回答';
    if (QMAP[id]) {
      if (v === 'N') { const o = QMAP[id].options.filter(function (x) { return x.code === 'N'; })[0]; return o ? o.label : '対象外'; }
      const o = QMAP[id].options.filter(function (x) { return x.code === v; })[0];
      return o ? o.label : v;
    }
    if (BMAP[id]) {
      if (Array.isArray(v)) return v.map(function (c) { const o = BMAP[id].o.filter(function (x) { return x[0] === c; })[0]; return o ? o[1] : c; }).join('、');
      if (BMAP[id].type === 'select') return v;
      const o = BMAP[id].o.filter(function (x) { return x[0] === v; })[0];
      return o ? o[1] : v;
    }
    if (id === 'T1') { const h = HOURS.filter(function (x) { return x[0] === v; })[0]; return h ? h[1] : v; }
    return String(v);
  }
  function qLabel(id) { return /^Q\d+$/.test(id) ? '問' + id.slice(1) : id; }
  function evidenceOf(A, ids, ctx) {
    return ids.map(function (id) {
      if (id === 'd3') { const d = ctx.domains.d3; return { id: 'd3', text: '③業務再現力：' + (d.status === 'judged' ? d.score + '点' : '判定不可') }; }
      if (id === 'T3') return { id: 'T3', text: '希望する経営の割合：' + (isInt(A.T3) ? A.T3 + '%' : '未入力') };
      if (id === 'T2') return { id: 'T2', text: '現在の経営の割合：' + (A.T2 && isInt(A.T2.keiei) ? A.T2.keiei + '%' : '—') };
      if (id === 'T1') return { id: 'T1', text: '社長の週労働時間：' + answerLabel(A, 'T1') + '（T1=' + (A.T1 || '—') + '）' };
      const code = Array.isArray(A[id]) ? A[id].join(',') : (A[id] === undefined ? '—' : A[id]);
      const name = BMAP[id] ? BMAP[id].t : qLabel(id);
      return { id: id, text: (BMAP[id] ? id + ' ' : '') + name + '＝' + code + '（' + answerLabel(A, id) + '）' };
    });
  }

  /* ---------------- 経営基盤のバランス（r3：機能的・情緒的経営基盤） ---------------- */
  // 平均点は全体の傾向を示す参考値。基盤の評価は構成する各領域の状態で決める（平均で低い領域を相殺しない）。
  const BALANCE = [
    { id: 'functional', name: '機能的経営基盤', sub: '事業を成立させる基盤', domains: ['d1', 'd2', 'd6'] },
    { id: 'emotional', name: '情緒的経営基盤', sub: '組織の自律性を支える基盤', domains: ['d3', 'd4', 'd5'] }
  ];
  const BALANCE_LEVELS = { full: { label: '基盤充実' }, mid: { label: '確認・改善の余地' }, low: { label: '優先確認' } };
  const BALANCE_NOTE = '平均点は経営基盤の全体的な傾向を示す参考値です。基盤の評価は、構成する各領域の状態に基づいています。';
  const EMOTIONAL_NOTE = '情緒的経営基盤の評価は、社員の感情、満足度、やりがいを直接測定したものではありません。';

  function balanceOf(domains, solo) {
    const items = BALANCE.map(function (b) {
      const ds = b.domains.map(function (d) { return domains[d]; });
      const judged = ds.filter(function (d) { return d.status === 'judged'; });
      const holdIds = ds.filter(function (d) { return d.status === 'hold'; }).map(function (d) { return d.id; });
      const naIds = ds.filter(function (d) { return d.status === 'na'; }).map(function (d) { return d.id; });
      const flagged = judged.filter(function (d) { return d.score < THRESHOLDS.high; }).map(function (d) { return { id: d.id, score: d.score, level: d.level }; });
      const avg = judged.length ? Math.round(judged.reduce(function (s, d) { return s + d.score; }, 0) / judged.length) : null;
      const r = { id: b.id, name: b.name, sub: b.sub, domains: b.domains, judgedCount: judged.length, total: b.domains.length, holdIds: holdIds, naIds: naIds, flagged: flagged, average: avg };
      const anyLow = flagged.some(function (f) { return f.level === 'low'; });
      if (b.id === 'emotional' && solo) { r.status = 'solo'; r.average = null; r.level = null; return r; } // 一人企業は総合スコアを出さない
      if (holdIds.length) { r.status = 'hold'; r.level = null; return r; }                                // 判定保留の領域があれば基盤も保留
      if (naIds.length) { r.status = 'partial'; r.level = anyLow ? 'low' : flagged.length ? 'mid' : null; return r; } // 3領域を評価できない場合は「基盤充実」にしない
      r.status = 'judged';
      r.level = anyLow ? 'low' : flagged.length ? 'mid' : 'full';
      return r;
    });
    const f = items[0], e = items[1];
    let perspective;
    if (solo) perspective = 'solo';
    else if (f.status !== 'judged' || e.status !== 'judged') perspective = 'hold';
    else perspective = (f.level === 'full' ? 'func_high' : 'func_low') + '_' + (e.level === 'full' ? 'emo_high' : 'emo_low');
    return { items: items, perspective: perspective };
  }

  /* ---------------- 組織の自律性の確認（r3：社長依存と社員自律の並列表示） ---------------- */
  // 社員自律は⑤人材自律力のスコアと評価をそのまま使う（社長依存の反転・逆数では算出しない）。
  // r3最終調整：社員の自律を「社長の判断を必要としない状態」だけでとらえず、仕事の目的の理解／自分の仕事が顧客の何に役立つかの理解／
  // 顧客のために自ら考え判断できるか／仕事に意味ややりがいを感じているか、の視点を必要に応じて含める（いずれも断定しない）。
  const AUTONOMY_TEXT = {
    low: {
      high: '社長への依存傾向は低く、社員の自律を支える経営基盤も整っていると考えられます。社員は、自分の仕事がお客様の何に役立っているかを理解したうえで判断しているでしょうか。その判断の背景にある考え方は社員の間で共有され、仕事に意味ややりがいを感じることにつながっているでしょうか。',
      mid: '社長への依存傾向は低いものの、社員の自律を支える経営基盤には確認・改善の余地があります。社員は、決められた仕事を遂行するだけでなく、仕事の目的を理解し、顧客のために自ら考え、判断することができているでしょうか。',
      low: '社長への依存傾向は低いものの、社員の自律を支える経営基盤には優先して確認したい点があります。社長の判断を待たずに仕事が進んでいることと、社員が自律的に仕事をしていることは、同じとは限りません。決められた仕事を決められたとおりに進めることと、仕事の目的や自分の仕事がお客様の何に役立っているかを理解し、お客様のために自ら考えて判断することには違いがあります。日々の仕事は、手順や慣習によって進んでいるのでしょうか。それとも、社員が仕事の目的を理解したうえで判断しているのでしょうか。'
    },
    mid: {
      high: '社員の自律を支える経営基盤は整っていると考えられる一方で、社長への依存傾向も一部に見られます。社員が仕事の目的を理解し、お客様のために判断できる力と、実際に社長に判断が集まっている場面との間には、どのような違いがあるでしょうか。社員に任せきれていない判断には、どのような理由があるでしょうか。',
      mid: '社長への依存傾向が一部に見られ、社員の自律を支える経営基盤にも確認・改善の余地があります。社長が判断を担っている場面と、社員が自ら判断できている場面を分けてみると、何が見えてくるでしょうか。社員は、自分の仕事がお客様の何に役立っているかを知ったうえで仕事をしているでしょうか。',
      low: '社長への依存傾向が一部に見られ、社員の自律を支える経営基盤には優先して確認したい点があります。社長が判断を担い続けていることと、社員が判断する機会が少ないことは、互いに影響し合っている可能性があります。社員が仕事の目的を理解し、お客様のために自ら判断できる場面を増やすには、何から確かめるとよいでしょうか。'
    },
    high: {
      high: '社員の自律を支える経営基盤は整っていると考えられる一方で、社長への依存傾向が高く見られます。社長に集まっている判断の中には、高度な専門性が必要で社長が担う必要のある判断と、社員に任せられる判断が混ざっている可能性があります。その二つを分けてみると、社員の力はどの場面で生かせるでしょうか。社長に判断が集まる理由は、社員の側にあるのでしょうか。それとも、仕組みや習慣の側にあるのでしょうか。',
      mid: '社長への依存傾向が高く、社員の自律を支える経営基盤にも確認・改善の余地があります。現在の成果は、社長個人の判断や働きにどの程度支えられているでしょうか。専門性から社長が判断する必要のあることと、社員に任せられることを分けたうえで、社員が仕事の目的を理解し、自ら判断できる範囲はどこまでかを確かめてみましょう。',
      low: '社長への依存傾向が高く、社員の自律を支える経営基盤にも優先して確認したい点があります。現在の成果を、社長が不在でも組織として再現できるでしょうか。社員が自分の仕事がお客様にどのような価値を提供しているかを知り、自ら考えて判断し、仕事に意味を感じられているかを、具体的な場面で確かめてみてはいかがでしょうか。'
    }
  };
  const AUTONOMY_NOTE = '社員自律の確認は、⑤人材自律力の回答にもとづく表示です。社長依存の高低から算出したものではなく、社員の意識や感情を直接測定したものでもありません。';

  function autonomyOf(A, domains, dependency) {
    const d5 = domains.d5;
    const staff = {
      status: d5.status, score: d5.status === 'judged' ? d5.score : null, level: d5.level || null,
      refScore: d5.status === 'hold' ? (d5.refScore === undefined ? null : d5.refScore) : null,
      n: d5.n, k: d5.k, unknown: d5.unknown,
      reason: d5.status === 'na' ? '社長おひとりの会社のため、社員自律の確認は対象外です。' : d5.status === 'hold' ? '「分からない」の回答が多いため、判定を保留しています。' : null,
      evidence: DMAP.d5.qs.map(function (id) { return { id: id, question: QMAP[id].question, answer: answerLabel(A, id), code: A[id] }; })
    };
    const comparison = dependency.status === 'judged' && d5.status === 'judged' ? { dep: dependency.level, staff: d5.level, text: AUTONOMY_TEXT[dependency.level][d5.level] } : null;
    return { dependency: dependency, staff: staff, comparison: comparison, note: AUTONOMY_NOTE };
  }

  /* ---------------- 関連する無料診断（r3：固定ルール） ---------------- */
  // 判定不能・対象外は該当として扱わない。URLの有無は画面側（/api/config）で判断する。
  function relatedOf(A, domains, dependency, gaps) {
    const emoLow = ['d3', 'd4', 'd5'].some(function (d) { return domains[d].status === 'judged' && domains[d].score < THRESHOLDS.high; });
    const depMidHigh = dependency.status === 'judged' && (dependency.level === 'mid' || dependency.level === 'high');
    const d1 = domains.d1;
    const firedIds = gaps.fired.map(function (g) { return g.id; });
    return {
      stress: A.B3 !== 'A' && (emoLow || depMidHigh),
      aiMatching: (d1.status === 'judged' && d1.score < THRESHOLDS.high) || ['G2', 'G11', 'G12'].some(function (id) { return firedIds.indexOf(id) >= 0; })
    };
  }

  /* ---------------- 経営基盤 × 未来適応力 の参考マトリクス ---------------- */
  function matrixOf(overall, future) {
    if (!future.done) return { status: 'not_done', label: '未診断', text: '未来適応力の4問に回答していないため、参考分類は表示していません。' };
    if (overall.status !== 'judged' || future.status !== 'judged') return { status: 'hold', label: '判定保留', text: '経営基盤または未来適応力に判定保留があるため、参考分類は判定を保留しています。' };
    const bh = overall.grade === 'A'; // 既存仕様：判定対象の全領域が70点以上
    const fh = future.score >= THRESHOLDS.high;
    const key = (bh ? 'H' : 'L') + (fh ? 'H' : 'L');
    return { status: 'judged', key: key, name: MATRIX[key].name, text: MATRIX[key].text, baseHigh: bh, futureHigh: fh };
  }
  const MATRIX_NOTE = 'このマトリクスでの経営基盤の「高」は、判定の対象となる全領域（社長おひとりの会社では⑤を除く5領域）がすべて70点以上の場合です。未来適応力の「高」は70点以上の場合です。「低」はその条件を満たさないことを意味し、名称は能力を確定するものではありません。';

  /* ---------------- 領域ごとの確認の定型文（次の行動） ---------------- */
  const DOMAIN_NEXT = {
    d1: { ask: 'お客様が御社を選ぶ理由を、お客様自身の言葉で説明できるでしょうか。', check: '直近の新規依頼・再依頼の理由を、数件、お客様に直接確認した記録。' },
    d2: { ask: '提供している価値に見合った価格・利益になっているでしょうか。', check: '商品・案件・顧客別の粗利と、採算の悪い仕事の一覧。' },
    d3: { ask: '自社の能力のうち、特定の人に頼っているのはどの部分でしょうか。', check: '主要業務の手順書の使われ方と、特定の人にしかできない仕事の一覧。' },
    d4: { ask: '社長がいなくても、会社の基準で判断できる場面はどれくらいあるでしょうか。', check: '直近1か月に社長の判断待ちになった案件と、その理由。' },
    d5: { ask: '社員が自分で考えて動いた最近の事例には、どのようなものがあるでしょうか。', check: '社員が自分で判断した事例と、任されている判断の範囲。' },
    d6: { ask: '経営判断に必要な数字を、必要な時期に確認できているでしょうか。', check: '月次収支を確認している時期、6か月先までの資金の予定、利益確保に必要な売上の試算。' },
    d7: { ask: '3年後も、お客様に選ばれ続ける理由は何でしょうか。', check: '過去3年の顧客の要望・行動の変化を示す具体的な事例。' }
  };

  function domainLine(d) {
    const D = DMAP[d.id];
    if (d.status === 'judged') return D.no + D.name + '：' + d.score + '点（' + LEVELS[d.level].label + '、根拠' + d.k + '問' + (d.unknown ? '・未把握' + d.unknown + '問' : '') + '）';
    if (d.status === 'hold') return D.no + D.name + '：判定保留（回答' + d.n + '問中、未把握' + d.unknown + '問）';
    return D.no + D.name + '：対象外';
  }

  /* ---------------- report ---------------- */
  function unknownListOf(A) {
    const out = [];
    ['B8', 'B9', 'B10', 'B13', 'B14'].forEach(function (id) { if (A[id] === 'U') out.push({ id: id, text: BMAP[id].t, auto: false }); });
    QUESTIONS.forEach(function (q) {
      const v = A[q.id];
      const isU = q.id === 'Q15' ? Array.isArray(v) && v[0] === 'U' : v === 'U';
      if (isU) out.push({ id: q.id, text: q.question, auto: isAutoTarget(A, q.id) });
    });
    if (A.T1 === 'U') out.push({ id: 'T1', text: '社長の1週間の労働時間', auto: false });
    return out;
  }

  function financeOf(A, domains) {
    const d6 = domains.d6;
    const notes = [];
    if (A.Q24 === 'C' || A.Q24 === 'D' || (d6.status === 'judged' && d6.score < THRESHOLDS.mid)) {
      notes.push({ kind: 'consult', text: '6か月先の資金の見通しや財務管理について、回答からは確認したい点があります。税理士・金融機関・支援機関など、財務管理や資金繰りの専門家への相談もご検討ください。これは資金不足や経営の危機を示すものではありません。' });
    }
    if (A.Q24 === 'U' || d6.status === 'hold') {
      notes.push({ kind: 'info', text: '財務管理力を判断するための情報が不足しています。月次の収支、6か月先までの入出金の予定など、判断に必要な財務情報を確認することから始めてください。' });
    }
    return { interest: A.B11 === 'D', notes: notes };
  }

  function nextActionsOf(A, ctx) {
    const items = [];
    const used = {};
    const addDomain = function (did, confirmed, basis) {
      if (used[did]) return; used[did] = true;
      items.push({ kind: 'domain', basis: basis, title: DMAP[did].no + DMAP[did].name, confirmed: confirmed, ask: DOMAIN_NEXT[did].ask, check: DOMAIN_NEXT[did].check });
    };
    // 資金への関心（B11=D）は資金管理の確認事項を先頭に
    if (A.B11 === 'D') addDomain('d6', '「資金」に関心があるとの回答です。' + (ctx.domains.d6.status !== 'na' ? '（' + domainLine(ctx.domains.d6) + '）' : ''), 'interest');
    // 優先度の高いギャップ（上位3件）
    ctx.gaps.top.forEach(function (g) {
      // r3：確認ポイントと同じ文章を繰り返さない（問いと確認事項を中心に）
      items.push({ kind: 'gap', basis: g.id, title: g.name, confirmed: null, ref: '「回答から見えた確認ポイント」の' + g.name, ask: g.ask, check: g.check });
    });
    // 低領域
    BASE_DOMAINS.map(function (d) { return ctx.domains[d]; })
      .filter(function (d) { return d.status === 'judged' && d.level === 'low'; })
      .forEach(function (d) { addDomain(d.id, domainLine(d) + 'との判定です。', 'low'); items[items.length - 1].confirmed = null; items[items.length - 1].ref = '「優先確認の領域」の' + DMAP[d.id].no + DMAP[d.id].name; });
    // 該当するギャップがない場合：未把握・未来・関心
    if (!ctx.gaps.fired.length) {
      if (ctx.unknowns.length) {
        items.push({ kind: 'unknown', basis: 'U', title: '未把握の項目', confirmed: '「分からない・確認できていない」と回答した項目が' + ctx.unknowns.length + '件あります。',
          ask: 'これらの項目は、誰に聞けば、またはどの資料を見れば確認できるでしょうか。', check: '未把握一覧の各項目について、実際の数字・記録・事例。' });
      }
      const d7 = ctx.future;
      if (!d7.done) items.push({ kind: 'future', basis: 'd7', title: '⑦未来適応力（参考）', confirmed: '今回は未来適応力の4問をスキップしました。', ask: DOMAIN_NEXT.d7.ask, check: DOMAIN_NEXT.d7.check });
      else if (d7.status === 'judged' && d7.level !== 'high') addDomain('d7', domainLine(d7) + 'との参考判定です。', 'future');
      const it = INTEREST[A.B11];
      if (it) it.d.forEach(function (did) {
        const dd = did === 'd5' && A.B3 === 'A' ? 'd3' : did;
        const r = ctx.domains[dd];
        if (r && r.status !== 'na') addDomain(dd, '「' + it.label + '」に関心があるとの回答です。（' + domainLine(r) + '）', 'interest');
      });
    }
    return items;
  }

  function report(input) {
    const A = input;
    const errors = validate(A);
    const domains = {};
    DOMAINS.forEach(function (d) {
      if (d.future) return;
      domains[d.id] = scoreDomain(A, d.id);
    });
    const overall = overallOf(domains);
    const future = A.FUT === 'answer' ? Object.assign({ done: true }, scoreDomain(A, 'd7')) : { id: 'd7', done: false, status: 'not_done' };
    domains.d7 = future;
    const matrix = matrixOf(overall, future);
    const ctx = { domains: domains };
    const all = GAPS.map(function (g) {
      const state = g.f(A, ctx);
      const v = g.variant ? g.variant(A) : null;
      return {
        id: g.id, p: g.p, name: g.name, state: state,
        reading: v ? g.reading[v] : g.reading, hypo: v ? GAP_HYPO[g.id][v] : GAP_HYPO[g.id], check: v ? g.check[v] : g.check, ask: g.ask,
        evidence: evidenceOf(A, g.ids, ctx)
      };
    });
    const fired = all.filter(function (g) { return g.state === true; }).sort(gapOrder);
    const gaps = { all: all, fired: fired, top: fired.slice(0, 3), rest: fired.slice(3), undetermined: all.filter(function (g) { return g.state === UNK; }), notApplicable: all.filter(function (g) { return g.state === NA; }) };
    const dependency = dependencyOf(A);
    const unknowns = unknownListOf(A);
    const interest = INTEREST[A.B11] ? {
      code: A.B11, label: INTEREST[A.B11].label,
      domains: INTEREST[A.B11].d.map(function (d) { return d === 'd5' && A.B3 === 'A' ? 'd3' : d; })
    } : null;
    const counts = { applicable: 0, scored: 0, unknown: 0, na: 0 };
    BASE_DOMAINS.forEach(function (d) {
      domains[d].items.forEach(function (it) {
        if (it.status === 'na') counts.na++; else if (it.status === 'unknown') { counts.unknown++; counts.applicable++; } else if (it.status === 'scored') { counts.scored++; counts.applicable++; }
      });
    });
    const lowDomains = BASE_DOMAINS.filter(function (d) { return domains[d].status === 'judged' && domains[d].level === 'low'; });
    const holdDomains = BASE_DOMAINS.filter(function (d) { return domains[d].status === 'hold'; });
    const full = {
      specVersion: SPEC_VERSION, appVersion: APP_VERSION, valid: errors.length === 0, errors: errors,
      domains: domains, overall: overall, grade: GRADES[overall.grade], gradeHeading: GRADE_HEADING, future: future, matrix: matrix,
      dependency: dependency, expertise: expertiseOf(A), time: timeOf(A), gaps: gaps,
      lowDomains: lowDomains, holdDomains: holdDomains, balance: balanceOf(domains, A.B3 === 'A'),
      autonomy: autonomyOf(A, domains, dependency), related: relatedOf(A, domains, dependency, gaps),
      unknowns: unknowns, interest: interest, finance: financeOf(A, domains), counts: counts, solo: A.B3 === 'A'
    };
    full.nextActions = nextActionsOf(A, { domains: domains, gaps: gaps, unknowns: unknowns, future: future });
    return full;
  }

  /* ---------------- AI所見に送る構造化データ（許可リストのみ） ---------------- */
  // 会社名・連絡先・自由記述・個人識別情報は含めない。業種・規模・計算済み結果・回答の選択肢の文言のみ。
  // r3：本文に内部記号が出ないよう、設問番号・回答コード・ギャップ番号は渡さない（根拠の照合はサーバー側の固定ルールで行う）。
  function buildAIInput(A, R) {
    const lvl = function (x) { return x && x.level ? LEVELS[x.level].label : null; };
    const domainInfo = function (id) {
      const x = R.domains[id];
      return { name: DMAP[id].name, status: { judged: '判定済み', hold: '判定保留', na: '対象外', not_done: '未実施' }[x.status], score: x.status === 'judged' ? x.score : null, level: lvl(x), unknownAnswers: x.unknown === undefined ? null : x.unknown };
    };
    const answersByDomain = DOMAINS.filter(function (d) { return !d.future || R.future.done; }).map(function (d) {
      return { domain: d.name, answers: d.qs.filter(function (id) { return A[id] !== undefined; }).map(function (id) { return { question: QMAP[id].question, answer: answerLabel(A, id) }; }) };
    });
    const perspectiveText = {
      func_high_emo_low: '機能的経営基盤は基盤充実、情緒的経営基盤に確認・改善の余地または優先確認',
      func_low_emo_high: '機能的経営基盤に確認・改善の余地または優先確認、情緒的経営基盤は基盤充実',
      func_low_emo_low: '両方の経営基盤に確認・改善の余地または優先確認',
      func_high_emo_high: '両方の経営基盤が基盤充実',
      hold: '判定保留・対象外があるため二つの基盤を比較しない',
      solo: '社長おひとりの会社（社員に関する設問は対象外）。二つの基盤を比較しない'
    }[R.balance.perspective];
    const A_ = R.autonomy;
    return {
      spec: SPEC_VERSION,
      company: { industry: A.B2, peopleBesidesPresident: answerLabel(A, 'B3'), solo: R.solo, yearsSinceFounding: A.B4 ? answerLabel(A, 'B4') : null,
        salesTrend3y: answerLabel(A, 'B8'), profitTrend3y: answerLabel(A, 'B9'), borrowing: answerLabel(A, 'B10'), mainInterest: R.interest ? R.interest.label : null },
      perspective: { key: R.balance.perspective, description: perspectiveText },
      balance: R.balance.items.map(function (b) {
        return { name: b.name, role: b.sub, evaluation: b.level ? BALANCE_LEVELS[b.level].label : { hold: '判定保留', solo: '一人企業のため総合評価なし', partial: '一部対象外' }[b.status] || null,
          averageForReference: b.status === 'solo' ? null : b.average, evaluatedDomains: b.judgedCount + '/' + b.total,
          domains: b.domains.map(domainInfo), domainsBelow70: b.flagged.map(function (f) { return DMAP[f.id].name + '（' + f.score + '点・' + LEVELS[f.level].label + '）'; }) };
      }),
      referenceClass: R.overall.status === 'judged' ? R.overall.grade : '判定保留',
      future: { status: { judged: '判定済み', hold: '判定保留', not_done: '未実施' }[R.future.status] || R.future.status, score: R.future.status === 'judged' ? R.future.score : null, level: lvl(R.future), matrix: R.matrix.status === 'judged' ? R.matrix.name : R.matrix.label },
      organizationalAutonomy: {
        presidentDependency: A_.dependency.status === 'judged' ? { low: '低', mid: '中', high: '高' }[A_.dependency.level] : '判定保留',
        dependencyIndicators: A_.dependency.flags.filter(function (f) { return f.state === 'hit'; }).map(function (f) { return f.t; }),
        staffAutonomyFoundation: A_.staff.status === 'judged' ? lvl(R.domains.d5) : A_.staff.status === 'na' ? '対象外（社員なし）' : '判定保留',
        note: '社員自律は人材自律力の回答にもとづく。社長依存から算出したものではない。社員の意識は測定していない。'
      },
      expertise: R.expertise.show ? R.expertise.text : null,
      presidentTime: { weeklyHoursMid: R.time.hours, managementPct: R.time.keieiPct, desiredManagementPct: R.time.targetPct },
      observations: R.gaps.fired.map(function (g) { return { name: g.name, observed: g.reading, hypothesis: g.hypo }; }),
      unknownTopics: R.unknowns.map(function (u) { return u.text; }),
      answersByDomain: answersByDomain
    };
  }

  // 回答の同一性を判定するための安定した文字列（AI所見の破棄・連打防止に使う）
  function stableKey(A) {
    const keys = Object.keys(A).sort();
    return JSON.stringify(keys.map(function (k) { return [k, A[k] && typeof A[k] === 'object' && !Array.isArray(A[k]) ? Object.keys(A[k]).sort().map(function (x) { return [x, A[k][x]]; }) : A[k]]; }));
  }

  return {
    SPEC_VERSION: SPEC_VERSION, APP_VERSION: APP_VERSION, QUESTIONS: QUESTIONS, QMAP: QMAP, DOMAINS: DOMAINS, DMAP: DMAP,
    BASE_DOMAINS: BASE_DOMAINS, FUTURE_QS: FUTURE_QS, BASIC: BASIC, BMAP: BMAP, INDUSTRIES: INDUSTRIES, HOURS: HOURS, TIME_KEYS: TIME_KEYS,
    INTEREST: INTEREST, LEVELS: LEVELS, THRESHOLDS: THRESHOLDS, GRADES: GRADES, GRADE_HEADING: GRADE_HEADING, GRADE_NOTE: GRADE_NOTE, MATRIX: MATRIX, MATRIX_NOTE: MATRIX_NOTE,
    BALANCE: BALANCE, BALANCE_LEVELS: BALANCE_LEVELS, BALANCE_NOTE: BALANCE_NOTE, EMOTIONAL_NOTE: EMOTIONAL_NOTE, AUTONOMY_TEXT: AUTONOMY_TEXT,
    GAPS: GAPS, GAP_HYPO: GAP_HYPO, FLAGS: FLAGS, WEEKS_PER_YEAR: WEEKS_PER_YEAR, U_LABEL: U_LABEL, AUTO_IDS: AUTO_IDS,
    autoTargets: autoTargets, applyAuto: applyAuto, isVisible: isVisible, isAutoTarget: isAutoTarget, optionsFor: optionsFor,
    normalize: normalize, validate: validate, checkQuestion: checkQuestion,
    roundScore: roundScore, levelOf: levelOf, scoreItem: scoreItem, scoreDomain: scoreDomain, overallOf: overallOf,
    dependencyOf: dependencyOf, timeOf: timeOf, fmt1: fmt1, report: report, buildAIInput: buildAIInput,
    answerLabel: answerLabel, domainLine: domainLine, stableKey: stableKey
  };
});
