// DEV packaging for MONO 67d0f01. Setup is intended for the editor of a new bound project.
const MONO_DEV_NAME = 'MONO DEV v0.9.0';
const MONO_DEV_SEED_REVISION = '67d0f01f663380208031317a59799eb9cf81bbc8';
const MONO_DEV_COMMIT = '05486608fb80e95e89443e98975ce29aa8d8c558';
const MONO_DEV_WITNESS = 'MONO_DEV_V090_BINDING';
let monoDevWorkbook_ = null;

function monoDevBinding_() {
  const props = PropertiesService.getScriptProperties();
  const record = JSON.parse(props.getProperty(MONO_DEV_WITNESS) || 'null');
  if (!record || record.project !== ScriptApp.getScriptId() ||
      record.id !== props.getProperty('MONO_DEV_EXPECTED_ID') || !record.token) {
    throw new Error('DEV binding missing or mismatched. Run initializeMonoDev from the isolated spreadsheet project.');
  }
  const configuredId = props.getProperty(MONO_DB_KEY);
  if (configuredId && configuredId !== record.id) throw new Error('DEV database ID mismatch. Access refused.');
  return record;
}

function monoDevCheckWorkbook_(ss, record) {
  if (!ss || ss.getId() !== record.id || ss.getName() !== MONO_DEV_NAME ||
      !ss.getDeveloperMetadata().some(m => m.getKey() === MONO_DEV_WITNESS && m.getValue() === record.token)) {
    throw new Error('DEV workbook identity could not be verified. Access refused.');
  }
  return ss;
}

function monoDevActiveSpreadsheet_() {
  return monoDevCheckWorkbook_(SpreadsheetApp.getActiveSpreadsheet(), monoDevBinding_());
}

function initializeMonoDev() {
  console.log('MONO DEV RC1: initialization started.');
  const setupLock = LockService.getUserLock();
  setupLock.waitLock(1000);
  try {
    return initializeMonoDev_();
  } finally {
    setupLock.releaseLock();
  }
}

function initializeMonoDev_() {
  const props = PropertiesService.getScriptProperties();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss || ss.getName() !== MONO_DEV_NAME || props.getProperty('MONO_DEV_EXPECTED_ID') !== ss.getId()) {
      throw new Error('Use the bound project of the new MONO DEV v0.9.0 workbook and set its exact DEV spreadsheet ID.');
    }
    const blank=()=>ss.getSheets().length===1&&ss.getSheets()[0].getLastRow()===0;
    const markers=ss.getDeveloperMetadata().filter(m=>m.getKey()===MONO_DEV_WITNESS);
    if (!props.getProperty(MONO_DEV_WITNESS)) {
      if (props.getProperty(MONO_DB_KEY)||props.getProperty(MONO_INIT_KEY)||!blank()||markers.length>1) {
        throw new Error('First setup requires a new blank spreadsheet and unused Apps Script project.');
      }
      // Adopt a marker left by an interrupted older initializer only in the same, still blank workbook.
      const token=markers[0]?.getValue()||Utilities.getUuid();
      const record={id:ss.getId(),project:ScriptApp.getScriptId(),token};
      props.setProperty(MONO_DEV_WITNESS,JSON.stringify(record));
    }
    const record=monoDevBinding_();
    if(!markers.length&&blank()&&!props.getProperty(MONO_DB_KEY)&&!props.getProperty(MONO_INIT_KEY)){
      ss.addDeveloperMetadata(MONO_DEV_WITNESS,record.token);
      SpreadsheetApp.flush();
    }
    monoDevActiveSpreadsheet_();
  } finally {
    lock.releaseLock();
  }
  console.log('MONO DEV RC1: binding verified. Initializing schema.');
  initializeDatabase();
  console.log('MONO DEV RC1: schema initialized. Seeding if needed.');
  seedMonoDev_();
  const summary = verifyMonoDev();
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

function monoDevShift_(date, days) {
  const value = new Date(date+'T00:00:00Z');
  value.setUTCDate(value.getUTCDate()+days);
  return value.toISOString().slice(0,10);
}

function monoDevPeriodStart_(start, offset) {
  const [y,m] = start.split('-').map(Number);
  return new Date(Date.UTC(y,m-1+offset,25)).toISOString().slice(0,10);
}

function monoDevTxId_(serial) {
  return 'm_dev'+String(serial).padStart(24,'0');
}

function monoDevWriteTransactions_(rows) {
  for (let i=0;i<rows.length;i+=16) {
    const items=rows.slice(i,i+16);
    const response=monoBatch07({items});
    if (response.failed || response.acked.length!==items.length) {
      throw new Error('DEV seed stopped: '+(response.failed?.message||'incomplete transaction acknowledgement'));
    }
  }
}

