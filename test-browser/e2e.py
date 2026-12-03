"""ブラウザでの受入テスト（Playwright + Chrome）
対象：画面遷移・分岐（T07）・旧保存データ（T16）・AI同意と古い応答の破棄（T17 画面側）・申込の再送（T19 画面側）・
      PDF出力（T20）・幅320pxで横スクロールなし・外部送信なし。
/api/* はモック。実API・GAS・Turnstile は TAO のテスト環境で確認する。

使い方：
  pip install playwright   （Chrome がない場合は playwright install chromium）
  python test-browser/e2e.py   → test-output/e2e-result.json、samples/*.pdf を出力
"""
import json, os, sys, threading, time, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC = os.path.join(ROOT, 'public')
OUT = os.path.join(ROOT, 'test-output'); os.makedirs(OUT, exist_ok=True)
SAMPLES = os.path.join(ROOT, 'samples'); os.makedirs(SAMPLES, exist_ok=True)
PORT = 8765
BASE = f'http://127.0.0.1:{PORT}/index.html'
CHROME = os.environ.get('CHROME_PATH', '/usr/bin/google-chrome')

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def serve():
    h = functools.partial(Quiet, directory=PUBLIC)
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(('127.0.0.1', PORT), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv

TERMS = {"version": "2026-12-02-provisional", "priceLabel": "33,000円（税込）", "items": ["資料分析", "ヒアリング 90分", "報告 60分"], "credit": "充当条件"}
AI_TEXT = '\n'.join(['■御社の経営を支えているもの', '回答Q5・Q6からは、利益を意識した判断が行われている可能性があります。' * 4,
                     '■回答から見えた構造', '回答Q16とQ18の組み合わせからは、基準の適用範囲を確認する余地がうかがえます。' * 4,
                     '■今後確認したいこと', '・直近1か月の判断待ちの事例を3件確認する。' * 3,
                     '■現時点で判断できないこと', '未把握の項目（Q8など）は、試算や記録を確認するまで判断できません。' * 3])

results = []
def record(name, ok, detail=''):
    results.append({'name': name, 'pass': bool(ok), 'detail': detail})
    print(('PASS ' if ok else 'FAIL ') + name + ('  ' + str(detail) if detail and not ok else ''))

def new_page(browser, w=1280, h=900, cfg=None, insight=None, apply=None, external=None):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, accept_downloads=True, locale='ja-JP')
    page = ctx.new_page()
    def handle(route):
        url = route.request.url
        if url.endswith('/api/config'):
            return route.fulfill(status=200, content_type='application/json', body=json.dumps(cfg or {"aiEnabled": False, "applyEnabled": False}))
        if url.endswith('/api/insight'):
            return insight(route) if insight else route.fulfill(status=503, body='{"error":"not_configured"}', content_type='application/json')
        if url.endswith('/api/apply'):
            return apply(route) if apply else route.fulfill(status=503, body='{}', content_type='application/json')
        if not url.startswith(f'http://127.0.0.1:{PORT}'):
            if external is not None: external.append(url)
            return route.abort()
        return route.continue_()
    page.route('**/*', handle)
    return ctx, page

def no_hscroll(page):
    return page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')

def answer_step(page):
    """表示中のステップの設問すべてに、最初の選択肢（A）で回答する"""
    page.evaluate('''() => {
      document.querySelectorAll('fieldset.q').forEach(fs => {
        const r = fs.querySelector('input[type=radio]:not(:checked)');
        if (r && !fs.querySelector('input[type=radio]:checked')) { r.click(); }
      });
    }''')
    # 再描画後の設問にも回答（分岐で現れた設問）
    for _ in range(4):
        page.evaluate('''() => {
          document.querySelectorAll('fieldset.q').forEach(fs => {
            if (fs.querySelector('input[type=radio]') && !fs.querySelector('input[type=radio]:checked')) fs.querySelector('input[type=radio]').click();
            if (fs.querySelector('input[type=checkbox]') && !fs.querySelector('input[type=checkbox]:checked') && fs.id !== 'f-B12') {
              const none = [...fs.querySelectorAll('input[type=checkbox]')].find(x => x.value === 'NONE'); (none || fs.querySelector('input[type=checkbox]')).click();
            }
          });
          const s = document.querySelector('select[data-sel]'); if (s && !s.value) { s.value = s.options[1].value; s.dispatchEvent(new Event('change')); }
        }''')
    if page.query_selector('[data-t2]'):
        for k, v in [('genba', 40), ('eigyo', 30), ('kanri', 20), ('keiei', 10)]:
            page.fill(f'#in-T2-{k}', str(v))
        page.fill('#in-T3', '30')

