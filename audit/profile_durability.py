"""Development-only synthetic timings. Run with python audit/profile_durability.py."""
import json
import os
from statistics import median

from test_core_stability import Backend, ORIGIN, sync_playwright, transaction


def backend_sample():
    with Backend() as backend:
        for history in (100, 1500, 5000):
            for batch in (1, 6):
                params = {"history": history, "batchSize": batch}
                backend.call("profileSync", params)  # Warm up.
                runs = [backend.call("profileSync", params) for _ in range(7)]
                counts = {key: runs[0][key] for key in (
                    "rangeReads", "cellsRead", "rangeWrites", "cellsWritten", "flushes", "recalcs",
                    "responseBytes",
                )}
                assert all(all(run[key] == value for key, value in counts.items()) for run in runs)
                print(json.dumps(params | counts | {"medianMs": round(median(
                    run["elapsedMs"] for run in runs), 2)}))


def browser_sample():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=os.getenv("CHROMIUM_PATH", "/usr/lib/chromium/chromium"),
            args=["--no-sandbox"],
        )
        page = browser.new_page()
        page.route("**/*", lambda route: route.fulfill(body="<html></html>", content_type="text/html")
                   if route.request.url == ORIGIN + "/" else route.abort())
        page.goto(ORIGIN + "/")
        payload = transaction(1, name="Synthetic persistence profile")
        entry = {"method": "monoSaveLive", "qid": payload["id"], "at": 1, "p": payload}
        result = page.evaluate("""entry => {
            const iterations = 500;
            const samples = [];
            for (let run = 0; run < 10; run++) {
                const start = performance.now();
                for (let i = 0; i < iterations; i++) {
                    const at = run * iterations + i;
                    localStorage.setItem('mono07:profile:q:'+i, JSON.stringify({...entry, at}));
                }
                samples.push((performance.now() - start) / iterations);
            }
            return { bytes: new TextEncoder().encode(JSON.stringify(entry)).length,
                     samples: samples.slice(1), iterations };
        }""", entry)
        print(json.dumps({"queueEntryBytes": result["bytes"], "runs": len(result["samples"]),
                          "writesPerRun": result["iterations"],
                          "medianMsPerSerializeAndSetItem": round(median(result["samples"]), 5)}))
        browser.close()


if __name__ == "__main__":
    backend_sample()
    browser_sample()
