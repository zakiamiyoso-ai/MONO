/** MONO | Stage 01 — Database foundation | schema 1.0.0
 * Paste this entire file into Code.gs in a NEW bound Google Sheets project.
 * Run initializeDatabase() from the Apps Script editor, then testDatabase().
 * No personal balances, example transactions, or public deployment included.
 */
const MONO_SCHEMA = Object.freeze({
  Settings: 'key value description',
  Accounts: 'account_id name account_type currency opening_balance opening_date active notes created_at updated_at',
  Categories: 'category_id scope project_id parent_id name transaction_type financial_group active sort_order',
  Tags: 'tag_id name tag_group active',
  Financial_Periods: 'period_id start_date end_date status closed_at snapshot_id',
  Transactions: 'transaction_id transaction_date period_id workspace_id transaction_type description currency amount_original exchange_rate amount_idr fx_status status client_request_id created_at updated_at reversal_of notes',
  Ledger_Postings: 'posting_id transaction_id account_id currency signed_amount signed_amount_idr',
  Transaction_Splits: 'split_id transaction_id category_id financial_group amount_idr project_id notes',
  Transaction_Tags: 'transaction_id tag_id',
  Budget_Targets: 'budget_id period_id financial_group category_id target_percent target_amount_idr active',
  Recurring_Bills: 'bill_id name category_id default_account_id expected_amount_idr due_day active start_date end_date notes',
  Bill_Instances: 'instance_id bill_id period_id due_date expected_amount_idr actual_amount_idr status',
  Bill_Payments: 'link_id instance_id transaction_id amount_idr',
  Credit_Cards: 'card_id account_id statement_day due_day personal_target_day active notes',
  CC_Settlements: 'settlement_id purchase_transaction_id payment_transaction_id amount_idr created_at',
  Pockets: 'pocket_id name pocket_type default_account_id recurrence_months auto_renew active notes',
  Pocket_Cycles: 'cycle_id pocket_id start_date target_date target_amount_idr planned_monthly_idr status',
  Pocket_Movements: 'movement_id cycle_id transaction_id account_id movement_date movement_type signed_amount_idr',
  Investment_Goals: 'goal_id name account_id target_amount_idr target_date active notes',
  Asset_Valuations: 'valuation_id account_id goal_id valuation_date market_value_idr invested_capital_idr source notes created_at',
  Projects: 'project_id name project_type start_date end_date base_currency input_currency linked_pocket_id status notes',
  Project_Budgets: 'project_budget_id project_id category_id target_amount_idr include_in_daily_budget',
  Project_Daily_Budgets: 'daily_budget_id project_id budget_date currency target_amount',
  Funding_Allocations: 'allocation_id split_id pocket_movement_id funding_type source_period_id amount_idr',
  Exchange_Rates: 'rate_id rate_date currency idr_per_unit source created_at',
  Quick_Presets: 'preset_id name workspace_id transaction_type category_id account_id default_amount default_currency notes active',
  Period_Snapshots: 'snapshot_id period_id version snapshot_json created_at',
  Audit_Log: 'log_id event_at entity_type entity_id action old_json new_json'
});
const MONO_VERSION = '1.0.0';
const MONO_TZ = 'Asia/Jakarta';
const MONO_DB_KEY = 'MONO_DATABASE_ID';
const MONO_INIT_KEY = 'MONO_INITIALIZED_VERSION';

