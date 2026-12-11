// Horizontal-overflow check at 320/360/430/1280, light and dark, over the main screens and sheets. Chromium only.
const { chromium } = require('playwright'); const path = require('path'); const URL = 'file://' + path.resolve(process.env.MONO_PREVIEW || path.join(__dirname, '../dist/mono-preview.html'));
(async () => { const b = await chromium.launch(); const out = []; let bad = 0;
  for (const th of ['light', 'dark']) for (const w of [320, 360, 430, 1280]) {
    const c = await b.newContext({ viewport: { width: w, height: 844 }, colorScheme: th }); const p = await c.newPage(); const hits = [];
    await p.goto(URL + '?ephemeral'); await p.waitForFunction(() => window.MONO && MONO.app.S.boot.phase === 'ready'); await p.waitForSelector('.hero-amount'); await p.waitForTimeout(500);
    const page = async n => { if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) hits.push(n); };
    const sheet = async (k, a, n) => { await p.evaluate(([k, a]) => MONO.openSheet(k, a, null), [k, a]); await p.waitForTimeout(500); if (await p.evaluate(() => { const e = document.querySelector('.sheet-panel'); return !!e && (e.scrollWidth > e.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1); })) hits.push(n); await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300); };
    await page('home'); await p.click('#tabbar [data-tab=activity]'); await p.waitForTimeout(300); await page('activity');
    await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('#dchart'); await page('insights'); await p.click('.seg[data-seg=imode] [data-value=income]'); await p.waitForTimeout(400); await page('income'); await p.click('.seg[data-seg=imode] [data-value=expense]'); await p.waitForTimeout(400);
    await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); await p.waitForTimeout(500); await page('category-detail'); await p.click('[data-act=back]'); await p.waitForTimeout(400);
    await p.click('#tabbar [data-tab=wealth]'); await p.waitForTimeout(300); await page('wealth'); await p.click('#tabbar [data-tab=home]'); await p.waitForTimeout(300);
    await p.locator('.donut').scrollIntoViewIfNeeded(); await page('home-donut');
    await sheet('project', { id: 'trip-tokyo' }, 'trip'); await p.evaluate(() => { MONO.ui.tripView = 'daily'; }); await sheet('project', { id: 'trip-tokyo' }, 'trip-daily'); await sheet('wallet', { id: 'bca' }, 'wallet'); await sheet('invest', { id: 'ef' }, 'invest'); await sheet('customize', {}, 'customize'); await sheet('settings', {}, 'settings');
    await p.click('#fab'); await p.waitForSelector('#fAmt'); await p.fill('#fAmt', '12345678901'); await p.waitForTimeout(300); await page('form'); if (await p.evaluate(() => { const e = document.querySelector('.sheet-panel'); return e.scrollWidth > e.clientWidth + 1; })) hits.push('form-panel');
    out.push(`${th} ${w} ${hits.length ? 'OVERFLOW ' + hits : 'ok'}`); bad += hits.length; await c.close(); }
  console.log(out.join('\n')); await b.close(); process.exit(bad ? 1 : 0); })();
