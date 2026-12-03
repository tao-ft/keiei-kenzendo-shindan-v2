# TAO 経営健全度診断 Ver.2.0（企業DNA経営システム 無料初診）

仕様：`docs/design-v2.md`（TAO-BHA-2.0 r2。第10章＝r1の確認回答、第12章＝r2の追加・修正、第11章＝変更履歴）
設問定義：`data/questions-v2.json`（唯一の定義。画面・サーバーはここから生成したデータを使う）

> **現行 Ver.1.0 の公開環境（GitHub リポジトリ・Vercel プロジェクト・スプレッドシート・Apps Script）には一切手を加えません。**
> Ver.2.0 は、新しいリポジトリ（または新しいブランチ）・新しい Vercel プロジェクト・テスト用スプレッドシートで動かします。

---

## 1. 構成

| ファイル | 役割 |
|---|---|
| `public/index.html` | 画面（導入・同意説明 → 基本情報 → 6領域 → 時間 → 未来（任意）→ 結果・PDF・AI所見・申込） |
| `public/assessment-core.js` | 採点モジュール。normalize → validate → score → flags → gaps → report。画面とサーバーで共用 |
| `public/assessment-data.js` | `data/questions-v2.json` から自動生成（直接編集しない） |
| `public/vendor/` | PDF用ライブラリ（html2canvas 1.4.1、jsPDF 2.5.2。いずれも MIT ライセンス、ライセンス文を同梱）を自前配信 |
| `api/config.js` | 画面が使う公開設定（AI・申込の有効／無効、Turnstile のサイトキー、申込条件）。秘密情報は返さない |
| `api/insight.js` | AI所見（任意・同意後のみ）。サーバーで回答を検証・再計算し、許可した項目だけを Claude API に送る |
| `api/apply.js` | 高解像度経営分析の申し込み（`APPLY_ENABLED=true` のときだけ）。サーバーで再計算し GAS へ中継 |
| `api/_lib/common.js` | 設定判定、リクエスト検証、レート制限（Upstash Redis）、ボット対策（Cloudflare Turnstile）、申込条件（暫定） |
| `apps-script/Code.gs` | スプレッドシート記録（申込IDで重複防止）、通知・自動返信（送信状態を別管理） |
| `scripts/build-data.js` | 設問データの生成・一致確認 |
| `test/` | Node 標準テスト（87件） |
| `test-browser/e2e.py` | ブラウザテスト（Playwright + Chrome、36件） |
| `samples/` | サンプルPDF（AI所見あり・全ギャップ／AI所見なし・スマホ幅） |
| `docs/` | 仕様書（r1）・改修指示書・確認回答の原文 |
| `CHANGES.md` / `OPEN_ISSUES.md` / `TEST_REPORT.md` | 変更一覧と旧新差分／未決定事項・確認したい点／テスト結果 |

外部へ送信するのは、本人が同意したときの AI所見（Anthropic）と申込（Google Apps Script）だけです。フォントやライブラリも外部から読み込みません（Turnstile を有効にした場合だけ、同意後に Cloudflare の部品を読み込みます）。

## 2. 設問・配点を変えるとき

1. `data/questions-v2.json` を編集し、`docs/design-v2.md` の第3章も同じ内容に直す（変更履歴の第11章に追記）。
2. `npm run build` で `public/assessment-data.js` を作り直す。
3. `npm test` で、仕様書・JSON・生成ファイルの一致と全テストを確認する。

判定の閾値・ギャップ条件・文言は `public/assessment-core.js` にまとめています。

## 3. テスト環境の作り方（Ver.1.0 とは別に）

### 3-1. GitHub
新しいリポジトリ（例：`keiei-kenzendo-shindan-v2`）を作り、このフォルダの中身をアップロードします。既存リポジトリを使う場合は、`main` ではなく `v2` などの新しいブランチにしてください。

### 3-2. テスト用スプレッドシートと Apps Script（約10分）
1. **新しい** Google スプレッドシートを作成（例：「経営健全度診断v2_テスト」）。Ver.1.0 のシートは使いません。
2. ［拡張機能］→［Apps Script］に `apps-script/Code.gs` を貼り付け、先頭の `CONFIG`（`SECRET`・`NOTIFY_EMAIL`・`SIGNATURE`）を書き換える。`SECRET` は Ver.1.0 と別の値にします。
3. `testNotify` を実行して権限を承認し、テストメールの到着を確認。
4. ［デプロイ］→［新しいデプロイ］→「ウェブアプリ」、実行ユーザー「自分」、アクセス「全員」でデプロイし、URLを控える。
5. スプレッドシートの共有は担当者だけに限定してください（申込者の個人情報が記録されます）。

### 3-3. Vercel（テスト用プロジェクト）
1. ［Add New］→［Project］で 3-1 のリポジトリ（またはブランチ）を取り込む。Framework は「Other」、Build Command は空欄のままで構いません。
2. 環境変数（［Settings］→［Environment Variables］）を登録して再デプロイ。

