// MONO v0.8.4 | Deploy together with Index.html v0.8.4. Keep Code.gs unchanged.
function doGet() {
  const db = monoDb_();
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('MONO_DEV_SEEDED') !== MONO_DEV_SEED_REVISION) throw new Error('Run initializeMonoDev in the DEV editor first.');
  const key = ScriptApp.getScriptId() + ':' + db.getId();
  const scope = 'dev-v090-' + Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,key)
    .map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
  return HtmlService.createHtmlOutput(HtmlService.createHtmlOutputFromFile('Index').getContent().replace('MONO_STORAGE_SCOPE_07',scope)).setTitle(MONO_DEV_NAME).addMetaTag('viewport','width=device-width, initial-scale=1, viewport-fit=cover');
}
let monoConnectionCache082_=null, monoSyncActive082_=false;
function monoConnectionStatus() {
  if(monoSyncActive082_&&monoConnectionCache082_)return monoConnectionCache082_;
  const ss=monoDb_(), version=PropertiesService.getScriptProperties().getProperty(MONO_INIT_KEY);
  if(version!==MONO_VERSION) throw new Error('Run initializeDatabase first.');
  const names=Object.keys(MONO_SCHEMA);
  names.forEach(n=>{const sh=ss.getSheetByName(n);if(!sh||!monoHeaderMatches_(sh,MONO_SCHEMA[n].split(' ')))throw new Error('Schema check failed: '+n);});
  if(ss.getSpreadsheetTimeZone()!==MONO_TZ)throw new Error('Database timezone mismatch.');
  const today=Utilities.formatDate(new Date(),MONO_TZ,'yyyy-MM-dd');
  const result={version:version,tables:names.length,period:monoPeriodForDate_(today),today:today};if(monoSyncActive082_)monoConnectionCache082_=result;return result;
}
function monoSettingsOriginal07_(ss){const sh=ss.getSheetByName('Settings'), n=sh.getLastRow();return Object.fromEntries(n>1?sh.getRange(2,1,n-1,2).getValues().map(r=>[String(r[0]),String(r[1])]):[]);}
function monoSetting03_(ss,key,value){const sh=ss.getSheetByName('Settings'),n=sh.getLastRow(),keys=n>1?sh.getRange(2,1,n-1,1).getValues().flat().map(String):[],i=keys.indexOf(key);if(i>=0)sh.getRange(i+2,2).setValue(String(value));else sh.appendRow([key,String(value),'MONO v0.3 onboarding']);}
function monoDefault03_(today){return {name:'',theme:'system',start:today,accounts:[],cards:[],bills:[],pockets:[],investments:[],targets:{NEEDS:'',LIFESTYLE:'',SINKING:'',WEALTH:'',GIVING:''}};}
function monoSetupState(){const c=monoConnectionStatus(),s=monoSettings03_(monoDb_());let state={step:0,revision:0,draft:monoDefault03_(c.today)};if(s.onboarding_state_v03){state=JSON.parse(s.onboarding_state_v03);}return {connection:c,completed:true,step:state.step,revision:state.revision,draft:state.draft,committing:!!state.committing};}
function monoText03_(v,label,max,required){v=String(v==null?'':v).trim();if((required&&!v)||v.length>max||/^[=+\-@]/.test(v)||/[\x00-\x1f]/.test(v))throw new Error('Invalid '+label+'.');return v;}
function monoNum03_(v,label,min,max,optional){if(optional&&(v===''||v==null))return '';if(v===''||v==null||!Number.isFinite(Number(v))||Number(v)<min||Number(v)>max||!Number.isInteger(Number(v)))throw new Error('Invalid '+label+'.');return Number(v);}
function monoDate03_(v,label,optional){if(optional&&!v)return '';try{monoPeriodForDate_(v);}catch(e){throw new Error('Invalid '+label+'.');}return v;}
function monoEnum03_(v,values,label){if(!values.includes(v))throw new Error('Invalid '+label+'.');return v;}
function monoRows03_(v,fn){if(!Array.isArray(v)||v.length>30)throw new Error('Maximum 30 entries per section.');return v.map(fn);}
function monoValidate03_(d,step,today){
  if(!d||typeof d!=='object')throw new Error('Invalid setup data.');
  const o=monoDefault03_(today);
  if(step>=1){o.name=monoText03_(d.name,'display name',60,false);o.theme=monoEnum03_(d.theme,['system','light','dark'],'theme');}
  if(step>=2){o.start=monoDate03_(d.start,'opening date',false);if(o.start>today)throw new Error('Opening date cannot be in the future.');}
  if(step>=3){o.accounts=monoRows03_(d.accounts,r=>({name:monoText03_(r.name,'account name',60,true),type:monoEnum03_(r.type,['BANK','EWALLET','CASH'],'account type'),brand:monoEnum03_(r.brand,['BCA','Mandiri','Jago','BNI','BRI','BSI','blu','Jenius','GoPay','OVO','DANA','Other','Cash'],'brand'),balance:monoNum03_(r.balance,'opening balance',0,1e14,false)}));}
  if(step>=4){o.cards=monoRows03_(d.cards,r=>({name:monoText03_(r.name,'card name',60,true),brand:monoEnum03_(r.brand,['BCA','Mandiri','Jago','BNI','BRI','BSI','blu','Jenius','Other'],'brand'),balance:monoNum03_(r.balance,'outstanding',0,1e14,false),statement:monoNum03_(r.statement,'statement day',1,31,false),due:monoNum03_(r.due,'due day',1,31,false)}));}
  if(step>=5){o.bills=monoRows03_(d.bills,r=>({name:monoText03_(r.name,'bill name',60,true),amount:monoNum03_(r.amount,'bill amount',0,1e14,false),due:monoNum03_(r.due,'due day',1,31,false),account:monoNum03_(r.account,'bill account',0,o.accounts.length-1,true)}));}
  if(step>=6){o.pockets=monoRows03_(d.pockets,r=>({name:monoText03_(r.name,'pocket name',60,true),target:monoNum03_(r.target,'pocket target',1,1e14,false),monthly:monoNum03_(r.monthly,'monthly saving',0,1e14,false),date:monoDate03_(r.date,'target date',false),cycle:monoNum03_(r.cycle,'recurrence months',0,120,false),account:monoNum03_(r.account,'pocket account',0,o.accounts.length-1,true),balance:monoNum03_(r.balance,'pocket opening balance',0,1e14,false)}));const used={};o.pockets.forEach(r=>{if(r.date<o.start)throw new Error('Pocket target date is before opening date.');if(r.balance>0&&r.account==='')throw new Error('Select a funding account for existing pocket funds.');if(r.account!==''){used[r.account]=(used[r.account]||0)+r.balance;if(used[r.account]>o.accounts[r.account].balance)throw new Error('Pocket reservations exceed the wallet opening balance.');}});}
  if(step>=7){o.investments=monoRows03_(d.investments,r=>({name:monoText03_(r.name,'portfolio name',60,true),platform:monoText03_(r.platform,'platform',60,true),value:monoNum03_(r.value,'market value',0,1e14,false),capital:monoNum03_(r.capital,'invested capital',0,1e14,true),target:monoNum03_(r.target,'investment target',0,1e14,true)}));}
  if(step>=8){Object.keys(o.targets).forEach(k=>o.targets[k]=monoNum03_((d.targets||{})[k],'target '+k,0,100,true));const vals=Object.values(o.targets);if(vals.some(v=>v!=='')){if(vals.reduce((s,v)=>s+Number(v),0)!==100)throw new Error('Allocation targets must total 100%, or leave all blank.');Object.keys(o.targets).forEach(k=>{if(o.targets[k]==='')o.targets[k]=0;});}}
  return o;
}
function monoSaveSetup(payload){
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const ss=monoDb_(),current=monoSetupState();if(current.completed)return current;
    if(!payload||payload.revision!==current.revision)throw new Error('Setup changed on another device. Reload to continue.');
    const step=monoNum03_(payload.step,'step',0,9,false), checked=monoNum03_(payload.checked,'validated step',0,9,false);
    if(step>checked+1||checked>Math.max(current.step,1)||step>current.step+1)throw new Error('Invalid setup sequence.');
    if(current.committing)throw new Error('Setup is being finalized. Reload and retry Finish.');
    // Validate the completed prefix, preserve future draft sections when navigating back.
    const valid=monoValidate03_(payload.draft,checked,current.connection.today);
    const d=valid;const keys=['name','theme','start','accounts','cards','bills','pockets','investments','targets'];const threshold={name:1,theme:1,start:2,accounts:3,cards:4,bills:5,pockets:6,investments:7,targets:8};keys.forEach(k=>{if(threshold[k]>checked)d[k]=current.draft[k];});
    const state={step:step,revision:current.revision+1,draft:d};const json=JSON.stringify(state);if(json.length>45000)throw new Error('Setup data too large.');
    monoSetting03_(ss,'onboarding_state_v03',json);SpreadsheetApp.flush();return Object.assign({connection:current.connection,completed:false},state);
  }finally{lock.releaseLock();}
}
function monoFinishSetup(payload){
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    const ss=monoDb_(),current=monoSetupState();if(current.completed)return current;
    if(!payload||payload.revision!==current.revision||current.step!==9)throw new Error('Reload and finish all setup steps first.');
    const d=monoValidate03_(current.draft,9,current.connection.today), ts=Utilities.formatDate(new Date(),MONO_TZ,"yyyy-MM-dd'T'HH:mm:ss"), aid=i=>i===''?'':'ob_wallet_'+i;
    // Persist commit marker. Retry uses the same draft and IDs; never erase existing records.
    monoSetting03_(ss,'onboarding_state_v03',JSON.stringify({step:9,revision:current.revision,draft:d,committing:true}));SpreadsheetApp.flush();
    monoAppendMissing_(ss,'Accounts',d.accounts.map((r,i)=>[aid(i),r.name,r.type,'IDR',r.balance,d.start,true,'Brand: '+r.brand,ts,ts]).concat(d.cards.map((r,i)=>['ob_cc_'+i,r.name,'CREDIT_CARD','IDR',-r.balance,d.start,true,'Brand: '+r.brand,ts,ts]),d.investments.map((r,i)=>['ob_inv_'+i,r.platform+' · '+r.name,'INVESTMENT','IDR',r.value,d.start,true,'Opening market value',ts,ts])));
    monoAppendMissing_(ss,'Credit_Cards',d.cards.map((r,i)=>['ob_card_'+i,'ob_cc_'+i,r.statement,r.due,24,true,'Opening outstanding is in Accounts, not a new expense.']));
    monoAppendMissing_(ss,'Recurring_Bills',d.bills.map((r,i)=>['ob_bill_'+i,r.name,'',aid(r.account),r.amount,r.due,true,d.start,'','Category can be assigned later.']));
    monoAppendMissing_(ss,'Pockets',d.pockets.map((r,i)=>['ob_pocket_'+i,r.name,'SINKING',aid(r.account),r.cycle,r.cycle>0,true,'']));
    monoAppendMissing_(ss,'Pocket_Cycles',d.pockets.map((r,i)=>['ob_cycle_'+i,'ob_pocket_'+i,d.start,r.date,r.target,r.monthly,'ACTIVE']));
    monoAppendMissing_(ss,'Pocket_Movements',d.pockets.flatMap((r,i)=>r.balance>0?[['ob_movement_'+i,'ob_cycle_'+i,'',aid(r.account),d.start,'OPENING',r.balance]]:[]));
    monoAppendMissing_(ss,'Investment_Goals',d.investments.map((r,i)=>['ob_goal_'+i,r.name,'ob_inv_'+i,r.target,'',true,'']));
    monoAppendMissing_(ss,'Asset_Valuations',d.investments.map((r,i)=>['ob_value_'+i,'ob_inv_'+i,'ob_goal_'+i,d.start,r.value,r.capital,'MANUAL','Opening valuation',ts]));
    monoAppendMissing_(ss,'Budget_Targets',Object.entries(d.targets).filter(([k,v])=>v!=='').map(([k,v])=>['ob_budget_'+k,'DEFAULT',k,'',v,'',true]));
    monoSetting03_(ss,'display_name',d.name);monoSetting03_(ss,'theme',d.theme);monoSetting03_(ss,'opening_date',d.start);
    const state={step:9,revision:current.revision+1,draft:d};monoSetting03_(ss,'onboarding_state_v03',JSON.stringify(state));SpreadsheetApp.flush();monoSetting03_(ss,'onboarding_completed','true');SpreadsheetApp.flush();
    return Object.assign({connection:current.connection,completed:true},state);
  }finally{lock.releaseLock();}
}

