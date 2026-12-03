#!/usr/bin/env node
// data/questions-v2.json（唯一の設問定義）から public/assessment-data.js を生成する。
// 使い方：node scripts/build-data.js        … 生成
//         node scripts/build-data.js --check … 生成済みファイルがJSONと一致するか確認（不一致なら終了コード1）
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const src = path.join(root, 'data', 'questions-v2.json');
const out = path.join(root, 'public', 'assessment-data.js');

function render() {
  const json = JSON.parse(fs.readFileSync(src, 'utf8'));
  return [
    '// このファイルは scripts/build-data.js が data/questions-v2.json から自動生成します。直接編集しないでください。',
    '(function (root, data) {',
    "  if (typeof module === 'object' && module.exports) module.exports = data;",
    '  else root.TAO_QUESTIONS = data;',
    "})(typeof self !== 'undefined' ? self : this, " + JSON.stringify(json, null, 1) + ');',
    ''
  ].join('\n');
}

const text = render();
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  if (cur !== text) { console.error('public/assessment-data.js が data/questions-v2.json と一致しません。node scripts/build-data.js を実行してください。'); process.exit(1); }
  console.log('assessment-data.js は最新です。');
} else {
  fs.writeFileSync(out, text);
  console.log('生成しました：' + path.relative(root, out));
}
