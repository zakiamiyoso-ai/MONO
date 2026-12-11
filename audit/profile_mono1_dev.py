"""Paired local timings, using the same synthetic Apps Script wire snapshot."""
import json
import statistics
import subprocess
import time

from test_core_stability import Backend, CLOCK, ROOT, TODAY, sync_playwright, tx_id
from test_mono1_dev import BRIDGE, BUNDLE, PREFIX, SCOPE, URL

BASE = "be0ee987d83c4b5b1cadd51594062195bf490e3d"
OLD_SCOPE = "bench"
OLD_PREFIX = f"mono07:{OLD_SCOPE}:"


def fixture(backend, count):
    view = backend.boot()
    tx = view["live"]["transactions"][0]
    view["live"]["transactions"] = [tx | {"id": tx_id(i)} for i in range(1, count + 1)]
    view["live"]["master"]["accounts"][0]["balance"] = 1000000 - count
    return view


def profile(browser, new, source, snapshot, mode):
    prefix = PREFIX if new else OLD_PREFIX
    page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    page.set_default_timeout(12000)
    page.route("**/*", lambda r: r.fulfill(body=source, content_type="text/html") if r.request.url == URL else r.abort())
    page.expose_function("snapshotFixture", lambda: snapshot)
    page.clock.install(time=CLOCK)
    page.add_init_script(BRIDGE + """
      const opts = %s;
      if (opts.checkpoint) localStorage.setItem(opts.key, opts.checkpoint);
      const requests = devRequests.push.bind(devRequests);
      devRequests.push = req => {
        const n = requests(req);
        if (req.method === 'monoRecoveryCapabilities086') queueMicrotask(() => req.ok({recovery:86}));
        else if (req.method === 'monoBoot083') snapshotFixture().then(req.ok);
        return n;
      };
    """ % json.dumps({
      "key": prefix + "snapshot",
      "checkpoint": json.dumps(snapshot | {
          "at": "11:00", "verifiedAt084": int(CLOCK.timestamp() * 1000), "acked084": [],
      }, separators=(",", ":")) if mode == "cached" else None,
    }))
    begin = time.perf_counter()
    page.goto(URL)
    if new:
        page.locator(".hero-amount").wait_for(state="visible")
    else:
        page.wait_for_function("()=>ready07 && !document.body.classList.contains('onboarding-open')")
    timings = {"startup": round((time.perf_counter() - begin) * 1000, 1),
               "boot_rpc": page.evaluate("devRequests.filter(r=>r.method==='monoBoot083').length")}
    if mode == "cached":
        def measure(action, ready):
            start = time.perf_counter()
            action()
            ready.wait_for(state="visible")
            return round((time.perf_counter() - start) * 1000, 1)

        if new:
            timings["activity"] = measure(lambda: page.locator('#tabbar [data-tab="activity"]').evaluate("(b)=>b.click()"), page.locator('#view[data-screen="activity"]'))
            timings["insights"] = measure(lambda: page.locator('#tabbar [data-tab="insights"]').evaluate("(b)=>b.click()"), page.locator('#view[data-screen="insights"]'))
            timings["form"] = measure(lambda: page.locator('#fab').evaluate("(b)=>b.click()"), page.locator('#fAmt'))
            page.locator("#fAmt").fill("1000")
            page.locator('button[data-group="category"][data-value="food"]').click()
            start = time.perf_counter()
            page.locator('[data-act="submit"][data-and="0"]').evaluate("(b)=>b.click()")
        else:
            timings["activity"] = measure(lambda: page.evaluate("go('activity')"), page.locator("#activity.active"))
            timings["insights"] = measure(lambda: page.evaluate("go('budget')"), page.locator("#budget.active"))
            timings["form"] = measure(lambda: page.evaluate("liveTxOpen({type:'EXPENSE',account:'wallet',category:'food',amount:1000})"), page.locator("#liveDialog[open]"))
            start = time.perf_counter()
            page.evaluate("liveSubmit()")
        page.wait_for_function("p => Object.keys(localStorage).some(k=>k.startsWith(p+'q:'))", arg=prefix, polling=10)
        timings["save"] = round((time.perf_counter() - start) * 1000, 1)
        timings["backend_rpc"] = page.evaluate("devRequests.filter(r=>r.method!=='monoRecoveryCapabilities086').length")
    page.context.close()
    return timings


def main():
    old = subprocess.check_output(["git", "show", BASE + ":Index.html"], cwd=ROOT, text=True).replace("MONO_STORAGE_SCOPE_07", OLD_SCOPE, 1)
    new = BUNDLE.read_text().replace("MONO_DEV_SCOPE_100", SCOPE)
    with Backend() as backend, sync_playwright() as pw:
        backend.save(1, account="wallet", date=TODAY, amount=1)
        browser = pw.chromium.launch(executable_path="/usr/lib/chromium/chromium", args=["--no-sandbox"])
        for count in (500, 5000, 10000):
            data = fixture(backend, count)
            for mode in ("cold", "cached"):
                for label, source in (("v0.9.1", old), ("1.0-DEV", new)):
                    runs = [profile(browser, label == "1.0-DEV", source, data, mode) for _ in range(3)]
                    median = {k: statistics.median(r[k] for r in runs) for k in runs[0]}
                    print(json.dumps({"history": count, "mode": mode, "build": label, **median}), flush=True)
        browser.close()


if __name__ == "__main__":
    main()
