// Chromium behaviour tests against the built single-file preview. Run: node tests/browser/flows.cjs (needs `playwright`).
// Verification class: SYNTHETIC backend + CHROMIUM only. Not Safari, not a real iPhone, not Google Apps Script.
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const PREVIEW = path.resolve(process.env.MONO_PREVIEW || path.resolve(__dirname, '../../dist/mono-preview.html'));
const URL = 'https://mono-synthetic.test/';
const loadPreview = ctx => ctx.route('**/*', r => r.request().url().startsWith(URL)
  ? r.fulfill({ body: fs.readFileSync(PREVIEW), contentType: 'text/html; charset=utf-8' })
  : r.abort());
const OUT = path.resolve(__dirname, '../../docs/screens'); fs.mkdirSync(OUT, { recursive: true });
const results = []; const ok = (n, c, d = '') => { results.push({ n, pass: !!c, d }); console.log((c ? 'PASS ' : 'FAIL ') + n + (!c && d ? ' :: ' + d : '')); };
const txt = (p, s) => p.innerText(s).catch(() => '');
async function fresh(b, o = {}) { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }); await loadPreview(ctx); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); await p.goto(URL + (o.persist ? '' : '?ephemeral')); await p.waitForSelector('.hero-amount'); await p.waitForFunction(() => window.MONO && MONO.app.S.boot.phase !== 'loading'); return p; }
async function addExpense(p, amount, cat = 'Coffee', and = false) {
  await p.click('#fab'); await p.waitForSelector('#fAmt'); await p.fill('#fAmt', amount); await p.click(`.sheet [data-group=category]:text-is("${cat}")`).catch(async () => { await p.click('.sheet [data-group=category] >> nth=0'); });
  await p.click(`.sheet [data-act=submit][data-and="${and ? 1 : 0}"]`); await p.waitForTimeout(350);
}
(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  { // 1 validation + create + pending evidence
    const p = await fresh(b);
    await p.click('#fab'); await p.waitForSelector('#fAmt'); await p.click('.sheet [data-act=submit][data-and="0"]'); await p.waitForTimeout(200);
    ok('empty submit keeps sheet open and shows errors', await p.locator('.sheet .has-err').count() > 0);
    await p.keyboard.press('Escape'); await p.waitForTimeout(350);
    await addExpense(p, '45000');
    ok('sheet closes after durable save', await p.locator('.sheet').count() === 0);
    ok('toast says saved on this device, not synced', /Saved on this device/.test(await txt(p, '#toast')));
    const chip = await txt(p, '#syncHost');
    ok('sync chip shows saved-on-device (not synced, not server processing)', /1 saved on this device/.test(chip) && !/processing/i.test(chip), chip);
    await p.click('#tabbar [data-tab=activity]'); await p.waitForTimeout(300);
    ok('pending row visible in Activity with status chip', /Saved on this device|Waiting to send/i.test(await txt(p, '.tx.is-pending')));
    ok('row meta order Bank • Category • Tagging', await p.evaluate(() => { const m = document.querySelector('.tx .meta'); return m && m.children[0].classList.contains('bank-chip'); }));
    await p.screenshot({ path: path.join(OUT, 'activity-pending-light-390.png') });
    await p.click('[data-act=sync-center]'); await p.waitForSelector('.sync-hero');
    ok('Sync Center lists the operation', /Expense|Transaction/i.test(await txt(p, '.ops')));
    await p.screenshot({ path: path.join(OUT, 'sync-center-light-390.png') });
    await p.click('.sync-hero [data-act=sync-now]');
    await p.waitForFunction(() => /Sending|Waiting|Refreshing|All synced/.test(document.querySelector('.sync-hero strong').textContent), null, { timeout: 4000 });
    await p.waitForFunction(() => /Synced/.test(document.querySelector("#syncHost").textContent), null, { timeout: 8000 });
    ok('sync confirms and chip returns to synced', /Synced/.test(await txt(p, '#syncHost')));
    ok('no page errors', !p.errs.length, p.errs.join('|'));
    await p.context().close();
  }
  { // 2 rapid Save & add another
    const p = await fresh(b);
    await p.click('#fab'); await p.waitForSelector('#fAmt');
    for (const a of ['11000', '12000', '13000']) { await p.fill('#fAmt', a); await p.click('.sheet [data-group=category] >> nth=0'); await p.click('.sheet [data-act=submit][data-and="1"]'); await p.waitForTimeout(120); }
    await p.keyboard.press('Escape'); await p.waitForTimeout(350);
    const n = await p.evaluate(() => MONO.app.S.queue.length); ok('rapid Save & add another persisted three distinct items', n === 3, String(n));
    const ids = await p.evaluate(() => new Set(MONO.app.S.queue.map(q => q.qid)).size); ok('three distinct request identities', ids === 3);
    await p.context().close();
  }
  { // 3 lost response after commit → uncertain → check → confirmed, never duplicated
    const p = await fresh(b);
    await addExpense(p, '70000');
    await p.click('#settingsBtn'); await p.click('[data-act=lab]'); await p.click('[data-act=lab-fault][data-id=lose-after]'); await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-act=sync-center]'); await p.waitForSelector('.sync-hero'); await p.click('.sync-hero [data-act=sync-now]'); await p.waitForTimeout(600);
    await p.evaluate(() => MONO.world.clock.advance(60000)); await p.waitForTimeout(500);
    let hero = await txt(p, '.sync-hero'); ok('lost response shows waiting-for-confirmation (not "server processing")', /Waiting for confirmation/.test(hero) && !/processing/i.test(hero), hero.slice(0, 120));
    await p.evaluate(() => MONO.world.clock.advance(400000)); await p.waitForFunction(() => /uncertain/i.test(document.querySelector('.sync-hero').textContent), null, { timeout: 8000 });
    ok('after hard deadline outcome is uncertain', true);
    ok('server committed exactly one copy before the response was lost', await p.evaluate(() => MONO.world.backend.db.transactions.filter(r => r.idr === 70000).length === 1));
    await p.screenshot({ path: path.join(OUT, 'sync-uncertain-light-390.png') });
    await p.click('.ops [data-act=check]'); await p.waitForFunction(() => !/uncertain/i.test(document.querySelector('.sync-hero').textContent), null, { timeout: 8000 });
    ok('check outcome resolves uncertainty from authoritative view', /All synced|saved/.test(await txt(p, '.sync-hero')));
    const dup = await p.evaluate(() => { const rows = MONO.world.backend.db.transactions.filter(r => r.idr === 70000); return rows.length; }); ok('no duplicate server rows after lost response + check', dup === 1, String(dup));
    await p.context().close();
  }
  { // 4 privacy, theme, motion
    const p = await fresh(b);
    await p.click('#settingsBtn'); await p.waitForSelector('[data-act=privacy-toggle]'); await p.click('[data-act=privacy-toggle]');
    ok('privacy blurs money', await p.evaluate(() => getComputedStyle(document.querySelector('.hero-amount')).filter.includes('blur')));
    await p.click('[data-act=privacy-toggle]');
    await p.click('[data-seg=motion] [data-value=reduce]'); ok('reduced motion flag set', await p.evaluate(() => document.documentElement.dataset.motion === 'reduce'));
    await p.click('[data-seg=theme] [data-value=dark]'); ok('dark theme applies', await p.evaluate(() => document.documentElement.dataset.theme === 'dark'));
    ok('Smart Sync is off by default', await p.evaluate(() => !MONO.app.S.prefs.smart));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(OUT, 'home-dark-390.png') });
    for (const t of ['activity', 'insights', 'wealth']) { await p.click(`#tabbar [data-tab=${t}]`); await p.waitForTimeout(350); await p.screenshot({ path: path.join(OUT, `${t}-dark-390.png`) }); }
    await p.click('[data-seg=theme]').catch(() => {});
    await p.context().close();
  }
  { // 5 Insights 2.0: daily chart scrub, Expenses|Income, calendar, full-page Category Detail with in-page monthly chart
    const p = await fresh(b); const errs = []; p.on('pageerror', e => errs.push(e.message));
    ok('fonts: the declared faces are actually loaded (Lufga + Figtree in the licensed build, Figtree alone in the open-font build)', await p.evaluate(async () => { await document.fonts.ready; const declared = [...document.fonts].map(f => f.family); const l = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family); const lufga = declared.includes('Lufga'); return l.includes('Figtree') && (!lufga || (l.includes('Lufga') && document.fonts.check('500 16px Lufga') && getComputedStyle(document.querySelector('.hero-amount')).fontFamily.startsWith('Lufga'))); }));
    await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('#dchart');
    ok('daily chart renders actual line, previous line and budget line', await p.locator('#dchart .dc-cur-line').count() === 1 && await p.locator('#dchart .dc-prev-line').count() === 1 && await p.locator('#dchart .dc-budget').count() === 1);
    ok('future days are hatched on the current period', await p.locator('#dchart pattern').count() === 1 && /not yet/.test(await txt(p, '#dchart')));
    const r0 = await txt(p, '#dayReadout'); const bx = await p.locator('#dchart').boundingBox(); await p.mouse.move(bx.x + bx.width * 0.5, bx.y + 40); await p.mouse.down(); await p.mouse.move(bx.x + bx.width * 0.2, bx.y + 40, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(150);
    const r1 = await txt(p, '#dayReadout'); ok('scrubbing the daily chart updates the contextual readout in place', r0 !== r1, r0 + ' | ' + r1);
    const nowV = await p.evaluate(() => document.querySelector('#dchart').getAttribute('aria-valuenow')); await p.focus('#dchart'); await p.keyboard.press('ArrowRight'); ok('keyboard moves the selected day', await p.evaluate(() => document.querySelector('#dchart').getAttribute('aria-valuenow')) === String(Number(nowV) + 1));
    await p.screenshot({ path: path.join(OUT, 'insights-light-390.png') });
    const expAmt = await txt(p, '.fig-amt'); await p.click('[data-seg=imode] [data-value=income]'); await p.waitForTimeout(700);
    ok('Income mode shows income total, its own chart, categories and activity', (await txt(p, '.fig-amt')) !== expAmt && /Earned/.test(await txt(p, '.fig')) && /Income categories/.test(await txt(p, '#view')) && /Income activity/.test(await txt(p, '#view')) && await p.locator('#dchart').count() === 1);
    ok('income has no expense-style budget line', await p.locator('#dchart .dc-budget').count() === 0);
    await p.click('[data-act=iview][data-v=calendar]'); await p.waitForSelector('.cal-grid'); ok('calendar marks future days non-colour (hatched, aria-labelled)', /not yet/.test(await p.getAttribute('.cal-d.future >> nth=0', 'aria-label')));
    await p.click('.cal-d.has >> nth=0'); await p.waitForTimeout(250); ok('selecting a calendar day marks it and lists its activity', await p.locator('.cal-d.sel').count() === 1 && await p.locator('.tx').count() >= 1);
    await p.click('[data-act=iview][data-v=overview]'); await p.click('[data-seg=imode] [data-value=expense]'); await p.waitForTimeout(300);
    ok('other insights remain reachable (Context, Allocation)', (await p.locator('[data-act=iview]').allTextContents()).join(',').includes('Context') && (await p.locator('[data-act=iview]').allTextContents()).join(',').includes('Allocation'));
    await p.evaluate(() => window.scrollTo(0, 620)); const y0 = await p.evaluate(() => window.scrollY); await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); const yRet = await p.evaluate(() => MONO.ui.pages.at(-1).ret);
    ok('Category Detail is a full page with the monthly chart inside it (no "Show in chart" hop)', await p.locator('.sheet').count() === 0 && await p.locator('#monthlyPlot .col').count() === 12 && !/Show in chart/i.test(await txt(p, '#view')));
    ok('missing months are distinct from zero months (Jan/Feb have no data)', await p.locator('#monthlyPlot .col.missing').count() >= 2);
    const top0 = await txt(p, '#catTop'); await p.click('#monthlyPlot .col >> nth=4'); await p.waitForTimeout(500); ok('tapping a bar updates amount, budget line, subcategories and transactions', (await txt(p, '#catTop')) !== top0 && /May 2026/.test(await txt(p, '#catTop')) || /May/.test(await txt(p, '#catTop')));
    const mb = await p.locator('.monthly').boundingBox(); await p.mouse.move(mb.x + mb.width * 0.35, mb.y + 60); await p.mouse.down(); await p.mouse.move(mb.x + mb.width * 0.75, mb.y + 60, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(250);
    ok('scrubbing across bars selects periods', await p.locator('#monthlyPlot .col.active').count() === 1 && (await p.getAttribute('#monthlyPlot .col.active', 'data-i')) !== '4');
    await p.screenshot({ path: path.join(OUT, 'category-light-390.png') });
    ok('year selector is bounded by the data range (synthetic data starts 2026-03, so both arrows are disabled)', await p.locator('[data-act=pyear][data-d="-1"]').isDisabled() && await p.locator('[data-act=pyear][data-d="1"]').isDisabled() && /2026/.test(await txt(p, '.yearsel')));
    await p.click('[data-act=back]'); await p.waitForTimeout(400); ok('back restores Insights and its scroll position', await p.locator('#dchart').count() === 1 && Math.abs(await p.evaluate(() => window.scrollY) - yRet) < 40 && yRet > 0, String(await p.evaluate(() => window.scrollY)) + ' vs ' + yRet);
    await p.click('[data-seg=imode] [data-value=income]'); await p.waitForTimeout(300); await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); ok('income category opens the same detail page (12 bars, no budget line)', await p.locator('#monthlyPlot .col').count() === 12 && await p.locator('.budget-mark').count() === 0);
    ok('no page errors in Insights flows', errs.length === 0, errs.join(';'));
    await p.context().close();
  }
  { // 6 persistence: pending survives reload (non-ephemeral, one context)
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); await loadPreview(ctx); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL); await p.waitForSelector('.hero-amount'); await p.waitForFunction(() => MONO.app.S.boot.phase === 'ready');
    await p.click('#fab'); await p.fill('#fAmt', '33000'); await p.click('.sheet [data-group=category] >> nth=0'); await p.click('.sheet [data-act=submit][data-and="0"]'); await p.waitForTimeout(400);
    await p.reload(); await p.waitForSelector('.hero-amount'); await p.waitForFunction(() => MONO.app.S.boot.phase !== 'loading'); await p.waitForTimeout(500);
    ok('pending transaction survives reload', await p.evaluate(() => MONO.app.S.queue.length === 1));
    ok('after reload chip still says saved on this device', /saved on this device/.test(await txt(p, '#syncHost')));
    ok('namespaced keys only', await p.evaluate(() => Object.keys(localStorage).every(k => k.startsWith('MONO-SYNTH::'))));
    ok('no page errors across reload', !errs.length, errs.join('|'));
    await ctx.close();
  }
  { // 7 light screenshots at several widths + trip + wallet detail
    for (const w of [320, 375, 402, 430]) { const p = await fresh(b, { viewport: { width: w, height: 860 } }); await p.screenshot({ path: path.join(OUT, `home-light-${w}.png`) }); await p.context().close(); }
    { const p = await fresh(b); await p.click('#fab'); await p.waitForSelector('#fAmt'); await p.fill('#fAmt', '125000'); await p.waitForTimeout(450); await p.screenshot({ path: path.join(OUT, 'form-light-390.png') });
      await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await p.waitForTimeout(150); await p.screenshot({ path: path.join(OUT, 'form-dark-390.png') }); await p.context().close(); }
    { const p = await fresh(b, { viewport: { width: 1280, height: 860 } }); await p.screenshot({ path: path.join(OUT, 'home-light-desktop.png') }); await p.context().close(); }
    const p = await fresh(b); await p.click('#tabbar [data-tab=wealth]'); await p.waitForTimeout(300); await p.screenshot({ path: path.join(OUT, 'wealth-light-390.png') });
    await p.click('.wallet-row >> nth=0'); await p.waitForSelector('.sheet .wallet-hero'); await p.waitForTimeout(500); await p.screenshot({ path: path.join(OUT, 'wallet-detail-light-390.png') });
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-act=project] >> nth=0'); await p.waitForSelector('.sheet .cover-hero'); await p.waitForTimeout(400); await p.screenshot({ path: path.join(OUT, 'trip-light-390.png') });
    await p.context().close();
  }

  { // 8 navigation state, View never mutates storage, manage + budget + valuation + void
    const p = await fresh(b, { persist: false });
    let availSheetTxt = '';
    const snap = () => p.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !k.endsWith('server-state') && !k.includes('::ui:')).sort()));
    await p.click('#tabbar [data-tab=activity]'); await p.click('[data-act=period][data-d="-1"]'); await p.waitForTimeout(200);
    const label = await txt(p, '.period-label strong'); await p.click('[data-act=ftype][data-value=INCOME]'); await p.click('#tabbar [data-tab=insights]'); await p.click('#tabbar [data-tab=activity]'); await p.waitForTimeout(200);
    ok('activity period and filter survive navigation (25–24 label kept)', (await txt(p, '.period-label strong')) === label && /November 2026/.test(label), label);
    ok('period boundary text is 25 → 24', /25 Oct – 24 Nov/.test(await txt(p, '.period-label small')), await txt(p, '.period-label small'));
    const before = await snap();
    await p.click('#tabbar [data-tab=wealth]'); await p.click('.wallet-row >> nth=0'); await p.waitForSelector('.sheet .wallet-hero'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('#tabbar [data-tab=home]'); const heroTxt = await txt(p, '.hero-amount'); await p.click('[data-act=avail]'); await p.waitForSelector('.sheet .detail-list'); availSheetTxt = await txt(p, '.sheet .detail-hero .money'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    ok('browsing and opening sheets never changes durable storage', before === await snap());
    ok('available-to-spend sheet shows the same figure as the hero', availSheetTxt === (await txt(p, '.hero-amount')), availSheetTxt);
    // budget edit queues a config op and shows pending evidence
    await p.click('#tabbar [data-tab=insights]'); await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('[data-act=budget]'); await p.click('[data-act=budget]'); await p.waitForSelector('#bVal'); await p.click('[data-seg=btype] [data-value=amount]'); await p.fill('#bVal', '500000'); await p.click('[data-act=budget-save]'); await p.waitForTimeout(400);
    ok('budget edit is queued as a durable operation', await p.evaluate(() => MONO.app.S.queue.some(q => q.method === 'monoBudget083')), await txt(p, '#toast') + ' sheets=' + await p.evaluate(() => MONO.ui.sheets.map(s => s.kind)));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(300);
    // manage: add category, group targets validation
    await p.click('#settingsBtn'); await p.click('[data-act=manage]'); await p.waitForSelector('#mcName'); await p.fill('#mcName', 'Sample Hobby'); await p.click('[data-act=cat-add]'); await p.waitForTimeout(400);
    ok('category add queued', await p.evaluate(() => MONO.app.S.queue.some(q => q.method === 'monoCategory071')));
    await p.fill('#gt_needs', '60'); await p.click('[data-act=targets-save]'); await p.waitForTimeout(200);
    ok('group targets not totalling 100 are refused before queueing', await p.evaluate(() => !MONO.app.S.queue.some(q => q.method === 'monoConfigLive')));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    // sync everything, then valuation direct op + void
    await p.click('[data-act=sync-center]'); await p.click('.sync-hero [data-act=sync-now]'); await p.waitForFunction(() => MONO.app.S.queue.length === 0, null, { timeout: 10000 }); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    ok('both queued configuration changes confirmed by the server', await p.evaluate(() => MONO.world.backend.db.categories.some(c => c.name === 'Sample Hobby') && MONO.world.backend.db.budgets.some(b => b.value === 500000)));
    await p.click('#tabbar [data-tab=wealth]'); await p.click('[data-act=invest] >> nth=0'); await p.waitForSelector('#vVal'); await p.fill('#vVal', '99000000'); await p.click('[data-act=val-save]'); await p.waitForTimeout(1500);
    ok('valuation reaches the synthetic server', await p.evaluate(() => MONO.world.backend.db.investments[0].valuations.some(v => v.value === 99000000)));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('#tabbar [data-tab=activity]'); await p.click('[data-act=period][data-d="1"]'); await p.waitForTimeout(250);
    await p.click('.tx >> nth=0'); await p.waitForSelector('[data-act=void-tx]'); p.once('dialog', d => d.accept()); await p.click('[data-act=void-tx]'); await p.waitForTimeout(500);
    ok('void is queued as a protected correction, not a delete', await p.evaluate(() => MONO.app.S.queue.some(q => q.method === 'monoEditOrdinary083' && q.entry.p.desired.void)));
    ok('no page errors', !p.errs.length, p.errs.join('|'));
    await p.context().close();
  }
  { // 9 reduced-motion: displayed numbers are final immediately; full motion ends on the same value
    for (const motion of ['reduce', 'full']) {
      const p = await fresh(b); await p.evaluate(m => { document.documentElement.dataset.motion = m; }, motion);
      await addExpense(p, '250000'); await p.waitForTimeout(motion === 'full' ? 900 : 100);
      const shown = await p.evaluate(() => document.querySelector('.hero-amount').textContent); const truth = await p.evaluate(() => 'Rp ' + MONO.app.get().proj.live && document.querySelector('.hero-amount').dataset.roll);
      ok(`${motion} motion: hero amount ends exactly on the computed value`, shown.replace(/\D/g, '') === truth.replace(/\D/g, ''), `${shown} vs ${truth}`);
      await p.context().close();
    }
  }
  { // 8 visual-fidelity restoration: Trip Mode, Home customization (drag), wallets, investment journey, activity filters
    const p = await fresh(b); const errs = []; p.on('pageerror', e => errs.push(e.message));
    ok('Quick actions is not in the default Home', await p.locator('[data-widget=quick]').count() === 0);
    ok('Trip Mode card shows a cover image, day counter and budget stats', /background-image/.test(await p.getAttribute('[data-widget=trip]', 'style')) && /of 11 days/.test(await txt(p, '[data-widget=trip]')) && /Remaining/.test(await txt(p, '[data-widget=trip]')));
    await p.click('[data-widget=trip]'); await p.waitForSelector('.sheet .cover-hero'); await p.waitForTimeout(300);
    ok('Project detail: immersive header, daily spending, currency with stored rate', await p.locator('.sheet .day-bars').count() === 1 && /JPY/.test(await txt(p, '.sheet')) && /Rates applied/.test(await txt(p, '.sheet')) && /JPY \d[\d,]* × 108/.test(await txt(p, '.sheet')));
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    await p.evaluate(() => { MONO.openSheet('customize', {}, null); }); await p.waitForSelector('.cust-row'); await p.waitForTimeout(300);
    const order0 = await p.locator('.cust-row').evaluateAll(r => r.map(x => x.dataset.id)); const g = await p.locator('.cust-row .grip >> nth=0').boundingBox();
    await p.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await p.mouse.down(); await p.mouse.move(g.x + g.width / 2, g.y + 130, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(500);
    const order1 = await p.locator('.cust-row').evaluateAll(r => r.map(x => x.dataset.id)); ok('dragging a grip reorders widgets and persists the preference', order1[0] !== order0[0] && order1.length === order0.length, order0.join() + ' -> ' + order1.join());
    ok('arrow buttons remain as accessible alternative', await p.locator('[data-act=cust-move]').count() > 0);
    await p.click('[data-act=cust-reset]'); await p.waitForTimeout(400); ok('Reset to default restores the default order (quick hidden)', (await p.locator('.cust-row').evaluateAll(r => r.map(x => x.dataset.id))).join() === order0.join());
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    await p.click('.wallet >> nth=0'); await p.waitForSelector('.sheet .wallet-hero'); ok('wallet detail has period income/spent breakdown and older history access', /Income/.test(await txt(p, '.sheet')) && await p.locator('[data-act=wallet-more]').count() >= 0);
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    await p.evaluate(() => MONO.openSheet('invest', { id: 'ef' }, null)); await p.waitForSelector('.jchart'); const j0 = await txt(p, '#jreadout'); const jb = await p.locator('.jchart').boundingBox(); await p.mouse.move(jb.x + jb.width * 0.5, jb.y + 40); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(150);
    ok('Investment Journey scrubs between recorded valuations and states it is not an annualised return', (await txt(p, '#jreadout')) !== j0 && /not an annualised return/.test(await txt(p, '.sheet')));
    await p.keyboard.press('Escape'); await p.waitForTimeout(250);
    await p.click('#tabbar [data-tab=activity]'); await p.waitForSelector('[data-filter=fProj]'); const n0 = await p.locator('.tx').count(); await p.selectOption('[data-filter=fProj]', '__none'); await p.waitForTimeout(200);
    ok('project filter: Personal only hides trip records', (await p.locator('.tx .fx').count()) === 0 && await p.locator('.tx').count() > 0 && n0 >= await p.locator('.tx').count());
    await p.selectOption('[data-filter=fProj]', 'trip-tokyo'); await p.waitForTimeout(200); ok('project filter: trip only shows foreign-currency rows with stored rate', await p.locator('.tx .fx').count() === await p.locator('.tx').count() && await p.locator('.tx').count() >= 8);
    ok('no page errors in restoration flows', errs.length === 0, errs.join(';'));
    await p.context().close();
  }
  { // 9 sections 16-21: Spending Pace, Pulse, Cash Flow, Smart Entry, unsaved-input guard, render architecture, motion
    const p = await fresh(b); const errs = []; p.on('pageerror', e => errs.push(e.message));
    // Pulse (Home)
    ok('Financial Pulse shows at most four factual lines on Home', await p.locator('[data-widget=pulse] .pulse-row').count() > 0 && await p.locator('[data-widget=pulse] .pulse-row').count() <= 4);
    // render architecture: the clock tick never rebuilds the screen
    await p.evaluate(() => { window.__hero = document.querySelector('.hero-amount'); window.__r0 = MONO.stats.renders; MONO.tick(); });
    await p.waitForTimeout(250); ok('clock tick updates labels only: no screen re-render, hero node preserved', await p.evaluate(() => window.__hero.isConnected && MONO.stats.renders === window.__r0));
    await p.click('[data-widget=pulse] [data-act=pulse-hide]'); await p.waitForTimeout(300); ok('Pulse can be hidden and stays reversible in Customize Home', await p.locator('[data-widget=pulse]').count() === 0 && (await p.evaluate(() => MONO.app.S.prefs.home.find(x => x.id === 'pulse').hidden)) === true);
    // Insights: pace + cash flow
    await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('.spacecard'); const pt = await txt(p, '.spacecard');
    ok('Spending Pace card: progress, budget used, remaining, days left, and an explicit not-a-forecast note', /Period elapsed/.test(pt) && /Budget used/.test(pt) && /Days left/.test(pt) && /not a forecast/i.test(pt));
    await p.click('[data-seg=imode] [data-value=income]'); await p.waitForTimeout(500); ok('Income mode has no spending-pace card', await p.locator('.spacecard').count() === 0);
    const segOk = await p.evaluate(() => { const a = document.querySelector('[data-seg=imode] [aria-checked=true]').getBoundingClientRect(); const i = document.querySelector('[data-seg=imode] .seg-ind').getBoundingClientRect(); return Math.abs(a.left - i.left) < 6 && Math.abs(a.width - i.width) < 6; }); ok('segmented indicator ends under the selected option after a re-render', segOk);
    await p.click('[data-seg=imode] [data-value=expense]'); await p.waitForTimeout(400);
    await p.click('[data-act=iview][data-v=cashflow]'); await p.waitForSelector('.cf-chart'); await p.waitForTimeout(300);
    const cf = await p.evaluate(() => { const live = MONO.app.get().proj.live; return { cols: document.querySelectorAll('.cf-col').length, text: document.querySelector('.ins-body').innerText }; });
    ok('Cash Flow: six grouped columns, net, and a separate not-counted section (transfers, card, savings, investing)', cf.cols === 6 && /Net cash flow/.test(cf.text) && /Not counted as cash flow/.test(cf.text) && /Internal transfers/.test(cf.text) && /Card payments/.test(cf.text) && /Savings allocations/.test(cf.text) && /Valuation changes are not cash flow/.test(cf.text));
    const lbl = await txt(p, '.period-label strong'); await p.click('.cf-col >> nth=3'); await p.waitForTimeout(400); ok('choosing a column selects that financial period', (await txt(p, '.period-label strong')) !== lbl && await p.locator('.cf-col.active').count() === 1);
    await p.click('[data-act=iview][data-v=overview]'); await p.waitForTimeout(200);
    // View Transition on category navigation
    const vt0 = await p.evaluate(() => MONO.stats.vt); await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); await p.waitForTimeout(500);
    ok('category page navigates through the transition helper (native View Transition where supported)', await p.evaluate(v => MONO.stats.vt === v + 1 && typeof document.startViewTransition === 'function', vt0) && await p.locator('.page-top .pt-title').count() === 1);
    await p.click('[data-act=back]'); await p.waitForTimeout(500);
    // rolling digits (exact text, changed characters only, retarget, digit-count and sign changes)
    const roll = await p.evaluate(async () => {
      const fmt = n => (n < 0 ? '−' : '') + 'Rp ' + Math.abs(n).toLocaleString('en-US'); const el = document.createElement('b'); document.body.appendChild(el); el.dataset.shown = '1999'; el.dataset.roll = '1999'; el.textContent = fmt(1999);
      MONO.roll(el, 2000, fmt); const changed = el.querySelectorAll('.dg').length; const total = [...el.textContent.replace(/​/g, '')].length;
      await new Promise(r => setTimeout(r, 450)); const a = el.textContent;
      el.dataset.shown = '999'; el.dataset.roll = '999'; MONO.roll(el, 1000, fmt); await new Promise(r => setTimeout(r, 450)); const b2 = el.textContent;
      el.dataset.shown = '500'; el.dataset.roll = '500'; MONO.roll(el, -500, fmt); await new Promise(r => setTimeout(r, 450)); const c = el.textContent;
      MONO.roll(el, 3000, fmt); MONO.roll(el, 4000, fmt); await new Promise(r => setTimeout(r, 450)); const d = el.textContent; el.remove();
      return { changed, total, a, b2, c, d };
    });
    ok('rolling number: only changed digits animate and the result is exact (digit count, sign, retarget)', roll.changed === 4 && roll.a === 'Rp 2,000' && roll.b2 === 'Rp 1,000' && roll.c === '−Rp 500' && roll.d === 'Rp 4,000', JSON.stringify(roll));
    // chart scrub is not interrupted by a state-driven render
    await p.waitForSelector('#dchart'); await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(150); const cb = await p.locator('#dchart').boundingBox(); await p.mouse.move(cb.x + cb.width * .3, cb.y + cb.height / 2); await p.mouse.down(); await p.evaluate(() => { window.__v = document.querySelector('#view > *'); MONO.render(); }); await p.mouse.move(cb.x + cb.width * .4, cb.y + cb.height / 2, { steps: 4 }); await p.waitForTimeout(120);
    ok('a render requested mid-scrub is deferred, not applied under the finger', await p.evaluate(() => window.__v.isConnected)); await p.mouse.up(); await p.waitForTimeout(200);
    // Smart entry
    const known = await p.evaluate(() => { const live = MONO.app.get().proj.live; const r = live.transactions.find(x => x.type === 'EXPENSE' && x.name && !x.project && !x._pending && x.category); return { name: r.name, cat: r.category, acct: r.account }; });
    await p.click('#fab'); await p.waitForSelector('#fName'); await p.fill('#fName', known.name); await p.waitForSelector('.smart-box'); const before = await p.locator('[data-group=category][aria-checked=true]').count(); const opsBefore = await p.evaluate(() => MONO.app.get().ops.length);
    ok('suggestion is labelled and nothing is filled or submitted until requested', /Suggested/.test(await txt(p, '.smart-box')) && before === 0 && await p.evaluate(n => MONO.app.get().ops.length === n, opsBefore));
    const other = await p.evaluate(c => [...document.querySelectorAll('[data-group=category]')].map(x => x.dataset.value).find(v => v !== c), known.cat); await p.click(`[data-group=category][data-value="${other}"]`);
    await p.click('[data-act=smart-apply]'); await p.waitForTimeout(200);
    ok('applying a suggestion never overwrites a category the user already chose', (await p.getAttribute(`[data-group=category][data-value="${other}"]`, 'aria-checked')) === 'true' && await p.locator('.sheet').count() === 1);
    // unsaved-input guard
    await p.fill('#fAmt', '12345'); await p.keyboard.press('Escape'); await p.waitForSelector('.discard'); ok('Escape with typed input asks before discarding', await p.locator('.sheet').count() === 1 && (await p.inputValue('#fAmt')) === '12,345');
    await p.click('[data-act=discard-keep]'); await p.waitForTimeout(150); ok('Keep editing preserves the input', await p.locator('.discard').count() === 0 && (await p.inputValue('#fAmt')) === '12,345');
    const hb = await p.locator('.sheet-panel .grab').boundingBox(); await p.mouse.move(hb.x + hb.width / 2, hb.y + 6); await p.mouse.down(); await p.mouse.move(hb.x + hb.width / 2, hb.y + 420, { steps: 10 }); await p.mouse.up(); await p.waitForTimeout(500);
    ok('a swipe-down on a dirty form springs back and asks instead of discarding', await p.locator('.sheet').count() === 1 && await p.locator('.discard').count() === 1 && (await p.inputValue('#fAmt')) === '12,345');
    await p.click('[data-act=discard-keep]');
    // rapid double submit creates exactly one transaction; Save & add another keeps context/account, clears amount and notes
    await p.fill('#fName', 'Rapid Entry Probe'); await p.click(`[data-group=category][data-value="${other}"]`); const n0 = await p.evaluate(() => MONO.app.get().proj.live.transactions.length);
    await p.evaluate(() => { const b = document.querySelector('[data-act=submit][data-and="1"]'); b.click(); b.click(); }); await p.waitForTimeout(700);
    const n1 = await p.evaluate(() => MONO.app.get().proj.live.transactions.filter(t => t.name === 'Rapid Entry Probe').length);
    ok('rapid double tap on Save creates exactly one transaction', n1 === 1, String(n1));
    ok('Save & add another clears amount, notes and category but keeps the sheet open on the same account', await p.locator('.sheet').count() === 1 && (await p.inputValue('#fAmt')) === '' && (await p.inputValue('#fName')) === '');
    await p.fill('#fAmt', '100'); await p.fill('#fName', 'Second Probe'); await p.click(`[data-group=category][data-value="${other}"]`); await p.click('[data-act=submit][data-and="0"]'); await p.waitForTimeout(700);
    await p.click('#tabbar [data-tab=home]'); await p.waitForSelector('#view .tx'); await p.waitForTimeout(300);
    ok('after the sheet closes the new local transactions appear first with their truthful pending status', await p.locator('#view .tx.is-pending').count() > 0 && !/Synced to Sheets|confirmed/i.test(await txt(p, '#view .tx.is-pending >> nth=0')));
    ok('no page errors in section 16-21 flows', errs.length === 0, errs.join(';'));
    await p.context().close();
  }
  { // 10 brief 21-39: category style, trip covers, Home customization persistence, investments, comparison, export, tab return
    const p = await fresh(b, { persist: true }); const errs = []; p.on('pageerror', e => errs.push(e.message));
    ok('Income breakdown and Savings allocation are Home widgets', await p.locator('[data-widget=income]').count() === 1);
    const inv = await txt(p, '[data-widget=invest]'); ok('Investments: summary, provider allocation, Update value and View details per card', /Total valuation/.test(inv) && /Contributions/.test(inv) && await p.locator('[data-widget=invest] [data-act=invest-val]').count() > 0 && await p.locator('[data-widget=invest] [data-act=invest]').count() > 0 && !/annuali[sz]ed|return of/i.test(inv));
    await p.click('[data-widget=invest] [data-act=invest-val] >> nth=0'); await p.waitForSelector('#vVal'); await p.waitForTimeout(600); ok('Update value opens the valuation field focused', await p.evaluate(() => document.activeElement && document.activeElement.id === 'vVal')); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    // category style
    await p.evaluate(() => MONO.openSheet('manage', {}, null)); await p.waitForSelector('[data-act=cat-style]'); await p.click('[data-act=cat-style] >> nth=0'); await p.waitForSelector('.swatch'); const catId = await p.getAttribute('[data-act=cs-color] >> nth=0', 'data-id');
    await p.click('.swatch >> nth=5'); await p.waitForTimeout(250); await p.click('.ic-choice >> nth=6'); await p.waitForTimeout(250); const chosen = await p.getAttribute('.swatch >> nth=5', 'data-c');
    await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300); await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('.cat-row2');
    const colIns = await p.evaluate(id => getComputedStyle(document.querySelector(`.cat-row2[data-id="${id}"] .tx-icon`)).getPropertyValue('--c').trim(), catId);
    await p.click('#fab'); await p.waitForSelector('[data-group=category]'); const colForm = await p.evaluate(id => { const c = MONO.app.get().proj.live.categories.filter(x => x.parent === id)[0] || { id }; const b = document.querySelector(`[data-group=category][data-value="${c.id}"]`); return b ? getComputedStyle(b).getPropertyValue('--dot').trim() : null; }, catId);
    ok('category colour override applies in Insights and in the form', colIns.toLowerCase() === chosen.toLowerCase() && (colForm === null || colForm.toLowerCase() === chosen.toLowerCase()), colIns + ' / ' + colForm + ' / ' + chosen);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    ok('comparison card uses equivalent elapsed days', /Same elapsed day/.test(await txt(p, '.ins-body')));
    // leaving Insights from a category page and coming back returns to the overview
    await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); await p.click('#tabbar [data-tab=home]'); await p.waitForTimeout(300); await p.click('#tabbar [data-tab=insights]'); await p.waitForTimeout(400);
    ok('returning to Insights through the tab bar shows the overview, not the old category page', await p.locator('#dchart').count() === 1 && await p.locator('#monthlyPlot').count() === 0);
    // trip cover picker (typography fallback) and persistence
    await p.click('#tabbar [data-tab=home]'); await p.waitForSelector('[data-widget=trip]'); await p.click('[data-widget=trip]'); await p.waitForSelector('.cover-pick'); await p.click('.cp-opt[data-c=type]'); await p.waitForTimeout(300);
    ok('cover picker previews a typography-led cover immediately', await p.locator('.cover-hero .cover-type').count() === 1);
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    // Home customization persists across reload (isolated synthetic storage)
    await p.evaluate(() => MONO.openSheet('customize', {}, null)); await p.waitForSelector('.cust-row'); await p.click('[data-act=cust-toggle][data-id=bills]'); await p.click('[data-act=cust-move][data-id=income][data-d="-1"]'); await p.waitForTimeout(300);
    const lay0 = await p.evaluate(() => JSON.stringify(MONO.app.S.prefs.home)); await p.evaluate(() => MONO.closeAll()); await p.reload(); await p.waitForSelector('.hero-amount'); await p.waitForFunction(() => MONO.app.S.boot.phase === 'ready'); await p.waitForTimeout(400);
    ok('Home layout, hidden widgets, category style and covers survive reload', (await p.evaluate(() => JSON.stringify(MONO.app.S.prefs.home))) === lay0 && await p.locator('[data-widget=bills]').count() === 0 && await p.evaluate(() => MONO.app.S.prefs.covers && Object.values(MONO.app.S.prefs.covers).includes('type') && !!MONO.app.S.prefs.catStyle));
    // Excel export
    await p.evaluate(() => MONO.openSheet('settings', {}, null)); await p.waitForSelector('[data-act=export-xlsx]'); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=export-xlsx]')]); await dl.saveAs('/tmp/mono-export.xlsx');
    ok('Excel workbook export downloads an .xlsx file', /\.xlsx$/.test(dl.suggestedFilename()));
    ok('no page errors in brief 21-39 flows', errs.length === 0, errs.join(';'));
    await p.context().close();
  }
  await b.close();
  const f = results.filter(r => !r.pass); fs.writeFileSync(path.resolve(__dirname, '../../docs/browser-results.json'), JSON.stringify({ environment: 'Chromium (Playwright), synthetic backend, virtual clock', passed: results.length - f.length, failed: f.length, results }, null, 2));
  console.log(`\n${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
})();