def walk_to_result(page, mobile=False):
    page.goto(BASE); page.wait_for_selector('#start')
    page.check('#ack'); page.click('#start')
    overflow = []
    for i in range(12):
        if page.query_selector('#report'): break
        if not page.query_selector('#next'): break
        if page.query_selector('#f-FUT') and not page.query_selector('input[name=FUT]:checked'):
            page.check('input[name=FUT][value=answer]')
        answer_step(page)
        if mobile and not no_hscroll(page): overflow.append(page.inner_text('.stepname'))
        page.click('#next')
        page.wait_for_timeout(50)
    return overflow

def set_state(page, answers, company='', step_to_result=True):
    page.evaluate('''([a, c]) => { A = a; AUTO = []; company = c; ack = true; const S = steps(); go(S.length - 1); }''', [answers, company])

HEAVY = {"B2": "製造業", "B3": "C", "B8": "A", "B9": "B", "B10": "A", "B11": "D", "B13": "C", "B14": "A", "B12": ["A", "B"],
         "T1": "D", "T2": {"genba": 60, "eigyo": 20, "kanri": 15, "keiei": 5}, "T3": 30, "FUT": "answer",
         "Q1": "U", "Q2": "C", "Q3": "C", "Q4": "A", "Q5": "A", "Q6": "D", "Q7": "B", "Q8": "U", "Q9": "C",
         "Q10": "A", "Q11": "D", "Q12": "A", "Q13": "C", "Q14": "C", "Q15": ["a", "b", "c"], "Q16": "A", "Q17": "C", "Q18": "C",
         "Q19": "D", "Q20": "A", "Q21": "A", "Q22": "B", "Q23": "B", "Q24": "D", "Q25": "C", "Q26": "A",
         "Q27": "C", "Q28": "A", "Q29": "D"}

