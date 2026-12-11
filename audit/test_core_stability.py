"""Run with python audit/test_core_stability.py. Known regressions fail until fixed."""
import argparse
from contextlib import contextmanager
import datetime as dt
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "https://mono-audit.invalid"
SCOPE = "mono07:audit:"
CLOCK = dt.datetime(2026, 12, 5, 4, tzinfo=dt.timezone.utc)
TODAY = "2026-12-05"
DAY_25 = "2026-11-25"
DAY_24 = "2026-11-24"
UNCERTAIN_MS = 395000
BRIDGE = """
window.auditRpcs = [];
window.google = {script:{get run(){
  let ok, fail;
  const runner = new Proxy({}, {get(_, name){
    if (name === 'withSuccessHandler') return callback => {ok = callback; return runner;};
    if (name === 'withFailureHandler') return callback => {fail = callback; return runner;};
    return payload => {
      if (name === 'monoRecoveryCapabilities086' && !window.auditManualCapabilities) {
        queueMicrotask(() => ok({recovery:86}));
        return;
      }
      auditRpcs.push({method:name, payload, ok, fail, answered:false});
    };
  }});
  return runner;
}}};
"""
SOURCE = (ROOT / "Index.html").read_text().replace("MONO_STORAGE_SCOPE_07", "audit", 1)
HTML = SOURCE.replace("<head>", "<head><script>" + BRIDGE + "</script>", 1)
KNOWN = []


def regression(test):
    KNOWN.append(test.__name__)
    return test


def tx_id(serial):
    return f"m_{serial:032x}"


def transaction(serial, **fields):
    return dict(id=tx_id(serial), type="EXPENSE", name="Synthetic purchase", amount=50000,
                account="card_acct", category="food", date=DAY_25, currency="IDR") | fields


class Backend:
    def __init__(self, alternate_server=None):
        self.alternate_server = alternate_server

    def __enter__(self):
        command = ["node", str(ROOT / "audit" / "synthetic_backend.js")]
        if self.alternate_server is not None:
            command.append(str(self.alternate_server))
        self.process = subprocess.Popen(
            command,
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
        )
        return self

    def __exit__(self, *_):
        self.process.stdin.close()
        self.process.wait(timeout=5)
        self.process.stdout.close()

    def outcome(self, method, payload=None):
        self.process.stdin.write(json.dumps(dict(method=method, payload=payload)) + "\n")
        self.process.stdin.flush()
        return json.loads(self.process.stdout.readline())

    def call(self, method, payload=None):
        response = self.outcome(method, payload)
        if "error" in response:
            raise RuntimeError(f"{method}: {response['error']}")
        return response["value"]

    def boot(self):
        return self.call("monoBoot083")

    def save(self, serial, **fields):
        return self.call("monoSaveLive", transaction(serial, **fields))

    def batch(self, *items):
        return self.call("monoSync082", {"items": items})


def row(view, collection, record_id):
    return next(x for x in view["master"][collection] if x["id"] == record_id)