// v0.3.1 — opening master management. No transaction engine yet.
function monoRowsOriginal07_(ss,name){const sh=ss.getSheetByName(name),n=sh.getLastRow();return n<2?[]:sh.getRange(2,1,n-1,sh.getLastColumn()).getValues().map(row=>row.map(v=>v instanceof Date?Utilities.formatDate(v,MONO_TZ,'yyyy-MM-dd'):v)).filter(r=>r[0]!=='');}
function monoActive031_(v){return v===true||String(v).toLowerCase()==='true';}
function monoMaster031_(ss,includeInactivePockets=false){
 const accounts=monoRows031_(ss,'Accounts').filter(r=>monoActive031_(r[6])), bank=accounts.filter(r=>['BANK','EWALLET','CASH'].includes(r[2])), idx=id=>{const i=bank.findIndex(r=>r[0]===id);return i<0?'':i;}, brand=r=>String(r[7]).replace(/^Brand: /,'');
 const cycles=monoRows031_(ss,'Pocket_Cycles'),mov=monoRows031_(ss,'Pocket_Movements'),vals=monoRows031_(ss,'Asset_Valuations'), budgets=monoRows031_(ss,'Project_Budgets');
 const byId=id=>accounts.find(r=>r[0]===id);
 return {accounts:bank.map(r=>({id:r[0],name:r[1],type:r[2],brand:brand(r),balance:Number(r[4]),date:r[5]})),cards:monoRows031_(ss,'Credit_Cards').filter(r=>monoActive031_(r[5])&&byId(r[1])).map(r=>{const a=byId(r[1]);return {id:r[0],name:a[1],brand:brand(a),date:a[5],balance:-Number(a[4]),statement:r[2],due:r[3]};}),bills:monoRows031_(ss,'Recurring_Bills').filter(r=>monoActive031_(r[6])).map(r=>({id:r[0],name:r[1],amount:r[4],due:r[5],category:r[2],start:r[7],end:r[8],account:idx(r[3])})),pockets:monoRows031_(ss,'Pockets').filter(r=>includeInactivePockets||monoActive031_(r[6])).flatMap(r=>{const c=cycles.find(c=>c[1]===r[0]&&c[6]==='ACTIVE');return c?[{id:r[0],name:r[1],cycle:r[4],account:idx(r[3]),target:c[4],monthly:c[5],date:c[3],balance:mov.filter(m=>m[1]===c[0]).reduce((s,m)=>s+Number(m[6]||0),0)}]:[];}),investments:monoRows031_(ss,'Investment_Goals').filter(r=>monoActive031_(r[5])&&byId(r[2])).map(r=>{const a=byId(r[2]),v=vals.filter(v=>v[2]===r[0]).sort((x,y)=>String(y[3]).localeCompare(String(x[3]))||String(y[8]).localeCompare(String(x[8])))[0];return {id:r[0],name:r[1],platform:String(a[1]).split(' · ')[0],value:v?Number(v[4]):Number(a[4]),capital:v?v[5]:'',target:r[3]};}),projects:monoRows031_(ss,'Projects').filter(r=>!(r[0]==='japan_2027'&&r[9]==='Budget and funding to be entered in onboarding.')).map(r=>({id:r[0],name:r[1],type:r[2],start:r[3],end:r[4],currency:r[6],pocket:r[7],status:r[8],budget:budgets.filter(b=>b[1]===r[0]).reduce((s,b)=>s+Number(b[3]||0),0)}))};
}
function monoReadMaster(){const state=monoSetupState();if(!state.completed)throw new Error('Complete onboarding first.');return monoMaster031_(monoDb_());}
function monoAddMaster(payload){const lock=LockService.getScriptLock();lock.waitLock(30000);try{
 const ss=monoDb_(),state=monoSetupState();if(!state.completed)throw new Error('Complete onboarding first.');if(!payload||!/^m_[a-z0-9]{16,64}$/.test(payload.requestId))throw new Error('Invalid request.');
 const type=monoEnum03_(payload.type,['accounts','cards','bills','pockets','investments','projects'],'type'), r=payload.row||{}, id=payload.requestId,today=payload.created?monoDate03_(payload.created,'creation date',false):state.connection.today, ts=Utilities.formatDate(new Date(),MONO_TZ,"yyyy-MM-dd'T'HH:mm:ss"),master=monoMaster031_(ss), name=monoText03_(r.name,'name',60,true),num=(v,l,min=0,max=1e14,opt=false)=>monoNum03_(v,l,min,max,opt),brand=()=>monoEnum03_(r.brand,['BCA','Mandiri','Jago','BNI','BRI','BSI','blu','Jenius','GoPay','OVO','DANA','Other','Cash'],'brand'), wallet=()=>{if(!r.account)return '';if(!master.accounts.some(a=>a.id===r.account))throw new Error('Unknown funding wallet.');return r.account;}, append=(table,rows)=>monoAppendMissing_(ss,table,rows);
 if(today>state.connection.today)throw new Error('Future creation date.');
 if(type==='accounts'){append('Accounts',[[id,name,monoEnum03_(r.type,['BANK','EWALLET','CASH'],'account type'),'IDR',num(r.balance,'opening balance'),today,true,'Brand: '+brand(),ts,ts]]);}
 if(type==='cards'){const bal=num(r.balance,'outstanding'),statement=num(r.statement,'statement day',1,31),due=num(r.due,'due day',1,31),b=brand();append('Accounts',[[id+'_acct',name,'CREDIT_CARD','IDR',-bal,today,true,'Brand: '+b,ts,ts]]);append('Credit_Cards',[[id,id+'_acct',statement,due,24,true,'Opening outstanding; not an expense.']]);}
 if(type==='bills'){const cat=String(r.category||'');if(cat&&!monoRows031_(ss,'Categories').some(c=>c[0]===cat&&c[1]==='PERSONAL'&&c[5]==='EXPENSE'&&monoActive031_(c[7])))throw new Error('Invalid bill category.');append('Recurring_Bills',[[id,name,cat,wallet(),num(r.amount,'expected amount'),num(r.due,'due day',1,31),true,today,'','Category can be assigned later.']]);}
 if(type==='pockets'){const a=wallet(),bal=num(r.balance,'reserved balance'),target=num(r.target||0,'target',0),monthly=num(r.monthly||0,'monthly contribution'),date=monoDate03_(r.date,'target date',true),cycle=num(r.cycle||0,'recurrence months',0,120);if(date&&date<today)throw new Error('Target date cannot be in the past.');if(bal&&!a)throw new Error('Choose a wallet for reserved money.');if(a){const lm=monoLiveCalc_(ss,monoRawLive_(ss)).master,acc=lm.accounts.find(x=>x.id===a),used=lm.pockets.filter(p=>p.id!==id&&p.accountId===a).reduce((s,p)=>s+p.balance,0);if(used+bal>acc.balance)throw new Error('Pocket reservations exceed wallet balance.');}append('Pockets',[[id,name,'SINKING',a,cycle,cycle>0,true,'']]);append('Pocket_Cycles',[[id+'_cycle',id,today,date,target,monthly,'ACTIVE']]);if(bal)append('Pocket_Movements',[[id+'_opening',id+'_cycle','',a,today,'OPENING',bal]]);}
 if(type==='investments'){const platform=monoText03_(r.platform,'platform',60,true),value=num(r.value,'market value'),capital=num(r.capital,'capital',0,1e14,true),target=num(r.target,'target',0,1e14,true);append('Accounts',[[id+'_acct',platform+' · '+name,'INVESTMENT','IDR',value,today,true,'Opening market value',ts,ts]]);append('Investment_Goals',[[id,name,id+'_acct',target,'',true,'']]);append('Asset_Valuations',[[id+'_value',id+'_acct',id,today,value,capital,'MANUAL','Opening valuation',ts]]);}
 if(type==='projects'){const start=monoDate03_(r.start,'start date',false),end=monoDate03_(r.end,'end date',false),currency=monoEnum03_(r.currency,['IDR','JPY','USD','SGD','EUR','MYR','THB','AUD','GBP'],'currency'),kind=monoEnum03_(r.type,['TRAVEL','OTHER'],'project type'),budget=num(r.budget,'budget'),pocket=String(r.pocket||'');if(end<start)throw new Error('End date must be on or after start date.');if(pocket&&!master.pockets.some(p=>p.id===pocket))throw new Error('Unknown pocket.');append('Projects',[[id,name,kind,start,end,'IDR',currency,pocket,'PLANNING','']]);const cats=kind==='TRAVEL'?['Flights','Accommodation','Transportation','Food & Beverage','Shopping','Attractions','Other','Unallocated']:['Materials','Services','Other','Unallocated'];append('Categories',cats.map((n,i)=>[id+'_cat_'+i,'PROJECT',id,'',n,'EXPENSE','PROJECT',true,i+1]));if(budget)append('Project_Budgets',[[id+'_budget',id,id+'_cat_'+(cats.length-1),budget,false]]);}
 SpreadsheetApp.flush();return monoSyncActive082_?null:monoMaster031_(ss);
 }finally{lock.releaseLock();}}
function monoResetOpening(){throw new Error('Reset is disabled. Use Financial Starting Point.');}