def main():
    srv = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME if os.path.exists(CHROME) else None, args=['--no-sandbox'])
        # E1 デスクトップで最初から最後までクリックで回答
        ext = []
        ctx, page = new_page(browser, external=ext)
        walk_to_result(page)
        record('E1 クリックで全ステップを回答し結果まで到達（デスクトップ）', page.query_selector('#report') is not None)
        txt = page.inner_text('#report')
        record('E1 結果に参考分類・6領域・未来・依存・時間・次の行動を表示', all(s in txt for s in ['経営基盤充実型', '6つの領域', '未来適応力', '社長依存の確認', '社長の時間', '次の行動']), txt[:200])
        record('E1 AI未設定でも結果とPDFボタンを表示', page.query_selector('#pdfbtn') is not None and 'AI所見は現在ご利用いただけません' in page.inner_text('#aisec'))
        record('E1 外部への通信なし（フォント・CDNを含む）', len(ext) == 0, ext)
        ctx.close()
        # E1m 幅320px
        ctx, page = new_page(browser, 320, 640)
        of = walk_to_result(page, mobile=True)
        record('E1m 幅320pxで全ステップ横スクロールなし', not of, of)
        record('E1m 幅320pxで結果画面に横スクロールなし', no_hscroll(page))
        page.screenshot(path=os.path.join(OUT, 'result-320.png'), full_page=True)
        ctx.close()

        # E2 T07 分岐（Q10=D → Q11非表示、Q10=A → Q11表示・Aなし・未回答エラー）
        ctx, page = new_page(browser)
        page.goto(BASE); page.wait_for_selector('#start')
        page.evaluate('''() => { A = {B2:'製造業',B3:'C',B8:'B',B9:'B',B10:'A',B11:'G',B13:'A',B14:'B'}; AUTO=[]; ack = true; go(4); }''')
        page.check('input[name=Q10][value=D]')
        hidden = page.query_selector('#f-Q11') is None
        auto_txt = page.inner_text('.autoans') if page.query_selector('.autoans') else ''
        page.check('input[name=Q10][value=A]')
        shown = page.query_selector('#f-Q11') is not None
        no_a = page.query_selector('#f-Q11 input[value=A]') is None and page.query_selector('#f-Q11 input[value=B]') is not None
        for q in ['Q12', 'Q13', 'Q14']: page.check(f'input[name={q}][value=A]')
        page.click('#next')
        err = page.inner_text('#errbox') if page.query_selector('#errbox') else ''
        record('E2 T07 Q10=DでQ11は自動（非表示・自動回答の表示あり）', hidden and '問11' in auto_txt, auto_txt)
        record('E2 T07 Q10=Aに変えるとQ11が再表示され、Aは選べない', shown and no_a)
        record('E2 T07 Q11未回答では次へ進めず、エラー一覧に問11', '問11' in err, err)
        ctx.close()

        # E3 T16 旧版データを読み込まない／期限切れは削除／保存は明示オプトイン・会社名なし
        ctx, page = new_page(browser)
        page.goto(BASE)
        page.evaluate('''() => { localStorage.setItem('keiei-saigensei-v1', JSON.stringify({A:{B1:'旧',Q1:'A'}, step:5}));
          localStorage.setItem('keiei-health-v2', JSON.stringify({v:'keiei-health-v2', savedAt:1, expiresAt: Date.now()-1000, step:3, A:{Q1:'A'}})); }''')
        page.reload(); page.wait_for_selector('#start')
        btn = page.inner_text('#start')
        expired_removed = page.evaluate("localStorage.getItem('keiei-health-v2') === null")
        record('E3 T16 旧版の保存データ（keiei-saigensei-v1）を読み込まない', btn == '診断を始める', btn)
        record('E3 7日を過ぎた保存データは削除', expired_removed)
        page.check('#ack'); page.click('#start')
        none_saved = page.evaluate("localStorage.getItem('keiei-health-v2') === null")
        page.fill('#in-B1', '株式会社ひみつ'); page.check('input[name=B3][value=C]')
        record('E3 保存は標準オフ（同意なしで端末に保存しない）', none_saved and page.evaluate("localStorage.getItem('keiei-health-v2') === null"))
        page.goto(BASE); page.wait_for_selector('#start')
        page.check('#ack'); page.check('#saveopt'); page.click('#start')
        page.fill('#in-B1', '株式会社ひみつ'); page.check('input[name=B3][value=C]')
        stored = page.evaluate("localStorage.getItem('keiei-health-v2') || ''")
        record('E3 オプトイン時は版・保存日時・期限付きで保存し、会社名は保存しない', '"B3":"C"' in stored and 'ひみつ' not in stored and 'expiresAt' in stored and ('"spec":"' + page.evaluate('C.SPEC_VERSION') + '"') in stored)
        page.reload(); page.wait_for_selector('#start')
        record('E3 再訪時に続きから再開でき、削除ボタンがある', page.inner_text('#start') == '保存した続きから回答する' and page.query_selector('#delsaved') is not None)
        page.click('#delsaved')
        record('E3 削除ボタンで保存データが消える', page.evaluate("localStorage.getItem('keiei-health-v2') === null"))
        ctx.close()

        # E4 T17 AI：同意なしは送信ゼロ／成功表示／429でも結果維持／回答変更で破棄／古い応答を破棄
        calls = []
        mode = {'status': 200, 'delay': 0}
        def insight(route):
            calls.append(json.loads(route.request.post_data))
            if mode['delay']: time.sleep(mode['delay'])
            if mode['status'] != 200: return route.fulfill(status=mode['status'], content_type='application/json', body=json.dumps({'error': 'rate_limited'}))
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'text': AI_TEXT}))
        cfg = {"aiEnabled": True, "applyEnabled": False, "turnstileSiteKey": ""}
        ctx, page = new_page(browser, cfg=cfg, insight=insight)
        page.goto(BASE); page.wait_for_selector('#start'); page.wait_for_timeout(200)
        set_state(page, HEAVY, '株式会社サンプル')
        page.wait_for_selector('#aibtn')
        disabled = page.is_disabled('#aibtn')
        page.evaluate("document.querySelector('#aibtn').disabled = false; document.querySelector('#aibtn').click()")
        page.wait_for_timeout(300)
        record('E4 T17 同意なしではAIへ送信しない（送信0件）', disabled and len(calls) == 0, len(calls))
        page.check('#aiconsent'); page.click('#aibtn'); page.wait_for_selector('#aiout .card')
        sent = calls[-1] if calls else {}
        record('E4 同意後に送信、会社名・B1を含まない', len(calls) == 1 and 'サンプル' not in json.dumps(sent, ensure_ascii=False) and 'B1' not in sent.get('answers', {}))
        record('E4 AI所見はテキストとして描画（見出し4つ）', len(page.query_selector_all('#aiout h4')) == 4)
        page.click('#aibtn', force=True); page.wait_for_timeout(200)
        record('E4 同一回答の連打で再送しない', len(calls) == 1, len(calls))
        # 回答変更でAI所見を破棄
        page.evaluate("() => { A.Q1 = 'A'; const S = steps(); go(S.length - 1); }")
        record('E4 回答を変えるとAI所見を破棄', len(page.query_selector_all('#aiout h4')) == 0 and 'AI所見は作成していません' in page.inner_text('#aistate'))
        # 429
        mode['status'] = 429
        page.check('#aiconsent'); page.click('#aibtn'); page.wait_for_timeout(500)
        record('E4 T17 429でも結果とPDFボタンは維持し、案内を表示', page.query_selector('#report') is not None and '利用が集中' in page.inner_text('#ainote'))
        # 古い応答の破棄：応答待ちの間に回答を変更
        mode['status'] = 200; mode['delay'] = 1.2
        page.evaluate("() => { A.Q2 = 'B'; const S = steps(); go(S.length - 1); }")
        page.check('#aiconsent'); page.click('#aibtn'); page.wait_for_timeout(200)
        page.evaluate("() => { A.Q2 = 'C'; const S = steps(); go(S.length - 1); }")
        page.wait_for_timeout(1800)
        record('E4 T17 回答変更後に届いた古い応答は表示しない', len(page.query_selector_all('#aiout h4')) == 0)
        mode['delay'] = 0
        # PDF（AI所見あり・全ギャップ・長文）
        page.check('#aiconsent'); page.click('#aibtn'); page.wait_for_selector('#aiout .card')
        with page.expect_download(timeout=60000) as dl:
            page.click('#pdfbtn')
        path = os.path.join(SAMPLES, 'sample-report-with-ai.pdf'); dl.value.save_as(path)
        pages = page.evaluate('window.__lastPdf.getNumberOfPages()')
        record('E5 T20 PDF保存（AI所見あり・全ギャップ・日本語）', os.path.getsize(path) > 50000, f'{pages}ページ')
        fired = page.evaluate('C.report(A).gaps.fired.length')
        record('E5 全ギャップを結果に掲載', len(page.query_selector_all('#report .card h4')) >= fired, fired)
        page.screenshot(path=os.path.join(OUT, 'result-desktop.png'), full_page=True)
        ctx.close()
        # PDF（AI所見なし・スマホ幅）
        ctx, page = new_page(browser, 375, 800)
        page.goto(BASE); page.wait_for_selector('#start')
        set_state(page, HEAVY, '')
        with page.expect_download(timeout=60000) as dl:
            page.click('#pdfbtn')
        path2 = os.path.join(SAMPLES, 'sample-report-no-ai-mobile.pdf'); dl.value.save_as(path2)
        record('E5 T20 AI所見なし・スマホ幅でもPDF保存', os.path.getsize(path2) > 30000)
        record('E5 PDFにAI未生成と表示', 'AI所見は作成していません' in page.inner_text('#report'))
        ctx.close()

        # E6 申込：APPLY_ENABLED のときだけ表示、同じ申込IDで再送、メール失敗を区別
        ap = []
        def apply(route):
            b = json.loads(route.request.post_data); ap.append(b)
            reply = 'failed' if len(ap) == 1 else 'sent'
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'ok': True, 'recorded': True, 'duplicate': len(ap) > 1, 'applicationId': b['applicationId'], 'notify': 'sent', 'reply': reply}))
        ctx, page = new_page(browser)
        page.goto(BASE); page.wait_for_selector('#start'); set_state(page, HEAVY)
        record('E6 APPLY_ENABLEDがオフなら申込を表示しない', page.query_selector('#ap-btn') is None)
        ctx.close()
        ctx, page = new_page(browser, cfg={"aiEnabled": False, "applyEnabled": True, "terms": TERMS, "turnstileSiteKey": ""}, apply=apply)
        page.goto(BASE); page.wait_for_selector('#start'); page.wait_for_timeout(200); set_state(page, HEAVY, '株式会社サンプル')
        page.wait_for_selector('#ap-btn')
        sec = page.inner_text('#applysec')
        record('E6 申込名称と暫定料金を表示、医療的表現なし', '高解像度経営分析' in sec and '経営構造と自社の可能性を深く知るために' in sec and '33,000円' in sec and '精密検査' not in sec)
        page.fill('#ap-name', '山田 太郎'); page.fill('#ap-mail', 'taro@example.com')
        page.click('#ap-btn'); page.wait_for_timeout(200)
        record('E6 同意なしでは送信しない', len(ap) == 0)
        page.check('#ap-consent'); page.click('#ap-btn'); page.wait_for_timeout(400)
        n1 = page.inner_text('#ap-note')
        page.click('#ap-btn'); page.wait_for_timeout(400)
        n2 = page.inner_text('#ap-note')
        record('E6 T19 メール失敗時は「受付済み・メール未送信」と表示し、再送は同じ申込ID', len(ap) == 2 and ap[0]['applicationId'] == ap[1]['applicationId'] and '受け付けました' in n1 and '失敗' in n1 and '確認のメールをお送りしました' in n2, [n1, n2])
        record('E6 会社名は申込フォームの任意項目として送信', ap and ap[0]['contact']['company'] == '株式会社サンプル')
        ctx.close()
        # E7 r2：未来への取り組みに見られる強み候補・仮説の区別表示・判定不能の一覧
        LOWBASE = dict(HEAVY); LOWBASE.update({"Q27": "B", "Q28": "A", "Q29": "A", "Q30": "A", "Q12": "U", "Q13": "U", "Q3": "C", "Q6": "D", "Q16": "D", "Q18": "A"})
        ctx, page = new_page(browser)
        page.goto(BASE); page.wait_for_selector('#start'); set_state(page, LOWBASE, '')
        rt = page.inner_text('#report')
        record('E7 r2 未来への取り組みに見られる強み候補を別枠で表示（先頭はQ30）', '未来への取り組みに見られる強み候補' in rt and '検討した候補をお客様に試し' in rt and '経営基盤の評価にかかわらず' in rt)
        record('E7 r2 確認ポイントに「考えられる背景（仮説）」と「考えてみたい問い」を区別して表示', '考えられる背景（仮説）' in rt and '考えてみたい問い' in rt and '回答から確認できたこと' in rt)
        record('E7 r2 業務再現力が判定保留のときG12を判定不能として一覧表示', '判定できなかった組み合わせ' in rt and 'G12 業務整備と価値創造' in rt and page.evaluate("C.report(A).domains.d3.status") == 'hold')
        with page.expect_download(timeout=60000) as dl:
            page.click('#pdfbtn')
        path3 = os.path.join(SAMPLES, 'sample-report-future-strength.pdf'); dl.value.save_as(path3)
        record('E7 r2 未来の強み候補を含むPDFを保存', os.path.getsize(path3) > 30000)
        page.set_viewport_size({'width': 320, 'height': 640})
        record('E7 幅320pxで新しいカードも横スクロールなし', no_hscroll(page))
        ctx.close()
        browser.close()
    srv.shutdown()
    json.dump(results, open(os.path.join(OUT, 'e2e-result.json'), 'w'), ensure_ascii=False, indent=1)
    failed = [r for r in results if not r['pass']]
    print(f'\n{len(results) - len(failed)} / {len(results)} passed')
    sys.exit(1 if failed else 0)

if __name__ == '__main__':
    main()
