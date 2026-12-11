// Representative mobile screenshots (390x844 @2x, light and dark) from the built preview. Usage: NODE_PATH=$(npm root -g) node tools/screenshots.cjs
const { chromium } = require('playwright'); const path = require('path');
const URL = 'file://' + path.resolve(process.env.MONO_PREVIEW || path.join(__dirname, '../dist/mono-preview.html')); const OUT = path.join(__dirname, '../docs/screenshots');
(async () => {
  const b = await chromium.launch();
  for (const scheme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: scheme, hasTouch: true, isMobile: true }); const p = await ctx.newPage();
    await p.goto(URL + '?ephemeral'); await p.waitForFunction(() => window.MONO && MONO.app.S.boot.phase === 'ready'); await p.waitForSelector('.hero-amount'); await p.waitForTimeout(900);
    const shot = async n => { await p.waitForTimeout(700); await p.screenshot({ path: path.join(OUT, `${n}-${scheme}.png`) }); };
    const sheet = async (kind, arg, n, sc) => { await p.evaluate(([k, a]) => MONO.openSheet(k, a, null), [kind, arg]); await p.waitForTimeout(900); if (sc) await p.evaluate(y => document.querySelector('.sheet-panel').scrollTo(0, y), sc); await shot(n); await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(400); };
    await shot('01-home');
    await p.locator('.donut').scrollIntoViewIfNeeded(); const d = await p.locator('.donut').boundingBox(); await p.mouse.click(d.x + d.width * .93, d.y + d.height * .5); await p.waitForTimeout(600); await p.screenshot({ path: path.join(OUT, `02-home-donut-selected-${scheme}.png`) }); await p.evaluate(() => scrollTo(0, 0));
    await p.click('#tabbar [data-tab=activity]'); await shot('03-activity');
    await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('#dchart'); await shot('04-insights-expenses');
    await p.click('.seg[data-seg=imode] [data-value=income]'); await shot('05-insights-income'); await p.click('.seg[data-seg=imode] [data-value=expense]'); await p.waitForTimeout(500);
    await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); await shot('06-category-detail'); await p.click('[data-act=back]'); await p.waitForTimeout(500);
    await p.click('#tabbar [data-tab=wealth]'); await shot('07-wealth'); await p.click('#tabbar [data-tab=home]'); await p.waitForTimeout(400);
    await p.click('#fab'); await p.waitForSelector('#fAmt'); await p.fill('#fAmt', '45000'); await shot('08-transaction-form'); await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.click('[data-act=discard-yes]').catch(() => {}); await p.waitForTimeout(400); await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300);
    await sheet('wallet', { id: 'bca' }, '09-wallet-detail');
    await sheet('project', { id: 'trip-tokyo' }, '10-trip-total');
    await p.evaluate(() => { MONO.ui.tripView = 'daily'; }); await sheet('project', { id: 'trip-tokyo' }, '11-trip-daily'); await p.evaluate(() => { MONO.ui.tripView = 'total'; });
    await sheet('invest', { id: 'ef' }, '12-investment-detail');
    await sheet('customize', {}, '13-customize-home'); await sheet('settings', {}, '14-settings');
    await ctx.close();
  }
  await b.close(); console.log('screenshots written');
})();