function initializeDatabase() {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = monoDevActiveSpreadsheet_();
    if (!ss) throw new Error('Open a new Google Sheet, then Extensions > Apps Script.');
    const props = PropertiesService.getScriptProperties();
    const storedId = props.getProperty(MONO_DB_KEY);
    if (storedId && storedId !== ss.getId()) throw new Error('Database ID mismatch.');
    const priorVersion = props.getProperty(MONO_INIT_KEY);
    if (priorVersion && priorVersion !== MONO_VERSION) throw new Error('Schema migration required.');
    // Validate every existing tab before writing anything; never overwrite headers or data.
    const names = Object.keys(MONO_SCHEMA);
    const problems = [];
    names.forEach(name => {
      const sh = ss.getSheetByName(name);
      if (!sh) { if (priorVersion) problems.push(name + ': missing'); return; }
      if (sh.getLastRow() === 0) { if (priorVersion) problems.push(name + ': empty'); return; }
      if (!monoHeaderMatches_(sh, MONO_SCHEMA[name].split(' '))) problems.push(name + ': header mismatch');
    });
    if (problems.length) throw new Error(problems.join('; '));
    props.setProperty(MONO_DB_KEY, ss.getId());
    ss.setSpreadsheetTimeZone(MONO_TZ);
    names.forEach(name => {
      const headers = MONO_SCHEMA[name].split(' ');
      const sh = ss.getSheetByName(name) || ss.insertSheet(name);
      if (sh.getLastRow() !== 0) return;
      if (sh.getMaxColumns() < headers.length) sh.insertColumnsAfter(sh.getMaxColumns(), headers.length - sh.getMaxColumns());
      sh.getRange(1, 1, 1, headers.length).setValues([headers]);
      sh.getRange(1, 1, 1, headers.length).setBackground('#193B32').setFontColor('#FFFFFF').setFontWeight('bold');
      sh.setFrozenRows(1);
      sh.setTabColor('#578C74');
      headers.forEach((h, i) => {
        if (h === 'key' || (name === 'Settings' && h === 'value') || /(_id|_date|_at)$/.test(h) || h === 'client_request_id') {
          sh.getRange(2, i + 1, sh.getMaxRows() - 1, 1).setNumberFormat('@');
        }
        sh.setColumnWidth(i + 1, /description|notes|_json/.test(h) ? 260 : 155);
      });
    });
    if (!priorVersion) {
      monoSeed_(ss);
      SpreadsheetApp.flush();
      props.setProperty(MONO_INIT_KEY, MONO_VERSION);
    }
    SpreadsheetApp.flush();
    console.log('MONO database initialized | ' + names.length + ' tables | schema ' + MONO_VERSION);
  } finally { lock.releaseLock(); }
}

// Future web app code must open by stored ID: getActiveSpreadsheet is unavailable in web app requests.
function monoDb_() {
  if (monoDevWorkbook_) return monoDevWorkbook_;
  const record = monoDevBinding_();
  const id = PropertiesService.getScriptProperties().getProperty(MONO_DB_KEY);
  if (id !== record.id) throw new Error('DEV database is not initialized or the ID does not match.');
  monoDevWorkbook_ = monoDevCheckWorkbook_(SpreadsheetApp.openById(record.id), record);
  return monoDevWorkbook_;
}
function monoHeaderMatches_(sh, expected) {
  if (sh.getLastColumn() !== expected.length) return false;
  const actual = sh.getRange(1, 1, 1, expected.length).getValues()[0];
  return expected.every((v, i) => actual[i] === v);
}
function monoAppendMissing_(ss, name, rows) {
  const sh = ss.getSheetByName(name);
  const last = sh.getLastRow();
  const existing = new Set(last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().flat().map(String) : []);
  const missing = rows.filter(r => !existing.has(String(r[0])));
  if (missing.length) {
    const needed = last + missing.length - sh.getMaxRows();
    if (needed > 0) sh.insertRowsAfter(sh.getMaxRows(), needed);
    sh.getRange(last + 1, 1, missing.length, missing[0].length).setValues(missing);
  }
}
function monoSeed_(ss) {
  monoAppendMissing_(ss, 'Settings', [
    ['schema_version', MONO_VERSION, 'Database schema version'],
    ['app_name', 'MONO.', 'Editable name'],
    ['timezone', MONO_TZ, 'Financial date timezone'],
    ['period_start_day', '25', 'Fixed financial cycle: 25 through 24'],
    ['base_currency', 'IDR', 'Reporting currency'],
    ['language', 'en', 'Provisional UI language'],
    ['theme', 'system', 'Provisional appearance'],
    ['onboarding_completed', 'false', 'No personal data entered yet']
  ]);
  const categories = [];
  const add = (id, name, group, children, type='EXPENSE', project='') => {
    const scope = project ? 'PROJECT' : 'PERSONAL';
    categories.push([id,scope,project,'',name,type,group,true,categories.length+1]);
    children.forEach((child,i) => categories.push([id+'_'+(i+1),scope,project,id,child,type,group,true,categories.length+1]));
  };
  add('housing','Housing','NEEDS',['KPR','IPL','Maintenance','Furniture']);
  add('utilities','Utilities','NEEDS',['Electricity','Water','Internet','Mobile Data']);
  add('food','Food & Beverage','NEEDS',['Breakfast','Lunch','Dinner','Groceries','Snacks','Coffee']);
  add('transport','Transportation','NEEDS',['Fuel','Toll','Parking','Taxi','Public Transport']);
  add('automotive','Automotive','NEEDS',['Service Mobil','Pajak Mobil','Insurance','Accessories']);
  add('family','Family & Children','NEEDS',['Education','Clothing','Toys','Allowance']);
  add('health','Healthcare','NEEDS',['Medical','Dental','Medicine']);
  add('sport','Sports & Hobby','LIFESTYLE',['Tennis Court','Coaching','Equipment','Stringing']);
  add('shopping','Shopping','LIFESTYLE',['Fashion','Electronics','Personal Care']);
  add('entertainment','Entertainment','LIFESTYLE',['Subscription','Recreation']);
  add('social','Social & Religious','GIVING',['Zakat','Sedekah','Donation','Qurban','Gifts']);
  add('professional','Professional','NEEDS',['Books','Training','Education']);
  add('other','Other','UNCLASSIFIED',['Miscellaneous']);
  add('income','Income','INCOME',['Salary','Incentive','Bonus','THR','Other Income'],'INCOME');
  add('jp_flights','Flights','PROJECT',['Tickets','Baggage'],'EXPENSE','japan_2027');
  add('jp_stay','Accommodation','PROJECT',['Hotel','City Tax'],'EXPENSE','japan_2027');
  add('jp_transport','Transportation','PROJECT',['JR Pass','Train','Bus','Taxi'],'EXPENSE','japan_2027');
  add('jp_food','Food & Beverage','PROJECT',['Breakfast','Lunch','Dinner','Snacks','Coffee'],'EXPENSE','japan_2027');
  add('jp_shop','Shopping','PROJECT',['Fashion','Tennis Equipment','Bags','Skincare'],'EXPENSE','japan_2027');
  add('jp_attr','Attractions','PROJECT',['Tickets','Sightseeing'],'EXPENSE','japan_2027');
  add('jp_other','Travel Essentials','PROJECT',['Connectivity','Insurance','Souvenirs','Contingency'],'EXPENSE','japan_2027');
  monoAppendMissing_(ss,'Categories',categories);
  monoAppendMissing_(ss,'Tags',[
    ['office','Office','CONTEXT',true],['home','Home','CONTEXT',true],['outside','Outside','CONTEXT',true],
    ['personal','Personal','BENEFICIARY',true],['family','Family','BENEFICIARY',true],['children','Children','BENEFICIARY',true],
    ['reimbursable','Reimbursable','NATURE',true]
  ]);
  monoAppendMissing_(ss,'Projects',[
    ['japan_2027','Japan 2027','TRAVEL','2027-01-14','2027-01-22','IDR','JPY','','PLANNING','Budget and funding to be entered in onboarding.']
  ]);
}