function monoProject032_(ss,id){
 const p=monoMaster031_(ss).projects.find(x=>x.id===id);if(!p)throw new Error('Project not found.');
 const cats=monoRows031_(ss,'Categories').filter(r=>r[1]==='PROJECT'&&r[2]===id&&monoActive031_(r[7]));
 const budgets=monoRows031_(ss,'Project_Budgets').filter(r=>r[1]===id);
 const lines=cats.map(c=>{const b=budgets.filter(r=>r[2]===c[0]);if(b.length>1)throw new Error('Duplicate category budget: '+c[4]);return {id:c[0],name:c[4],amount:b.length?Number(b[0][3]||0):0,daily:b.length?monoActive031_(b[0][4]):false};});
 if(budgets.some(b=>!lines.some(c=>c.id===b[2])))throw new Error('A budget references a missing or inactive category. Check spreadsheet.');
 const result={project:p,lines:lines};result.revision=JSON.stringify(result);return result;
}
function monoReadProject(payload){if(!monoSetupState().completed)throw new Error('Complete onboarding first.');return monoProject032_(monoDb_(),String(payload.id||''));}
function monoSaveProject(payload){const lock=LockService.getScriptLock();lock.waitLock(30000);try{
 const ss=monoDb_();if(!monoSetupState().completed)throw new Error('Complete onboarding first.');const id=String(payload.id||''),old=monoProject032_(ss,id);if(payload.revision!==old.revision)throw new Error('Project changed on another device. Reopen before saving.');
 const r=payload.project||{}, name=monoText03_(r.name,'name',60,true),start=monoDate03_(r.start,'start date',false),end=monoDate03_(r.end,'end date',false),currency=monoEnum03_(r.currency,['IDR','JPY','USD','SGD','EUR','MYR','THB','AUD','GBP'],'currency'),status=monoEnum03_(r.status,['PLANNING','ACTIVE','COMPLETED'],'status'),pocket=String(r.pocket||''),total=monoNum03_(r.budget,'total budget',0,1e14,false);
 if(end<start)throw new Error('End date must be on or after start date.');if(pocket&&!monoMaster031_(ss).pockets.some(p=>p.id===pocket))throw new Error('Unknown pocket.');
 if(!Array.isArray(payload.lines)||payload.lines.length>80)throw new Error('Maximum 80 category lines.');
 const prev=old.lines.filter(x=>String(x.name).toLowerCase()!=='unallocated'), reserve=old.lines.find(x=>String(x.name).toLowerCase()==='unallocated');
 const seen=new Set(),names=new Set(['unallocated']);const lines=payload.lines.map(x=>{const cid=String(x.id||''),n=monoText03_(x.name,'category name',60,true),lower=n.toLowerCase();if(names.has(lower))throw new Error('Duplicate or reserved category name: '+n);names.add(lower);if(cid&&(!prev.some(c=>c.id===cid)||seen.has(cid)))throw new Error('Invalid category.');if(cid)seen.add(cid);return {id:cid||id+'_cat_'+Utilities.getUuid().replace(/-/g,''),isNew:!cid,name:n,amount:monoNum03_(x.amount,'category budget',0,1e14,false),daily: x.daily===true};});
 if(prev.some(c=>!seen.has(c.id)))throw new Error('Existing categories cannot be removed; set budget to zero instead.');const assigned=lines.reduce((a,b)=>a+b.amount,0);if(assigned>total)throw new Error('Category budgets exceed total budget.');
 lines.push({id:reserve?reserve.id:id+'_unallocated',isNew:!reserve,name:'Unallocated',amount:total-assigned,daily:false});
 const projectSheet=ss.getSheetByName('Projects'), categorySheet=ss.getSheetByName('Categories'),budgetSheet=ss.getSheetByName('Project_Budgets');
 const findRow=(sh,key,col=1)=>{const n=sh.getLastRow();if(n<2)return 0;const i=sh.getRange(2,col,n-1,1).getValues().findIndex(v=>String(v[0])===String(key));return i<0?0:i+2;};
 const projectRow=findRow(projectSheet,id),existingBudgets=monoRows031_(ss,'Project_Budgets').filter(x=>x[1]===id);
 // Preserve category IDs and budget row IDs; update only this project's planning data.
 lines.forEach((c,i)=>{if(c.isNew)categorySheet.appendRow([c.id,'PROJECT',id,'',c.name,'EXPENSE','PROJECT',true,i+1]);else categorySheet.getRange(findRow(categorySheet,c.id),5).setValue(c.name);const b=existingBudgets.find(x=>x[2]===c.id);if(b)budgetSheet.getRange(findRow(budgetSheet,b[0]),4,1,2).setValues([[c.amount,c.daily]]);else budgetSheet.appendRow([id+'_budget_'+Utilities.getUuid().replace(/-/g,''),id,c.id,c.amount,c.daily]);});
 projectSheet.getRange(projectRow,2,1,8).setValues([[name,old.project.type,start,end,'IDR',currency,pocket,status]]);SpreadsheetApp.flush();return {detail:monoProject032_(ss,id),master:monoMaster031_(ss)};
 }finally{lock.releaseLock();}}

// Consolidated beta — transactions are append-only revisions. A POSTED row is the commit record.
function monoUidLive_(){return 'm_'+Utilities.getUuid().replace(/-/g,'');}
function monoNowLive_(){return Utilities.formatDate(new Date(),MONO_TZ,"yyyy-MM-dd'T'HH:mm:ss");}
// Called under the script lock. Advance across both streams without changing old rows.
function monoInvestmentStamp090_(ss,raw,account,date){
 const history=monoRows031_(ss,'Asset_Valuations').filter(v=>v[1]===account&&String(v[3])===date).map(v=>v[8]);
 for(const t of raw)if(t.type==='INVEST'&&t.to===account&&t.date===date)history.push(t.createdAt);
 let next=Date.now();
 for(const value of history){
  const prior=Date.parse(String(value)+'+07:00');
  if(Number.isFinite(prior))next=Math.max(next,prior+1);
 }
 const time=new Date(next);
 return Utilities.formatDate(time,MONO_TZ,"yyyy-MM-dd'T'HH:mm:ss")+'.'+String(time.getUTCMilliseconds()).padStart(3,'0');
}

function monoPutLive_(ss,table,id,row){const sh=ss.getSheetByName(table),n=sh.getLastRow();const i=n>1?sh.getRange(2,1,n-1,1).getValues().findIndex(r=>String(r[0])===String(id)):-1;if(i<0)throw new Error('Record not found: '+table);sh.getRange(i+2,1,1,row.length).setValues([row]);}
function monoRawLive_(ss){return monoRows031_(ss,'Transactions').map(r=>{if(r[11]!=='POSTED'&&r[11]!=='VOID')throw new Error('Unsupported transaction status. No data changed.');let m;try{m=JSON.parse(r[16]||'{}');}catch(e){throw new Error('Unreadable transaction '+r[0]);}if(m.engine!=='live1')throw new Error('Unsupported transaction format. No data changed.');return {id:r[0],date:r[1],period:r[2],project:r[3],type:r[4],name:r[5],createdAt:r[13],currency:r[6],amount:r[7],rate:r[8],idr:r[9],status:r[11],replaces:r[15],...m};});}
function monoEffectiveLive_(raw){const replaced=new Set(raw.map(x=>x.replaces).filter(Boolean));return raw.filter(x=>!replaced.has(x.id)&&x.status==='POSTED');}
function monoLiveCalc_(ss,raw){const owned=!monoReadCache07_;if(owned)monoReadCache07_={};try{return monoLiveCalcCore082_(ss,raw);}finally{if(owned)monoReadCache07_=null;}}
function monoLiveCalcCore082_(ss,raw){const master=monoMaster031_(ss,true), accounts=monoRows031_(ss,'Accounts'), cards=monoRows031_(ss,'Credit_Cards'), base=Object.fromEntries(accounts.map(r=>[r[0],Number(r[4]||0)])), balances={...base};const pocket=Object.fromEntries(master.pockets.map(p=>[p.id,p.balance])),pocketAccount=Object.fromEntries(monoRows031_(ss,'Pockets').map(r=>[r[0],r[3]]));const effective=monoEffectiveLive_(raw).map(({txRequest085,...t})=>t), bills={},settled={},allocated={};const cardAccount=Object.fromEntries(cards.map(r=>[r[0],r[1]]));const purchaseMap={};const opening=Object.fromEntries(cards.map(r=>[r[0],Math.max(0,-Number(base[r[1]]||0))]));
 function add(id,n){if(!(id in balances))throw new Error('Account missing: '+id);balances[id]+=n;}
 effective.forEach(t=>{const n=Number(t.idr);if(t.type==='EXPENSE'||t.type==='BILL'){if(!t.historical)add(t.account,-n);if(t.card)purchaseMap[t.id]={id:t.id,card:t.card,amount:n,name:t.name,date:t.date,project:t.project};if(t.bill){const k=t.bill+'|'+t.period;if(bills[k])throw new Error('Bill already paid in this period.');bills[k]=t.id;}if(t.pocket){if(!(t.pocket in pocket))throw new Error('Pocket missing.');pocket[t.pocket]-=n;}}
 if(t.type==='INCOME'&&!t.historical)add(t.account,n);
 if((t.type==='TRANSFER'||t.type==='INVEST')&&!t.historical){add(t.account,-n);add(t.to,n);}
 if(t.type==='POCKET_ADD'||t.type==='POCKET_RELEASE'){if(!(t.pocket in pocket))throw new Error('Pocket missing.');if(!t.historical)pocket[t.pocket]+=(t.type==='POCKET_ADD'?n:-n);const k=t.period+'|'+t.type;allocated[k]=(allocated[k]||0)+n;}
 if(t.type==='CC_PAYMENT'){add(t.account,-n);add(t.to,n);settled[t.purchase]=(settled[t.purchase]||0)+n;}
 });
 for(const [id,n] of Object.entries(settled)){if(id.startsWith('opening:')){if(n>(opening[id.slice(8)]||0))throw new Error('Opening card repayment exceeds outstanding.');}else if(!purchaseMap[id]||n>purchaseMap[id].amount)throw new Error('Repayment exceeds purchase balance, or purchase was removed.');}
 const reserves={};for(const [id,n] of Object.entries(pocket)){if(n<0)throw new Error('Pocket balance cannot be negative.');const a=pocketAccount[id];if(n&&!a)throw new Error('Pocket needs a linked wallet.');if(a)reserves[a]=(reserves[a]||0)+n;}
 for(const r of accounts){if(['BANK','EWALLET','CASH'].includes(r[2])&&balances[r[0]]< (reserves[r[0]]||0))throw new Error('Insufficient unreserved wallet funds: '+r[1]);if(r[2]==='CREDIT_CARD'&&balances[r[0]]>0)throw new Error('Credit card overpayment is not supported.');}
 const purchases=Object.values(purchaseMap).map(t=>({...t,remaining:t.amount-(settled[t.id]||0)})).concat(cards.filter(r=>opening[r[0]]>0).map(r=>({id:'opening:'+r[0],card:r[0],name:'Opening outstanding',date:'',amount:opening[r[0]],remaining:opening[r[0]]-(settled['opening:'+r[0]]||0)})));
 master.accounts.forEach(a=>{a.opening=a.balance;a.balance=balances[a.id];a.reserved=reserves[a.id]||0;});master.cards.forEach(c=>{c.account=cardAccount[c.id];c.balance=-balances[c.account];});master.pockets.forEach(p=>{p.balance=pocket[p.id];p.accountId=pocketAccount[p.id]||'';});master.investments.forEach(i=>{const g=monoRows031_(ss,'Investment_Goals').find(r=>r[0]===i.id);i.accountId=g[2];const v=monoRows031_(ss,'Asset_Valuations').filter(r=>r[2]===i.id).sort((a,b)=>String(b[3]).localeCompare(String(a[3]))||String(b[8]).localeCompare(String(a[8])))[0];i.valuationDate=v?v[3]:'';i.valuations=monoRows031_(ss,'Asset_Valuations').filter(r=>r[2]===i.id).map(r=>({date:String(r[3]),value:Number(r[4]),capital:r[5]===''?'':Number(r[5]),createdAt:String(r[8])})).sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt.localeCompare(b.createdAt));const added=effective.filter(t=>t.type==='INVEST'&&!t.historical&&t.to===i.accountId&&(!v||t.date>v[3]||(t.date===v[3]&&String(t.createdAt)>String(v[8])))).reduce((s,t)=>s+t.idr,0);i.value=Number(i.value)+added;if(i.capital!==''&&i.capital!=null)i.capital=Number(i.capital)+added;});
 const covers=monoSettings03_(ss);master.projects.forEach(p=>p.cover=covers['cover_'+p.id]||'');const categories=monoRows031_(ss,'Categories').filter(r=>r[1]==='PERSONAL'||monoActive031_(r[7])).map(r=>({id:r[0],scope:r[1],project:r[2],parent:r[3],name:r[4],type:r[5],group:r[6],active:monoActive031_(r[7])}));const categoryMap=Object.fromEntries(categories.map(c=>[c.id,c]));effective.forEach(t=>{if(categoryMap[t.category])t.group=categoryMap[t.category].group;});const tags=monoRows031_(ss,'Tags').map(r=>({id:r[0],name:r[1],group:r[2],active:monoActive031_(r[3])}));const targets=Object.fromEntries(monoRows031_(ss,'Budget_Targets').filter(r=>r[1]==='DEFAULT'&&monoActive031_(r[6])&&!r[3]).map(r=>[r[2],Number(r[4])]));const inactivePocketIds=new Set(monoRows031_(ss,'Pockets').filter(r=>!monoActive031_(r[6])).map(r=>r[0]));const archivedPockets=master.pockets.filter(p=>inactivePocketIds.has(p.id));if(archivedPockets.some(p=>p.balance!==0))throw new Error('Archived pocket must have zero balance. Restore it before changing financial history.');master.pockets=master.pockets.filter(p=>!inactivePocketIds.has(p.id));return {master,archivedPockets,transactions:effective,categories,tags,targets,purchases,bills,allocated,closedPeriods:monoRows031_(ss,'Financial_Periods').filter(r=>r[3]==='CLOSED').map(r=>String(r[0])),categoryBudgets083:monoCategoryBudgets083_(ss),projectLines083:monoProjectLines083_(ss),starting:monoBaseline07_(ss).date||monoSettings03_(ss).opening_date||Utilities.formatDate(new Date(),MONO_TZ,'yyyy-MM-dd'),period:monoPeriodForDate_(Utilities.formatDate(new Date(),MONO_TZ,'yyyy-MM-dd'))};}