function seedMonoDev_() {
  const ss=monoDevActiveSpreadsheet_(),props=PropertiesService.getScriptProperties();
  if (props.getProperty('MONO_DEV_SEEDED')===MONO_DEV_SEED_REVISION) return;

  // Keep the dates and IDs stable if the initial editor execution needs to be retried.
  const day=props.getProperty('MONO_DEV_SEED_DAY')||Utilities.formatDate(new Date(),MONO_TZ,'yyyy-MM-dd');
  props.setProperty('MONO_DEV_SEED_DAY',day);
  const current=monoPeriodForDate_(day).start_date, start=monoDevPeriodStart_(current,-7);
  const ts=start+'T08:00:00', end=monoDevShift_(day,180);
  const account=(id,name,type,balance,brand)=>[id,name,type,'IDR',balance,start,true,'Brand: '+brand,ts,ts];
  monoAppendMissing_(ss,'Accounts',[
    account('dev_bca','BCA Daily','BANK',16000000,'BCA'),
    account('dev_mandiri','Mandiri Salary','BANK',9000000,'Mandiri'),
    account('dev_gopay','GoPay','EWALLET',900000,'GoPay'),
    account('dev_cash','Cash Wallet','CASH',600000,'Cash'),
    account('dev_card_acct','Mandiri Lifestyle','CREDIT_CARD',0,'Mandiri'),
    account('dev_asset','Synthetic Broker · Index Fund','INVESTMENT',2500000,'Other')
  ]);
  monoAppendMissing_(ss,'Credit_Cards',[['dev_card','dev_card_acct',12,28,24,true,'Synthetic DEV card']]);
  monoAppendMissing_(ss,'Recurring_Bills',[
    ['dev_internet','Home Internet','utilities_3','dev_bca',395000,5,true,start,'','Synthetic DEV bill'],
    ['dev_phone','Mobile Plan','utilities_4','dev_gopay',95000,15,true,start,'','Synthetic DEV bill']
  ]);
  monoAppendMissing_(ss,'Pockets',[
    ['dev_emergency','Emergency Fund','SINKING','dev_bca',1,true,true,'Synthetic DEV pocket'],
    ['dev_trip','Weekend Trips','SINKING','dev_bca',0,false,true,'Synthetic DEV pocket']
  ]);
  monoAppendMissing_(ss,'Pocket_Cycles',[
    ['dev_cycle_emergency','dev_emergency',start,end,6000000,400000,'ACTIVE'],
    ['dev_cycle_trip','dev_trip',start,end,2500000,200000,'ACTIVE']
  ]);
  monoAppendMissing_(ss,'Investment_Goals',[['dev_goal','Index Fund','dev_asset',20000000,end,true,'Synthetic DEV portfolio']]);
  monoAppendMissing_(ss,'Asset_Valuations',[
    ['dev_value_open','dev_asset','dev_goal',start,2500000,2400000,'MANUAL','Synthetic opening valuation',ts]
  ]);
  for (const [key,value] of [['display_name','DEV Demo'],['opening_date',start],['onboarding_completed','true']]) {
    monoSetting03_(ss,key,value);
  }
  if (!monoSettings03_(ss).onboarding_state_v03) {
    const draft={...monoDefault03_(day),name:'DEV Demo',start};
    monoSetting03_(ss,'onboarding_state_v03',JSON.stringify({step:9,revision:1,draft}));
  }
  monoAppendMissing_(ss,'Financial_Periods',Array.from({length:8},(_,i)=>{
    const p=monoPeriodForDate_(monoDevPeriodStart_(current,i-7));
    return [p.period_id,p.start_date,p.end_date,'OPEN','',''];
  }));
  const targets={NEEDS:55,LIFESTYLE:20,SINKING:10,WEALTH:10,GIVING:5};
  monoAppendMissing_(ss,'Budget_Targets',Object.entries(targets).map(([key,value])=>['dev_target_'+key,'DEFAULT',key,'',value,'',true]));
  for (const [category,value] of [['food',1450000],['food_2',450000],['food_6',120000],['transport',650000],['utilities',600000]]) {
    monoBudget083({category,period:'DEFAULT',mode:'amount',value,expected:''});
  }
  SpreadsheetApp.flush();

  let serial=1;
  const tx=(date,type,name,amount,account,fields={})=>({
    id:monoDevTxId_(serial++),date,type,name,amount,account,currency:'IDR',...fields
  });
  const clamp=(date,n)=>[day,monoDevShift_(date,n)].sort()[0];
  const rows=[];
  for (let i=-7;i<=0;i++) {
    const month=monoDevPeriodStart_(current,i),d=n=>clamp(month,n),drift=(i+7)*3000;
    rows.push(
      tx(d(0),'INCOME','Monthly salary',12500000,'dev_mandiri',{category:'income_1',tags:['personal']}),
      tx(d(1),'TRANSFER','Monthly wallet top-up',2400000,'dev_mandiri',{to:'dev_bca'}),
      tx(d(2),'EXPENSE','Kopi Sudut',37000+drift,'dev_gopay',{category:'food_6',tags:['office']}),
      tx(d(3),'EXPENSE','Warung Bu Sari',55000+drift,'dev_bca',{category:'food_2',tags:['office']}),
      tx(d(5),'EXPENSE','Pasar Minggu',240000+drift,'dev_bca',{category:'food_4',tags:['personal']}),
      tx(d(6),'EXPENSE','MRT Jakarta',28000,'dev_gopay',{category:'transport_5',tags:['office']}),
      tx(d(7),'BILL','Home Internet',395000,'dev_bca',{category:'utilities_3',bill:'dev_internet',tags:['personal']}),
      tx(d(9),'POCKET_ADD','Emergency transfer',400000,'dev_bca',{pocket:'dev_emergency'})
    );
    if(i<0)rows.push(tx(d(10),'INVEST','Index fund top-up',400000,'dev_bca',{to:'dev_asset'}));
  }
  const purchase=tx(clamp(current,3),'EXPENSE','DEV card · Groceries',480000,'dev_card_acct',{category:'food_4',tags:['personal']});
  rows.push(purchase,
    tx(clamp(current,4),'CC_PAYMENT','DEV partial settlement',180000,'dev_bca',{to:'dev_card_acct',purchase:purchase.id}),
    tx(clamp(current,5),'EXPENSE','DEV card · Fully settled',65000,'dev_card_acct',{category:'food_2',tags:['office']}));
  const settled=rows[rows.length-1];
  rows.push(tx(clamp(current,6),'CC_PAYMENT','DEV full settlement',65000,'dev_bca',{to:'dev_card_acct',purchase:settled.id}),
    tx(clamp(current,7),'EXPENSE','DEV card · Edit and recovery',325000,'dev_card_acct',{category:'shopping_1',tags:['personal']}),
    tx(clamp(current,8),'EXPENSE','Kopi Sudut',42000,'dev_gopay',{category:'food_6',tags:['office']}),
    tx(clamp(current,10),'EXPENSE','Kopi Sudut',43000,'dev_gopay',{category:'food_6',tags:['office']}));
  // Top up the e-wallet before seeding its eight periods of spending.
  const topup={id:monoDevTxId_(500),date:start,type:'TRANSFER',name:'Starting GoPay top-up',amount:1000000,account:'dev_bca',to:'dev_gopay',currency:'IDR'};
  monoDevWriteTransactions_([topup,...rows]);
  const valuationDate=monoDevShift_(current,-1);
  monoValuationLive({id:monoDevTxId_(501),goal:'dev_goal',date:valuationDate,value:5650000,capital:5200000});
  monoDevWriteTransactions_([tx(day,'INVEST','Index fund top-up',350000,'dev_bca',{to:'dev_asset'})]);
  props.setProperty('MONO_DEV_SEEDED',MONO_DEV_SEED_REVISION);
}