class BrowserSession:
    def __init__(self, browser, backend):
        # Keep financial assertions independent of compositor timing in background tabs.
        self.context = browser.new_context(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
        self.backend = backend
        self.errors = []
        self.context.route("**/*", self.route)

    def route(self, route):
        if route.request.url == ORIGIN + "/":
            route.fulfill(content_type="text/html; charset=utf-8", body=HTML)
        else:
            route.abort()

    def page(self, seed=True, elapsed_seconds=0):
        page = self.context.new_page()
        page.set_default_timeout(3000)
        page.on("pageerror", lambda error: self.errors.append(str(error)))
        page.on("dialog", lambda dialog: dialog.accept())
        page.clock.install(time=CLOCK + dt.timedelta(seconds=elapsed_seconds))
        if seed:
            snapshot = self.backend.boot() | {
                "verifiedAt084": int(CLOCK.timestamp() * 1000), "acked084": []
            }
            # Only seed when the shared origin has no fixture yet.
            page.add_init_script(
                "if (!localStorage.getItem(" + json.dumps(SCOPE + "snapshot") + ")) localStorage.setItem("
                + json.dumps(SCOPE + "snapshot") + "," + json.dumps(json.dumps(snapshot)) + ");"
            )
        page.goto(ORIGIN + "/", wait_until="domcontentloaded")
        return page

    def reply(self, page, method, mode="reply"):
        methods = [method, "monoSyncRecovery086"] if method == "monoSync082" else [method]
        page.wait_for_function("methods => auditRpcs.some(x => methods.includes(x.method) && !x.answered)",
                               arg=methods, polling=10)
        request = page.evaluate(
            """methods => {
                const r = auditRpcs.find(x => methods.includes(x.method) && !x.answered);
                if (!r) throw Error('Missing RPC ' + methods);
                r.answered = true;
                return {index:auditRpcs.indexOf(r), method:r.method, payload:r.payload};
            }""", methods,
        )
        if mode == "drop-before":
            return request
        if mode == "http0":
            outcome = {"error": "HTTP 0"}
        else:
            outcome = self.backend.outcome(request["method"], request.get("payload"))
        request["outcome"] = outcome
        if mode != "drop-after":
            self.deliver(page, request)
        return request

    @staticmethod
    def deliver(page, request):
        page.evaluate(
            """async ({index,outcome}) => {
                const r = auditRpcs[index];
                if ('error' in outcome) r.fail({message:outcome.error});
                else r.ok(outcome.value);
                if (typeof txLockName085 !== 'undefined')
                    await navigator.locks?.request(txLockName085, () => {});
            }""", request,
        )

    def close(self):
        self.context.close()


def state(page):
    return page.evaluate("""async () => {
      if (typeof txLockName085 !== 'undefined')
        await navigator.locks?.request(txLockName085, () => {});
      return {
        queue:queue07(), view:live, error:error07,
        dialog:obEl('liveDialog').open, busy:liveBusy, online:onlineWrite07,
        saveDisabled:obEl('liveSave').disabled, saveError:obEl('liveError').textContent,
        pendingSync:syncing07, booting:bootInFlight083, requests:auditRpcs.length
      };
    }""")


def open_edit(page, record_id):
    index = page.evaluate("""id => {
        const i = live.transactions.findIndex(t => t.id === id);
        livePeriod = live.transactions[i].period;
        go('activity');
        return i;
    }""", record_id)
    page.locator(f'#allTx [onclick="liveEditTx({index})"]').click()


def open_add(page, **fields):
    page.evaluate("fields => liveTxOpen(fields)", fields)


def save(page):
    page.locator("#liveSave").click()


def date_edit(page, date):
    page.locator('[data-ob="lv.date"]').fill(date)
    save(page)


def sync(page):
    page.evaluate("manualSync07()")


def selected_summary(view):
    return {key: sorted((x["id"], x["balance"]) for x in view["master"][key])
            for key in ("accounts", "cards", "pockets")}


class CoreStability(unittest.TestCase):
    browser = None

    @contextmanager
    def browser_case(self, backend):
        session = BrowserSession(self.browser, backend)
        try:
            yield session
            self.assertEqual(session.errors, [])
        finally:
            session.close()

    def assert_card(self, view, outstanding, remaining, wallet=1000000):
        self.assertEqual(row(view, "cards", "card")["balance"], outstanding)
        self.assertEqual(sum(p["remaining"] for p in view["purchases"]), remaining)
        self.assertEqual(row(view, "accounts", "wallet")["balance"], wallet)

    def test_01_linked_success_same_period_cross_period_repeat_and_void(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            page = session.page()
            current = tx_id(1)
            for date, period in [("2026-11-26", "2026-12"), (DAY_24, "2026-11"), (DAY_25, "2026-12")]:
                open_edit(page, current)
                date_edit(page, date)
                self.assertEqual(state(page)["queue"], [])
                request = session.reply(page, "monoSaveRecovery086")
                self.assertEqual(request["payload"]["replaces"], current)
                current = request["payload"]["id"]
                view = state(page)["view"]
                tx, = view["transactions"]
                self.assertEqual((tx["id"], tx["date"], tx["period"]), (current, date, period))
                self.assert_card(view, 50000, 50000)
                self.assertFalse(state(page)["dialog"])
            open_edit(page, current)
            page.locator('[onclick="liveVoid()"]').click()
            session.reply(page, "monoSaveRecovery086")
            self.assertEqual(state(page)["view"]["transactions"], [])
            self.assert_card(backend.boot()["live"], 0, 0)
            rows = backend.call("rows", "Transactions")
            self.assertEqual(len(rows), 5)
            self.assertEqual(len({r[0] for r in rows}), 5)
            self.assertEqual(rows[-1][11], "VOID")
            self.assertEqual(backend.call("rows", "Ledger_Postings"), [])

    def test_02_settled_and_partially_settled_validation_recovers_ui(self):
        for amount in (15000, 50000):
            with self.subTest(amount=amount), Backend() as backend, self.browser_case(backend) as session:
                backend.save(1)
                backend.save(2, type="CC_PAYMENT", account="wallet", to="card_acct",
                             purchase=tx_id(1), category="", amount=amount, date=TODAY)
                page = session.page()
                open_edit(page, tx_id(1))
                date_edit(page, DAY_24)
                session.reply(page, "monoSaveRecovery086")
                self.assertIn("purchase was removed", state(page)["saveError"])
                self.assertFalse(state(page)["saveDisabled"])
                self.assertEqual(page.locator('[data-ob="lv.date"]').input_value(), DAY_24)
                page.locator('[onclick="liveVoid()"]').click()
                session.reply(page, "monoSaveRecovery086")
                self.assertFalse(state(page)["busy"])
                self.assertEqual(len(backend.call("rows", "Transactions")), 2)
                self.assert_card(backend.boot()["live"], 50000 - amount, 50000 - amount, 1000000 - amount)

    def test_03_unsynced_card_date_block_and_immediate_undo(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="card_acct", category="food", amount=50000, name="Audit unsynced")
            save(page)
            pending, = state(page)["queue"]
            open_edit(page, pending["qid"])
            self.assertTrue(page.locator('[onclick="liveVoid()"]').is_disabled())
            date_edit(page, DAY_24)
            result = state(page)
            self.assertIn("Finish sync first", result["saveError"])
            self.assertEqual(result["queue"], [pending])
            self.assertTrue(result["view"]["transactions"][0]["pending"])
            self.assertFalse(result["busy"])
            self.assertEqual(result["requests"], 0)
            page.locator('#liveDialog button').first.click()
            page.get_by_role("button", name="Undo", exact=True).click()
            fenced = session.reply(page, "monoCheckQueueRecovery086")
            self.assertTrue(fenced["payload"]["cancel"])
            self.assertEqual(state(page)["queue"], [])
            self.assert_card(state(page)["view"], 0, 0)
            self.assertEqual(backend.call("rows", "Transactions"), [])

    def test_04_linked_http_zero_and_closed_period_recover(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            backend.call("closePeriod", "2026-11")
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            session.reply(page, "monoSaveRecovery086", "http0")
            self.assertIn("HTTP 0", state(page)["saveError"])
            self.assertFalse(state(page)["busy"])
            save(page)
            session.reply(page, "monoCheckTxRecovery085")
            page.get_by_role("button", name="Retry original", exact=True).click()
            session.reply(page, "monoCheckTxRecovery085")
            session.reply(page, "monoSaveRecovery086")
            self.assertIn("Period is closed", state(page)["saveError"])
            self.assertFalse(state(page)["saveDisabled"])
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)

    def test_05_linked_missing_callback_wedges_before_or_after_commit(self):
        for mode in ("drop-before", "drop-after"):
            with self.subTest(mode=mode), Backend() as backend, self.browser_case(backend) as session:
                backend.save(1)
                page = session.page()
                open_edit(page, tx_id(1))
                date_edit(page, DAY_24)
                session.reply(page, "monoSaveRecovery086", mode)
                page.clock.fast_forward(UNCERTAIN_MS)
                server_date = backend.boot()["live"]["transactions"][0]["date"]
                self.assertEqual(server_date, DAY_24 if mode == "drop-after" else DAY_25)
                result = state(page)
                self.assertFalse(result["busy"] or result["online"] or result["saveDisabled"],
                                 f"{mode}: dialog={result['dialog']}, busy={result['busy']}, "
                                 f"onlineWrite={result['online']}, saveDisabled={result['saveDisabled']}, "
                                 f"queue={len(result['queue'])}, server date={server_date}")

    def test_06_queued_create_timeout_retry_and_late_callback(self):
        for mode in ("drop-before", "drop-after"):
            with self.subTest(mode=mode), Backend() as backend, self.browser_case(backend) as session:
                page = session.page()
                open_add(page, account="card_acct", category="food", amount=50000, name="Audit sync")
                save(page)
                pending, = state(page)["queue"]
                page.evaluate("prefs08.interval = 0")
                sync(page)
                lost = session.reply(page, "monoSync082", mode)
                page.clock.fast_forward(UNCERTAIN_MS)
                self.assertFalse(state(page)["pendingSync"])
                self.assertEqual(state(page)["queue"], [pending])
                page.evaluate("undoLast08()")
                self.assertEqual(state(page)["queue"], [pending])
                self.assertEqual(len(backend.call("rows", "Transactions")), int(mode == "drop-after"))
                if mode == "drop-after":
                    session.deliver(page, lost)
                    self.assertEqual(state(page)["queue"], [pending])
                sync(page)
                session.reply(page, "monoSync082")
                self.assertEqual(state(page)["queue"], [])
                self.assertEqual(len(backend.call("rows", "Transactions")), 1)
                self.assert_card(state(page)["view"], 50000, 50000)

    def test_07_card_before_opening_rejected_before_enqueue(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="card_acct", category="food", amount=50000, date="2026-10-31")
            save(page)
            result = state(page)
            if result["queue"]:
                sync(page)
                reply = session.reply(page, "monoSync082")
                self.assertIn("opening date", reply["outcome"]["value"]["failed"]["message"])
                self.assertEqual(len(backend.call("rows", "Transactions")), 0)
            self.assertEqual(len(result["queue"]), 0,
                             "Local projection queued a card purchase dated before account opening")

    def test_08_save_save_another_and_quota_failure_keep_intents_separate(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="wallet", category="food", amount=7500, name="First expense")
            first = page.evaluate("liveRequest")
            page.get_by_role("button", name="Save & add another", exact=True).click()
            self.assertTrue(state(page)["dialog"])
            second = page.evaluate("liveRequest")
            self.assertNotEqual(first, second)
            self.assertEqual(page.locator('[data-ob="lv.amount"]').input_value(), "")
            self.assertEqual(page.locator('[data-ob="lv.account"]').input_value(), "wallet")
            save(page)
            self.assertEqual(len(state(page)["queue"]), 1)
            page.locator('[data-ob="lv.amount"]').fill("8000")
            page.locator('[data-root082="food"]').click()
            page.locator('[data-child082="food"]').click()
            page.evaluate("""() => {
                window.auditSet = Storage.prototype.setItem;
                Storage.prototype.setItem = function (k, v) {
                    if (k.includes(':q:')) throw new DOMException('Audit quota', 'QuotaExceededError');
                    return auditSet.call(this, k, v);
                };
            }""")
            save(page)
            result = state(page)
            self.assertIn("Audit quota", result["saveError"])
            self.assertFalse(result["saveDisabled"])
            self.assertEqual(page.locator('[data-ob="lv.amount"]').input_value(), "8,000")
            self.assertEqual(len(result["queue"]), 1)
            page.evaluate("() => { Storage.prototype.setItem = auditSet; }")
            # Dispatch two clicks in one browser task, as a queued duplicate event.
            page.evaluate("() => { obEl('liveSave').click(); obEl('liveSave').click(); }")
            self.assertEqual([q["qid"] for q in state(page)["queue"]], [first, second])
            sync(page)
            session.reply(page, "monoSync082")
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assertEqual(row(backend.boot()["live"], "accounts", "wallet")["balance"], 984500)

    def test_09_financial_matrix_projection_commit_and_retry(self):
        with Backend() as backend, self.browser_case(backend) as session:
            self.assertEqual(backend.call("monoPeriodTests_"), 7)
            page = session.page()
            rows = [
                dict(type="INCOME", account="wallet", category="salary", amount=80000),
                dict(type="TRANSFER", account="wallet", to="cash", amount=20000),
                dict(type="BILL", account="wallet", category="food", bill="internet", amount=40000),
                dict(type="POCKET_ADD", account="wallet", pocket="reserve", amount=30000),
                dict(type="EXPENSE", account="wallet", category="food", pocket="reserve", amount=5000),
                dict(type="POCKET_RELEASE", account="wallet", pocket="reserve", amount=3000),
                dict(type="INVEST", account="wallet", to="asset", amount=25000),
                dict(type="EXPENSE", project="trip", category="travel-food", account="wallet", amount=100),
                dict(type="EXPENSE", account="card_acct", category="food", amount=50000),
            ]
            for i, fields in enumerate(rows, 1):
                with self.subTest(type=fields["type"], serial=i):
                    open_add(page, name=f"Audit transaction {i}", **fields)
                    if fields.get("project"):
                        page.locator('[data-ob="lv.rate"]').fill("150")
                    save(page)
                    self.assertFalse(state(page)["dialog"], state(page)["saveError"])
            purchase = state(page)["queue"][-1]["qid"]
            open_add(page, type="CC_PAYMENT", account="wallet", purchase=purchase, amount=10000)
            save(page)
            projected = state(page)["view"]
            self.assertEqual(len(projected["transactions"]), 10)
            self.assertEqual(page.locator("#expense").text_content(), page.evaluate("rp(95000)"))
            self.assert_card(projected, 40000, 40000, 965000)
            self.assertEqual(row(projected, "accounts", "cash")["balance"], 220000)
            self.assertEqual(row(projected, "pockets", "reserve")["balance"], 22000)
            self.assertEqual(row(projected, "accounts", "wallet")["reserved"], 22000)
            self.assertEqual(row(projected, "investments", "goal")["value"], 25000)
            self.assertEqual(projected["bills"]["internet|2026-12"], projected["transactions"][2]["id"])
            project, = [t for t in projected["transactions"] if t["project"]]
            self.assertEqual((project["project"], project["category"], project["currency"], project["idr"]),
                             ("trip", "travel-food", "JPY", 15000))
            # Submit the actual browser queue sequentially; the first ACK triggers the later batch.
            sync(page)
            first = session.reply(page, "monoSync082")
            page.clock.fast_forward(200)
            last = session.reply(page, "monoSync082")
            self.assertEqual(state(page)["queue"], [])
            live = backend.boot()["live"]
            self.assertEqual(selected_summary(live), selected_summary(projected))
            self.assertEqual(row(live, "investments", "goal")["value"], 25000)
            self.assertEqual({t["id"]: t["period"] for t in live["transactions"]},
                             {t["id"]: t["period"] for t in projected["transactions"]})
            for request in (first, last):
                batch = request["payload"]["items"]
                self.assertEqual(backend.batch(*batch)["acked"], [item["qid"] for item in batch])
            self.assertIn("already paid", backend.outcome("monoSaveLive", transaction(
                91, type="BILL", account="wallet", bill="internet", date=TODAY, amount=40000))["error"])
            self.assertIn("valid category", backend.outcome("monoSaveLive", transaction(
                92, project="trip", account="wallet"))["error"])
            physical = backend.call("rows", "Transactions")
            self.assertEqual(len(physical), 10)
            self.assertEqual(len({r[0] for r in physical}), 10)
            self.assertEqual(backend.call("rows", "Ledger_Postings"), [])
            self.assertEqual(backend.call("rows", "CC_Settlements"), [])

    def test_10_legacy_create_then_card_repayment_survive_missing_snapshot(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            first = transaction(1, date=DAY_25)
            second = transaction(2, type="CC_PAYMENT", account="wallet", to="card_acct",
                                 purchase=tx_id(1), category="", amount=20000, date=TODAY)
            page.evaluate("""items => {
                items.forEach((p, i) => localStorage.setItem(key07+'q:'+p.id,
                    JSON.stringify({at:Date.now()+i, p})));
                localStorage.removeItem(key07+'snapshot');
            }""", [first, second])
            # Start a second page without seeding a new snapshot.
            new_page = session.page(seed=False)
            sync(new_page)
            self.assertEqual(state(new_page)["requests"], 1)
            session.reply(new_page, "monoBoot083")
            new_page.clock.fast_forward(16000)
            result = session.reply(new_page, "monoSync082")["outcome"]["value"]
            self.assertEqual(result["acked"], [first["id"], second["id"]])
            self.assertEqual(state(new_page)["queue"], [])
            self.assert_card(state(new_page)["view"], 30000, 30000, 980000)

    def test_11_mutation_survives_journal_write_failure_and_retry(self):
        with Backend() as backend:
            backend.save(1, account="wallet")
            payload = dict(
                id=tx_id(1),
                expected=json.dumps(["EXPENSE", DAY_25, "wallet", "", "", "food", "IDR",
                                     50000, 1, False, "Synthetic purchase", []], separators=(",", ":")),
                next={"date": DAY_24}, void=False,
            )
            item = dict(qid=tx_id(2), method="monoEditOrdinary083", p=payload)
            backend.call("failNextJournal")
            response = backend.batch(item)
            self.assertEqual(response["acked"], [])
            self.assertIn("journal write failure", response["failed"]["message"])
            self.assertEqual(response["live"]["transactions"][0]["date"], DAY_24)
            self.assertEqual(backend.call("rows", "Audit_Log"), [])
            self.assertEqual(backend.batch(item)["acked"], [item["qid"]])
            self.assertEqual(len(backend.call("rows", "Audit_Log")), 1)
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)
            self.assertEqual(row(backend.boot()["live"], "accounts", "wallet")["balance"], 950000)

    def test_12_preferences_sync_reload_and_stale_cache_boot(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            page.evaluate("customize08()")
            first = page.locator("#widgetEdit08 [data-widgetedit]").first
            first.locator("[data-down08]").click()
            wallet = page.locator('[data-widgetedit="wallets"]')
            wallet.locator("[data-show08]").uncheck()
            wallet.locator("[data-compact08]").check()
            save(page)
            raw = page.evaluate("localStorage.getItem(key07+'prefs08')")
            self.assertEqual(json.loads(raw)["order"][:2], ["quick", "overview"])
            self.assertIn("wallets", json.loads(raw)["hidden"])
            self.assertIn("wallets", json.loads(raw)["compact"])
            for mode in ("http0", "reply"):
                sync(page)
                session.reply(page, "monoSync082", mode)
                self.assertEqual(page.evaluate("localStorage.getItem(key07+'prefs08')"), raw)
                self.assertTrue(page.evaluate("widgetNodes08.wallets.hidden"))
            reopened = session.page(seed=False, elapsed_seconds=15)
            self.assertEqual(state(reopened)["requests"], 0)
            self.assertTrue(reopened.evaluate("widgetNodes08.wallets.hidden"))
            reopened.clock.fast_forward(31 * 60000)
            reopened.evaluate("obLoad()")
            self.assertTrue(state(reopened)["booting"])
            self.assertFalse(reopened.locator("#obGate").is_visible())
            sync(reopened)
            self.assertEqual(state(reopened)["requests"], 1)
            session.reply(reopened, "monoBoot083")
            session.reply(reopened, "monoSync082")
            self.assertEqual(reopened.evaluate("localStorage.getItem(key07+'prefs08')"), raw)

    def test_13_other_tab_keeps_confirmed_purchase_after_queue_cleanup(self):
        with Backend() as backend, self.browser_case(backend) as session:
            a = session.page()
            b = session.page(seed=False)
            open_add(a, account="card_acct", category="food", amount=50000, name="Two-tab purchase")
            save(a)
            b.wait_for_function("live.transactions.length === 1 && queue07().length === 1")
            b.evaluate("""() => {
                window.auditQueueRemoved = false;
                addEventListener('storage', event => {
                    if (event.key?.startsWith(key07+'q:') && event.newValue === null) {
                        window.auditQueueRemoved = true;
                    }
                });
            }""")
            sync(a)
            session.reply(a, "monoSync082")
            b.wait_for_function("window.auditQueueRemoved")
            self.assert_card(backend.boot()["live"], 50000, 50000)
            self.assertEqual(len(state(b)["view"]["transactions"]), 1,
                             "Second tab rebuilt from its old base when the confirmed queue key was removed")

    def test_14_same_second_investment_after_valuation_matches_projection(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.call("monoValuationLive", {"id": tx_id(1), "goal": "goal", "date": TODAY,
                                               "value": 100000, "capital": 90000})
            page = session.page()
            open_add(page, type="INVEST", account="wallet", to="asset", amount=25000, date=TODAY)
            save(page)
            self.assertEqual(row(state(page)["view"], "investments", "goal")["value"], 125000)
            sync(page)
            session.reply(page, "monoSync082")
            confirmed = state(page)["view"]
            self.assertEqual(row(confirmed, "accounts", "wallet")["balance"], 975000)
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)
            self.assertEqual(row(confirmed, "investments", "goal")["value"], 125000,
                             "Contribution ACK debited cash but omitted the increment from valuation")


    def test_15_changed_retry_cannot_acknowledge_old_payload_as_new_save(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            first = session.reply(page, "monoSaveRecovery086", "drop-after")
            session.deliver(page, first | {"outcome": {"error": "HTTP 0 after commit"}})
            self.assertTrue(state(page)["dialog"])
            self.assertFalse(state(page)["busy"])
            later = "2026-11-26"
            date_edit(page, later)
            second = session.reply(page, "monoCheckTxRecovery085")
            self.assertEqual(second["payload"]["p"]["id"], first["payload"]["id"])
            self.assertEqual(second["payload"]["p"]["date"], DAY_24)
            self.assertEqual(page.evaluate("auditRpcs.filter(r => r.method === 'monoSaveRecovery086').length"), 1)
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            result = state(page)
            confirmed_date = backend.boot()["live"]["transactions"][0]["date"]
            if confirmed_date != later:
                self.assertTrue(result["dialog"] and not page.locator("#liveError").is_hidden(),
                                f"Visible success for unchanged date {confirmed_date}; requested {later}; "
                                f"same request ID={first['payload']['id'] == second['payload']['p']['id']}")

    def test_16_cold_start_timeout_retries_without_losing_legacy_queue(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            queued = transaction(1, date=DAY_25)
            page.evaluate("""p => {
                localStorage.setItem(key07+'q:'+p.id, JSON.stringify({at:Date.now(), p}));
                localStorage.removeItem(key07+'snapshot');
            }""", queued)
            cold = session.page(seed=False, elapsed_seconds=15)
            self.assertIn("Opening MONO", cold.locator("#obPanel").text_content())
            late = session.reply(cold, "monoBoot083", "drop-after")
            cold.clock.fast_forward(66000)
            self.assertIn("Could not connect", cold.locator("#obPanel").text_content())
            self.assertEqual(state(cold)["queue"][0]["qid"], queued["id"])
            session.deliver(cold, late)
            self.assertFalse(cold.evaluate("ready07"))
            cold.get_by_role("button", name="Retry connection", exact=True).click()
            session.reply(cold, "monoBoot083")
            self.assertFalse(cold.locator("#obGate").is_visible())
            self.assertEqual(state(cold)["queue"][0]["qid"], queued["id"])
            sync(cold)
            session.reply(cold, "monoSync082")
            self.assertEqual(state(cold)["queue"], [])
            self.assert_card(backend.boot()["live"], 50000, 50000)

    def test_17_concurrent_card_edit_rejects_stale_replacement(self):
        with Backend() as backend, self.browser_case(backend) as session, self.browser_case(backend) as other:
            backend.save(1)
            a = session.page()
            b = other.page()
            open_edit(a, tx_id(1))
            open_edit(b, tx_id(1))
            date_edit(a, DAY_24)
            date_edit(b, "2026-11-26")
            session.reply(a, "monoSaveRecovery086")
            other.reply(b, "monoSaveRecovery086")
            self.assertIn("Transaction changed", state(b)["saveError"])
            self.assertFalse(state(b)["busy"])
            confirmed = backend.boot()["live"]
            self.assertEqual(confirmed["transactions"][0]["date"], DAY_24)
            self.assert_card(confirmed, 50000, 50000)
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)

    def test_18_server_rejection_preserves_dependent_pending_items(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="card_acct", category="food", amount=50000, date=DAY_24)
            save(page)
            purchase = state(page)["queue"][0]["qid"]
            open_add(page, type="CC_PAYMENT", account="wallet", purchase=purchase, amount=20000)
            save(page)
            ids = [q["qid"] for q in state(page)["queue"]]
            backend.call("closePeriod", "2026-11")
            sync(page)
            reply = session.reply(page, "monoSync082")["outcome"]["value"]
            self.assertEqual(reply["acked"], [])
            self.assertEqual(reply["failed"]["id"], ids[0])
            self.assertEqual([q["qid"] for q in state(page)["queue"]], ids)
            page.evaluate("discard07()")  # Explicit user-confirmed rejection discard.
            attempt = session.reply(page, "monoCheckQueueRecovery086")
            self.assertTrue(attempt["payload"]["cancel"])
            self.assertEqual([q["qid"] for q in state(page)["queue"]], ids[1:])
            page.reload(wait_until="domcontentloaded")
            sync(page)
            held = state(page)
            self.assertIn("depends on a rejected operation", held["error"])
            self.assertEqual(held["requests"], 0)
            self.assertEqual([q["qid"] for q in held["queue"]], ids[1:])
            self.assertEqual(backend.call("rows", "Transactions"), [])


    def test_19_edit_and_void_through_every_transaction_type(self):
        cases = [
            (dict(type="EXPENSE", account="wallet"), None, True),
            (dict(type="INCOME", account="wallet", category="salary"), None, True),
            (dict(type="TRANSFER", account="wallet", to="cash", category=""), None, True),
            (dict(type="BILL", account="wallet", bill="internet"), None, False),
            (dict(type="POCKET_ADD", account="wallet", pocket="reserve", category=""), None, False),
            (dict(type="POCKET_RELEASE", account="wallet", pocket="reserve", category="", amount=5000),
             dict(type="POCKET_ADD", account="wallet", pocket="reserve", category=""), False),
            (dict(type="INVEST", account="wallet", to="asset", category=""), None, False),
            (dict(type="CC_PAYMENT", account="wallet", to="card_acct", purchase=tx_id(1),
                  amount=5000, category=""), {}, False),
        ]
        for fields, prerequisite, ordinary in cases:
            with self.subTest(type=fields["type"]), Backend() as backend, self.browser_case(backend) as session:
                if prerequisite is not None:
                    backend.save(1, **prerequisite)
                initial = backend.boot()["live"]
                saved = backend.save(2, **fields)
                page = session.page()
                open_edit(page, tx_id(2))
                date_edit(page, "2026-11-26")
                if ordinary:
                    self.assertEqual(state(page)["queue"][0]["method"], "monoEditOrdinary083")
                    sync(page)
                    session.reply(page, "monoSync082")
                else:
                    session.reply(page, "monoSaveRecovery086")
                confirmed = backend.boot()["live"]
                target = next(t for t in confirmed["transactions"] if t["date"] == "2026-11-26")
                self.assertEqual(target["id"] == tx_id(2), ordinary)
                self.assertEqual(selected_summary(confirmed), selected_summary(saved))
                self.assertEqual(state(page)["queue"], [])
                open_edit(page, target["id"])
                page.locator('[onclick="liveVoid()"]').click()
                if ordinary:
                    sync(page)
                    session.reply(page, "monoSync082")
                else:
                    session.reply(page, "monoSaveRecovery086")
                voided = backend.boot()["live"]
                self.assertEqual(selected_summary(voided), selected_summary(initial))
                self.assertEqual(row(voided, "investments", "goal")["value"],
                                 row(initial, "investments", "goal")["value"])
                self.assertEqual([t["id"] for t in voided["transactions"]],
                                 [t["id"] for t in initial["transactions"]])
                self.assertEqual(len(backend.call("rows", "Transactions")),
                                 len(initial["transactions"]) + (1 if ordinary else 3))
                self.assertEqual(backend.call("rows", "Ledger_Postings"), [])

    def test_20_queued_metadata_keeps_settled_purchase_identity(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            backend.save(2, type="CC_PAYMENT", account="wallet", to="card_acct", purchase=tx_id(1),
                         category="", amount=50000, date=TODAY)
            page = session.page()
            open_edit(page, tx_id(1))
            page.get_by_role("button", name="Edit notes / category / context only", exact=True).click()
            page.locator('[data-ob="lv.name"]').fill("Corrected note")
            save(page)
            self.assertEqual(state(page)["queue"][0]["method"], "monoEditTxMeta081")
            sync(page)
            session.reply(page, "monoSync082")
            view = backend.boot()["live"]
            by_id = {t["id"]: t for t in view["transactions"]}
            self.assertEqual(by_id[tx_id(1)]["name"], "Corrected note")
            self.assertEqual(by_id[tx_id(2)]["purchase"], tx_id(1))
            self.assert_card(view, 0, 0, 950000)
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)

    def test_21_partial_batch_commits_only_prefix_and_retries_by_id(self):
        with Backend() as backend:
            first = transaction(1)
            rejected = transaction(2, date="2026-10-31")
            later = transaction(3, type="INCOME", account="wallet", category="salary", amount=17000)
            items = [dict(method="monoSaveLive", qid=p["id"], p=p) for p in (first, rejected, later)]
            response = backend.batch(*items)
            self.assertEqual(response["acked"], [first["id"]])
            self.assertEqual(response["failed"]["id"], rejected["id"])
            self.assert_card(response["live"], 50000, 50000)
            retried = backend.batch(items[0], items[2])
            self.assertEqual(retried["acked"], [first["id"], later["id"]])
            self.assert_card(retried["live"], 50000, 50000, 1017000)
            self.assertEqual([r[0] for r in backend.call("rows", "Transactions")],
                             [first["id"], later["id"]])


    def test_22_pending_card_remove_control_updates_after_background_ack(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="card_acct", category="food", amount=50000, name="Audit open editor")
            save(page)
            purchase = state(page)["queue"][0]["qid"]
            open_edit(page, purchase)
            remove = page.locator('[onclick="liveVoid()"]')
            self.assertTrue(remove.is_disabled())
            page.clock.fast_forward(31 * 60000)
            session.reply(page, "monoSync082")
            result = state(page)
            self.assertEqual(result["queue"], [])
            self.assertFalse(result["view"]["transactions"][0].get("pending", False))
            if result["dialog"]:
                self.assertFalse(remove.is_disabled(),
                                 "Confirmed purchase still has a disabled Remove control in the open editor")


    def test_23_close_immediately_after_each_save_button(self):
        for another in (False, True):
            with self.subTest(another=another), Backend() as backend, self.browser_case(backend) as session:
                page = session.page()
                open_add(page, account="wallet", category="food", amount=8000, name="Close after Save")
                request_id = page.evaluate("liveRequest")
                if another:
                    page.get_by_role("button", name="Save & add another", exact=True).click()
                    self.assertNotEqual(page.evaluate("liveRequest"), request_id)
                else:
                    save(page)
                self.assertIn("Saved locally", page.locator("#toast").text_content())
                self.assertEqual(state(page)["requests"], 0)
                page.close()
                self.assertEqual(backend.call("rows", "Transactions"), [])
                reopened = session.page(seed=False, elapsed_seconds=10)
                self.assertEqual([q["qid"] for q in state(reopened)["queue"]], [request_id])
                self.assertTrue(state(reopened)["view"]["transactions"][0]["pending"])
                self.assertEqual(state(reopened)["requests"], 0)
                sync(reopened)
                session.reply(reopened, "monoSync082")
                self.assertEqual([r[0] for r in backend.call("rows", "Transactions")], [request_id])
                self.assertEqual(state(reopened)["queue"], [])

    def test_24_rapid_distinct_entries_survive_reload_and_drain_in_order(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            ids = []
            for i in range(7):
                open_add(page, account="wallet", category="food", amount=1000 + i, name=f"Rapid {i}")
                ids.append(page.evaluate("liveRequest"))
                save(page)
            self.assertEqual(len(set(ids)), 7)
            self.assertEqual(state(page)["requests"], 0)
            page.reload(wait_until="domcontentloaded")
            self.assertEqual([q["qid"] for q in state(page)["queue"]], ids)
            self.assertEqual(state(page)["requests"], 0)
            sync(page)
            first = session.reply(page, "monoSync082")
            page.clock.fast_forward(200)
            last = session.reply(page, "monoSync082")
            self.assertEqual([item["qid"] for item in first["payload"]["items"]], ids[:6])
            self.assertEqual([item["qid"] for item in last["payload"]["items"]], ids[6:])
            self.assertEqual([r[0] for r in backend.call("rows", "Transactions")], ids)
            self.assertEqual(state(page)["queue"], [])
            self.assertEqual(row(backend.boot()["live"], "accounts", "wallet")["balance"],
                             1000000 - sum(range(1000, 1007)))

    def test_25_close_during_submit_before_and_after_commit(self):
        for mode in ("drop-before", "drop-after"):
            with self.subTest(mode=mode), Backend() as backend, self.browser_case(backend) as session:
                page = session.page()
                open_add(page, account="card_acct", category="food", amount=23000)
                save(page)
                qid = state(page)["queue"][0]["qid"]
                sync(page)
                session.reply(page, "monoSync082", mode)
                page.close()
                self.assertEqual(len(backend.call("rows", "Transactions")), int(mode == "drop-after"))
                reopened = session.page(seed=False, elapsed_seconds=10)
                self.assertEqual([q["qid"] for q in state(reopened)["queue"]], [qid])
                sync(reopened)
                session.reply(reopened, "monoSync082")
                self.assertEqual(state(reopened)["queue"], [])
                self.assertEqual([r[0] for r in backend.call("rows", "Transactions")], [qid])
                self.assert_card(backend.boot()["live"], 23000, 23000)

    def test_26_injected_queue_loss_before_and_after_commit_has_distinct_outcomes(self):
        for mode in ("drop-before", "drop-after"):
            with self.subTest(mode=mode), Backend() as backend, self.browser_case(backend) as session:
                page = session.page()
                open_add(page, account="wallet", category="food", amount=6200)
                save(page)
                qid = state(page)["queue"][0]["qid"]
                sync(page)
                session.reply(page, "monoSync082", mode)
                # Model loss of this one synthetic browser key, retaining the old snapshot.
                page.evaluate("id => localStorage.removeItem(key07+'q:'+id)", qid)
                page.close()
                reopened = session.page(seed=False, elapsed_seconds=10)
                self.assertEqual(state(reopened)["queue"], [])
                self.assertEqual(state(reopened)["view"]["transactions"], [])
                sync(reopened)
                session.reply(reopened, "monoSync082")
                expected = [qid] if mode == "drop-after" else []
                self.assertEqual([t["id"] for t in state(reopened)["view"]["transactions"]], expected)
                self.assertEqual([r[0] for r in backend.call("rows", "Transactions")], expected)

    def test_27_resume_checks_due_work_but_manual_only_keeps_it_for_days(self):
        for interval in (30, 0):
            with self.subTest(interval=interval), Backend() as backend, self.browser_case(backend) as session:
                page = session.page()
                page.evaluate("interval => { prefs08.interval=interval; writePref08(); }", interval)
                open_add(page, account="wallet", category="food", amount=40000)
                save(page)
                qid = state(page)["queue"][0]["qid"]
                page.evaluate("""() => {
                    Object.defineProperty(document, 'visibilityState', {value:'hidden', configurable:true});
                    document.dispatchEvent(new Event('visibilitychange'));
                }""")
                self.assertEqual(state(page)["requests"], 0)
                # Model a suspended page by moving wall time without running timers.
                page.clock.set_system_time(CLOCK + dt.timedelta(days=3))
                page.evaluate("""() => {
                    Object.defineProperty(document, 'visibilityState', {value:'visible', configurable:true});
                    document.dispatchEvent(new Event('visibilitychange'));
                }""")
                self.assertEqual([q["qid"] for q in state(page)["queue"]], [qid])
                if not interval:
                    self.assertEqual(state(page)["requests"], 0)
                    self.assertEqual(backend.call("rows", "Transactions"), [])
                    sync(page)
                session.reply(page, "monoSync082")
                self.assertEqual([r[0] for r in backend.call("rows", "Transactions")], [qid])

    def test_28_rejected_head_blocks_independent_valid_tail(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, date=DAY_24, account="card_acct", category="food", amount=50000)
            save(page)
            open_add(page, date=TODAY, account="wallet", category="food", amount=1000)
            save(page)
            ids = [q["qid"] for q in state(page)["queue"]]
            backend.call("closePeriod", "2026-11")
            sync(page)
            outcome = session.reply(page, "monoSync082")["outcome"]["value"]
            self.assertEqual(outcome["failed"]["id"], ids[0])
            self.assertEqual(outcome["acked"], [])
            self.assertEqual([q["qid"] for q in state(page)["queue"]], ids)
            self.assertEqual(state(page)["view"]["transactions"], [])
            page.clock.fast_forward(48 * 3600000)
            self.assertEqual(state(page)["requests"], 1)
            self.assertEqual(backend.call("rows", "Transactions"), [])
            self.assertEqual([q["qid"] for q in state(page)["queue"]], ids)

    def test_29_upgrade_from_bundled_v083e_preserves_normal_pending_create(self):
        with Backend() as backend, self.browser_case(backend) as session:
            old = (ROOT / "rollback" / "Index_Claude_v083e.html").read_text()
            old = old.replace("MONO_STORAGE_SCOPE_07", "audit", 1)
            old = old.replace("<head>", "<head><script>" + BRIDGE + "</script>", 1)
            session.context.route(ORIGIN + "/", lambda route: route.fulfill(
                content_type="text/html; charset=utf-8", body=old))
            page = session.page()
            open_add(page, date=TODAY, account="wallet", category="food", amount=9100)
            save(page)
            qid = state(page)["queue"][0]["qid"]
            self.assertEqual(backend.call("rows", "Transactions"), [])
            page.close()
            session.context.unroute(ORIGIN + "/")
            if session.errors:
                self.fail(f"v0.8.3e page error: {session.errors}")
            reopened = session.page(seed=False, elapsed_seconds=10)
            self.assertEqual([q["qid"] for q in state(reopened)["queue"]], [qid])
            sync(reopened)
            session.reply(reopened, "monoSync082")
            self.assertEqual([r[0] for r in backend.call("rows", "Transactions")], [qid])

    def test_30_scope_change_hides_original_pending_without_deleting_it(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="wallet", category="food", amount=3300)
            save(page)
            qid = state(page)["queue"][0]["qid"]
            page.close()
            changed_scope = HTML.replace("const storageScope07='audit';", "const storageScope07='audit-new';", 1)
            self.assertNotEqual(changed_scope, HTML)
            session.context.route(ORIGIN + "/", lambda route: route.fulfill(
                content_type="text/html; charset=utf-8", body=changed_scope))
            other = session.page(seed=False, elapsed_seconds=10)
            session.reply(other, "monoBoot083")
            self.assertEqual(state(other)["queue"], [])
            self.assertEqual(state(other)["view"]["transactions"], [])
            self.assertIsNotNone(other.evaluate("key => localStorage.getItem(key)", SCOPE + "q:" + qid))
            separate_origin = "https://mono-audit-other.invalid/"
            session.context.route(separate_origin, lambda route: route.fulfill(
                content_type="text/html; charset=utf-8", body=HTML))
            other.goto(separate_origin, wait_until="domcontentloaded")
            session.reply(other, "monoBoot083")
            self.assertEqual(state(other)["queue"], [])
            self.assertIsNone(other.evaluate("key => localStorage.getItem(key)", SCOPE + "q:" + qid))
            session.context.unroute(ORIGIN + "/")
            original = session.page(seed=False, elapsed_seconds=20)
            self.assertEqual([q["qid"] for q in state(original)["queue"]], [qid])
            self.assertEqual(backend.call("rows", "Transactions"), [])

    def test_31_cross_tab_undo_cannot_claim_cancellation_after_other_tab_posts(self):
        with Backend() as backend, self.browser_case(backend) as session:
            a = session.page()
            b = session.page(seed=False, elapsed_seconds=5)
            open_add(a, account="card_acct", category="food", amount=31000)
            save(a)
            qid = state(a)["queue"][0]["qid"]
            b.wait_for_function("queue07().length === 1")
            sync(b)
            session.reply(b, "monoSync082", "drop-after")
            self.assertEqual([r[0] for r in backend.call("rows", "Transactions")], [qid])
            a.get_by_role("button", name="Undo", exact=True).click()
            self.assertEqual([q["qid"] for q in state(a)["queue"]], [qid],
                             f"Unresolved key was removed and the UI said: {a.locator('#toast').text_content()}")

    def test_32_status_cannot_claim_synced_during_unresolved_direct_edit(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            session.reply(page, "monoSaveRecovery086", "drop-after")
            self.assertEqual(state(page)["online"], 1)
            self.assertEqual(state(page)["queue"], [])
            self.assertNotIn("synced", page.locator("#monoConnection").text_content().casefold(),
                             "Direct edit is unresolved while the connection summary reports Synced")

    def test_33_rejected_only_reply_cannot_advance_last_successful_sync(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            sync(page)
            session.reply(page, "monoSync082")
            prior = page.evaluate("lastSync07")
            page.clock.fast_forward(60000)
            open_add(page, account="wallet", category="food", amount=11000)
            save(page)
            backend.call("closePeriod", "2026-12")
            sync(page)
            reply = session.reply(page, "monoSync082")["outcome"]["value"]
            self.assertEqual(reply["acked"], [])
            self.assertIsNotNone(reply["failed"])
            self.assertEqual(page.evaluate("lastSync07"), prior,
                             "A reply acknowledging no operations advanced the last sync timestamp")


    def test_34_reload_recovers_confirmed_direct_edit_and_ignores_late_callback(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            a = session.page()
            open_edit(a, tx_id(1))
            date_edit(a, DAY_24)
            lost = session.reply(a, "monoSaveRecovery086", "drop-after")
            a.clock.fast_forward(46000)
            self.assertFalse(state(a)["busy"])
            self.assertIn("uncertain", state(a)["saveError"])
            session.deliver(a, lost)
            self.assertEqual(a.evaluate("txRecovery085().p.id"), lost["payload"]["id"])
            self.assertTrue(state(a)["dialog"])
            a.close()
            b = session.page(seed=False, elapsed_seconds=48)
            self.assertEqual(b.evaluate("txRecovery085().p.id"), lost["payload"]["id"])
            b.get_by_role("button", name="Check transaction outcome", exact=True).click()
            checked = session.reply(b, "monoCheckTxRecovery085")
            self.assertEqual(checked["outcome"]["value"]["state"], "confirmed")
            self.assertEqual(b.evaluate("txRecovery085()"), None)
            view = state(b)["view"]
            self.assertEqual([(t["id"], t["date"], t["period"]) for t in view["transactions"]],
                             [(lost["payload"]["id"], DAY_24, "2026-11")])
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assertEqual(backend.call("rows", "Ledger_Postings"), [])
            self.assert_card(view, 50000, 50000)

    def test_35_explicit_original_retry_checks_first_and_late_execution_is_idempotent(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            a = session.page()
            open_edit(a, tx_id(1))
            date_edit(a, DAY_24)
            lost = session.reply(a, "monoSaveRecovery086", "drop-before")
            a.close()
            b = session.page(seed=False, elapsed_seconds=10)
            check = b.get_by_role("button", name="Check transaction outcome", exact=True)
            check.click()
            absent = session.reply(b, "monoCheckTxRecovery085")
            self.assertEqual(absent["outcome"]["value"]["state"], "missing")
            self.assertEqual(state(b)["requests"], 1)
            b.get_by_role("button", name="Retry original after checking", exact=True).click()
            session.reply(b, "monoCheckTxRecovery085")
            retry = session.reply(b, "monoSaveRecovery086")
            self.assertEqual(retry["payload"], lost["payload"])
            self.assertEqual(backend.call("monoSaveLive", lost["payload"])["state"], "confirmed")
            self.assertEqual(b.evaluate("txRecovery085()"), None)
            view = state(b)["view"]
            self.assertEqual([t["id"] for t in view["transactions"]], [lost["payload"]["id"]])
            self.assertEqual(view["transactions"][0]["period"], "2026-11")
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assert_card(view, 50000, 50000)
            conflict = backend.call("monoSaveLive", lost["payload"] | {"date": TODAY})
            self.assertEqual(conflict["state"], "conflict")
            self.assertEqual(backend.boot()["live"]["transactions"][0]["date"], DAY_24)

    def test_36_storage_failures_keep_request_or_block_dispatch(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            page = session.page()
            open_edit(page, tx_id(1))
            page.evaluate("""() => {
                window.store085 = Storage.prototype.setItem;
                window.failSuffix085 = 'txRecovery085';
                Storage.prototype.setItem = function (k,v) {
                    if (k.endsWith(failSuffix085)) throw new DOMException('Synthetic quota','QuotaExceededError');
                    store085.call(this,k,v);
                };
            }""")
            date_edit(page, DAY_24)
            before = state(page)
            self.assertFalse(before["busy"])
            self.assertIn("Synthetic quota", before["saveError"])
            self.assertEqual(before["requests"], 0)
            self.assertEqual(page.locator('[data-ob="lv.date"]').input_value(), DAY_24)
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)
            page.evaluate("window.failSuffix085 = 'snapshot'")
            save(page)
            sent = session.reply(page, "monoSaveRecovery086")
            self.assertTrue(state(page)["dialog"])
            self.assertIn("uncertain", state(page)["saveError"])
            self.assertEqual(page.evaluate("txRecovery085().p.id"), sent["payload"]["id"])
            page.evaluate("window.failSuffix085 = ':never'")
            save(page)
            session.reply(page, "monoCheckTxRecovery085")
            result = state(page)
            self.assertFalse(result["dialog"])
            self.assertEqual(page.evaluate("txRecovery085()"), None)
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assert_card(result["view"], 50000, 50000)

    def test_37_other_tab_cannot_submit_new_intent_while_direct_write_unresolved(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            a = session.page()
            b = session.page(seed=False, elapsed_seconds=10)
            open_edit(a, tx_id(1))
            date_edit(a, DAY_24)
            lost = session.reply(a, "monoSaveRecovery086", "drop-after")
            open_edit(b, tx_id(1))
            date_edit(b, "2026-11-26")
            reconciled = session.reply(b, "monoCheckTxRecovery085")
            self.assertEqual(reconciled["payload"]["p"]["id"], lost["payload"]["id"])
            self.assertEqual(b.evaluate("auditRpcs.map(r=>r.method)"), ["monoCheckTxRecovery085"])
            self.assertIn("draft was not submitted", state(b)["saveError"])
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assert_card(backend.boot()["live"], 50000, 50000)

    def test_38_undo_fence_prevents_late_create_and_fails_closed_on_storage_fault(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="card_acct", category="food", amount=12000)
            save(page)
            q, = state(page)["queue"]
            page.evaluate("""() => {
                window.saveItem085 = Storage.prototype.setItem;
                Storage.prototype.setItem = function (k,v) {
                    if (k.includes(':attempt085:')) throw new DOMException('Synthetic attempt quota','QuotaExceededError');
                    saveItem085.call(this,k,v);
                };
            }""")
            sync(page)
            retained = state(page)
            self.assertEqual(retained["queue"], [q])
            self.assertEqual(retained["requests"], 0)
            self.assertIn("Synthetic attempt quota", retained["error"])
            page.get_by_role("button", name="Undo", exact=True).click()
            fenced = session.reply(page, "monoCheckQueueRecovery086")
            self.assertTrue(fenced["payload"]["cancel"])
            self.assertEqual(state(page)["queue"], [])
            late = backend.batch({"qid": q["qid"], "method": q["method"], "p": q["p"]})
            self.assertEqual(late["acked"], [])
            self.assertIn("Cancelled before posting", late["failed"]["message"])
            self.assertEqual(backend.call("rows", "Transactions"), [])
            self.assert_card(backend.boot()["live"], 0, 0)

    def test_39_server_rejects_changed_create_and_reconciles_legacy_rows(self):
        with Backend() as backend:
            p = transaction(1)
            item = {"qid": p["id"], "method": "monoSaveLive", "p": p}
            self.assertEqual(backend.batch(item)["acked"], [p["id"]])
            self.assertEqual(backend.batch(item)["acked"], [p["id"]])
            changed = {"qid": p["id"], "method": "monoSaveLive", "p": p | {"amount": 60000}}
            self.assertEqual(backend.batch(changed)["acked"], [])
            backend.call("stripTxRequest")
            self.assertEqual(backend.batch(item)["acked"], [p["id"]])
            self.assertIn("different transaction intent", backend.batch(changed)["failed"]["message"])
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)
            self.assert_card(backend.boot()["live"], 50000, 50000)

    def test_40_effective_replacement_after_commit_prevents_false_confirmation(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            prior = session.reply(page, "monoSaveRecovery086", "drop-after")
            backend.save(2, replaces=prior["payload"]["id"], date=TODAY)
            session.deliver(page, prior | {"outcome": {"error": "HTTP 0 after commit"}})
            save(page)
            resolved = session.reply(page, "monoCheckTxRecovery085")
            self.assertEqual(resolved["outcome"]["value"]["state"], "superseded")
            self.assertTrue(state(page)["dialog"])
            self.assertIn("effective transaction has changed", state(page)["saveError"])
            self.assertNotIn("Saved to Google Sheets", page.locator("#toast").text_content())
            view = state(page)["view"]
            self.assertEqual([(t["id"], t["date"]) for t in view["transactions"]], [(tx_id(2), TODAY)])
            self.assertEqual(len(backend.call("rows", "Transactions")), 3)
            self.assert_card(view, 50000, 50000)


    def test_41_wrong_effective_snapshot_does_not_confirm_the_request(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            attempt = session.reply(page, "monoSaveRecovery086", "drop-after")
            value = attempt["outcome"]["value"]
            value["live"]["transactions"][0]["date"] = TODAY
            session.deliver(page, attempt)
            result = state(page)
            self.assertTrue(result["dialog"])
            self.assertIn("Could not verify the effective transaction", result["saveError"])
            self.assertEqual(page.evaluate("txRecovery085().p.id"), attempt["payload"]["id"])
            save(page)
            session.reply(page, "monoCheckTxRecovery085")
            verified = state(page)
            self.assertFalse(verified["dialog"])
            self.assertEqual(verified["view"]["transactions"][0]["date"], DAY_24)
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assert_card(verified["view"], 50000, 50000)



    def test_42_review_rejected_direct_intent_survives_reload_and_can_reopen(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            backend.call("closePeriod", "2026-11")
            a = session.page()
            open_edit(a, tx_id(1))
            date_edit(a, DAY_24)
            original = session.reply(a, "monoSaveRecovery086", "drop-after")
            a.close()
            b = session.page(seed=False, elapsed_seconds=10)
            b.get_by_role("button", name="Check transaction outcome", exact=True).click()
            session.reply(b, "monoCheckTxRecovery085")
            b.reload(wait_until="domcontentloaded")
            self.assertEqual(b.evaluate("recoveryArchives086()[0][1].p"), {
                k: v for k, v in original["payload"].items() if k != "recovery085"
            })
            self.assertIn("Period is closed", b.evaluate("recoveryArchives086()[0][1].receipt.message"))
            b.get_by_role("button", name="Open rejected draft", exact=True).click()
            self.assertEqual(b.locator('[data-ob="lv.date"]').input_value(), DAY_24)
            date_edit(b, "2026-11-26")
            corrected = session.reply(b, "monoSaveRecovery086")
            self.assertNotEqual(corrected["payload"]["id"], original["payload"]["id"])
            live = backend.boot()["live"]
            self.assertEqual([(t["date"], t["period"]) for t in live["transactions"]],
                             [("2026-11-26", "2026-12")])
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assert_card(live, 50000, 50000)

    def test_43_review_definitive_correction_head_can_release_independent_fifo_tail(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1, account="wallet")
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            open_add(page, account="wallet", category="food", amount=1000, name="Independent tail")
            save(page)
            head, tail = state(page)["queue"]
            self.assertTrue(head["p"]["recovery086"])
            backend.save(2, replaces=tx_id(1), date=TODAY, account="wallet")
            sync(page)
            owed = session.reply(page, "monoSyncRecovery086")["outcome"]["value"]
            self.assertEqual(owed["failed"]["id"], head["qid"])
            page.evaluate("discard07()")
            disposition = session.reply(page, "monoCheckQueueRecovery086")["outcome"]["value"]
            self.assertEqual(disposition["state"], "rejected")
            self.assertEqual(page.evaluate("recoveryArchives086()[0][1].item"), head)
            self.assertEqual(state(page)["queue"], [tail])
            sync(page)
            accepted = session.reply(page, "monoSync082")["outcome"]["value"]
            self.assertEqual(accepted["acked"], [tail["qid"]])
            self.assertEqual(backend.batch(head)["acked"], [])
            live = backend.boot()["live"]
            self.assertEqual(len(live["transactions"]), 2)
            self.assertEqual(len(backend.call("rows", "Transactions")), 3)
            self.assertEqual(row(live, "accounts", "wallet")["balance"], 949000)
            self.assertEqual(backend.call("rows", "Ledger_Postings"), [])

    def test_44_review_old_backend_fails_closed_and_supported_rollback_keeps_fences(self):
        older_source = subprocess.check_output(["git", "show", "c254202:WebApp.gs.txt"], cwd=ROOT, text=True)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "WebApp.gs.txt"
            path.write_text(older_source)
            with Backend(path) as backend, self.browser_case(backend) as session:
                backend.save(1)
                page = session.page()
                page.evaluate("window.auditManualCapabilities=true")
                open_edit(page, tx_id(1))
                date_edit(page, DAY_24)
                session.reply(page, "monoRecoveryCapabilities086")
                first = state(page)
                self.assertIn("Could not verify server recovery support", first["saveError"])
                self.assertEqual(first["requests"], 1)
                self.assertIsNone(page.evaluate("txRecovery085()"))
                # The server switched versions after a previously successful read-only check.
                page.evaluate("recoveryProtocol086=true")
                save(page)
                session.reply(page, "monoSaveRecovery086")
                self.assertIn("uncertain", state(page)["saveError"])
                self.assertEqual(len(backend.call("rows", "Transactions")), 1)
                self.assertEqual(backend.boot()["live"]["transactions"][0]["date"], DAY_25)
        with Backend() as backend, self.browser_case(backend) as session:
            # Run the pinned older HTML against the retained recovery-aware backend.
            source = subprocess.check_output(["git", "show", "c254202:Index.html"], cwd=ROOT, text=True)
            legacy = source.replace("MONO_STORAGE_SCOPE_07", "audit", 1)
            legacy = legacy.replace("<head>", "<head><script>" + BRIDGE + "</script>", 1)
            session.context.route(ORIGIN + "/", lambda route: route.fulfill(
                content_type="text/html; charset=utf-8", body=legacy))
            backend.save(1)
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            prior = session.reply(page, "monoSaveLive")
            self.assertEqual(prior["outcome"]["value"]["state"], "confirmed")
            self.assertFalse(state(page)["dialog"])
            rejected = transaction(2)
            older_cancel = backend.call("monoCheckTxRecovery085", {"p": rejected, "cancel": True})
            self.assertEqual(older_cancel["state"], "rejected")
            legacy_retry = backend.batch({"qid": rejected["id"], "method": "monoSaveLive", "p": rejected})
            self.assertEqual(legacy_retry["acked"], [])
            self.assertIn("Cancelled before posting", legacy_retry["failed"]["message"])
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)

    def test_45_review_lock_errors_release_admission_and_keep_pending_entries(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="wallet", category="food", amount=1000)
            save(page)
            q, = state(page)["queue"]
            for asynchronous in (False, True):
                page.evaluate("""asyncFailure => {
                    Object.defineProperty(navigator, 'locks', {configurable:true,value:{request(){
                        const e=new DOMException('Injected lock denial','SecurityError');
                        if(asyncFailure)return Promise.reject(e);
                        throw e;
                    }}});
                }""", asynchronous)
                sync(page)
                page.wait_for_function("!queueAdmission085 && error07.includes('Injected lock denial')", polling=10)
                self.assertEqual(page.evaluate("queue07()"), [q])
                self.assertEqual(page.evaluate("auditRpcs.length"), 0)
            page.evaluate("delete navigator.locks")
            sync(page)
            session.reply(page, "monoSync082")
            self.assertEqual(state(page)["queue"], [])
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)

    def test_46_review_repeated_retry_keeps_editor_owned_and_stale_completion_isolated(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            backend.save(2, date=TODAY)
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            lost = session.reply(page, "monoSaveRecovery086", "drop-before")
            page.clock.fast_forward(46000)
            save(page)
            session.reply(page, "monoCheckTxRecovery085")
            retry = page.get_by_role("button", name="Retry original", exact=True)
            retry.evaluate("(button) => {button.click();button.click();}")
            page.wait_for_function("onlineWrite07===1", polling=10)
            self.assertTrue(state(page)["busy"])
            session.reply(page, "monoCheckTxRecovery085")
            sent = session.reply(page, "monoSaveRecovery086", "drop-after")
            self.assertEqual(sent["payload"], lost["payload"])
            # Model a newer editor taking ownership before the delayed event is delivered.
            page.evaluate("() => { liveBusy=false; obEl('liveDialog').close(); }")
            open_edit(page, tx_id(2))
            page.locator('[data-ob="lv.date"]').fill("2026-11-27")
            session.deliver(page, sent)
            self.assertTrue(state(page)["dialog"])
            self.assertEqual(page.locator('[data-ob="lv.date"]').input_value(), "2026-11-27")
            save(page)
            request = session.reply(page, "monoSaveRecovery086")
            self.assertEqual(request["payload"]["replaces"], tx_id(2))
            self.assertEqual(len(backend.call("rows", "Transactions")), 4)
            self.assert_card(backend.boot()["live"], 100000, 100000)

    def test_47_review_conflicting_create_ids_are_never_acknowledged(self):
        with Backend() as backend:
            p = transaction(1)
            valid = {"qid": p["id"], "method": "monoSaveLive", "p": p}
            conflict = {"qid": tx_id(2), "method": "monoSaveLive", "p": p | {"amount": 80000}}
            for malformed in (conflict, conflict | {"qid": p["id"]}):
                outcome = backend.outcome("monoSync082", {"items": [valid, malformed]})
                self.assertIn("Invalid or duplicate queue identity", outcome["error"])
                self.assertEqual(backend.call("rows", "Transactions"), [])
            accepted = backend.batch(valid)
            self.assertEqual(accepted["acked"], [p["id"]])
            conflict["qid"] = p["id"]
            rejected = backend.batch(conflict)
            self.assertEqual(rejected["acked"], [])
            self.assertEqual(rejected["failed"]["id"], conflict["qid"])
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)
            self.assert_card(backend.boot()["live"], 50000, 50000)


    def test_48_started_correction_cannot_be_archived_as_definitively_rejected(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1, account="wallet")
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            head, = state(page)["queue"]
            backend.call("failNextJournal", "ACK")
            sync(page)
            reply = session.reply(page, "monoSyncRecovery086")["outcome"]["value"]
            self.assertIn("journal write failure", reply["failed"]["message"])
            self.assertEqual(reply["live"]["transactions"][0]["date"], DAY_24)
            page.evaluate("discard07()")
            checked = session.reply(page, "monoCheckQueueRecovery086")["outcome"]["value"]
            self.assertEqual(checked["state"], "uncertain")
            self.assertEqual(state(page)["queue"], [head])
            self.assertEqual(page.evaluate("recoveryArchives086()"), [])
            sync(page)
            self.assertEqual(session.reply(page, "monoSyncRecovery086")["outcome"]["value"]["acked"], [head["qid"]])
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)
            self.assertEqual(row(backend.boot()["live"], "accounts", "wallet")["balance"], 950000)

    def test_49_offline_undo_explains_unconfirmed_cancellation_and_preserves_intent(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            open_add(page, account="wallet", category="food", amount=1000)
            save(page)
            pending, = state(page)["queue"]
            page.get_by_role("button", name="Undo", exact=True).click()
            session.reply(page, "monoCheckQueueRecovery086", "http0")
            self.assertIn("Cancellation was not confirmed. Pending change retained.", page.locator("#toast").text_content())
            self.assertEqual(state(page)["queue"], [pending])
            self.assertEqual(backend.call("rows", "Transactions"), [])


    def test_50_rejection_archive_storage_fault_retains_active_payload(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            backend.call("closePeriod", "2026-11")
            page = session.page()
            open_edit(page, tx_id(1))
            page.evaluate("""() => {
                const original=Storage.prototype.setItem;
                Storage.prototype.setItem=function(k,v){
                    if(k.includes(':rejected086:'))throw new DOMException('Rejection archive quota','QuotaExceededError');
                    original.call(this,k,v);
                };
            }""")
            date_edit(page, DAY_24)
            attempt = session.reply(page, "monoSaveRecovery086")
            self.assertEqual(attempt["outcome"]["value"]["state"], "rejected")
            self.assertEqual(page.evaluate("txRecovery085().p.id"), attempt["payload"]["id"])
            self.assertEqual(page.evaluate("recoveryArchives086()"), [])
            self.assertIn("Rejection archive quota", state(page)["saveError"])
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)


    def test_51_held_ordinary_correction_can_be_fenced_without_posting(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1, account="wallet")
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            open_add(page, account="wallet", category="food", amount=1000)
            save(page)
            open_edit(page, tx_id(1))
            date_edit(page, "2026-11-26")
            open_add(page, account="wallet", category="food", amount=2000)
            save(page)
            head, first, held, last = state(page)["queue"]
            backend.save(20, replaces=tx_id(1), date=TODAY, account="wallet")
            sync(page)
            self.assertEqual(session.reply(page, "monoSyncRecovery086")["outcome"]["value"]["failed"]["id"], head["qid"])
            page.evaluate("discard07()")
            session.reply(page, "monoCheckQueueRecovery086")
            page.reload(wait_until="domcontentloaded")
            sync(page)
            self.assertEqual(session.reply(page, "monoSync082")["outcome"]["value"]["acked"], [first["qid"]])
            sync(page)
            page.wait_for_function("(id)=>rejected07===id", arg=held["qid"])
            page.evaluate("discard07()")
            self.assertEqual(session.reply(page, "monoCheckQueueRecovery086")["outcome"]["value"]["state"], "rejected")
            self.assertEqual(state(page)["queue"], [last])
            self.assertEqual(backend.batch(held)["acked"], [])
            sync(page)
            self.assertEqual(session.reply(page, "monoSync082")["outcome"]["value"]["acked"], [last["qid"]])
            view = backend.boot()["live"]
            self.assertEqual(len(view["transactions"]), 3)
            self.assertEqual(len(backend.call("rows", "Transactions")), 4)
            self.assertEqual(row(view, "accounts", "wallet")["balance"], 947000)
            self.assertEqual(backend.call("rows", "Ledger_Postings"), [])

    def test_52_metadata_ack_is_bound_to_the_original_payload(self):
        with Backend() as backend:
            backend.save(1)
            t = backend.boot()["live"]["transactions"][0]
            payload = dict(id=t["id"], name="First edit", category=t["category"], tags=t["tags"],
                           expected=json.dumps([t["name"], t["category"], t["tags"]], separators=(",", ":")))
            item = dict(qid=tx_id(2), method="monoEditTxMeta081", p=payload)
            for _ in range(2):
                self.assertEqual(backend.batch(item)["acked"], [item["qid"]])
            conflicting = backend.batch(item | {"p": payload | {"name": "Other edit"}})
            self.assertEqual(conflicting["acked"], [])
            self.assertEqual(conflicting["failed"]["id"], item["qid"])
            self.assertEqual(conflicting["live"]["transactions"][0]["name"], "First edit")
            self.assertEqual(len(backend.call("rows", "Transactions")), 1)
            self.assert_card(backend.boot()["live"], 50000, 50000)


    def test_53_sync_center_shows_uncertain_then_confirmed_card_write(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            page = session.page()
            open_edit(page, tx_id(1))
            date_edit(page, DAY_24)
            session.reply(page, "monoSaveRecovery086", "drop-after")
            page.clock.fast_forward(46000)
            page.locator('#liveDialog button').get_by_text("Close", exact=True).click()
            page.evaluate("go('activity')")
            page.get_by_role("button", name="Review unresolved changes").click()
            panel = page.locator("#syncCenter090")
            self.assertIn("Outcome uncertain", panel.inner_text())
            self.assertNotIn("All changes synced", panel.inner_text())
            self.assertIn(DAY_24, panel.inner_text())
            self.assertIn("Mandiri credit card", panel.inner_text())
            panel.get_by_role("button", name="Check outcome", exact=True).click()
            session.reply(page, "monoCheckTxRecovery085")
            self.assertIn("All changes synced", panel.inner_text())
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assert_card(backend.boot()["live"], 50000, 50000)

    def test_54_product_views_preserve_navigation_and_financial_inputs(self):
        with Backend() as backend, self.browser_case(backend) as session:
            office = tx_id(70)
            context = dict(qid=tx_id(71), method="monoContext06",
                           p=dict(id=office, name="Office", group="CONTEXT", action="save"))
            self.assertEqual(backend.batch(context)["acked"], [context["qid"]])
            for serial, month in enumerate(range(4,12), 1):
                backend.save(serial, account="wallet", date=f"2026-{month:02d}-25", amount=5000,
                             name="Office lunch", tags=[office])
            backend.call("monoValuationLive", dict(id=tx_id(60), goal="goal", date=TODAY, value=100000, capital=90000))
            page = session.page()
            for viewport in ({"width":375,"height":812}, {"width":430,"height":932}):
                page.set_viewport_size(viewport)
                self.assertTrue(page.locator('[data-widget08="quick"]').is_hidden())
                self.assertEqual(page.locator("#wallets .wallet090").count(), 2)
                self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"), viewport["width"])
            open_add(page, account="wallet", category="food")
            self.assertTrue(page.locator('[data-ob="lv.date"]').is_visible())
            self.assertTrue(page.locator('[data-ob="lv.name"]').is_visible())
            self.assertEqual(page.locator('[data-ob="lv.name"]').evaluate("(input)=>input.closest('label').nextElementSibling.className"), "note084-sug")
            self.assertIn("Office lunch", page.locator(".note084-sug").inner_text())
            page.get_by_role("button", name="Close", exact=True).click()
            page.evaluate("go('budget'); qaPickCategory('food')")
            self.assertGreaterEqual(page.locator(".trend090-col").count(), 8)
            self.assertEqual(page.locator(".note084-spark").count(), 0)
            self.assertEqual(page.locator("button[data-note084]").count(), 0)
            self.assertIn("Office lunch", page.locator(".categoryTransactions091").inner_text())
            page.evaluate("go('budget');qaInsightSet('context');qaPickContext(" + json.dumps(office) + ")")
            self.assertIn("Office lunch", page.locator("#qaTrends").inner_text())
            page.evaluate("go('home');go('budget')")
            self.assertEqual(page.evaluate("qaInsightMode"), "category")
            page.evaluate("go('wealth')")
            page.get_by_role("button", name="View details", exact=True).click()
            self.assertIn("Unrealized gain or loss", page.locator("#obInvestments").inner_text())
            self.assertIn("Valuation history", page.locator("#obInvestments").inner_text())
            self.assertEqual(page.locator(".qa-invest").count(), 0)

    def test_55_same_timestamp_investment_keeps_valuation_cutover_order(self):
        with Backend() as backend:
            backend.save(1, type="INVEST", account="wallet", to="asset", category="", amount=25000, date=TODAY)
            backend.call("monoValuationLive", dict(id=tx_id(10), goal="goal", date=TODAY, value=120000, capital=90000))
            second = transaction(2, type="INVEST", account="wallet", to="asset", category="", amount=15000, date=TODAY)
            for _ in range(2):
                self.assertEqual(backend.batch(dict(qid=second["id"], method="monoSaveLive", p=second))["acked"], [second["id"]])
            view = backend.boot()["live"]
            self.assertEqual(row(view, "accounts", "wallet")["balance"], 960000)
            self.assertEqual(row(view, "investments", "goal")["value"], 135000)
            self.assertEqual(row(view, "investments", "goal")["capital"], 105000)
            self.assertEqual(len(backend.call("rows", "Transactions")), 2)
            self.assertEqual(len(row(view, "investments", "goal")["valuations"]), 1)


    def test_56_smart_sync_coalesces_saves_and_confirms_the_same_ids(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1, account="wallet")
            page = session.page()
            self.assertFalse(page.evaluate("prefs08.smartSync090"))
            page.evaluate("prefs08.smartSync090=true;writePref08()")
            open_add(page, account="wallet", category="food", amount=1000)
            page.get_by_role("button", name="Save & add another", exact=True).click()
            page.locator('[data-ob="lv.amount"]').fill("2000")
            page.locator('[data-root082="food"]').click()
            page.locator('[data-child082="food"]').click()
            save(page)
            queued=state(page)["queue"]
            self.assertEqual(len(queued),2)
            self.assertEqual(page.evaluate("auditRpcs.length"),0)
            page.clock.fast_forward(1600)
            request=session.reply(page,"monoSyncSmart090")
            self.assertEqual([x["qid"] for x in request["payload"]["items"]],[q["qid"] for q in queued])
            reply=request["outcome"]["value"]
            self.assertEqual(reply["prefix"]["length"],1)
            self.assertEqual(len(reply["live"]["transactions"]),2)
            self.assertEqual(state(page)["queue"],[])
            view=backend.boot()["live"]
            self.assertEqual(len(view["transactions"]),3)
            self.assertEqual(len(backend.call("rows","Transactions")),3)
            self.assertEqual(row(view,"accounts","wallet")["balance"],947000)
            self.assertEqual(backend.call("rows","Ledger_Postings"),[])
            page.reload(wait_until="domcontentloaded")
            self.assertTrue(page.evaluate("prefs08.smartSync090"))

    def test_57_smart_sync_rejects_a_mismatched_prefix_and_manual_resync_is_idempotent(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            page=session.page()
            page.evaluate("prefs08.smartSync090=true")
            open_add(page, account="card_acct", category="food", amount=7000)
            save(page)
            pending,=state(page)["queue"]
            page.clock.fast_forward(1600)
            request=session.reply(page,"monoSyncSmart090","drop-after")
            request["outcome"]["value"]["prefix"]["hash"]="0"*64
            session.deliver(page,request)
            self.assertEqual(state(page)["queue"],[pending])
            self.assertIn("Could not verify",state(page)["error"])
            self.assertEqual(len(backend.call("rows","Transactions")),2)
            sync(page)
            session.reply(page,"monoSync082")
            self.assertEqual(state(page)["queue"],[])
            self.assertEqual(len(backend.call("rows","Transactions")),2)
            self.assert_card(backend.boot()["live"],57000,57000)

    def test_58_stale_smart_history_returns_a_full_authoritative_view(self):
        with Backend() as backend:
            backend.save(1)
            p=transaction(2,account="wallet",date=DAY_24,amount=3100)
            response=backend.call("monoSyncSmart090",{"items":[{"qid":p["id"],"method":"monoSaveLive","p":p}],
                "prefix":{"length":1,"hash":"0"*64}})
            self.assertNotIn("prefix",response)
            self.assertEqual(response["acked"],[p["id"]])
            self.assertEqual(len(response["live"]["transactions"]),2)
            actual=backend.boot()["live"]
            self.assertEqual(response["live"],actual)
            t=next(t for t in actual["transactions"] if t["id"]==p["id"])
            self.assertEqual(t["period"],"2026-11")
            self.assertEqual(row(actual,"accounts","wallet")["balance"],996900)

    def test_59_smart_sync_uses_one_active_submission_across_tabs(self):
        with Backend() as backend, self.browser_case(backend) as session:
            a=session.page()
            a.evaluate("prefs08.smartSync090=true;writePref08()")
            b=session.page(seed=False)
            open_add(a, account="wallet", category="food", amount=3000)
            save(a)
            pending,=state(a)["queue"]
            a.clock.fast_forward(1600)
            request=session.reply(a,"monoSyncSmart090","drop-after")
            b.clock.fast_forward(1600)
            b.wait_for_function("!smartAdmission090")
            self.assertEqual(b.evaluate("auditRpcs.length"),0)
            session.deliver(a,request)
            b.wait_for_function("queue07().length===0")
            self.assertEqual(backend.boot()["live"]["transactions"][0]["id"],pending["qid"])
            self.assertEqual(len(backend.call("rows","Transactions")),1)
            self.assertEqual(row(backend.boot()["live"],"accounts","wallet")["balance"],997000)


    def test_60_smart_sync_reload_and_lost_callback_reconcile_one_purchase(self):
        with Backend() as backend, self.browser_case(backend) as session:
            a=session.page()
            a.evaluate("prefs08.smartSync090=true; writePref08()")
            open_add(a,account="card_acct",category="food",amount=12345)
            save(a)
            pending,=state(a)["queue"]
            a.clock.fast_forward(1600)
            session.reply(a,"monoSyncSmart090","drop-after")
            a.close()
            b=session.page(seed=False,elapsed_seconds=10)
            self.assertEqual(state(b)["queue"],[pending])
            b.clock.fast_forward(1600)
            confirmed=session.reply(b,"monoSyncSmart090")
            self.assertEqual(confirmed["outcome"]["value"]["acked"],[pending["qid"]])
            self.assertEqual(state(b)["queue"],[])
            self.assertEqual(len(backend.call("rows","Transactions")),1)
            self.assert_card(backend.boot()["live"],12345,12345)


    def test_61_investment_and_account_lists_fit_representative_iphones(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.call("monoValuationLive",dict(id=tx_id(1),goal="goal",date=TODAY,value=123456789,capital=90000000))
            page=session.page()
            for width in (320,375,390,402,430):
                page.set_viewport_size({"width":width,"height":880})
                page.evaluate("go('wealth')")
                row=page.locator('.investment091')
                self.assertLess(row.bounding_box()['height'],220)
                self.assertEqual(row.locator('.investment091-actions button').count(),2)
                self.assertGreaterEqual(row.locator('.investment091-menu summary').bounding_box()['height'],44)
                for route in ("wealth","pockets","credit","bills","projects","settings"):
                    page.evaluate("(route)=>go(route)",route)
                    self.assertLessEqual(page.evaluate("document.documentElement.scrollWidth"),width)

    def test_62_detail_chart_preserves_period_filters_and_historical_budget_evidence(self):
        with Backend() as backend, self.browser_case(backend) as session:
            child=tx_id(3)
            category=dict(qid=tx_id(4),method="monoCategory071",
                          p=dict(id=child,action="save",name="Coffee",kind="EXPENSE",parent="food",group="LIFESTYLE",expected=""))
            self.assertEqual(backend.batch(category)["acked"],[category["qid"]])
            backend.save(1,account="wallet",category=child,date=DAY_24,name="November coffee",amount=6000)
            backend.save(2,account="wallet",category="food",date=DAY_25,name="December groceries",amount=7000)
            for number,period,value in ((5,"2026-11",5000),(6,"DEFAULT",9000)):
                item=dict(qid=tx_id(number),method="monoBudget083",p=dict(category="food",period=period,mode="amount",value=value,expected=""))
                self.assertEqual(backend.batch(item)["acked"],[item["qid"]])
            page=session.page()
            page.evaluate("go('budget');qaPickCategory('food')")
            self.assertEqual(page.locator('.bars091 button').count(),12)
            nov=page.locator('[data-month091="2026-11"]')
            self.assertIn("5,000",nov.get_attribute('aria-label').replace('.',','))
            self.assertEqual(nov.locator('.over091').count(),1)
            self.assertNotIn("Budget",page.locator('[data-month091="2026-10"]').get_attribute('aria-label'))
            nov.click()
            self.assertEqual(page.evaluate("livePeriod"),"2026-11")
            transactions=page.locator('.categoryTransactions091')
            november=transactions.locator(f'[data-transaction091="{tx_id(1)}"]')
            december=transactions.locator(f'[data-transaction091="{tx_id(2)}"]')
            self.assertEqual(november.count(),1)
            self.assertEqual(december.count(),0)
            # Off-screen rows use content-visibility:auto. Exercise an actual
            # scroll before checking what Chromium renders for the row.
            november.scroll_into_view_if_needed()
            self.assertIn("November coffee",november.inner_text())
            self.assertEqual(page.locator('[data-note084]').count(),0)
            page.locator('[data-ci-kind="sub"]').click()
            self.assertEqual(november.count(),1)
            self.assertEqual(december.count(),0)
            november.scroll_into_view_if_needed()
            self.assertIn("November coffee",november.inner_text())
            page.locator('[data-ci-back="parent"]').click()
            self.assertEqual(page.evaluate("livePeriod"),"2026-11")

    def test_63_financial_sheets_reconcile_reserves_card_and_paid_bills(self):
        with Backend() as backend, self.browser_case(backend) as session:
            backend.save(1)
            backend.save(2,type="CC_PAYMENT",account="wallet",to="card_acct",
                         category="",amount=20000,purchase=tx_id(1))
            backend.save(3,type="POCKET_ADD",account="wallet",pocket="reserve",category="",amount=40000)
            backend.save(4,type="BILL",account="wallet",bill="internet",amount=40000,date=TODAY)
            page=session.page()
            m=page.evaluate("liquidity091(live)")
            self.assertEqual([m[k] for k in ("wallets","reserved","cards","unpaid","total")],[1140000,40000,30000,0,1070000])
            page.evaluate("livePeriod='2026-11';render()")
            self.assertEqual(page.evaluate("liquidity091(live).total"),1070000)
            page.locator("#available").click()
            self.assertIn("1,070,000",page.locator("#financeBody091").inner_text().replace(".",","))
            self.assertEqual(page.evaluate("savings091([{type:'POCKET_RELEASE',idr:50}]).rate"),None)
            self.assertEqual(page.evaluate("savings091([{type:'POCKET_RELEASE',idr:50},{type:'INCOME',idr:100}]).rate"),-50)
            self.assertEqual(page.evaluate("savings091([{type:'INVEST',idr:200},{type:'INCOME',idr:100},{type:'TRANSFER',idr:600}]).rate"),200)
            self.assertEqual(len(backend.call("rows","Transactions")),4)

    def test_64_transaction_metadata_has_real_tags_and_account(self):
        with Backend() as backend, self.browser_case(backend) as session:
            for number,name in ((10,"Office"),(11,"Family")):
                backend.batch(dict(qid=tx_id(number+10),method="monoContext06",
                                   p=dict(id=tx_id(number),name=name,group="CONTEXT",action="save")))
            backend.save(1,account="wallet",tags=[tx_id(10),tx_id(11)],name="Tagged lunch")
            backend.save(2,account="wallet",name="Untagged lunch")
            page=session.page()
            page.evaluate("go('activity')")
            tagged=page.locator('#allTx [data-transaction091="'+tx_id(1)+'"]')
            self.assertEqual(tagged.locator('.txBank091').inner_text(),"Test wallet")
            self.assertEqual(tagged.locator('.txTags091').inner_text(),"Office, Family")
            untagged=page.locator('#allTx [data-transaction091="'+tx_id(2)+'"]')
            self.assertEqual(untagged.locator('.txTags091').count(),0)
            self.assertEqual(untagged.locator('.txSep091').count(),1)

    def test_65_reduced_motion_and_save_another_keep_dialog_open(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page=session.page()
            page.emulate_media(reduced_motion="reduce")
            open_add(page,account="wallet",category="food",amount=1000)
            page.evaluate("""()=>{window.closeEvents091=0;obEl('liveDialog').addEventListener('close',()=>closeEvents091++);}""")
            first=page.evaluate("liveRequest")
            self.assertEqual(page.locator("#liveDialog").evaluate("(node)=>getComputedStyle(node).animationName"),"none")
            page.get_by_role("button",name="Save & add another",exact=True).click()
            self.assertTrue(page.locator("#liveDialog").is_visible())
            self.assertNotEqual(page.evaluate("liveRequest"),first)
            self.assertEqual(page.evaluate("closeEvents091"),0)
            queued,=state(page)["queue"]
            self.assertEqual(queued["qid"],first)


    def test_66_navigation_restores_scroll_and_retains_activity_filter(self):
        with Backend() as backend, self.browser_case(backend) as session:
            for n in range(1,25):
                backend.save(n,account="wallet",amount=1000,name=f"Synthetic expense {n}")
            page=session.page()
            page.evaluate("go('activity');obEl('txFilter').value='expense';render();window.scrollTo(0,380)")
            before=page.evaluate("scrollY")
            self.assertGreater(before,100)
            page.evaluate("go('home');go('activity')")
            self.assertEqual(page.evaluate("scrollY"),before)
            self.assertEqual(page.locator("#txFilter").input_value(),"expense")
            page.evaluate("go('budget');switchMoney083d('income');go('home');go('budget')")
            self.assertEqual(page.evaluate("moneyTab083d"),"income")

    def test_67_motion_preference_enables_a_bounded_sheet_entrance(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page=session.page()
            page.emulate_media(reduced_motion="no-preference")
            open_add(page,account="wallet",category="food",amount=1000)
            timing=page.locator("#liveDialog").evaluate("(node)=>[getComputedStyle(node).animationName,getComputedStyle(node).animationDuration]")
            self.assertEqual(timing,["sheet091","0.26s"])
            self.assertEqual(backend.call("rows","Transactions"),[])
            page.emulate_media(reduced_motion="reduce")
            self.assertEqual(page.locator("#liveDialog").evaluate("(node)=>getComputedStyle(node).animationName"),"none")

    def test_68_empty_refresh_describes_only_observed_transport_state(self):
        with Backend() as backend, self.browser_case(backend) as session:
            page = session.page()
            page.evaluate("openSyncCenter090()")
            sync(page)
            request = session.reply(page, "monoSync082", "drop-before")
            self.assertEqual(request["payload"]["items"], [])
            page.clock.fast_forward(45001)
            self.assertIn("Refreshing", page.locator("#monoConnection").text_content())
            self.assertIn("Waiting for confirmation", page.locator("#syncIssue07").text_content())
            self.assertNotIn("Server still processing", page.locator("#syncIssue07").text_content())
            self.assertIn("Refreshing", page.locator(".sync090-title").text_content())
            page.clock.fast_forward(345001)
            self.assertIn("Changes need attention", page.locator(".sync090-title").text_content())
            self.assertNotIn("All changes synced", page.locator(".sync090-title").text_content())
            self.assertEqual(backend.call("rows", "Transactions"), [])

    def test_69_valuation_lost_response_is_verifiable_by_immutable_intent(self):
        with Backend() as backend:
            p = dict(id=tx_id(10), goal="goal", date=DAY_25, value=250000, capital=200000)
            self.assertEqual(backend.call("monoCheckValuation100", {"p": p})["state"], "missing")
            backend.call("monoSaveValuation100", p)  # Treat the mutation reply as lost.
            backend.call("monoValuationLive", dict(p, id=tx_id(11), date=TODAY, value=300000))
            proved = backend.call("monoCheckValuation100", {"p": p})
            self.assertEqual((proved["id"], proved["state"]), (p["id"], "confirmed"))
            self.assertEqual(proved["valuation"]["value"], 250000)
            self.assertEqual(proved["valuation"]["date"], DAY_25)
            self.assertEqual(row(proved["live"], "investments", "goal")["value"], 300000)
            self.assertEqual(backend.call("monoSaveValuation100", p)["state"], "confirmed")
            self.assertEqual(backend.call("monoSaveValuation100", dict(p, value=260000))["state"], "conflict")
            self.assertIn("different valuation", backend.outcome("monoValuationLive", dict(p, value=260000))["error"])
            self.assertEqual(len(backend.call("rows", "Asset_Valuations")), 2)
            self.assertEqual(len(backend.call("rows", "Transactions")), 0)
            self.assertEqual(row(backend.boot()["live"], "accounts", "wallet")["balance"], 1000000)

    def test_70_valuation_rejection_fences_delayed_legacy_submission(self):
        with Backend() as backend:
            invalid = dict(id=tx_id(10), goal="goal", date="2026-12-06", value=250000, capital="")
            rejection = backend.call("monoSaveValuation100", invalid)
            self.assertEqual((rejection["id"], rejection["state"]), (invalid["id"], "rejected"))
            self.assertEqual(backend.call("monoCheckValuation100", {"p": invalid}), rejection)
            self.assertEqual(backend.call("monoSaveValuation100", dict(invalid, date=TODAY))["state"], "conflict")
            self.assertIn("date", backend.outcome("monoValuationLive", invalid)["error"])
            self.assertEqual(len(backend.call("rows", "Audit_Log")), 1)
            self.assertEqual(backend.call("rows", "Asset_Valuations"), [])

    def test_71_valuation_flush_failure_preserves_reconciliation_and_exact_retry(self):
        with Backend() as backend:
            p = dict(id=tx_id(10), goal="goal", date=TODAY, value=250000, capital="")
            backend.call("failNextFlush")
            self.assertIn("flush response failure", backend.outcome("monoSaveValuation100", p)["error"])
            proved = backend.call("monoCheckValuation100", {"p": p})
            self.assertEqual((proved["id"], proved["state"]), (p["id"], "confirmed"))
            self.assertEqual(proved["valuation"]["capital"], "")
            self.assertEqual(row(proved["live"], "investments", "goal")["value"], p["value"])
            self.assertEqual(backend.call("monoSaveValuation100", p)["state"], "confirmed")
            self.assertEqual(len(backend.call("rows", "Asset_Valuations")), 1)
            self.assertEqual(backend.call("rows", "Audit_Log"), [])
            self.assertEqual(backend.call("rows", "Transactions"), [])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=("chromium", "webkit"), default="chromium")
    parser.add_argument("--controls", action="store_true", help="Run only the passing control cases")
    parser.add_argument("tests", nargs="*", help="Optional specific test method names")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        launch_options = {}
        if args.browser == "chromium":
            launch_options = dict(executable_path=os.getenv("CHROMIUM_PATH", "/usr/lib/chromium/chromium"),
                                  args=["--no-sandbox"])
        CoreStability.browser = getattr(playwright, args.browser).launch(**launch_options)
        loader = unittest.defaultTestLoader
        names = args.tests or loader.getTestCaseNames(CoreStability)
        if args.controls:
            names = [name for name in names if name not in KNOWN]
        if not names:
            parser.error("No tests selected")
        suite = loader.loadTestsFromNames(names, CoreStability)
        result = unittest.TextTestRunner(verbosity=2).run(suite)
        CoreStability.browser.close()
        return 0 if result.wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