function monoReadLive(){if(!monoSetupState().completed)throw new Error('Complete onboarding first.');const ss=monoDb_();return monoLiveCalc_(ss,monoRawLive_(ss));}
// The request signature stays in the existing transaction notes after in-place edits.
function monoTxIntent085_(p, name) {
 const currency=String(p.currency||'IDR');
 return [p.type,String(p.date||''),String(p.account||''),String(p.to||''),String(p.project||''),
  String(p.category||''),currency,Number(p.amount),currency==='IDR'?1:Number(p.rate),
  p.historical===true,String(name??p.name??'').trim(),
  [...new Set(Array.isArray(p.tags)?p.tags.map(String):[])].sort(),
  String(p.pocket||''),String(p.bill||''),String(p.purchase||''),String(p.replaces||''),
  p.void===true||p.status==='VOID'];
}
function monoTxRequest085_(p) {
 // Transport flags and fields derived by the server are not part of the request.
 const intent=monoTxIntent085_({...p,status:''});
 return JSON.stringify([...intent,p.replaces?'':String(p.recordedAt||'')]);
}
function monoTxSameEffect085_(row,p) {
 return JSON.stringify(monoTxIntent085_(row))===
  JSON.stringify(monoTxIntent085_({...p,status:''},p.name||row.name));
}
function monoTxMatches085_(row,p) {
 if(row.txRequest085!==undefined)return row.txRequest085===monoTxRequest085_(p);
 // Old rows have no request signature. A matching stored effect can be reconciled
 // without writing it again. Changed or unprovable financial fields require review.
 return monoTxSameEffect085_(row,p)&&(!p.recordedAt||p.replaces||
  !row.recordedAt||String(p.recordedAt)===String(row.recordedAt));
}
function monoTxStopped085_(ss) {
 return new Map(monoRowsOriginal07_(ss,'Audit_Log').filter(r=>r[2]==='TX_RECOVERY_085'&&
  r[4]==='STOP').map(r=>[String(r[3]),JSON.parse(r[6]).message]));
}
function monoTxStop085_(ss,id,message) {
 monoAppendMissing_(ss,'Audit_Log',[['tx-recovery:'+id,monoNowLive_(),'TX_RECOVERY_085',id,
  'STOP','',JSON.stringify({message})]]);
 SpreadsheetApp.flush();
}
function monoTxReceipt085_(p,raw,live,stopped) {
 const row=raw.find(t=>t.id===p.id);
 if(!row)return stopped.has(p.id)?{id:p.id,state:'rejected',message:stopped.get(p.id)}:
  {id:p.id,state:'missing'};
 if(!monoTxMatches085_(row,p))return {id:p.id,state:'conflict',message:'Request ID belongs to a different transaction intent.'};
 const effective=p.void===true?
  row.status==='VOID'&&!live.transactions.some(t=>t.id===p.replaces):
  live.transactions.some(t=>t.id===p.id&&monoTxSameEffect085_(t,p));
 return {id:p.id,state:effective?'confirmed':'superseded',live};
}
// A read that finds no row does not prove an earlier invocation cannot still arrive.
// Explicit rejection discard can fence a queued create under the same script lock.
function monoCheckTxRecovery085(payload) {
 const p=payload?.p;
 if(!p||!/^m_[a-z0-9]{16,64}$/.test(p.id)||payload.cancel&&(p.replaces||p.void))throw new Error('Invalid recovery request.');
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  monoReadCache07_={};
  const ss=monoDb_(),raw=monoRawLive_(ss),live=monoLiveCalc_(ss,raw),stopped=monoTxStopped085_(ss);
  const receipt=monoTxReceipt085_(p,raw,live,stopped);
  if(payload.cancel&&receipt.state==='missing'){
   const message='Cancelled before posting. This request ID cannot be submitted again.';
   monoTxStop085_(ss,p.id,message);
   return {id:p.id,state:'rejected',message};
  }
  return receipt;
 }finally{monoReadCache07_=null;lock.releaseLock();}
}
// The versioned write endpoints are absent on older servers, even after a stale preflight.
function monoRecoveryCapabilities086(){return {recovery:86};}
function monoSaveRecovery086(p){return monoSaveLive({...p,recovery085:true});}
function monoSyncRecovery086(payload){return monoSync082(payload);}
function monoQueueItem086_(q){
 return !!q&&/^m_[a-z0-9]{16,64}$/.test(q.qid)&&q.p&&typeof q.p==='object'&&!Array.isArray(q.p)&&
  (q.method!=='monoSaveLive'||q.qid===q.p.id);
}
function monoQueueIntent086_(p){
 return JSON.stringify([String(p.id),String(p.expected||''),p.void===true,monoOrdSig083_(p.next||{})]);
}
function monoQueueProof086_(ss,q){
 const r=monoRowsOriginal07_(ss,'Audit_Log').find(r=>r[2]==='QUEUE_RECOVERY_086'&&r[3]===q.qid);
 return r?{state:r[4],...JSON.parse(r[6])}:null;
}
function monoQueueProofWrite086_(ss,q,state,message=''){
 monoAppendMissing_(ss,'Audit_Log',[['queue-recovery:'+q.qid,monoNowLive_(),'QUEUE_RECOVERY_086',
  q.qid,state,'',JSON.stringify({intent:monoQueueIntent086_(q.p),message})]]);
 SpreadsheetApp.flush();
}
function monoCheckQueueRecovery086({item:q,held=false}){
 if(!monoQueueItem086_(q))throw new Error('Invalid queue recovery request.');
 if(q.method==='monoSaveLive'&&!q.p.replaces&&!q.p.void){
  const receipt=monoCheckTxRecovery085({p:q.p,cancel:true});
  if(receipt.state==='rejected')receipt.live=monoBoot07().live;
  return receipt;
 }
 if(q.method!=='monoEditOrdinary083')return {id:q.qid,state:'uncertain',message:'No definitive rejection record for this operation.'};
 const lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  monoReadCache07_={};
  const ss=monoDb_();
  let proof=monoQueueProof086_(ss,q);
  // Protected requests must acquire this same lock before writing START.
  if(held===true&&q.p.recovery086===true&&!proof&&
   !monoRowsOriginal07_(ss,'Audit_Log').some(r=>r[2]==='SYNC08'&&r[3]===q.qid&&r[4]==='ACK')){
   monoQueueProofWrite086_(ss,q,'STOP','Dependent correction cancelled before posting.');
   proof=monoQueueProof086_(ss,q);
  }
  if(proof?.state!=='STOP'||proof.intent!==monoQueueIntent086_(q.p)){
   return {id:q.qid,state:'uncertain',message:'No definitive rejection record. The correction may have started.'};
  }
  return {id:q.qid,state:'rejected',message:proof.message,live:monoLiveCalc_(ss,monoRawLive_(ss))};
 }finally{monoReadCache07_=null;lock.releaseLock();}
}
function monoBuildTx07_(ss,state,raw,cur,p){if(!p||!/^m_[a-z0-9]{16,64}$/.test(p.id))throw new Error('Invalid request ID.');const previous=raw.find(t=>t.id===p.id);if(previous){if(!monoTxMatches085_(previous,p))throw new Error('Request ID belongs to a different transaction intent.');return null;}const old=p.replaces?cur.transactions.find(t=>t.id===p.replaces):null;if(p.replaces&&!old)throw new Error('Transaction changed. Refresh and try again.');if(old&&old.type==='INVEST'&&!old.historical&&monoRows031_(ss,'Asset_Valuations').some(v=>v[1]===old.to&&(String(v[3])>old.date||String(v[3])===old.date&&String(v[8])>=String(old.createdAt))))throw new Error('This contribution is already reflected in a valuation. Correct the valuation and cash separately.');const date=monoDate03_(p.date,'date',false);if(date>state.connection.today)throw new Error('Future date not allowed.');const period=monoPeriodForDate_(date).period_id;if(monoRows031_(ss,'Financial_Periods').some(r=>r[0]===period&&r[3]==='CLOSED'))throw new Error('Period is closed.');if(old&&monoRows031_(ss,'Financial_Periods').some(r=>r[0]===old.period&&r[3]==='CLOSED'))throw new Error('Original period is closed.');
 const historical=p.historical===true;const kind=monoEnum03_(p.type,['EXPENSE','INCOME','TRANSFER','BILL','CC_PAYMENT','POCKET_ADD','POCKET_RELEASE','INVEST'],'transaction type');const voided=p.void===true;if(voided&&!old)throw new Error('No transaction to remove.');const currency=monoEnum03_(p.currency||'IDR',['IDR','JPY','USD','SGD','EUR','MYR','THB','AUD','GBP'],'currency');const amount=monoNum03_(p.amount,'amount',1,1e14,false);const rate=currency==='IDR'?1:Number(p.rate);if(!Number.isFinite(rate)||rate<=0||rate>1e8)throw new Error('Invalid exchange rate.');const idr=Math.round(amount*rate);if(idr<1||idr>1e14)throw new Error('Invalid IDR equivalent.');if(currency!=='IDR'&&kind!=='EXPENSE')throw new Error('Foreign currency is supported for expenses only.');
 const accRows=monoRows031_(ss,'Accounts'), accountId=String(p.account||''),account=accRows.find(r=>r[0]===accountId&&monoActive031_(r[6])), isBank=r=>r&&['BANK','EWALLET','CASH'].includes(r[2]);const card=cur.master.cards.find(c=>c.account===accountId), project=String(p.project||''), pocket=String(p.pocket||''), to=String(p.to||''), cat=String(p.category||''), bill=String(p.bill||''), purchase=String(p.purchase||'');const category=cur.categories.find(c=>c.id===cat);const pn=cur.master.pockets.find(x=>x.id===pocket);const pr=cur.master.projects.find(x=>x.id===project);if(!voided&&currency!=='IDR'&&(!pr||pr.type!=='TRAVEL')&&!(old&&old.currency===currency&&old.project===project))throw new Error('Foreign currency is reserved for travel projects.');const bn=cur.master.bills.find(x=>x.id===bill);const target=accRows.find(r=>r[0]===to&&monoActive031_(r[6]));const tags=Array.isArray(p.tags)?[...new Set(p.tags.map(String))]:[];if(tags.some(t=>!cur.tags.some(x=>x.id===t&&(x.active||old?.tags.includes(t)))))throw new Error('Unknown or archived context.');if(!voided){if(historical&&project&&kind==='EXPENSE'){if(accountId||pocket||bill||purchase)throw new Error('Budget-only project record must not affect wallets or pockets.');}else if(historical&&['TRANSFER','POCKET_ADD','POCKET_RELEASE'].includes(kind)){if(!isBank(account)||project||bill||purchase||cat||date>String(monoBaseline07_(ss).date||monoSettings03_(ss).opening_date||state.connection.today))throw new Error('Historical allocation requires a source wallet and date on or before Financial Starting Point.');}else if(historical&&kind==='INVEST'){const inv=cur.master.investments.find(i=>i.accountId===to);if(!isBank(account)||!target||target[2]!=='INVESTMENT'||!inv||!inv.valuationDate||date>String(inv.valuationDate)||pocket||project||bill||purchase||cat)throw new Error('Historical investment requires a source wallet, investment and date on or before its recorded valuation. Both balances must already include this purchase.');}else if(historical){if(!['EXPENSE','INCOME'].includes(kind)||pocket||accountId||bill||purchase||date>String(monoBaseline07_(ss).date||monoSettings03_(ss).opening_date||state.connection.today))throw new Error('Historical income/expense must already be reflected in the starting balance; use a date on or before the starting date, without wallet or pocket.');}if(!historical&&(!account||date<String(account[5])))throw new Error('Choose an account and date on or after its opening date.');if(project&&(!pr||pr.status==='COMPLETED'||kind!=='EXPENSE'))throw new Error('Select an open project for an expense.');if(['EXPENSE','INCOME','BILL'].includes(kind)){if(!category||(category.active===false&&old?.category!==cat)||category.type!==(kind==='INCOME'?'INCOME':'EXPENSE')||String(category.project||'')!==project)throw new Error('Choose a valid category.');}if(kind==='EXPENSE'&&!historical&&!isBank(account)&&!card)throw new Error('Select wallet or credit card.');if(kind!=='EXPENSE'&&!historical&&!isBank(account))throw new Error('Select a bank, cash or e-wallet account.');if(pocket){if(!pn||!pn.accountId||!['EXPENSE','POCKET_ADD','POCKET_RELEASE'].includes(kind))throw new Error('Invalid pocket.');if(accountId!==pn.accountId&&!card)throw new Error('Use the pocket’s linked wallet.');if(project&&pr.pocket!==pocket)throw new Error('Choose the project’s linked pocket.');}if(['POCKET_ADD','POCKET_RELEASE'].includes(kind)&&!pn)throw new Error('Choose pocket.');if(kind==='TRANSFER'&&(!isBank(target)||to===accountId||!historical&&date<String(target[5])))throw new Error('Choose a different destination wallet.');if(kind==='INVEST'&&(!target||target[2]!=='INVESTMENT'||!historical&&date<String(target[5])))throw new Error('Choose an investment account.');if(kind==='INVEST'&&!historical&&cur.master.investments.some(i=>i.accountId===to&&date<String(i.valuationDate)))throw new Error('Investment contribution must be after the last valuation date. Update valuation instead for same-day contributions.');if(kind==='BILL'&&(!bn||date<String(bn.start)||bn.end&&date>String(bn.end)))throw new Error('Choose a bill active on that date.');if(kind==='CC_PAYMENT'){const pp=cur.purchases.find(x=>x.id===purchase);const cc=pp&&cur.master.cards.find(x=>x.id===pp.card);if(!pp||!cc||to!==cc.account||date<(pp.date||String(target?.[5]||'')))throw new Error('Select valid purchase and payment date.');}}
 const name=monoText03_(p.name||category?.name||bn?.name||kind,'description',120,true), meta={engine:'live1',txRequest085:monoTxRequest085_(p),recordedAt:old?.recordedAt||old?.createdAt||monoRecordedAt082_(p.recordedAt),historical,account:accountId,card:card?card.id:'',to,category:cat,group:category?category.group:'',tags,pocket,bill,purchase};const ts=kind==='INVEST'&&!historical?monoInvestmentStamp090_(ss,raw,to,date):monoNowLive_();const tx={id:p.id,createdAt:ts,date,period,project,type:kind,name,currency,amount,rate,idr,status:voided?'VOID':'POSTED',replaces:old?old.id:'',...meta};const result=monoLiveCalc_(ss,raw.concat(tx));const row=[tx.id,date,period,project,kind,name,currency,amount,rate,idr,currency==='IDR'?'FINAL':'MANUAL',tx.status,tx.id,ts,ts,tx.replaces,JSON.stringify(meta)];return {tx,row,result};}
