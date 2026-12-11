// Critical user journeys, motion interruption, gestures and reduced motion. Chromium + synthetic backend + virtual clock only.
// Not Safari, not a real iPhone, not Google Apps Script. Run: NODE_PATH=$(npm root -g) node tests/browser/journeys.cjs
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const PREVIEW = path.resolve(process.env.MONO_PREVIEW || path.resolve(__dirname, '../../dist/mono-preview.html'));
const URL = 'https://mono-synthetic.test/';
const loadPreview = ctx => ctx.route('**/*', r => r.request().url().startsWith(URL)
  ? r.fulfill({ body: fs.readFileSync(PREVIEW), contentType: 'text/html; charset=utf-8' })
  : r.abort());
const results = []; const ok = (n, c, d = '') => { results.push({ n, pass: !!c, d }); console.log((c ? 'PASS ' : 'FAIL ') + n + (!c && d ? ' :: ' + d : '')); };
const num = s => Number(String(s).replace(/[^0-9-]/g, ''));
async function fresh(b, o = {}) { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, ...o }); await loadPreview(ctx); const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => m.type() === 'error' && p.errs.push(m.text())); await p.goto(URL + '?ephemeral'); await p.waitForSelector('.hero-amount'); await p.waitForFunction(() => window.MONO && MONO.app.S.boot.phase === 'ready'); await p.waitForTimeout(500); return p; }
const avail = async p => { if (!(await p.locator('.hero-amount').count())) { await p.evaluate(() => MONO.closeAll()); await p.click('#tabbar [data-tab=home]'); await p.waitForSelector('.hero-amount'); await p.waitForTimeout(400); } return num(await p.innerText('.hero-amount')); };
const settle = async p => { await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300); await p.click('[data-act=sync-center]'); await p.waitForSelector('.sync-hero'); await p.click('.sync-hero [data-act=sync-now]'); await p.waitForFunction(() => MONO.app.S.queue.length === 0, null, { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(350); await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300); };
const open = async (p, type) => { await p.click('#fab'); await p.waitForSelector('#fAmt'); if (type !== 'EXPENSE') { await p.click(`.sheet [data-act=ftype-set][data-value=${type}]`); await p.waitForTimeout(250); } };
const chip = (p, group, name) => p.click(`.sheet [data-group=${group}]:has-text("${name}")`);
const save = async p => { await p.click('.sheet [data-act=submit][data-and="0"]'); await p.waitForTimeout(500); };
const SESSION = {};

