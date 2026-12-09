const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),crypto=require('crypto');
const base=process.argv[2]||__dirname;
let heldScript=false,heldUser=false;
function lock(kind){return {tryLock(){if(kind==='script'?heldScript:heldUser)return false;if(kind==='script')heldScript=true;else heldUser=true;return true},waitLock(){if(!this.tryLock())throw Error('Mock lock conflict')},releaseLock(){if(kind==='script')heldScript=false;else heldUser=false}}}
class Sheet{constructor(headers){this.headers=headers;this.rows=[headers.slice()]}getLastRow(){return this.rows.length}getLastColumn(){return this.headers.length}getMaxRows(){return 10000}getRange(r,c,n=1,m=1){return {getValues:()=>Array.from({length:n},(_,i)=>Array.from({length:m},(_,j)=>this.rows[r-1+i]?.[c-1+j]??'')),setValues:values=>{values.forEach((v,i)=>{while(this.rows.length<r+i)this.rows.push([]);v.forEach((x,j)=>this.rows[r-1+i][c-1+j]=x)});return this},setValue:v=>{while(this.rows.length<r)this.rows.push([]);this.rows[r-1][c-1]=v;return this}}}appendRow(v){this.rows.push(v.slice())}}
const tables={},props={MONO_DATABASE_ID:'mock',MONO_INITIALIZED_VERSION:'1.0.0'};
const ss={getSheetByName:n=>tables[n],getSpreadsheetTimeZone:()=> 'Asia/Jakarta'};
const fmt=(d,tz,pattern)=>{const p=new Intl.DateTimeFormat('en-GB',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(d);let x=Object.fromEntries(p.map(q=>[q.type,q.value]));return x.year+'-'+x.month+'-'+x.day+(pattern.includes('HH')?'T'+x.hour+':'+x.minute+':'+x.second:'')};
const ctx=vm.createContext({console,LockService:{getScriptLock:()=>lock('script'),getUserLock:()=>lock('user')},SpreadsheetApp:{openById:()=>ss,flush(){}},PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},Utilities:{formatDate:fmt,getUuid:()=>crypto.randomUUID()}});
vm.runInContext(fs.readFileSync(process.argv[3]||base+'/Code.gs.reference.txt','utf8')+'\n'+fs.readFileSync(base+'/WebApp.gs.txt','utf8'),ctx);
const run=(s)=>vm.runInContext(s,ctx); const schema=run('JSON.parse(JSON.stringify(MONO_SCHEMA))');for(const [n,h] of Object.entries(schema))tables[n]=new Sheet(h.split(' '));
const today=fmt(new Date(),'Asia/Jakarta','yyyy-MM-dd');ctx.today=today;
tables.Settings.appendRow(['opening_date','2020-01-01','mock']);tables.Accounts.appendRow(['w1','Mandiri','BANK','IDR',1000000,'2020-01-01',true,'Brand: Mandiri','2020-01-01','2020-01-01']);tables.Categories.appendRow(['coffee','PERSONAL','','','Coffee','EXPENSE','LIFESTYLE',true,1]);
const period=run('monoPeriodForDate_(today)'),previous=period.start_date.slice(0,7)+'-24';ctx.previous=previous;
const results=[];function check(n,v){assert.ok(v,n);console.log('PASS',n);results.push(n)}
const id='m_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',q1='m_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',q2='m_cccccccccccccccccccccccccccccccc';
ctx.id=id;ctx.q1=q1;ctx.q2=q2;
ctx.create={id,type:'EXPENSE',date:today,amount:50000,name:'  Tuku  ',account:'w1',category:'coffee',currency:'IDR',rate:1,project:'',historical:false,tags:[],recordedAt:new Date().toISOString()};
let r=run("monoSync082({items:[{qid:id,method:'monoSaveLive',p:create}]})");
check('server trims create name and posts balance exactly once',r.acked[0]===id&&r.live.transactions[0].name==='Tuku'&&r.live.master.accounts[0].balance===950000);
let t=r.live.transactions[0],expected=JSON.parse(run('monoOrdSig083_(monoReadLive().transactions[0])'));expected[10]='  Tuku  ';
ctx.edit1={id,expected:JSON.stringify(expected),next:{...t,date:previous},void:false};
r=run("monoSync082({items:[{qid:q1,method:'monoEditOrdinary083',p:edit1}]})");
check('legacy untrimmed expected signature accepted for date correction',r.acked[0]===q1&&!r.failed);
check('backend date correction preserves transaction ID, original timestamp, balance and moves period',r.live.transactions.length===1&&r.live.transactions[0].date===previous&&r.live.transactions[0].period!==period.period_id&&r.live.transactions[0].id===id&&r.live.transactions[0].createdAt===t.createdAt&&r.live.transactions[0].recordedAt===t.recordedAt&&r.live.master.accounts[0].balance===950000&&tables.Transactions.rows.length===2);
ctx.edit2={id,expected:run('monoOrdSig083_(monoReadLive().transactions[0])'),next:{...r.live.transactions[0],date:today},void:false};
r=run("monoSync082({items:[{qid:q2,method:'monoEditOrdinary083',p:edit2}]})");
check('second correction restores date with no duplicate row',r.acked[0]===q2&&r.live.transactions.length===1&&r.live.transactions[0].date===today&&tables.Transactions.rows.length===2);
r=run("monoSync082({items:[{qid:q1,method:'monoEditOrdinary083',p:edit1},{qid:q2,method:'monoEditOrdinary083',p:edit2}]})");
check('retry already ACKed edits remains idempotent',r.acked.length===2&&r.live.transactions[0].date===today&&tables.Transactions.rows.length===2&&r.live.master.accounts[0].balance===950000);
r=run("monoSync082({items:[{qid:id,method:'monoSaveLive',p:create}]})");
check('retry create after corrections does not restore original data or duplicate',r.acked[0]===id&&r.live.transactions.length===1&&tables.Transactions.rows.length===2);
ctx.conflict={id,expected:run('monoOrdSig083_(monoReadLive().transactions[0])').replace('Tuku','Different'),next:{...r.live.transactions[0],date:previous},void:false};
r=run("monoSync082({items:[{qid:'m_dddddddddddddddddddddddddddddddd',method:'monoEditOrdinary083',p:conflict}]})");
check('real conflicting edit rejected, original row unchanged',r.acked.length===0&&/changed on another device/.test(r.failed.message)&&r.live.transactions[0].date===today);
const prevPeriod=run('monoPeriodForDate_(previous)');tables.Financial_Periods.appendRow([prevPeriod.period_id,prevPeriod.start_date,prevPeriod.end_date,'CLOSED','','']);
ctx.closed={id,expected:run('monoOrdSig083_(monoReadLive().transactions[0])'),next:{...r.live.transactions[0],date:previous},void:false};
r=run("monoSync082({items:[{qid:'m_eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',method:'monoEditOrdinary083',p:closed}]})");
check('closed destination period rejected, transaction remains unchanged',r.acked.length===0&&/closed/.test(r.failed.message)&&r.live.transactions[0].date===today&&r.live.master.accounts[0].balance===950000);
ctx.meta={id,expected:JSON.stringify(['  Tuku  ','coffee',[]]),name:'Tuku Cipete',category:'coffee',tags:[]};r=run("monoSync082({items:[{qid:'m_ffffffffffffffffffffffffffffffff',method:'monoEditTxMeta081',p:meta}]})");
check('legacy metadata signature accepted without balance changes',r.acked.length===1&&r.live.transactions[0].name==='Tuku Cipete'&&r.live.master.accounts[0].balance===950000);
// Queue a new create and its date correction in the same server batch, before the first ACK.
const second='m_22222222222222222222222222222222',secondQ='m_33333333333333333333333333333333';
ctx.create2={...ctx.create,id:second,name:'  Fore  ',amount:25000};
// Use a prior day in the same (open) current financial period if possible.
const prior=today!==period.start_date?period.start_date:today;ctx.prior=prior;
const synthetic={...ctx.create2,to:'',project:'',historical:false,rate:1,tags:[],name:'  Fore  '};ctx.synthetic=synthetic;
ctx.editNew={id:second,expected:run('monoOrdSig083_(synthetic)').replace('Fore','  Fore  '),next:{...synthetic,date:prior,name:'Fore'},void:false};
r=run("monoSync082({items:[{qid:create2.id,method:'monoSaveLive',p:create2},{qid:'m_33333333333333333333333333333333',method:'monoEditOrdinary083',p:editNew}]})");
check('create plus date edit in same batch posts once and keeps correct balance',r.acked.length===2&&r.live.transactions.length===2&&r.live.transactions.find(x=>x.id===second).date===prior&&r.live.master.accounts[0].balance===925000&&tables.Transactions.rows.length===3);
// Budget semantics unchanged: zero is an explicit limit, remove deletes the active target only.
ctx.budget={category:'coffee',period:'DEFAULT',mode:'amount',value:0,expected:''};
run('monoBudget083(budget)');check('zero budget remains active, not removed',run('monoReadLive().categoryBudgets083.some(x=>x.category==="coffee"&&x.value===0)'));
ctx.budgetRemove={...ctx.budget,mode:'remove',expected:JSON.stringify(['amount',0])};run('monoBudget083(budgetRemove)');check('remove budget does not change transaction balances',run('monoReadLive().categoryBudgets083.length===0&&monoReadLive().master.accounts[0].balance===925000'));
check('locks released after accepted and rejected operations',!heldScript&&!heldUser);
console.log('TOTAL',results.length,'PASS');fs.writeFileSync(base+'/BACKEND_TEST_RESULTS.txt',results.map(x=>'PASS '+x).join('\n')+'\nTOTAL '+results.length+' PASS\n');