function monoSaveLive(p){
 const recover=p?.recovery085===true,r=monoBatch07({items:[p],recover});
 if(recover)return r.receipt;
 if(r.failed)throw new Error(r.failed.message);
 const effective=p.void===true?!r.live.transactions.some(t=>t.id===p.replaces):
  r.live.transactions.some(t=>t.id===p.id&&monoTxSameEffect085_(t,p));
 if(!effective)throw new Error('The original request posted, but the effective transaction has changed. Refresh to review.');
 return r.live;
}
function monoEditLiveMaster(p){const lock=LockService.getScriptLock();lock.waitLock(30000);try{const ss=monoDb_();if(!monoSetupState().completed)throw new Error('Complete onboarding first.');const live=monoLiveCalc_(ss,monoRawLive_(ss)),m=live.master,r=p.row||{},id=String(p.id||''),type=monoEnum03_(p.type,['accounts','cards','bills','pockets','investments'],'type'),item=m[type].find(x=>x.id===id);if(!item)throw new Error('Record not found.');if(p.expected08!==undefined&&p.expected08!==monoMasterSig08_(type,item,m)){if(p.desired08===monoMasterSig08_(type,item,m))return live;throw new Error('Master data changed on another device; review before saving.');}const archive=p.archive===true,name=monoText03_(r.name||item.name,'name',60,true),find=(t,i)=>monoRowsOriginal07_(ss,t).find(x=>x[0]===i),put=(t,row)=>monoPutLive_(ss,t,row[0],row),n=(x,l,min=0,max=1e14,opt=false)=>monoNum03_(x,l,min,max,opt);if(archive){const used=live.transactions.some(t=>[t.account,t.to,t.card,t.bill,t.pocket].includes(id)||t.account===item.accountId||t.to===item.accountId||(type==='cards'&&t.account===item.account));if(used)throw new Error('Record has transaction history. Archive not supported for used records in this build.');if(type==='accounts'&&(item.balance!==0||m.pockets.some(x=>x.accountId===id)||m.bills.some(x=>m.accounts[x.account]?.id===id)))throw new Error('Wallet has balance or linked records.');if(type==='cards'&&item.balance!==0||type==='pockets'&&(item.balance!==0||m.projects.some(x=>x.pocket===id))||type==='investments'&&item.value!==0)throw new Error('Record has a balance or linked project.');}
 if(type==='accounts'){const a=find('Accounts',id);a[1]=name;if(archive)a[6]=false;a[9]=monoNowLive_();put('Accounts',a);}
 if(type==='cards'){const c=find('Credit_Cards',id),a=find('Accounts',c[1]);a[1]=name;if(archive){c[5]=false;a[6]=false;}else{c[2]=n(r.statement,'statement day',1,31);c[3]=n(r.due,'due day',1,31);}put('Accounts',a);put('Credit_Cards',c);}
 if(type==='bills'){const b=find('Recurring_Bills',id);b[1]=name;if(archive)b[6]=false;else{b[4]=n(r.amount,'amount');b[5]=n(r.due,'due day',1,31);if(r.account&&!m.accounts.some(a=>a.id===r.account))throw new Error('Unknown account.');b[3]=r.account||'';if(r.category!==undefined){if(r.category&&!live.categories.some(c=>c.id===r.category&&c.scope==='PERSONAL'&&c.type==='EXPENSE'&&c.active!==false))throw new Error('Invalid bill category.');b[2]=r.category||'';}}put('Recurring_Bills',b);}
 if(type==='pockets'){const a=find('Pockets',id),c=monoRows031_(ss,'Pocket_Cycles').find(x=>x[1]===id&&x[6]==='ACTIVE');a[1]=name;if(archive)a[6]=false;else{const date=monoDate03_(r.date,'target date',true);c[3]=date;c[4]=n(r.target||0,'target',0);c[5]=n(r.monthly||0,'monthly contribution');a[4]=n(r.cycle||0,'cycle',0,120);a[5]=a[4]>0;if(r.account!==a[3]){if(item.balance||live.transactions.some(t=>t.pocket===id))throw new Error('Cannot change linked wallet after funding.');if(r.account&&!m.accounts.some(w=>w.id===r.account))throw new Error('Unknown wallet.');a[3]=r.account||'';}}put('Pockets',a);put('Pocket_Cycles',c);}
 if(type==='investments'){const g=find('Investment_Goals',id),a=find('Accounts',g[2]);g[1]=name;if(archive){g[5]=false;a[6]=false;}else{g[3]=n(r.target,'target',0,1e14,true);a[1]=monoText03_(r.platform,'platform',60,true)+' · '+name;}put('Investment_Goals',g);put('Accounts',a);}
 SpreadsheetApp.flush();return monoSyncActive082_?null:monoLiveCalc_(ss,monoRawLive_(ss));}finally{lock.releaseLock();}}
function monoValuationLive(p){const lock=LockService.getScriptLock();lock.waitLock(30000);try{const ss=monoDb_(),live=monoReadLive(),i=live.master.investments.find(x=>x.id===p.goal);if(!i)throw new Error('Investment not found.');const date=monoDate03_(p.date,'date',false),today=monoSetupState().connection.today;if(date>today||date<String(i.valuationDate))throw new Error('Use a date on or after latest valuation and not in the future.');if(!/^m_[a-z0-9]{16,64}$/.test(p.id))throw new Error('Invalid request.');monoAppendMissing_(ss,'Asset_Valuations',[[p.id,i.accountId,i.id,date,monoNum03_(p.value,'market value',0,1e14,false),monoNum03_(p.capital,'capital',0,1e14,true),'MANUAL','Manual update',monoInvestmentStamp090_(ss,monoRawLive_(ss),i.accountId,date)]]);SpreadsheetApp.flush();return monoSyncActive082_?null:monoReadLive();}finally{lock.releaseLock();}}
function monoConfigLive(p){const lock=LockService.getScriptLock();lock.waitLock(30000);try{const ss=monoDb_(),live=monoReadLive();if(!/^m_[a-z0-9]{16,64}$/.test(p.id))throw new Error('Invalid request.');if(p.type==='tag'){const name=monoText03_(p.name,'tag',60,true);monoAppendMissing_(ss,'Tags',[[p.id,name,'CUSTOM',true]]);}else if(p.type==='category'){const name=monoText03_(p.name,'category',60,true),kind=monoEnum03_(p.kind,['INCOME','EXPENSE'],'type'),group=kind==='INCOME'?'INCOME':monoEnum03_(p.group,['NEEDS','LIFESTYLE','GIVING','UNCLASSIFIED'],'group'),parent=String(p.parent||''),pr=live.categories.find(c=>c.id===parent&&c.type===kind&&c.scope==='PERSONAL'&&!c.parent&&c.active!==false);if(parent&&!pr)throw new Error('Invalid parent.');if(live.categories.some(c=>c.id!==p.id&&c.scope==='PERSONAL'&&c.type===kind&&String(c.parent||'')===parent&&c.name.toLowerCase()===name.toLowerCase()))throw new Error('Category name already exists in this group.');monoAppendMissing_(ss,'Categories',[[p.id,'PERSONAL','',parent,name,kind,pr?pr.group:group,true,999]]);}else if(p.type==='targets'){const groups=['NEEDS','LIFESTYLE','SINKING','WEALTH','GIVING'],v=groups.map(g=>monoNum03_(p.targets[g],'target',0,100,false));if(v.reduce((a,b)=>a+b,0)!==100)throw new Error('Targets must total 100%.');groups.forEach((g,i)=>{const r=monoRows031_(ss,'Budget_Targets').find(r=>r[1]==='DEFAULT'&&r[2]===g&&!r[3]&&monoActive031_(r[6]));if(r){r[4]=v[i];monoPutLive_(ss,'Budget_Targets',r[0],r);}else monoAppendMissing_(ss,'Budget_Targets',[[p.id+'_'+g,'DEFAULT',g,'',v[i],'',true]]);});}else throw new Error('Invalid config.');SpreadsheetApp.flush();return monoSyncActive082_?null:monoReadLive();}finally{lock.releaseLock();}}

function monoCoverLive(p){const lock=LockService.getScriptLock();lock.waitLock(30000);try{const ss=monoDb_(),live=monoReadLive();if(!live.master.projects.some(x=>x.id===p.project))throw new Error('Project not found.');const cover=String(p.cover||'');if(cover&&(cover.length>40000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(cover)))throw new Error('Invalid cover image.');monoSetting03_(ss,'cover_'+p.project,cover);SpreadsheetApp.flush();return monoReadLive();}finally{lock.releaseLock();}}