// Input is an ISO local calendar date (YYYY-MM-DD), not a UTC timestamp.
function monoPeriodForDate_(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error('Expected YYYY-MM-DD');
  const [y,m,d] = iso.split('-').map(Number);
  const check = new Date(Date.UTC(y,m-1,d));
  if (check.toISOString().slice(0,10) !== iso) throw new Error('Invalid date: '+iso);
  const end = new Date(Date.UTC(y,m-1+(d>=25?1:0),24));
  const start = new Date(Date.UTC(end.getUTCFullYear(),end.getUTCMonth()-1,25));
  return {period_id:end.toISOString().slice(0,7),start_date:start.toISOString().slice(0,10),end_date:end.toISOString().slice(0,10)};
}
function monoPeriodTests_() {
  const cases = [
    ['2026-11-24','2026-11','2026-10-25','2026-11-24'],
    ['2026-11-25','2026-12','2026-11-25','2026-12-24'],
    ['2026-12-25','2027-01','2026-12-25','2027-01-24'],
    ['2027-01-24','2027-01','2026-12-25','2027-01-24'],
    ['2027-01-25','2027-02','2027-01-25','2027-02-24'],
    ['2028-02-29','2028-03','2028-02-25','2028-03-24']
  ];
  cases.forEach(([date,id,start,end]) => {
    const got = monoPeriodForDate_(date);
    if (got.period_id!==id || got.start_date!==start || got.end_date!==end) throw new Error('Period test failed: '+date);
  });
  let rejected=false;
  try {monoPeriodForDate_('2027-02-29');} catch(e) {rejected=true;}
  if (!rejected) throw new Error('Invalid date test failed');
  return cases.length+1;
}
function testDatabase() {
  const ss = monoDb_();
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty(MONO_INIT_KEY)!==MONO_VERSION) throw new Error('Initialization incomplete');
  const names = Object.keys(MONO_SCHEMA);
  names.forEach(name => {
    const sh = ss.getSheetByName(name);
    if (!sh || !monoHeaderMatches_(sh, MONO_SCHEMA[name].split(' '))) throw new Error('Schema check failed: '+name);
  });
  if (ss.getSpreadsheetTimeZone()!==MONO_TZ) throw new Error('Timezone mismatch');
  const tests = monoPeriodTests_();
  console.log('PASS | '+names.length+' tables | '+tests+' period/date tests | timezone '+MONO_TZ);
}
