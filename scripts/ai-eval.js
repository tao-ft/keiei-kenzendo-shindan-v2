#!/usr/bin/env node
/* AI所見の確認用スクリプト（TAOのローカル環境、または保護されたテスト環境で実行）
 * - 本番と同じプロンプト・入力データ（api/insight.js の buildRequest）と出力検証（validateOutput）を使います。
 * - デプロイ済みのサイトやそのセキュリティ設定（Turnstile・レート制限）には一切触れず、Anthropic API を直接呼びます。
 * - APIキーは環境変数で渡し、ファイルには書き出しません。
 * - 呼び出しは1ケース1回・最大10回。自動での再生成はしません。
 *
 * 使い方：
 *   node scripts/ai-eval.js --dry-run                       … APIを呼ばずに、各ケースの入力と診断結果だけを出力
 *   ANTHROPIC_API_KEY=... ANTHROPIC_MODEL=... node scripts/ai-eval.js [--cases 1,2,5] [--price-in 2 --price-out 10]
 *   （--price-in / --price-out は100万トークンあたりのドル。指定すると概算の利用料を表示）
 * 出力：test-output/ai-eval-YYYYMMDD-HHMM.md と .json
 */
'use strict';
const fs = require('fs');
const path = require('path');
const C = require('../public/assessment-core.js');
const insight = require('../api/insight.js');
const { base } = require('../test/helpers');
const CASES = require('../test/fixtures/ai-cases.js');

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const dry = args.includes('--dry-run');
const pick = opt('--cases') ? opt('--cases').split(',').map(Number) : null;
const priceIn = Number(opt('--price-in') || 0), priceOut = Number(opt('--price-out') || 0);
const MAX_CALLS = 10;

// 断定・誘導などの表現の自動検出（補助。文章の妥当性を保証するものではありません）
const WATCH = [
  [/に違いありません|間違いなく|明らかです|必ず/, '強い断定'],
  [/やりがいがない|やりがいを感じていない|理念が浸透していない|浸透していません|意識が低い/, '社員の意識の断定'],
  [/コア・コンピタンスは|企業DNAは|独自の強みは/, 'コア・コンピタンス等の特定'],
  [/すべきです|べきです|しなければなりません/, '押し付け'],
  [/お申し込み|高解像度経営分析|ご相談ください|診断を受けて/, '営業的な誘導'],
  [/\d{2,3}点/, 'スコアの繰り返し'],
  [/原因は.{0,20}です。/, '原因の断定']
];

function stamp() { const d = new Date(); const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; }
function summarize(R) {
  const lv = x => x.level ? C.LEVELS[x.level].label : { hold: '判定保留', na: '対象外', not_done: '未実施' }[x.status];
  return {
    健全度診断所見: R.overall.grade === 'HOLD' ? '判定保留' : R.overall.grade,
    領域: C.BASE_DOMAINS.concat(['d7']).map(d => `${C.DMAP[d].no}${R.domains[d].status === 'judged' ? R.domains[d].score : lv(R.domains[d])}`).join(' '),
    バランス: R.balance.items.map(b => `${b.name}:${b.level ? C.BALANCE_LEVELS[b.level].label : b.status}${b.average != null && b.status !== 'solo' ? '(平均' + b.average + ')' : ''}`).join(' / '),
    社長依存: R.dependency.status === 'judged' ? { low: '低', mid: '中', high: '高' }[R.dependency.level] : '判定保留',
    マトリクス: R.matrix.status === 'judged' ? R.matrix.name : R.matrix.label,
    確認ポイント: R.gaps.fired.map(g => g.name).join('、') || 'なし',
    分析視点キー: R.balance.perspective
  };
}

async function main() {
  const key = process.env.ANTHROPIC_API_KEY, model = process.env.ANTHROPIC_MODEL;
  if (!dry && (!key || !model)) { console.error('ANTHROPIC_API_KEY と ANTHROPIC_MODEL を環境変数で指定してください（または --dry-run）。'); process.exit(1); }
  const list = CASES.filter(c => !pick || pick.includes(c.no)).slice(0, MAX_CALLS);
  const rows = [];
  let tin = 0, tout = 0;
  for (const cs of list) {
    const A = base(cs.over);
    const { R, input, body } = insight.buildRequest(A, model || '(dry-run)');
    const row = { no: cs.no, name: cs.name, viewpoint: cs.viewpoint, input: cs.over, result: summarize(R), aiInput: input };
    if (!dry) {
      try {
        const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' }, body: JSON.stringify(body) });
        const data = await r.json();
        if (!r.ok) { row.error = `HTTP ${r.status} ${data && data.error ? data.error.type : ''}`; }
        else {
          const raw = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
          const v = insight.validateOutput(raw);
          row.text = v.text; row.chars = v.chars; row.validation = v.ok ? '合格' : '不合格（' + v.reasons.join(',') + '）';
          row.watch = WATCH.filter(([re]) => re.test(v.text)).map(([, label]) => label);
          row.usage = data.usage || null;
          if (data.usage) { tin += data.usage.input_tokens || 0; tout += data.usage.output_tokens || 0; }
        }
      } catch (e) { row.error = String(e && e.message || e); }
      console.log(`ケース${cs.no} ${cs.name}：${row.error || row.validation + '・' + row.chars + '字'}`);
    } else console.log(`ケース${cs.no} ${cs.name}：${row.result.分析視点キー}`);
    rows.push(row);
  }
  const cost = priceIn || priceOut ? (tin * priceIn + tout * priceOut) / 1e6 : null;
  const dir = path.join(__dirname, '..', 'test-output'); fs.mkdirSync(dir, { recursive: true });
  const base_ = path.join(dir, 'ai-eval-' + stamp());
  fs.writeFileSync(base_ + '.json', JSON.stringify({ model: model || null, dryRun: dry, tokens: { input: tin, output: tout }, estimatedUSD: cost, rows }, null, 1));
  let md = `# AI所見の確認結果（${new Date().toLocaleString('ja-JP')}）\n\nモデル：${model || '（dry-run）'}　呼び出し：${dry ? 0 : list.length}回　トークン：入力${tin}・出力${tout}${cost != null ? `　概算 $${cost.toFixed(4)}` : ''}\n\n`;
  md += '> 断定表現などの自動検出は補助的なものです。文章の妥当性を保証するものではありません。必ず人が読んで確認してください。\n\n';
  md += '| No | ケース | 診断結果 | 期待する分析視点 | 文字数 | 出力検証 | 自動検出（補助） |\n|---|---|---|---|---|---|---|\n';
  rows.forEach(r => { md += `| ${r.no} | ${r.name} | ${Object.entries(r.result).map(([k, v]) => k + '：' + v).join('<br>')} | ${r.viewpoint} | ${r.chars ?? '—'} | ${r.error || r.validation || '—'} | ${(r.watch || []).join('、') || (dry ? '—' : 'なし')} |\n`; });
  rows.forEach(r => { md += `\n## ケース${r.no}：${r.name}\n\n入力（基準の回答からの変更点）：\`${JSON.stringify(r.input)}\`\n\n${r.text ? r.text.split('\n').map(l => l.startsWith('■') ? '**' + l.slice(1) + '**' : l).join('\n\n') : '（未生成）'}\n`; });
  fs.writeFileSync(base_ + '.md', md);
  console.log('\n出力：' + path.relative(process.cwd(), base_) + '.md / .json');
}
main();