// v0.6 context management: archive rather than delete to retain transaction history.
function monoContext06(p){const lock=LockService.getScriptLock();lock.waitLock(30000);try{const ss=monoDb_();if(!monoSetupState().completed)throw new Error('Complete onboarding first.');const rows=monoRows031_(ss,'Tags'),id=String(p.id||''),old=rows.find(r=>String(r[0])===id);if(p.action==='archive'||p.action==='restore'){if(!old)throw new Error('Context not found.');if(p.action==='restore'&&rows.some(r=>r[0]!==id&&monoActive031_(r[3])&&String(r[1]).toLowerCase()===String(old[1]).toLowerCase()))throw new Error('A context with this name is already active.');old[3]=p.action==='restore';monoPutLive_(ss,'Tags',id,old);}else{const name=monoText03_(p.name,'context name',60,true),group=monoEnum03_(p.group,['CONTEXT','BENEFICIARY','NATURE','CUSTOM'],'context group');if(rows.some(r=>r[0]!==id&&monoActive031_(r[3])&&String(r[1]).toLowerCase()===name.toLowerCase()))throw new Error('Context name already exists.');if(old){old[1]=name;old[2]=group;monoPutLive_(ss,'Tags',id,old);}else{if(!/^m_[a-z0-9]{16,64}$/.test(id))throw new Error('Invalid request ID.');monoAppendMissing_(ss,'Tags',[[id,name,group,true]]);}}SpreadsheetApp.flush();return monoSyncActive082_?null:monoReadLive();}finally{lock.releaseLock();}}


// v0.6.1 — read-only boot, validating database only once on initial load.
function monoBoot061(){
  const started=Date.now(); let stage='database / onboarding';
  try{
    const setup=monoSetupState();
    console.log('MONO boot: setup ready in '+(Date.now()-started)+' ms; completed='+setup.completed);
    stage='financial records';
    const live=setup.completed?(()=>{const ss=monoDb_();return monoLiveCalc_(ss,monoRawLive_(ss));})():null;
    // RPC-safe plain data; do not log or change financial records.
    const result=JSON.parse(JSON.stringify({setup,live}));
    console.log('MONO boot: ready in '+(Date.now()-started)+' ms');
    return result;
  }catch(err){console.error('MONO boot failed at '+stage+': '+err.message);throw new Error('Startup failed at '+stage+': '+err.message);}
}
function testStartup061(){
  const result=monoBoot061();
  console.log('PASS: v0.6.1 startup, '+result.setup.connection.tables+' tables; '+(result.setup.completed?'dashboard ready':'onboarding ready'));
}

// v0.7 — request-local reads and periodic batch transaction commits.
let monoReadCache07_=null, monoBaselineOverride07_=null;
function monoSettings03_(ss){if(monoReadCache07_){if(!monoReadCache07_.settings)monoReadCache07_.settings=monoSettingsOriginal07_(ss);return monoReadCache07_.settings;}return monoSettingsOriginal07_(ss);}
function monoBaseline07_(ss){if(monoBaselineOverride07_)return monoBaselineOverride07_;const v=monoSettings03_(ss).starting_point_v07;return v?JSON.parse(v):{date:'',accounts:{},pockets:{},history:[]};}
function monoRows031_(ss,name){
 let rows;if(monoReadCache07_){if(!monoReadCache07_[name])monoReadCache07_[name]=monoRowsOriginal07_(ss,name);rows=monoReadCache07_[name].map(r=>r.slice());}else rows=monoRowsOriginal07_(ss,name);
 if(name==='Accounts'){const a=monoBaseline07_(ss).accounts||{};rows.forEach(r=>{r[4]=Number(r[4]||0)+Number(a[r[0]]||0);});}
 if(name==='Pocket_Movements'){const p=monoBaseline07_(ss).pockets||{},cycles=monoRows031_(ss,'Pocket_Cycles');cycles.filter(c=>c[6]==='ACTIVE'&&p[c[1]]).forEach(c=>rows.push(['baseline:'+c[0],c[0],'','',c[2],'OPENING',p[c[1]]]));}
 return rows;
}
function monoBatch07(payload){
 const lock=LockService.getScriptLock();lock.waitLock(30000);try{
  const items=payload&&payload.items;if(!Array.isArray(items)||items.length>25)throw new Error('Maximum 25 transactions per sync.');
  if(payload.recover&&items.length!==1)throw new Error('Recovery requires exactly one transaction request.');
  if(new Set(items.map(p=>p?.id)).size!==items.length)throw new Error('Duplicate transaction identity. No changes submitted.');
  monoReadCache07_={};const ss=monoDb_(),state=monoSetupState(),raw=monoRawLive_(ss),stopped=monoTxStopped085_(ss);let cur=monoLiveCalc_(ss,raw),failed=null;const rows=[],acked=[];
  for(const p of items){try{
   if(stopped.has(p?.id))throw new Error(stopped.get(p.id));
   const built=monoBuildTx07_(ss,state,raw,cur,p);
   if(built){raw.push(built.tx);rows.push(built.row);cur=built.result;}
   acked.push(p.id);
  }catch(err){failed={id:p&&p.id||'',message:String(err.message||err)};break;}}
  if(rows.length){monoAppendMissing_(ss,'Transactions',rows);SpreadsheetApp.flush();}
  if(payload.recover){
   const p=items[0];
   if(failed&&/^m_[a-z0-9]{16,64}$/.test(failed.id)&&!raw.some(t=>t.id===p.id)&&!stopped.has(p.id)){
    // Make a definitive rejection durable before the UI lets the user change intent.
    monoTxStop085_(ss,p.id,failed.message);
    stopped.set(p.id,failed.message);
   }
   monoReadCache07_={};
   const persisted=monoRawLive_(ss),live=monoLiveCalc_(ss,persisted);
   return {receipt:monoTxReceipt085_(p,persisted,live,stopped)};
  }
  if(payload.smart090&&rows.length){
   delete monoReadCache07_.Transactions;
   cur=monoLiveCalc_(ss,monoRawLive_(ss));
  }
  return JSON.parse(JSON.stringify({live:cur,acked,failed,today:state.connection.today,...(payload.smart090?{setup:{...state,recovery086:true}}:{})}));
 }finally{monoReadCache07_=null;lock.releaseLock();}
}
function monoBoot07(){const lock=LockService.getScriptLock();lock.waitLock(30000);try{monoReadCache07_={};const ss=monoDb_(),setup=monoSetupState();return JSON.parse(JSON.stringify({setup,live:monoLiveCalc_(ss,monoRawLive_(ss))}));}finally{monoReadCache07_=null;lock.releaseLock();}}
function monoPositionSignature07_(live){return JSON.stringify([live.starting,live.master.accounts.map(x=>[x.id,x.balance]),live.master.cards.map(x=>[x.id,x.balance]),live.master.pockets.map(x=>[x.id,x.balance]),live.transactions.map(t=>t.id)]);}
function monoStarting07(p){
 const lock=LockService.getScriptLock();lock.waitLock(30000);try{const ss=monoDb_();monoReadCache07_={};const state=monoSetupState(),raw=monoRawLive_(ss),cur=monoLiveCalc_(ss,raw);if(!p||!/^m_[a-z0-9]{16,64}$/.test(p.id))throw new Error('Invalid request ID.');
 const old=monoBaseline07_(ss);if((old.history||[]).some(h=>h.id===p.id))return cur;
 if(p.expected!==monoPositionSignature07_(cur))throw new Error('Balances changed on another device. Refresh and review starting point again.');
 const date=monoDate03_(p.date,'starting date',false);if(date>state.connection.today)throw new Error('Starting date cannot be in the future.');
 const next=JSON.parse(JSON.stringify(old));next.date=date;next.accounts=next.accounts||{};next.pockets=next.pockets||{};next.history=next.history||[];const changes=[];
 function apply(type,id,current,target,key,sign){const n=monoNum03_(target,'actual balance',0,1e14,false),delta=n-current;if(delta){next[key][id]=Number(next[key][id]||0)+delta*sign;changes.push({type,id,from:current,to:n});}}
 for(const a of cur.master.accounts)if(Object.prototype.hasOwnProperty.call(p.accounts||{},a.id))apply('account',a.id,a.balance,p.accounts[a.id],'accounts',1);
 for(const a of cur.master.cards)if(Object.prototype.hasOwnProperty.call(p.cards||{},a.id))apply('card',a.account,a.balance,p.cards[a.id],'accounts',-1);
 for(const a of cur.master.pockets)if(Object.prototype.hasOwnProperty.call(p.pockets||{},a.id))apply('pocket',a.id,a.balance,p.pockets[a.id],'pockets',1);
 next.history.push({id:p.id,date,previousDate:old.date||cur.starting,at:monoNowLive_(),changes});
 const json=JSON.stringify(next);if(json.length>45000)throw new Error('Adjustment history has reached storage limit. No change saved.');
 monoBaselineOverride07_=next;
 // Verify adjusted opening card debt still covers any known opening settlements and that total reserve <= cash.
 const adjusted=monoLiveCalc_(ss,raw);for(const c of adjusted.master.cards){const sum=adjusted.purchases.filter(x=>x.card===c.id).reduce((n,x)=>n+x.remaining,0);if(sum!==c.balance)throw new Error('Card adjustment conflicts with known purchases. Record their payments first.');}
 monoSetting03_(ss,'starting_point_v07',json);SpreadsheetApp.flush();return adjusted;
 }finally{monoBaselineOverride07_=null;monoReadCache07_=null;lock.releaseLock();}
}
function testStartup07(){const r=monoBoot07();console.log('PASS: MONO v0.7; '+r.setup.connection.tables+' tables; dashboard available.');}

// v0.7.1: category manager. Personal categories only; project budgets use their own editor.
function monoCategory071(p){
 const lock=LockService.getScriptLock();lock.waitLock(30000);try{
  if(!p||!monoSetupState().completed)throw new Error('Database is not ready.');
  const ss=monoDb_(),sh=ss.getSheetByName('Categories'),n=sh.getLastRow(),rows=n>1?sh.getRange(2,1,n-1,9).getValues():[], id=String(p.id||''),action=monoEnum03_(p.action,['save','archive','restore'],'category action');
  const old=rows.find(r=>String(r[0])===id),active=r=>monoActive031_(r[7]),personal=r=>r[1]==='PERSONAL'&&!r[2],children=rows.filter(r=>String(r[3])===id&&r[0]),signature=r=>JSON.stringify([r[0],r[3],r[4],r[5],r[6],active(r)]);
  if(old&&!personal(old))throw new Error('Manage project categories in Projects & Travel.');
  if(old&&p.expected!==signature(old)){const parent=rows.find(r=>r[0]===p.parent),group=old[5]==='INCOME'?'INCOME':parent?parent[6]:p.group;const same=action==='save'&&String(old[3]||'')===String(p.parent||'')&&old[4]===String(p.name||'').trim()&&old[6]===group&&old[5]===p.kind||action==='archive'&&!active(old)||action==='restore'&&active(old);if(same)return monoReadLive();throw new Error('Category changed. Refresh before editing.');}
  if(!old&&(action!=='save'||!/^m_[a-z0-9]{16,64}$/.test(id)))throw new Error('Invalid category ID.');
  const before=old?old.slice():null, parentFor=(parent,kind)=>rows.find(r=>r[0]===parent&&personal(r)&&r[5]===kind&&!r[3]&&active(r));
  const dup=(name,kind,parent)=>rows.some(r=>r[0]&&r[0]!==id&&personal(r)&&r[5]===kind&&String(r[3]||'')===parent&&String(r[4]).trim().toLowerCase()===name.toLowerCase());
  let next;
  if(action==='save'){
   const kind=old?old[5]:monoEnum03_(p.kind,['EXPENSE','INCOME'],'transaction type'),name=monoText03_(p.name,'category name',60,true),parent=String(p.parent||''),pr=parent?parentFor(parent,kind):null;
   if(parent&&(parent===id||!pr))throw new Error('Choose an active top-level category of the same transaction type.');
   if(parent&&children.length)throw new Error('Move its subcategories first before changing this parent to a subcategory.');
   if(dup(name,kind,parent))throw new Error('A category with this name already exists here (including archived records).');
   const group=kind==='INCOME'?'INCOME':pr?pr[6]:monoEnum03_(p.group,['NEEDS','LIFESTYLE','GIVING','UNCLASSIFIED'],'financial group');
   next=[id,'PERSONAL','',parent,name,kind,group,old?active(old):true,old?old[8]:999];
  }else{
   if(!old)throw new Error('Category not found.');next=old.slice();
   if(action==='archive'){
    if(children.some(active))throw new Error('Move or archive active subcategories first.');
    if(monoRows031_(ss,'Recurring_Bills').some(r=>r[2]===id&&monoActive031_(r[6])))throw new Error('Change the category on active monthly bills before archiving.');
    next[7]=false;
   }else{
    if(old[3]&&!parentFor(old[3],old[5]))throw new Error('Restore the parent category first.');
    if(dup(String(old[4]),old[5],String(old[3]||'')))throw new Error('A category with this name already exists here.');
    next[7]=true;
   }
  }
  // Do not rewrite transaction records. IDs and amounts remain unchanged.
  if(old){rows[rows.indexOf(old)]=next;if(action==='save'&&!next[3]&&old[6]!==next[6])children.forEach(c=>{rows[rows.indexOf(c)][6]=next[6];});}
  else rows.push(next);
  if(rows.length+1>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),rows.length+1-sh.getMaxRows());sh.getRange(2,1,rows.length,9).setValues(rows);SpreadsheetApp.flush();
  return monoSyncActive082_?null:monoReadLive();
 }finally{lock.releaseLock();}
}
function testStartup071(){const r=monoBoot07();console.log('PASS: MONO v0.7.1; '+r.live.categories.length+' categories loaded.');}