| 名前 | 必須 | 内容 |
|---|---|---|
| `APP_ENV` | テスト環境では必須 | `test` にすると、Redis・Turnstile 未設定でもメモリ上の制限で動作確認できます。**未設定は本番扱い**です |
| `ANTHROPIC_API_KEY` | AI所見に必須 | Anthropic の API キー（画面には出ません） |
| `ANTHROPIC_MODEL` | AI所見に必須 | 使用するモデルID。**ソースには固定していません**（下記 3-4） |
| `AI_DAILY_LIMIT` | AI所見に必須（テスト環境でも） | 1日あたりのAI所見の作成回数の上限（全利用者合計）。未設定ならAI所見は動きません。テスト環境では 10〜20 程度を推奨 |
| `AI_RATE_PER_HOUR` | 任意 | 1IPあたり1時間のAI所見回数（初期値 5） |
| `APPLY_ENABLED` | 申込に必須 | `true` で申込を表示。**初期値オフ**（料金・条件の正式承認後に有効化） |
| `GAS_WEBHOOK_URL` / `GAS_SECRET` | 申込に必須 | 3-2 のURLと `SECRET` |
| `APPLY_RATE_PER_HOUR` | 任意 | 1IPあたり1時間の申込回数（初期値 3） |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | 本番で必須 | レート制限の共有ストア（3-5） |
| `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | 本番で必須 | ボット対策（3-6） |
| `RATE_LIMIT_SALT` | 推奨 | IPアドレスをハッシュ化するときの任意の文字列 |
| `PRIVACY_URL` | 公開前に必須 | 個人情報の取扱い説明ページ（https:// で始まるURLのみ表示）。未確定の間は空欄 |
| `AI_RETENTION_NOTE` | 任意 | AI送信先の保持条件の補足文（TAO確認後に設定） |

**本番（`APP_ENV` 未設定）では、Redis・Turnstile・`AI_DAILY_LIMIT` がそろうまでAI所見を、Redis・Turnstile がそろうまで申込を自動的に無効にします。** 無料診断・採点・PDF保存はいつでも利用できます。

### 3-3a. テスト環境のアクセス制限と利用料の抑え方（必ず実施）
`APP_ENV=test` では、Redis や Turnstile が未設定でもAPIが動きます。**外部から誰でも開ける状態のまま、実際の `ANTHROPIC_API_KEY` を設定しないでください。** 第三者に使われると、そのまま利用料が発生します。

**アクセス制限（Vercel の Deployment Protection）**
1. テスト用プロジェクトの［Settings］→［Deployment Protection］を開く。
2. 方式は「Vercel Authentication」、範囲は「All Deployments」を選んで保存する（どちらも全プランで利用可能。追加料金なし）。これで本番用ドメインを含むすべてのURLが、プロジェクトにアクセス権のある Vercel ユーザーだけに制限されます。
3. ログアウトした別のブラウザ（シークレットウィンドウ）でURLを開き、Vercel のログイン画面が出ることを確認してから、APIキーを設定する。
4. 確認に参加する人は、Vercel のチームに招待する。共有リンク（Shareable Links）や Protection Bypass は、必要なときだけ発行し、終わったら無効にする。
5. Password Protection は Pro プランの有料オプション（プロジェクトごとに月20ドル）です。Vercel ユーザーでない人に見てもらう場合の選択肢です。

**利用料の抑え方**
1. Anthropic コンソールで、テスト専用の Workspace を作り、そこでテスト専用のAPIキーを発行する（本番と分ける）。
2. その Workspace に、少額の月額上限（Spend limit）を設定する。
3. Vercel の環境変数で `AI_DAILY_LIMIT`（例：20）と `AI_RATE_PER_HOUR`（例：3）を小さめにする。テスト環境の上限は関数のメモリ上で数えるため目安です。確実な上限は Anthropic 側の Spend limit でかけてください。
4. 動作の確認だけなら、安価なモデル（例：`claude-haiku-5-5`）で確認し、文章の質を確かめる段階で本番予定のモデルに切り替える。
5. 確認が終わったら、テスト環境の `ANTHROPIC_API_KEY` を削除するか、Anthropic コンソールでキーを無効化する。
6. 申込の確認でも、テスト用スプレッドシートと自分のメールアドレスだけを使う（`APPLY_ENABLED` は確認のときだけ `true`）。

### 3-4. AIのモデルID（2026年12月2日に公式ドキュメントで確認）
Anthropic 公式の Models overview（platform.claude.com/docs/en/about-claude/models/overview）で、現行の Claude API モデルIDは次のとおりでした。

| モデル | Claude API ID | 料金（入力／出力 100万トークンあたり） |
|---|---|---|
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | $2 / $10 |
| Claude Haiku 5.5 | `claude-haiku-5-5` | $0.10〜 / $0.50〜 |
| Claude Opus 5.5 | `claude-opus-5-5` | $4 / $20 |

本アプリの用途（600〜900字の所見）では `claude-sonnet-5-5` が候補です。設定前に、Anthropic コンソールまたは `GET https://api.anthropic.com/v1/models` で、TAO のAPIキーで利用できるモデルIDを必ず確認してください。モデルIDや料金は変わることがあります。