function verifyMonoDev() {
  const ss=monoDb_();
  const connection=monoConnectionStatus(), live=monoLiveCalc_(ss,monoRawLive_(ss));
  return {
    version:MONO_DEV_NAME,commit:MONO_DEV_COMMIT,timezone:MONO_TZ,schemaTabs:connection.tables,
    seeded:PropertiesService.getScriptProperties().getProperty('MONO_DEV_SEEDED')===MONO_DEV_SEED_REVISION,
    physicalTransactions:ss.getSheetByName('Transactions').getLastRow()-1,
    effectiveTransactions:live.transactions.length,periods:[...new Set(live.transactions.map(t=>t.period))].sort(),
    walletBalances:Object.fromEntries(live.master.accounts.map(a=>[a.name,a.balance])),
    cardLiabilities:Object.fromEntries(live.master.cards.map(c=>[c.name,c.balance])),
    investments:live.master.investments.map(i=>({name:i.name,value:i.value,capital:i.capital}))
  };
}


function diagnoseMonoDev() {
  console.log('MONO DEV RC1: execution reached the diagnostic.');
  const ss=SpreadsheetApp.getActiveSpreadsheet();
  const props=PropertiesService.getScriptProperties();
  console.log(JSON.stringify({
    boundSpreadsheet:!!ss,
    correctDevTitle:ss?.getName()===MONO_DEV_NAME,
    expectedIdMatches:!!ss&&props.getProperty('MONO_DEV_EXPECTED_ID')===ss.getId(),
    registered:!!props.getProperty(MONO_DEV_WITNESS),
    schemaPropertySet:props.getProperty(MONO_INIT_KEY)===MONO_VERSION,
    demoSeeded:props.getProperty('MONO_DEV_SEEDED')===MONO_DEV_SEED_REVISION
  }));
}
