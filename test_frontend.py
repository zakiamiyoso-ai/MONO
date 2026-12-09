from pathlib import Path
from playwright.sync_api import sync_playwright
import json, datetime, time
import sys
root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parent
src=(root/'Index.html').read_text().replace('MONO_STORAGE_SCOPE_07','test084scope',1)
# All data here is fabricated. No real database or credentials.
from zoneinfo import ZoneInfo
now=datetime.datetime.now(ZoneInfo('Asia/Jakarta')); day=now.date().isoformat();
month=now.month+int(now.day>=25); year=now.year+(month>12); month=(month-1)%12+1
period=f'{year}-{month:02}'; prev_y=year-(month==1); prev_m=12 if month==1 else month-1
start=f'{prev_y}-{prev_m:02}-25'; end=period+'-24'
master={'accounts':[{'id':'wallet1','name':'Mandiri','brand':'Mandiri','type':'BANK','date':'2020-01-01','balance':950000,'opening':1000000,'reserved':0}], 'cards':[], 'bills':[], 'pockets':[], 'investments':[], 'projects':[]}
tx={'id':'m_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','date':day,'period':period,'project':'','type':'EXPENSE','name':'Tuku','currency':'IDR','amount':50000,'rate':1,'idr':50000,'status':'POSTED','replaces':'','engine':'live1','createdAt':'2026-01-01T01:00:00','recordedAt':'2026-01-01T01:00:00.000Z','historical':False,'account':'wallet1','card':'','to':'','category':'coffee','group':'LIFESTYLE','tags':[],'pocket':'','bill':'','purchase':''}
live={'master':master,'archivedPockets':[],'transactions':[tx],'categories':[{'id':'food','scope':'PERSONAL','project':'','parent':'','name':'Food & Beverage','type':'EXPENSE','group':'LIFESTYLE','active':True},{'id':'coffee','scope':'PERSONAL','project':'','parent':'food','name':'Coffee','type':'EXPENSE','group':'LIFESTYLE','active':True},{'id':'salary','scope':'PERSONAL','project':'','parent':'','name':'Salary','type':'INCOME','group':'INCOME','active':True}],'tags':[],'targets':{},'purchases':[],'bills':{},'allocated':{},'closedPeriods':[],'categoryBudgets083':[],'projectLines083':{},'starting':'2020-01-01','period':{'period_id':period,'start_date':start,'end_date':end}}
setup={'completed':True,'draft':{'name':'Test','theme':'light','start':'2020-01-01','targets':{},**master},'connection':{'today':day,'period':live['period'],'tables':28,'version':'1'},'step':0,'revision':0}
fixture={'setup':setup,'live':live,'at':'09:00','verifiedAt084':int(time.time()*1000),'acked084':[]}
# Dynamic RPC mock queues callbacks so tests control ordering and errors.
bridge="""window.__rpc=[];window.google={script:{get run(){let ok,fail;return new Proxy({}, {get(_,k){if(k==='withSuccessHandler')return fn=>{ok=fn;return this.proxy};if(k==='withFailureHandler')return fn=>{fail=fn;return this.proxy};return arg=>window.__rpc.push({method:k,arg,ok,fail});}})}}};"""
# Correct chaining closure without relying on this binding.
bridge="""window.__rpc=[];window.google={script:{get run(){let ok,fail;const p=new Proxy({}, {get(_,k){if(k==='withSuccessHandler')return fn=>{ok=fn;return p};if(k==='withFailureHandler')return fn=>{fail=fn;return p};return arg=>window.__rpc.push({method:k,arg,ok,fail});}});return p;}}};"""
results=[]
def check(name,actual):
 if not actual: raise AssertionError(name)
 results.append(name); print('PASS',name,flush=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=__import__('os').environ.get('CHROMIUM_PATH','/usr/lib/chromium/chromium'),headless=True,args=['--no-sandbox'])
 ctx=browser.new_context(viewport={'width':390,'height':844})
 errors=[]
 ctx.route('https://**/*',lambda route:route.abort())
 def render_doc(saved):
  shim="""class FakeStorage084{constructor(o){this.m=new Map(Object.entries(o))}get length(){return this.m.size}key(i){return [...this.m.keys()][i]??null}getItem(k){return this.m.has(k)?this.m.get(k):null}setItem(k,v){this.m.set(String(k),String(v))}removeItem(k){this.m.delete(k)}};Object.defineProperty(window,'localStorage',{value:new FakeStorage084("""+json.dumps(saved)+"""),configurable:true});"""
  return src.replace('<head>','<head><script>'+shim+bridge+'</script>',1)
 seed={'mono07:test084scope:snapshot':json.dumps(fixture)}
 page=ctx.new_page();page.on('pageerror',lambda err:errors.append(str(err)))
 page.set_content(render_doc(seed),wait_until='domcontentloaded');page.wait_for_timeout(300)
 print('errors',errors, 'state',page.evaluate("({ready07,bootInFlight083,metrics:bootMetrics084,err:error07,queue:queue07().length,rpc:__rpc.map(x=>x.method)})"))
 check('fresh cache renders Home immediately',page.evaluate("ready07 && !document.body.classList.contains('onboarding-open')"))
 check('fresh cache avoids boot RPC',page.evaluate('__rpc.length===0'))
 check('baseline balance',page.evaluate('live.master.accounts[0].balance===950000'))
 # Existing synced date correction: actual active projection functions and actual editor route.
 page.evaluate("liveEditTx(0)"); page.wait_for_timeout(80)
 newdate=f'{prev_y}-{prev_m:02}-24'
 page.evaluate("date=>{document.querySelector('[data-ob=\"lv.date\"]').value=date;liveSubmit()}",newdate)
 print('edit state', page.evaluate("({error:obEl('liveError').textContent,queue:queue07(),tx:live.transactions[0]})"))
 check('date edit queues one ordinary correction',page.evaluate("queue07().length===1 && queue07()[0].method==='monoEditOrdinary083'"))
 check('date edit changes period, keeps ID and cash',page.evaluate("d=>live.transactions[0].date===d&&live.transactions[0].period===period07(d)&&live.transactions[0].id===base07.transactions[0].id&&live.master.accounts[0].balance===950000&&live.transactions[0].pending",newdate))
 check('no extra RPC before sync',page.evaluate('__rpc.length===0'))
 # Simulate existing edit followed by a second date correction before sync.
 page.evaluate("liveEditTx(0)"); page.evaluate("date=>{document.querySelector('[data-ob=\"lv.date\"]').value=date;liveSubmit()}",day)
 check('multiple pending edits retain one effective transaction',page.evaluate("queue07().length===2&&live.transactions.length===1&&live.transactions[0].date===localToday07()&&live.master.accounts[0].balance===950000"))
 check('manual sync sends ordered correction queue',page.evaluate("manualSync07();__rpc.length===1&&__rpc[0].method==='monoSync082'&&__rpc[0].arg.items.length===2"))
 # checkpoint quota failure retains old base and full queue
 page.evaluate("""()=>{window.__realSet=Object.getPrototypeOf(localStorage).setItem;Object.getPrototypeOf(localStorage).setItem=function(k,v){if(k.endsWith(':snapshot'))throw Error('quota test');return __realSet.call(this,k,v)};const r=__rpc.shift();let d=copy07(live);d.transactions.forEach(t=>delete t.pending);r.ok({setup:setup07,live:d,acked:r.arg.items.map(x=>x.qid),today:localToday07()});}""")
 check('failed checkpoint keeps both queue items and previous confirmation time',page.evaluate("queue07().length===2&&base07.transactions[0].date===localToday07()&&error07.includes('checkpoint failed')&&retryAt082>0"))
 page.evaluate("Object.getPrototypeOf(localStorage).setItem=__realSet;manualSync07()")
 check('retry sends first pending item only',page.evaluate("__rpc.length===1&&__rpc[0].arg.items.length===1"))
 # first ACK uses the intermediate corrected date; second remains in queue and is reapplied.
 page.evaluate("""d=>{const r=__rpc.shift(),snap=copy07(base07);snap.transactions[0].date=d;snap.transactions[0].period=period07(d);r.ok({setup:setup07,live:snap,acked:r.arg.items.map(x=>x.qid),today:localToday07()})}""",newdate)
 check('first ACK checkpoints then removes only first item',page.evaluate("queue07().length===1&&base07.transactions[0].date!==live.transactions[0].date&&live.master.accounts[0].balance===950000"))
 page.wait_for_timeout(230)
 check('remaining edit drains automatically',page.evaluate("__rpc.length===1&&__rpc[0].arg.items.length===1"))
 page.evaluate("""()=>{const r=__rpc.shift(),snap=copy07(live);snap.transactions.forEach(t=>delete t.pending);r.ok({setup:setup07,live:snap,acked:r.arg.items.map(x=>x.qid),today:localToday07()})}""")
 check('final ACK clears Pending, preserves balance and stable ID',page.evaluate("queue07().length===0&&!live.transactions[0].pending&&live.transactions.length===1&&live.master.accounts[0].balance===950000&&live.transactions[0].id==='m_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'"))
 # Normalized queued create and signature compatibility.
 check('legacy signature trim normalization',page.evaluate("(()=>{const t=live.transactions[0],a=JSON.parse(ordSig083(t));a[10]='  Tuku  ';return canonicalSig084(JSON.stringify(a),10,12)===ordSig083(t)})()"))
 check('new queued create trims locally',page.evaluate("(()=>{const d=apply08(copy07(live),{method:'monoSaveLive',p:{...live.transactions[0],id:'m_bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',name:'  Tuku  ',amount:25000}});return d.transactions.at(-1).name==='Tuku'&&d.master.accounts[0].balance===925000})()"))
 # A stale cache leads to boot request but never overlaps manual sync.
 page.evaluate("verifiedAt084=Date.now()-3600000;obLoad()")
 check('stale cache requests boot without hiding Home',page.evaluate("bootInFlight083&&__rpc.length===1&&__rpc[0].method==='monoBoot083'&&!document.body.classList.contains('onboarding-open')"))
 page.evaluate('manualSync07()')
 check('manual sync waits for boot',page.evaluate('manualRequested084&&__rpc.length===1'))
 page.evaluate("(()=>{const r=__rpc.shift();r.ok({setup:setup07,live:copy07(base07)})})()")
 check('manual sync runs after boot confirmation',page.evaluate("__rpc.length===1&&__rpc[0].method==='monoSync082'"))
 page.evaluate("(()=>{const r=__rpc.shift();r.ok({setup:setup07,live:copy07(base07),acked:[],today:localToday07()})})()")
 # Network error and malformed ACK must not discard a valid queued transaction.
 page.evaluate("(()=>{const p={...live.transactions[0],id:'m_11111111111111111111111111111111',name:'Mock coffee',amount:10000};enqueue08('monoSaveLive',p);manualSync07();const r=__rpc.shift();r.fail({message:'HTTP 0'});})()")
 check('HTTP 0 retains queue and optimistic balance',page.evaluate("queue07().length===1&&live.master.accounts[0].balance===940000&&error07.includes('HTTP 0')&&retryAt082>0"))
 page.evaluate("manualSync07();(()=>{const r=__rpc.shift();r.ok({setup:setup07,live:copy07(base07),acked:['m_wrong_ack'],today:localToday07()})})()")
 check('malformed ACK does not discard queued change',page.evaluate("queue07().length===1&&error07.includes('inconsistent sync response')&&base07.master.accounts[0].balance===950000"))
 page.evaluate("manualSync07();(()=>{const r=__rpc.shift();const snap=copy07(live);snap.transactions.forEach(t=>delete t.pending);r.ok({setup:setup07,live:snap,acked:r.arg.items.map(x=>x.qid),today:localToday07()})})()")
 check('confirmed retry clears queue without double debit',page.evaluate("queue07().length===0&&live.transactions.length===2&&live.master.accounts[0].balance===940000"))
 # A readable but unwritable store must not hide pending records or fall through to direct write.
 page.evaluate("(()=>{const p={...live.transactions[0],id:'m_22222222222222222222222222222222',name:'Mock bill',amount:1000};enqueue08('monoSaveLive',p);storage07=false;manualSync07();let rejected=false;obCall('monoSaveLive',p,()=>{},()=>{rejected=true});window.__blockedWrite=rejected;})()")
 check('read-only storage keeps pending visible and blocks direct online mutation',page.evaluate("queue07().length===1&&__blockedWrite&&__rpc.length===0&&error07.includes('read-only')"))
 page.evaluate("storage07=true;manualSync07();(()=>{const r=__rpc.shift(),snap=copy07(live);snap.transactions.forEach(t=>delete t.pending);r.ok({setup:setup07,live:snap,acked:r.arg.items.map(x=>x.qid),today:localToday07()})})()")
 # Corrupt queue blocks sync and stays intact.
 page.evaluate("localStorage.setItem(key07+'q:broken','not json');manualSync07()")
 check('unreadable queue blocks request, retains raw bytes',page.evaluate("queueFault084&&__rpc.length===0&&localStorage.getItem(key07+'q:broken')==='not json'"))
 page.evaluate("localStorage.removeItem(key07+'q:broken');queue07();error07='';")
 # Test reload with stale previously acknowledged queue record (crash between checkpoint and delete).
 page.evaluate("""()=>{const id='m_cccccccccccccccccccccccccccccccc';const snap=JSON.parse(localStorage.getItem(key07+'snapshot'));snap.acked084=[id];localStorage.setItem(key07+'q:'+id,JSON.stringify({qid:id,method:'monoSaveLive',at:Date.now(),p:{...base07.transactions[0],id}}));localStorage.setItem(key07+'snapshot',JSON.stringify(snap));}""")
 saved=page.evaluate('Object.fromEntries(localStorage.m)');page.close();page=ctx.new_page();page.on('pageerror',lambda err:errors.append(str(err)));page.set_content(render_doc(saved),wait_until='domcontentloaded');page.wait_for_timeout(200)
 check('reload cleans confirmed queue before replay',page.evaluate("queue07().length===0&&live.transactions.length===3&&live.master.accounts[0].balance===939000&&localStorage.getItem(key07+'q:m_cccccccccccccccccccccccccccccccc')===null"))
 check('no browser runtime exceptions',not errors)
 browser.close()
print('TOTAL',len(results),'PASS')
(root/'TEST_RESULTS.txt').write_text('\n'.join('PASS '+x for x in results)+f'\nTOTAL {len(results)} PASS\n')