### 3-5. Upstash Redis（レート制限の共有ストア）
1. Vercel の［Storage］→［Marketplace］から Upstash（Redis）を追加するか、upstash.com でデータベースを作成。
2. 「REST API」の URL とトークンを `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` に設定。
3. 無料枠（月あたりのコマンド数など）は Upstash の料金ページ・コンソールの Usage で確認してください。本アプリは1回の利用で2〜4コマンド程度を使います。

### 3-6. Cloudflare Turnstile（ボット対策）
1. Cloudflare ダッシュボードの［Turnstile］でサイトを追加し、公開するドメイン（テスト用の `*.vercel.app` を含む）を登録。
2. サイトキーとシークレットキーを `TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` に設定。
3. 無料プランの範囲・条件は Cloudflare の Turnstile のページで確認してください。

### 3-7. AI利用料の上限
Anthropic コンソールで、組織の月額利用上限（Spend limit）も必ず設定してください。`AI_DAILY_LIMIT` はアプリ側の回数制限で、二重の安全策です。

## 4. テストの実行

```bash
npm test                         # 設問データの一致確認 + Node 標準テスト（87件）
pip install playwright           # 初回のみ（Chrome がなければ: playwright install chromium）
python test-browser/e2e.py       # ブラウザテスト（36件）、samples/ にPDFを出力
```
結果は `TEST_REPORT.md` と `test-output/` を参照してください。

### テスト環境での手動確認（TAO側）
0. 3-3a のアクセス制限がかかっていることを確認してから、APIキーを設定する。
1. 架空の会社で最後まで回答（一人企業・社員ありの両方、PC・スマホ）。
2. AI所見：同意 → 作成 → 4見出しで表示されること、回答を見直すと所見が消えること。
3. PDF：AI所見あり／なしの両方で保存し、文字欠け・見出しの孤立・空白ページがないこと。
4. 申込（`APPLY_ENABLED=true` にして）：テスト用シートに1行追加、通知・自動返信メールが届く、同じ画面で再送しても行が増えない。

## 5. 公開前チェックリスト（すべて未決定。TAO が確定するまで本番公開しない）

- [ ] 料金・条件（33,000円税込・ヒアリング90分・報告60分・6か月以内導入時の全額充当）の正式承認 → `api/_lib/common.js` の `TERMS`（変更時は `version` も変更）
- [ ] 相談・関連無料診断のURL（確定するまで画面に表示しない。架空URLは入れない）
- [ ] 個人情報の取扱説明・利用規約 → `PRIVACY_URL`
- [ ] 申込データの保持期間と削除手順（スプレッドシートの運用ルール）
- [ ] AI利用料の月額上限 → Anthropic の Spend limit と `AI_DAILY_LIMIT`
- [ ] 本番の公開URL（Turnstile のドメイン登録にも必要）
- [ ] Anthropic のデータ保持条件の確認 → 必要なら `AI_RETENTION_NOTE`
- [ ] 本番環境で Upstash・Turnstile を設定し、AI・申込が有効になることを確認
- [ ] 表示文言（強み候補・未来の強み候補・確認ポイントの仮説と問い・次の行動）の最終確認（`OPEN_ISSUES.md` C）
- [ ] 実際の試行で所要時間（目安10分）と閾値を検証し、版管理する

## 6. ロールバック

- Ver.2.0 は別プロジェクトのため、Ver.1.0 の公開URLには影響しません。問題があれば Ver.2.0 の Vercel プロジェクトで［Deployments］から以前のデプロイを「Promote to Production」するか、プロジェクトを一時停止します。
- AI所見だけを止める：`ANTHROPIC_MODEL` を削除して再デプロイ（診断・PDFは継続）。
- 申込だけを止める：`APPLY_ENABLED` を削除して再デプロイ。
- 本番を Ver.2.0 に切り替えた後に戻す場合は、ドメインの割り当てを Ver.1.0 のプロジェクトに戻します（Ver.1.0 は残しておいてください）。
- 端末内の保存データは新しいキー（`keiei-health-v2`）を使い、旧版のデータ（`keiei-saigensei-v1`）は読み書きしません。

## 7. データの取り扱い（実装内容）

- 無料診断は匿名で完結し、標準では回答をどこにも保存しません。途中保存は本人が選んだ場合だけ、この端末に版・保存日時とともに7日間保存し、会社名は保存しません。
- AI所見：同意後のみ。送るのは回答コード・業種・規模・計算済み結果だけで、会社名・連絡先・自由記述は送りません。サーバーで計算し直し、AIは採点しません。
- 申込：連絡先と診断データの提供に同意した場合だけ送信。条件の版と同意日時をサーバーで記録します。
- サーバーのログには、回答・メールアドレス・鍵を残しません（状態コードと種類のみ）。IPアドレスはハッシュ化してレート制限にだけ使います。