// v0.8 ordered mixed-operation sync. Existing handlers retain their own locks.
// Stop on first failure; acknowledge only operations actually accepted.
function monoSync08(payload){
 const items=payload&&payload.items;if(!Array.isArray(items)||items.length>25)throw new Error('Maximum 25 changes per batch.');
 if(items.some(q=>!monoQueueItem086_(q))||new Set(items.map(q=>q.qid)).size!==items.length){
  throw new Error('Invalid or duplicate queue identity. No changes submitted.');
 }

 const acked=[];let failed=null;const ss=monoDb_(),done=new Map(monoRowsOriginal07_(ss,'Audit_Log').filter(r=>r[2]==='SYNC08'&&r[4]==='ACK').map(r=>[String(r[3]),r]));
 for(let i=0;i<items.length;){const q=items[i];try{
  if(!q||!/^m_[a-z0-9]{16,64}$/.test(q.qid)||!q.p)throw new Error('Invalid queue item.');
  if(q.method==='monoSaveLive'){
   const batch=[];while(i+batch.length<items.length&&items[i+batch.length].method==='monoSaveLive'){const a=items[i+batch.length];if(!/^m_[a-z0-9]{16,64}$/.test(a.qid)||!a.p)break;batch.push(a);}
   const r=monoBatch07({items:batch.map(a=>a.p)});
   r.acked.forEach((id,index)=>{if(batch[index].p.id!==id)throw new Error('Invalid transaction ACK order.');});
   acked.push(...batch.slice(0,r.acked.length).map(a=>a.qid));
   if(r.failed){failed={id:batch[r.acked.length].qid,message:r.failed.message};break;}
   i+=batch.length;continue;
  }
  if(done.has(q.qid)){
   const entry=done.get(q.qid),receipt=JSON.parse(entry[6]);
   if(receipt.method!==q.method||receipt.intent086!==undefined&&receipt.intent086!==monoQueueIntent086_(q.p)){
    throw new Error('Queue ID belongs to a different acknowledged operation.');
   }
   if(q.method==='monoEditTxMeta081'){
    const target=monoLiveCalc_(ss,monoRawLive_(ss)).transactions.find(t=>t.id===q.p.id);
    const matches=receipt.metaIntent!==undefined
     ? receipt.metaIntent===monoMetaQueueIntent090_(q.p)
     : target&&monoMetaSig081_(target)===monoMetaSig081_(q.p);
    if(!matches)throw new Error('Queue ID belongs to a different or unverified metadata edit.');
   }
   acked.push(q.qid);i++;continue;
  }
  switch(q.method){case 'monoProjectPlan083':monoProjectPlan083(q.p);break;case 'monoEditOrdinary083':monoEditOrdinary083(q.p,q);break;case 'monoBudget083':monoBudget083(q.p);break;case 'monoEditTxMeta081':monoEditTxMeta081(q.p);break;case 'monoEditPocket081':monoEditPocket081(q.p);break;case 'monoCategory071':monoCategory071(q.p);break;case 'monoAddMaster':monoAddMaster(q.p);break;case 'monoContext06':monoContext06(q.p);break;case 'monoEditLiveMaster':monoEditLiveMaster(q.p);break;case 'monoConfigLive':monoConfigLive(q.p);break;case 'monoValuationLive':monoValuationLive(q.p);break;default:throw new Error('Unsupported queued operation.');}
  const journal=LockService.getScriptLock();journal.waitLock(30000);try{monoAppendMissing_(ss,'Audit_Log',[[q.qid,monoNowLive_(),'SYNC08',q.qid,'ACK',q.method==='monoEditOrdinary083'?String(q.p.expected||''):'',JSON.stringify(q.method==='monoEditOrdinary083'?{method:q.method,id:q.p.id,void:!!q.p.void,next:monoOrdSig083_(q.p.next),intent086:monoQueueIntent086_(q.p)}:q.method==='monoEditTxMeta081'?{method:q.method,metaIntent:monoMetaQueueIntent090_(q.p)}:{method:q.method})]]);SpreadsheetApp.flush();}finally{journal.releaseLock();}
  acked.push(q.qid);i++;
 }catch(e){failed={id:q&&q.qid||'',message:String(e.message||e)};break;}}
 const r=monoBoot07();r.setup.recovery086=true;return {acked,failed,live:r.live,setup:r.setup,today:r.setup.connection.today};
}
function testStartup08(){const r=monoBoot07();console.log('PASS: MONO v0.8; '+r.live.categories.length+' categories, '+r.live.transactions.length+' effective transactions. Read-only check.');}

function monoBoot08(){const r=monoBoot07();r.release="0.8";return r;}

function monoMasterSig08_(type,x,m){const wallet=x.account===''||x.account==null?'':m.accounts[x.account]?.id||'';return JSON.stringify(type==='accounts'?[x.name]:type==='cards'?[x.name,Number(x.statement),Number(x.due)]:type==='bills'?[x.name,Number(x.amount),Number(x.due),wallet,x.category||'']:type==='pockets'?[x.name,Number(x.target||0),Number(x.monthly||0),x.date||'',Number(x.cycle||0),x.accountId||'']:type==='investments'?[x.name,x.platform,x.target===''?'':Number(x.target)]:[]);}

// v0.8.1: metadata-only changes retain transaction IDs, purchase links and balances.
function monoMetaSig081_(t){return JSON.stringify([String(t.name||'').trim(),String(t.category||''),[...new Set((t.tags||[]).map(String))].sort()]);}
function monoMetaQueueIntent090_(p){return JSON.stringify([String(p.id),String(p.expected||''),monoMetaSig081_(p)]);}
function monoEditTxMeta081(p){
 const lock=LockService.getScriptLock();lock.waitLock(30000);try{
  const ss=monoDb_(),raw=monoRawLive_(ss),d=monoLiveCalc_(ss,raw),t=d.transactions.find(x=>x.id===p.id);
  if(!t)throw new Error('Transaction no longer exists. Refresh and review.');
  const name=monoText03_(p.name,'notes',120,true),cat=String(p.category||''),tags=Array.isArray(p.tags)?[...new Set(p.tags.map(String))].sort():[];
  const desired=monoMetaSig081_({name,category:cat,tags});if(monoMetaSig081_(t)===desired)return d;
  if(monoMetaSig081_(t)!==monoCanonicalSig084_(p.expected,0,3))throw new Error('Transaction details changed on another device.');
  if(cat!==String(t.category||'')){const c=d.categories.find(x=>x.id===cat);if(!['EXPENSE','INCOME','BILL'].includes(t.type)||!c||c.active===false||c.type!==(t.type==='INCOME'?'INCOME':'EXPENSE')||String(c.project||'')!==String(t.project||''))throw new Error('Choose an active category in the same workspace.');}
  if(tags.some(id=>!d.tags.some(x=>x.id===id&&(x.active!==false||(t.tags||[]).includes(id)))))throw new Error('Unknown or archived context.');
  if((cat!==String(t.category||'')||JSON.stringify(tags)!==JSON.stringify([...(t.tags||[])].sort()))&&monoRows031_(ss,'Financial_Periods').some(r=>r[0]===t.period&&r[3]==='CLOSED'))throw new Error('Category/context changes are not allowed in a closed period.');
  const row=monoRowsOriginal07_(ss,'Transactions').find(r=>r[0]===t.id);if(!row)throw new Error('Transaction missing.');const meta=JSON.parse(row[16]);row[5]=name;meta.category=cat;meta.group=d.categories.find(c=>c.id===cat)?.group||'';meta.tags=tags;row[14]=monoNowLive_();row[16]=JSON.stringify(meta);
  monoPutLive_(ss,'Transactions',t.id,row);SpreadsheetApp.flush();return monoSyncActive082_?null:monoLiveCalc_(ss,monoRawLive_(ss));
 }finally{lock.releaseLock();}
}
function monoEditPocket081(p){
 const lock=LockService.getScriptLock();lock.waitLock(30000);try{
  const ss=monoDb_(),row=monoRowsOriginal07_(ss,'Pockets').find(r=>r[0]===p.id);if(!row)throw new Error('Pocket not found.');
  if(!['archive','restore'].includes(p.action))throw new Error('Invalid pocket action.');const active=monoActive031_(row[6]),want=p.action==='restore';const d=monoLiveCalc_(ss,monoRawLive_(ss));if(active===want)return d;
  const item=(want?d.archivedPockets:d.master.pockets).find(x=>x.id===p.id);if(!item||item.balance!==0)throw new Error('Withdraw the remaining pocket allocation before deleting or archiving.');
  if(!want&&d.master.projects.some(x=>x.pocket===p.id))throw new Error('Unlink the pocket from its project first.');
  row[6]=want;monoPutLive_(ss,'Pockets',p.id,row);SpreadsheetApp.flush();return monoSyncActive082_?null:monoLiveCalc_(ss,monoRawLive_(ss));
 }finally{lock.releaseLock();}
}
function monoBoot081(){const r=monoBoot07();r.release='0.8.1';return r;}
function testStartup081(){const r=monoBoot081();console.log('PASS: MONO v0.8.1; '+r.live.transactions.length+' effective transactions. Read-only check.');}

