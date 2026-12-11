"""Exercise the compiled Apps Script DEV frontend against the in-memory Apps Script engine."""
import unittest

from test_core_stability import Backend, CLOCK, ROOT, sync_playwright

URL = "https://mono-apps-script-dev.test/"
SCOPE = "a" * 64
PREFIX = f"MONO-GAS-DEV::mono07:{SCOPE}:"
BUNDLE = ROOT / "mono-1.0/dist-dev/Index.html"
BRIDGE = """
window.devRequests = [];
window.google = {script:{get run(){
  let ok,fail;
  const runner=new Proxy({}, {get(_,method){
    if(method==='withSuccessHandler')return fn=>{ok=fn;return runner};
    if(method==='withFailureHandler')return fn=>{fail=fn;return runner};
    return p=>devRequests.push({method,p,ok,fail});
  }});
  return runner;
}}};
"""


class AppsScriptDevBrowser(unittest.TestCase):
    def test_compiled_dev_form_sync_and_lost_valuation_response(self):
        html = BUNDLE.read_text().replace("MONO_DEV_SCOPE_100", SCOPE)
        self.assertNotIn("Scenario Lab", html)
        with Backend() as server, sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path="/usr/lib/chromium/chromium", args=["--no-sandbox"])
            context = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
            context.route("**/*", lambda r: r.fulfill(body=html, content_type="text/html") if r.request.url == URL else r.abort())
            context.add_init_script(BRIDGE)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.clock.install(time=CLOCK)

            def wait_rpc(method):
                page.wait_for_function("m => devRequests.some(r => r.method === m && !r.answer)", arg=method)
                return page.evaluate("""m => {
                    const req = devRequests.find(r=>r.method===m && !r.answer);
                    req.answer=true; return { p:req.p, n:devRequests.indexOf(req) };
                }""", method)

            def call(method, drop=False):
                req = wait_rpc(method)
                response = server.call(method, req.get("p"))
                if not drop:
                    page.evaluate("([n,value])=>devRequests[n].ok(value)", [req["n"], response])
                return req

            page.goto(URL)
            call("monoRecoveryCapabilities086")
            call("monoBoot083")
            page.locator(".hero-amount").wait_for()
            self.assertIn("1.0 DEV", page.title())
            self.assertIsNone(page.evaluate("window.MONO"))
            page.locator("#fab").click()
            page.locator("#fAmt").fill("18000")
            page.locator("#fName").fill("DEV cafe invoice")
            page.get_by_role("radio", name="Food", exact=True).click()
            page.locator('[data-act="submit"][data-and="0"]').click()
            page.wait_for_function("pre=>Object.keys(localStorage).some(k=>k.startsWith(pre+'q:'))", arg=PREFIX)
            self.assertEqual(server.call("rows", "Transactions"), [])
            page.locator('[data-act="sync-center"]').click()
            page.locator('.sync-hero [data-act="sync-now"]').click()
            req = wait_rpc("monoSync082")
            other = context.new_page()
            other.goto(URL)
            other.locator(".hero-amount").wait_for()
            other.locator("#fab").click()
            other.locator("#fAmt").fill("19000")
            other.get_by_role("radio", name="Food", exact=True).click()
            other.locator('[data-act="submit"][data-and="0"]').click()
            other.get_by_text("Storage coordination is unavailable or another tab is busy.", exact=True).wait_for()
            self.assertEqual(other.evaluate("p=>Object.keys(localStorage).filter(k=>k.startsWith(p+'q:')).length", PREFIX), 1)
            self.assertEqual(other.evaluate("devRequests.length"), 0)
            other.close()
            response = server.call("monoSync082", req["p"])
            page.evaluate("([n,value])=>devRequests[n].ok(value)", [req["n"], response])
            page.wait_for_function("pre=>!Object.keys(localStorage).some(k=>k.startsWith(pre+'q:'))", arg=PREFIX)
            self.assertEqual(len(server.call("rows", "Transactions")), 1)
            self.assertEqual(server.boot()["live"]["master"]["accounts"][0]["balance"], 982000)

            page.keyboard.press("Escape")
            page.locator('#tabbar [data-tab="wealth"]').click()
            page.locator('[data-act="invest"][data-id="goal"]').click()
            page.locator("#vVal").fill("250000")
            page.locator("#vCapital").fill("200000")
            page.locator('[data-act="val-save"]').click()
            sent = call("monoSaveValuation100", drop=True)["p"]
            page.clock.fast_forward(46000)
            page.wait_for_function("()=>document.body.innerText.includes('Valuation outcome uncertain')")
            page.reload()
            call("monoRecoveryCapabilities086")
            page.clock.run_for(200)
            page.wait_for_function("()=>document.querySelector('.hero-amount') || devRequests.some(x=>x.method==='monoBoot083' && !x.answer)", timeout=6000)
            if page.evaluate("()=>devRequests.some(x=>x.method==='monoBoot083' && !x.answer)"):
                call("monoBoot083")
            page.locator(".hero-amount").wait_for()
            page.locator('[data-act="sync-center"]').click()
            page.locator('[data-act="reconcile-direct"]').click()
            self.assertEqual(call("monoCheckValuation100")["p"]["p"], sent)
            page.wait_for_function("pre=>localStorage.getItem(pre+'valuationRecovery100')===null", arg=PREFIX)
            self.assertEqual(len(server.call("rows", "Asset_Valuations")), 1)
            self.assertEqual(errors, [])
            browser.close()


if __name__ == "__main__":
    unittest.main()