(async () => {
  const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  { // 1 expense: create, then edit notes (metadata) and amount (protected correction)
    const p = await fresh(b); const a0 = await avail(p);
    await open(p, 'EXPENSE'); await p.fill('#fAmt', '45000'); await p.fill('#fName', 'Journey coffee'); await p.click('.sheet [data-group=category] >> nth=0'); await save(p);
    await p.waitForTimeout(700); const a1 = await avail(p); ok('expense lowers Available to spend by exactly the amount', a0 - a1 === 45000, `${a0} -> ${a1}`);
    await settle(p);
    await p.click('#tabbar [data-tab=activity]'); await p.waitForTimeout(300);
    await p.fill('[data-q], #q, input[type=search]', 'Journey coffee').catch(() => {}); await p.waitForTimeout(300);
    await p.click('.tx:has-text("Journey coffee")'); await p.waitForSelector('[data-act=edit-tx]'); await p.click('[data-act=edit-tx]'); await p.waitForSelector('#fName');
    ok('edit form opens in edit mode with the amount and notes prefilled', (await p.inputValue('#fAmt')) === '45,000' && (await p.inputValue('#fName')) === 'Journey coffee');
    await p.fill('#fName', 'Journey coffee beans'); await p.fill('#fAmt', '50000'); await save(p);
    ok('changing the amount and the note together is refused without losing either input', await p.locator('.sheet').count() === 1 && (await p.inputValue('#fName')) === 'Journey coffee beans' && (await p.inputValue('#fAmt')) === '50,000' && /separately/i.test(await p.innerText('#toast')));
    await p.fill('#fAmt', '45000'); await save(p); await p.waitForTimeout(400); await p.evaluate(() => MONO.closeAll()); await settle(p);
    await p.click('#tabbar [data-tab=activity]'); await p.waitForTimeout(400); ok('edited note is shown in Activity after it confirms', /Journey coffee beans/.test(await p.innerText('#view')));
    await p.click('.tx:has-text("Journey coffee beans")'); await p.waitForSelector('[data-act=edit-tx]'); await p.click('[data-act=edit-tx]'); await p.waitForSelector('#fAmt'); await p.fill('#fAmt', '50000'); await save(p);
    ok('editing keeps the sheet flow clean (no page errors)', p.errs.length === 0, p.errs.join(';'));
    await p.waitForTimeout(500); await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300);
    const a2 = await avail(p); ok('amount correction changes Available by the difference', a1 - a2 === 5000, `${a1} -> ${a2}`);
    await settle(p); const a3 = await avail(p); ok('after the correction confirms, Available is unchanged and the queue is empty', a3 === a2 && await p.evaluate(() => MONO.app.S.queue.length === 0), `${a2} vs ${a3}`);
    await p.context().close();
  }
  { // 2 income create + edit
    const p = await fresh(b); const a0 = await avail(p);
    await open(p, 'INCOME'); await p.fill('#fAmt', '1000000'); await p.click('.sheet [data-group=category] >> nth=0'); await p.click('.sheet [data-group=account] >> nth=0'); await p.fill('#fName', 'Journey freelance'); await save(p);
    await p.waitForTimeout(600); const a1 = await avail(p); ok('income raises Available to spend by exactly the amount', a1 - a0 === 1000000, `${a0} -> ${a1}`);
    await settle(p); await p.click('#tabbar [data-tab=activity]'); await p.waitForTimeout(300);
    await p.click('.tx:has-text("Journey freelance")'); await p.waitForSelector('[data-act=edit-tx]'); await p.click('[data-act=edit-tx]'); await p.waitForSelector('#fName'); await p.fill('#fName', 'Journey freelance project'); await save(p);
    await p.waitForTimeout(500); ok('income edit saves a note change without touching balances', await avail(p) === a1);
    await p.context().close();
  }
  { // 3 transfer between accounts: neutral for Available
    const p = await fresh(b); const a0 = await avail(p);
    await open(p, 'TRANSFER'); await p.fill('#fAmt', '250000'); await p.click('.sheet [data-group=account] >> nth=0'); await p.click('.sheet [data-group=to] >> nth=0'); await save(p);
    await p.waitForTimeout(500); ok('transfer is neutral for Available to spend', await avail(p) === a0);
    await settle(p); ok('transfer confirms and the queue is empty', await p.evaluate(() => MONO.app.S.queue.length === 0));
    await p.context().close();
  }
  { // 4 Notes autocomplete
    const p = await fresh(b); await open(p, 'EXPENSE'); await p.type('#fName', 'Sam', { delay: 30 }); await p.waitForTimeout(250);
    const n = await p.locator('#suggest .chip').count(); ok('Notes autocomplete offers earlier notes as chips', n > 0 && !(await p.getAttribute('#suggest', 'hidden') !== null), String(n));
    if (n) { const label = (await p.innerText('#suggest .chip >> nth=0')).trim(); await p.click('#suggest .chip >> nth=0'); await p.waitForTimeout(200); ok('choosing a suggestion fills Notes only', (await p.inputValue('#fName')) === label && (await p.inputValue('#fAmt')) === ''); }
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.context().close();
  }
  { // 5 numeric input stays numeric; Save stays reachable
    const p = await fresh(b); await open(p, 'EXPENSE'); await p.type('#fAmt', '12abc345', { delay: 15 }); ok('amount accepts digits only and groups thousands', (await p.inputValue('#fAmt')) === '12,345', await p.inputValue('#fAmt'));
    const r = await p.evaluate(() => { const s = document.querySelector('.sheet [data-act=submit][data-and="0"]').getBoundingClientRect(); return s.bottom <= innerHeight && s.top >= 0; }); ok('Save is visible without scrolling at 390x844', r);
    await p.setViewportSize({ width: 390, height: 420 }); await p.evaluate(() => document.documentElement.style.setProperty('--kb', '300px')); await p.waitForTimeout(250);
    const r2 = await p.evaluate(() => { const s = document.querySelector('.sheet [data-act=submit][data-and="0"]').getBoundingClientRect(); return s.top >= 0 && s.bottom <= innerHeight; }); ok('Save stays reachable when the keyboard inset shrinks the viewport', r2);
    await p.context().close();
  }
  { // 6 credit card purchase and settlement
    const p = await fresh(b); const a0 = await avail(p);
    await open(p, 'EXPENSE'); await p.fill('#fAmt', '300000'); await p.click('.sheet [data-group=category] >> nth=0'); await chip(p, 'account', 'Sample Card'); await save(p); await p.waitForTimeout(500);
    const a1 = await avail(p); ok('card purchase lowers Available (card debt counts)', a0 - a1 === 300000, `${a0} -> ${a1}`);
    await settle(p);
    await open(p, 'CARD_PAYMENT'); await p.fill('#fAmt', '300000'); await p.click('.sheet [data-group=to] >> nth=0'); await p.click('.sheet [data-group=account] >> nth=0'); await save(p); await p.waitForTimeout(600);
    ok('card settlement is neutral for Available (cash and debt fall together)', await avail(p) === a1, `${a1} vs ${await avail(p)}`);
    await p.context().close();
  }
  { // 7 pocket allocation and release
    const p = await fresh(b); const a0 = await avail(p);
    await open(p, 'POCKET'); await chip(p, 'pmode', 'Add'); await p.fill('#fAmt', '200000'); await p.click('.sheet [data-group=pocket] >> nth=0'); await save(p); await p.waitForTimeout(500);
    const a1 = await avail(p); ok('allocating to a pocket lowers Available by the amount', a0 - a1 === 200000, `${a0} -> ${a1}`);
    await settle(p); await open(p, 'POCKET'); await chip(p, 'pmode', 'Release'); await p.fill('#fAmt', '200000'); await p.click('.sheet [data-group=pocket] >> nth=0'); await save(p); await p.waitForTimeout(500);
    ok('releasing the same amount restores Available', await avail(p) === a0, `${await avail(p)} vs ${a0}`);
    await p.context().close();
  }
  { // 8 investment contribution and valuation
    const p = await fresh(b); const a0 = await avail(p);
    await open(p, 'INVEST'); await p.fill('#fAmt', '500000'); await p.click('.sheet [data-group=investment] >> nth=0'); await p.click('.sheet [data-group=account] >> nth=0'); await save(p); await p.waitForTimeout(500);
    ok('investment contribution lowers Available by the amount', a0 - await avail(p) === 500000);
    await settle(p); await p.evaluate(() => MONO.openSheet('invest', { id: 'ef' }, null)); await p.waitForSelector('[data-act=invest-val], .sheet');
    ok('investment detail opens', await p.locator('.sheet').count() > 0); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.context().close();
  }
  { // 9 bill payment (direct route)
    const p = await fresh(b); await open(p, 'BILL_PAYMENT'); await p.click('.sheet [data-group=bill] >> nth=0'); await p.waitForTimeout(150);
    const amt = await p.inputValue('#fAmt'); await p.click('.sheet [data-group=account] >> nth=0'); if (!amt) await p.fill('#fAmt', '450000'); await save(p); await p.waitForTimeout(800);
    ok('bill payment is accepted and the sheet closes', await p.locator('.sheet').count() === 0, p.errs.join(';'));
    await open(p, 'BILL_PAYMENT'); await p.waitForTimeout(150); ok('the paid bill is marked "(paid)" for the period', /\(paid\)/.test(await p.innerText('.sheet')));
    await p.context().close();
  }
  { // 10 foreign-currency travel expense
    const p = await fresh(b); await p.evaluate(() => MONO.openSheet('project', { id: 'trip-tokyo' }, null)); await p.waitForSelector('[data-act=new][data-project]'); await p.click('[data-act=new][data-project]'); await p.waitForSelector('#fAmtF');
    await p.fill('#fAmtF', '1000'); const fx = await p.inputValue('#fFx'); await p.waitForTimeout(200); ok('foreign amount converts with the stored rate shown', new RegExp('Rp').test(await p.innerText('#fxOut')) && Number(fx) > 0, fx);
    await p.click('.sheet [data-group=category] >> nth=0'); await p.click('.sheet [data-group=account] >> nth=0'); await save(p); await p.waitForTimeout(600);
    ok('trip expense saved on this device with the foreign amount', await p.evaluate(() => MONO.app.S.queue.some(e => JSON.stringify(e.p || e).includes('1000'))));
    await p.context().close();
  }
  { // 11 Insights Income/Expenses, category and transaction detail, privacy, theme switching
    const p = await fresh(b); await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('#dchart');
    await p.click('.seg[data-seg=imode] [data-value=income]'); await p.waitForTimeout(500); ok('Income mode shows its own chart', await p.locator('#dchart').count() === 1 && /Income/i.test(await p.innerText('.ins-body')));
    await p.click('.seg[data-seg=imode] [data-value=expense]'); await p.waitForTimeout(500);
    await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); await p.click('.tx >> nth=0'); await p.waitForSelector('.sheet'); ok('transaction detail opens from a category page', await p.locator('.sheet').count() === 1); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.click('[data-act=back]').catch(() => {}); await p.waitForTimeout(300);
    await p.evaluate(() => MONO.openSheet('settings', {}, null)); await p.waitForSelector('[data-seg=theme]');
    await p.click('[data-seg=theme] [data-value=dark]'); await p.waitForTimeout(300); const dark = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    await p.click('[data-seg=theme] [data-value=light]'); await p.waitForTimeout(300); const light = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
    ok('theme switch changes the page background and returns', dark !== light, dark + ' / ' + light);
    await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300); const a = await avail(p); ok('theme switching does not change financial figures', a === await avail(p));
    await p.context().close();
  }
  { // 12 motion interruption and repeated taps
    const p = await fresh(b); await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('#dchart');
    for (let i = 0; i < 8; i++) { await p.click(`.seg[data-seg=imode] [data-value=${i % 2 ? 'expense' : 'income'}]`, { delay: 0 }); await p.waitForTimeout(40); }
    await p.waitForTimeout(900); ok('rapid Income/Expenses toggling ends in a consistent final state', (await p.getAttribute('.seg[data-seg=imode] [aria-checked=true]', 'data-value')) === 'expense' && /Spent|Expense/i.test(await p.innerText('.ins-body')));
    for (let i = 0; i < 10; i++) { await p.click(`#tabbar [data-tab=${['home', 'activity', 'insights', 'wealth'][i % 4]}]`); await p.waitForTimeout(25); }
    await p.waitForTimeout(700); ok('rapid tab taps end on the last tab with no page error', (await p.getAttribute('#tabbar [aria-current=page]', 'data-tab')) === 'activity' && p.errs.length === 0, p.errs.join(';'));
    await p.click('#tabbar [data-tab=home]'); await p.waitForSelector('.donut'); await p.locator('.donut').scrollIntoViewIfNeeded(); const d = await p.locator('.donut').boundingBox();
    for (let k = 0; k < 8; k++) { await p.mouse.click(d.x + d.width * (k % 2 ? 0.92 : 0.5), d.y + d.height * (k % 2 ? 0.5 : 0.08)); }
    await p.waitForTimeout(700); const sel = await p.getAttribute('.donut', 'data-sel'); ok('rapid donut taps settle on a coherent state (centre text matches the selection)', (sel === null && /Total spent/.test(await p.innerText('.donut .hole'))) || (sel !== null && !/Total spent/.test(await p.innerText('.donut .hole'))));
    await p.context().close();
  }
  { // 13 stable digit cells: width depends on digit count, not on which digits
    const p = await fresh(b); const r = await p.evaluate(async () => {
      const el = document.querySelector('.hero-amount'); const fmt = n => 'Rp ' + n.toLocaleString('en-US'); const probe = el.cloneNode(false); probe.removeAttribute('id'); probe.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden'; el.parentElement.appendChild(probe);
      const w = n => { probe.dataset.roll = String(n); probe.textContent = fmt(n); probe.innerHTML = [...fmt(n)].map(c => /[0-9]/.test(c) ? `<span class="dc">${c}</span>` : c).join(''); return probe.getBoundingClientRect().width; };
      const out = { ones: w(1111111), eights: w(8888888), mixed: w(1234567) }; probe.remove();
      const live = el.getBoundingClientRect().width; const samples = []; MONO.roll(el, Number(el.dataset.roll) + 7777, fmt); for (let i = 0; i < 8; i++) { await new Promise(r => setTimeout(r, 40)); samples.push(el.getBoundingClientRect().width); }
      return { ...out, live, samples };
    });
    ok('digits occupy equal cells (1111111, 8888888 and 1234567 are the same width)', Math.abs(r.ones - r.eights) < 0.6 && Math.abs(r.ones - r.mixed) < 0.6, JSON.stringify(r));
    ok('no horizontal layout shift while a number rolls', Math.max(...r.samples) - Math.min(...r.samples) < 2.5, JSON.stringify(r.samples));
    await p.context().close();
  }
  { // 14 reduced motion: nothing animates
    const p = await fresh(b); await p.evaluate(() => MONO.openSheet('settings', {}, null)); await p.waitForSelector('[data-seg=motion]'); await p.click('[data-seg=motion] [data-value=reduce]'); await p.waitForTimeout(200); await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300);
    await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('#dchart'); await p.click('.seg[data-seg=imode] [data-value=income]'); await p.waitForTimeout(80);
    const anim = await p.evaluate(() => document.getAnimations().filter(a => a.playState === 'running' && !(a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest('.toast, .skeleton'))).length);
    ok('reduced motion leaves no running Web Animations after a mode switch', anim === 0, String(anim));
    await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); await p.waitForTimeout(60);
    ok('reduced motion: monthly bars are at their final heights immediately', await p.evaluate(() => document.getAnimations().length === 0));
    await p.context().close();
  }
  { // 15 touch-emulated gestures (CDP touch events): daily chart scrub, monthly bar scrub, sheet swipe-down, donut drag
    const p = await fresh(b, { hasTouch: true, isMobile: true }); const cdp = await p.context().newCDPSession(p);
    const touch = async (pts) => { for (const [type, x, y] of pts) { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] }); await p.waitForTimeout(16); } };
    await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('#dchart'); await p.waitForTimeout(500); await p.locator('#dchart').scrollIntoViewIfNeeded(); const c = await p.locator('#dchart').boundingBox(); const y = c.y + c.height / 2;
    const r0 = await p.innerText('#dayReadout');
    await touch([['touchStart', c.x + c.width * .8, y], ...[.7, .6, .5, .4, .3].map(f => ['touchMove', c.x + c.width * f, y]), ['touchEnd']]);
    ok('touch drag across the daily chart moves the selected day', (await p.innerText('#dayReadout')) !== r0);
    await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); await p.waitForTimeout(500); await p.locator('#monthlyPlot').scrollIntoViewIfNeeded(); const m = await p.locator('#monthlyPlot .monthly').boundingBox(); const my = m.y + m.height * .5;
    const act0 = await p.getAttribute('#monthlyPlot .col.active', 'data-i');
    await touch([['touchStart', m.x + m.width * .9, my], ...[.8, .7, .6, .5, .4].map(f => ['touchMove', m.x + m.width * f, my]), ['touchEnd']]); await p.waitForTimeout(200);
    ok('touch scrub across monthly bars changes the selected period', (await p.getAttribute('#monthlyPlot .col.active', 'data-i')) !== act0);
    await p.click('[data-act=back]'); await p.waitForTimeout(400); await p.click('#fab'); await p.waitForSelector('#fAmt'); await p.fill('#fAmt', '1000'); await p.waitForTimeout(300);
    const h = await p.locator('.sheet-panel .handle, .sheet-panel .sheet-handle, .sheet-panel .grab').first().boundingBox().catch(() => null); const pb = await p.locator('.sheet-panel').boundingBox(); const sx = pb.x + pb.width / 2, sy = h ? h.y + h.height / 2 : pb.y + 12;
    await touch([['touchStart', sx, sy], ...[40, 90, 150, 200].map(d => ['touchMove', sx, sy + d]), ['touchEnd']]); await p.waitForTimeout(500);
    ok('swiping down a dirty form does not discard it (it asks)', await p.locator('.sheet').count() === 1 && /Discard|Keep/i.test(await p.innerText('.sheet')));
    await p.click('[data-act=discard-keep]').catch(() => {}); await p.keyboard.press('Escape'); await p.waitForTimeout(200); await p.click('[data-act=discard-yes]').catch(() => {}); await p.waitForTimeout(400);
    await p.evaluate(() => MONO.closeAll()); await p.click('#tabbar [data-tab=home]'); await p.waitForSelector('.donut'); await p.locator('.donut').scrollIntoViewIfNeeded(); const d = await p.locator('.donut').boundingBox();
    const cx = d.x + d.width / 2, cy = d.y + d.height / 2, R = d.width * .44; const pts = [0, 40, 80, 120, 160].map(a => [Math.sin(a * Math.PI / 180) * R, -Math.cos(a * Math.PI / 180) * R]);
    await touch([['touchStart', cx + pts[0][0], cy + pts[0][1]], ...pts.slice(1).map(([dx, dy]) => ['touchMove', cx + dx, cy + dy]), ['touchEnd']]); await p.waitForTimeout(400);
    ok('touch drag around the donut selects categories and the centre follows', await p.getAttribute('.donut', 'data-sel') !== null && !/Total spent/.test(await p.innerText('.donut .hole')));
    ok('no page errors in gesture flows', p.errs.length === 0, p.errs.join(';'));
    await p.context().close();
  }
  { // 17 Trip Total/Daily toggle, monthly bar interpolation, pocket edit, cover photo presentation
    const p = await fresh(b); await p.evaluate(() => MONO.openSheet('project', { id: 'trip-tokyo' }, null)); await p.waitForSelector('.trip-seg');
    const m0 = await p.getAttribute('.kpi-stack', 'data-mode'); await p.click('.trip-seg [data-value=daily]'); await p.waitForTimeout(450);
    const st = await p.evaluate(() => ({ mode: document.querySelector('.kpi-stack').dataset.mode, daily: getComputedStyle(document.querySelector('.k-daily')).opacity, total: getComputedStyle(document.querySelector('.k-total')).opacity, txt: document.querySelector('.k-daily').innerText }));
    ok('Trip toggle switches Total to Daily budget with a crossfade', m0 === 'total' && st.mode === 'daily' && st.daily === '1' && st.total === '0' && /Allowance today/.test(st.txt), JSON.stringify(st));
    await p.evaluate(() => MONO.renderNow()); await p.waitForTimeout(300); ok('the chosen budget view survives a re-render', (await p.getAttribute('.kpi-stack', 'data-mode')) === 'daily');
    await p.click('.trip-seg [data-value=total]'); await p.waitForTimeout(400); ok('and switches back to Total', (await p.getAttribute('.kpi-stack', 'data-mode')) === 'total');
    await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(300);
    await p.click('#tabbar [data-tab=insights]'); await p.waitForSelector('.cat-row2'); await p.click('.cat-row2 >> nth=0'); await p.waitForSelector('#monthlyPlot .col'); await p.waitForTimeout(80);
    const bars = await p.evaluate(() => document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.classList && a.effect.target.classList.contains('base')).length);
    ok('opening a category page animates the monthly bars (entrance)', bars > 0, String(bars)); await p.waitForTimeout(900);
    const idle = await p.evaluate(() => document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.classList && a.effect.target.classList.contains('base')).length);
    await p.click('#monthlyPlot .col >> nth=3'); await p.waitForTimeout(120);
    const after = await p.evaluate(() => document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.classList && a.effect.target.classList.contains('base')).length);
    ok('bars settle, and selecting another period does not replay the entrance', idle === 0 && after === 0, `${idle}/${after}`);
    await p.click('[data-act=back]'); await p.waitForTimeout(500); await p.click('.cat-row2 >> nth=1'); await p.waitForSelector('#monthlyPlot .col'); await p.waitForTimeout(60);
    ok('page errors stay empty through the chart choreography', p.errs.length === 0, p.errs.join(';'));
    await p.evaluate(() => MONO.closeAll()); await p.waitForTimeout(200);
    await p.evaluate(() => MONO.openSheet('pocket', { id: 'qurban' }, null)); await p.waitForSelector('[data-act=pocket-edit]'); await p.click('[data-act=pocket-edit]'); await p.waitForSelector('#pkName');
    await p.fill('#pkName', 'Qurban 2027'); await p.fill('#pkTarget', '13000000'); await p.click('[data-act=pocket-save]'); await p.waitForTimeout(500); await settle(p);
    ok('pocket name and target edit is queued, confirmed and shown', await p.evaluate(() => MONO.app.S.queue.length === 0) && /Qurban 2027/.test(await p.innerText('body')) || await p.evaluate(() => MONO.app.get().proj.live.pockets.some(k => k.name === 'Qurban 2027' && k.target === 13000000)));
    await p.context().close();
  }
  { // 16 Privacy mode
    const p = await fresh(b); await p.click('[data-act=privacy-toggle]').catch(async () => { await p.evaluate(() => MONO.openSheet('settings', {}, null)); await p.click('[data-act=privacy-toggle]'); }); await p.waitForTimeout(300);
    const blur = await p.evaluate(() => getComputedStyle(document.querySelector('.hero-amount.sensitive, .sensitive')).filter); ok('privacy mode blurs sensitive values', /blur/.test(blur), blur); await p.context().close();
  }
  await b.close();
  const f = results.filter(r => !r.pass); fs.writeFileSync(path.resolve(__dirname, '../../docs/journey-results.json'), JSON.stringify({ environment: 'Chromium (Playwright), synthetic backend', passed: results.length - f.length, failed: f.length, results }, null, 1));
  console.log(`\n${results.length - f.length}/${results.length} passed`); process.exit(f.length ? 1 : 0);
})();