// v0.8.2: a bounded sync call; user lock serializes concurrent sync requests.
function monoRecordedAt082_(value){const x=String(value||'');return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=Date.now()+300000?x:new Date().toISOString();}
function monoSync082(payload){const items=payload&&payload.items;if(!Array.isArray(items)||items.length>6)throw new Error('Maximum six changes per sync request.');const guard=LockService.getUserLock();if(!guard.tryLock(1000))return {busy:true,acked:[]};try{monoSyncActive082_=true;return monoSync08(payload);}finally{monoSyncActive082_=false;monoConnectionCache082_=null;monoReadCache07_=null;guard.releaseLock();}}
// Smart Sync uses the same ordered queue and locks. The compact response omits only a verified transaction prefix.
function monoSyncSmart090(payload){
 const items=payload?.items;
 if(!Array.isArray(items)||!items.length||items.length>6||
    items.some(q=>!monoQueueItem086_(q))||new Set(items.map(q=>q.qid)).size!==items.length){
  throw new Error('Invalid Smart Sync batch.');
 }
 const guard=LockService.getUserLock();
 if(!guard.tryLock(1000))return {busy:true,acked:[]};
 try{
  monoSyncActive082_=true;
  const creates=items.every(q=>q.method==='monoSaveLive'&&!q.p.replaces&&!q.p.void);
  const r=creates?monoBatch07({items:items.map(q=>q.p),smart090:true}):monoSync08(payload);
  const prefix=payload.prefix;
  if(!prefix||!Number.isInteger(prefix.length)||prefix.length<1||
     prefix.length>r.live.transactions.length||!(/^[a-f0-9]{64}$/).test(prefix.hash))return r;
  const previous=r.live.transactions.slice(0,prefix.length);
  const hash=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,JSON.stringify(previous),Utilities.Charset.UTF_8)
   .map(b=>((b+256)%256).toString(16).padStart(2,'0')).join('');
  if(hash!==prefix.hash)return r;
  return {...r,prefix,live:{...r.live,transactions:r.live.transactions.slice(prefix.length)}};
 }finally{
  monoSyncActive082_=false;monoConnectionCache082_=null;monoReadCache07_=null;guard.releaseLock();
 }
}
function monoBoot082(){const r=monoBoot07();r.release='0.8.2';return r;}
function testStartup082(){const r=monoBoot082();console.log('PASS: MONO v0.8.2; '+r.live.transactions.length+' effective transactions. Read-only check.');}

// v0.8.3 — read-only additional snapshot fields and narrowly scoped local corrections.
function monoCategoryBudgets083_(ss){return monoRows031_(ss,'Budget_Targets').filter(r=>r[3]&&monoActive031_(r[6])).map(r=>({id:String(r[0]),period:String(r[1]),category:String(r[3]),mode:r[5]!==''?'amount':'percent',value:Number(r[5]!==''?r[5]:r[4])||0}));}
function monoProjectLines083_(ss){const result={},bs=monoRows031_(ss,'Project_Budgets');for(const c of monoRows031_(ss,'Categories')){if(c[1]!=='PROJECT'||!monoActive031_(c[7]))continue;const b=bs.find(r=>r[1]===c[2]&&r[2]===c[0]);(result[c[2]]||(result[c[2]]=[])).push({id:c[0],name:c[4],amount:b?Number(b[3]||0):0,daily:!!b&&monoActive031_(b[4])});}return result;}
function monoBudget083(p){const lock=LockService.getScriptLock();lock.waitLock(30000);try{const ss=monoDb_(),cat=monoRows031_(ss,'Categories').find(r=>r[0]===p.category&&r[1]==='PERSONAL'&&r[5]==='EXPENSE'&&monoActive031_(r[7]));if(!cat)throw new Error('Choose an active personal expense category.');const period=String(p.period||'');if(period!=='DEFAULT'&&!/^\d{4}-(0[1-9]|1[0-2])$/.test(period))throw new Error('Invalid budget period.');if(period!=='DEFAULT'&&monoRows031_(ss,'Financial_Periods').some(r=>r[0]===period&&r[3]==='CLOSED'))throw new Error('Period is closed.');const all=monoRows031_(ss,'Budget_Targets').filter(r=>r[1]===period&&r[3]===p.category),rows=all.filter(r=>monoActive031_(r[6]));if(rows.length>1)throw new Error('Duplicate category budget rows. Review spreadsheet.');const old=rows[0],sig=old?JSON.stringify([old[5]!==''?'amount':'percent',Number(old[5]!==''?old[5]:old[4])||0]):'',result=()=>monoSyncActive082_?null:monoReadLive();if(p.mode==='remove'){if(!old)return result();if(sig!==p.expected)throw new Error('Budget changed on another device.');old[6]=false;monoPutLive_(ss,'Budget_Targets',old[0],old);SpreadsheetApp.flush();return result();}const mode=monoEnum03_(p.mode,['amount','percent'],'budget mode'),value=monoNum03_(p.value,'budget',0,mode==='percent'?100:1e14,false),desired=JSON.stringify([mode,value]);if(sig===desired)return result();if(sig!==p.expected)throw new Error('Budget changed on another device.');const canonical='cb083_'+period+'_'+p.category,reuse=old||all.find(r=>r[0]===canonical)||all[0],row=[reuse?reuse[0]:canonical,period,cat[6],p.category,mode==='percent'?value:'',mode==='amount'?value:'',true];if(reuse)monoPutLive_(ss,'Budget_Targets',row[0],row);else monoAppendMissing_(ss,'Budget_Targets',[row]);SpreadsheetApp.flush();return result();}finally{lock.releaseLock();}}
function monoOrdinary083_(t){return !!t&&['EXPENSE','INCOME','TRANSFER'].includes(t.type)&&!t.card&&!t.pocket&&!t.bill&&!t.purchase;}
function monoOrdSig083_(t){return JSON.stringify([t.type,String(t.date),String(t.account||''),String(t.to||''),String(t.project||''),String(t.category||''),String(t.currency||'IDR'),Number(t.amount),Number(t.rate||1),!!t.historical,String(t.name||'').trim(),[...new Set((t.tags||[]).map(String))].sort()]);}
function monoEditOrdinary083(p,q){const lock=LockService.getScriptLock();lock.waitLock(30000);try{monoReadCache07_={};const ss=monoDb_(),proof=q?monoQueueProof086_(ss,q):null;
 if(proof&&proof.intent!==monoQueueIntent086_(p))throw new Error('Queue ID belongs to a different correction.');
 if(proof?.state==='STOP')throw new Error(proof.message);
 let built,original;
 try{const raw=monoRawLive_(ss),cur=monoLiveCalc_(ss,raw),t=cur.transactions.find(x=>x.id===p.id);if(!t){if(p.void&&raw.some(x=>x.id===p.id&&x.status==='VOID'))return null;throw new Error('Transaction no longer exists.');}if(!monoOrdinary083_(t))throw new Error('Linked financial transaction requires online validation.');const next={...t,...p.next,id:t.id};if(!p.void&&monoOrdSig083_(next)===monoOrdSig083_(t))return null;if(proof?.state==='START')throw new Error('This correction may have started. Reconcile its outcome before applying it again.');if(monoOrdSig083_(t)!==monoCanonicalSig084_(p.expected,10,12))throw new Error('Transaction changed on another device.');if(next.type!==t.type||!!next.historical!==!!t.historical||String(next.project||'')!==String(t.project||'')||next.pocket||next.bill||next.purchase||cur.master.cards.some(c=>c.account===next.account))throw new Error('Use online validation to change transaction type or financial linkage.');built=monoBuildTx07_(ss,monoSetupState(),raw,cur,{...next,id:monoUidLive_(),replaces:t.id,void:!!p.void});if(!built)throw new Error('Could not validate correction.');original=raw.find(x=>x.id===t.id);
 }catch(err){
  // Only a protected request with no START is known never to have begun writing.
  if(q&&p.recovery086===true&&!proof)monoQueueProofWrite086_(ss,q,'STOP',String(err.message||err));
  throw err;
 }
 const oldRow=monoRowsOriginal07_(ss,'Transactions').find(r=>r[0]===p.id);
 if(q&&p.recovery086===true&&!proof)monoQueueProofWrite086_(ss,q,'START');
 const row=built.row;row[0]=oldRow[0];row[12]=oldRow[12];row[13]=oldRow[13];row[15]=oldRow[15];const notes=JSON.parse(row[16]);notes.txRequest085=original.txRequest085;row[16]=JSON.stringify(notes);monoPutLive_(ss,'Transactions',p.id,row);SpreadsheetApp.flush();return null;}finally{monoReadCache07_=null;lock.releaseLock();}}
function monoBoot083(){const r=monoBoot07();r.release='0.8.3';r.setup.recovery086=true;return r;}
function testStartup083(){const r=monoBoot083();console.log('PASS: MONO v0.8.3; '+r.live.transactions.length+' effective transactions. Read-only check.');}
function monoProjectLineSig083_(l){return l?JSON.stringify([String(l.name),Number(l.amount),!!l.daily]):'';}
function monoProjectPlan083(p){const lock=LockService.getScriptLock();lock.waitLock(30000);try{const ss=monoDb_(),project=monoRows031_(ss,'Projects').find(r=>r[0]===p.project);if(!project)throw new Error('Project not found.');if(!Array.isArray(p.lines)||p.lines.length>80)throw new Error('Maximum 80 changes.');const lines=monoProjectLines083_(ss)[p.project]||[],next=lines.map(x=>({...x})),changed=[];for(const l of p.lines){const old=next.find(x=>x.id===l.id),n={id:String(l.id),name:monoText03_(l.name,'category name',60,true),amount:monoNum03_(l.amount,'category budget',0,1e14,false),daily:l.daily===true};if(monoProjectLineSig083_(old)===monoProjectLineSig083_(n))continue;if(monoProjectLineSig083_(old)!==l.expected){const prev=l.expected?JSON.parse(l.expected):null,partial=old&&(prev?[old.name,Number(old.amount),!!old.daily].every((v,i)=>v===prev[i]||v===[n.name,n.amount,n.daily][i]):old.name===n.name&&Number(old.amount)===0&&!old.daily&&/^pc083_m_[a-z0-9]{16,64}$/.test(n.id));if(!partial)throw new Error('Project category changed on another device.');}if(!old&&!/^pc083_m_[a-z0-9]{16,64}$/.test(n.id))throw new Error('Invalid new project category.');if(n.name.toLowerCase()==='unallocated'&&old?.name!=='Unallocated'||old?.name==='Unallocated'&&n.name!=='Unallocated')throw new Error('Reserved category cannot be renamed.');if(old)Object.assign(old,n);else next.push(n);changed.push(n);}if(next.length>80||new Set(next.map(x=>x.name.toLowerCase())).size!==next.length)throw new Error('Duplicate category name or too many categories.');const total=next.reduce((s,x)=>s+x.amount,0);if(!Number.isSafeInteger(total)||total>1e14)throw new Error('Invalid total project budget.');const cats=monoRows031_(ss,'Categories'),budgets=monoRows031_(ss,'Project_Budgets');for(const n of changed){const c=cats.find(r=>r[0]===n.id);if(c&&(c[1]!=='PROJECT'||c[2]!==p.project||!monoActive031_(c[7])))throw new Error('Invalid or archived project category ID.');}for(const n of changed){const cat=cats.find(r=>r[0]===n.id);if(cat&&(cat[1]!=='PROJECT'||cat[2]!==p.project))throw new Error('Invalid project category ID.');if(cat){cat[4]=n.name;monoPutLive_(ss,'Categories',n.id,cat);}else monoAppendMissing_(ss,'Categories',[[n.id,'PROJECT',p.project,'',n.name,'EXPENSE','PROJECT',true,999]]);const b=budgets.find(r=>r[1]===p.project&&r[2]===n.id);if(b){b[3]=n.amount;b[4]=n.daily;monoPutLive_(ss,'Project_Budgets',b[0],b);}else monoAppendMissing_(ss,'Project_Budgets',[['pb083_'+n.id,p.project,n.id,n.amount,n.daily]]);}SpreadsheetApp.flush();return monoSyncActive082_?null:monoReadLive();}finally{lock.releaseLock();}}

function testStartup083c(){const r=monoBoot083();console.log("PASS: MONO v0.8.3c; "+r.live.transactions.length+" effective transactions. Read-only check.");}

// v0.8.4: accept older queued signatures only after equivalent whitespace normalization.
function monoCanonicalSig084_(sig,idx,len){try{const a=JSON.parse(sig);if(!Array.isArray(a)||a.length!==len||typeof a[idx]!=='string')return sig;a[idx]=a[idx].trim();return JSON.stringify(a);}catch(_){return sig;}}
function testStartup084(){const r=monoBoot083();console.log("PASS: MONO v0.8.4; "+r.live.transactions.length+" effective transactions. Read-only check.");}
