(()=>{
'use strict';
// Strip actual VT/ANSI formatting from report presentation text only.
// Keep the normalized JSON/journal and literal escaped payload data unchanged.
function displayText(value){
  return String(value)
    // Complete OSC strings (including terminal hyperlinks), DCS, SOS, PM and APC.
    .replace(/(?:\x1b\]|\x9d)[^\x07\x1b\x9c]*(?:\x07|\x1b\\|\x9c)/g,'')
    .replace(/(?:\x1b[PX^_]|[\x90\x98\x9e\x9f])[^\x1b\x9c]*(?:\x1b\\|\x9c)/g,'')
    // Complete CSI sequences: SGR colors, bold, cursor and erase commands.
    .replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]/g,'')
    // Character-set selection and common standalone VT escape commands.
    .replace(/\x1b[ -/]+[@-~]/g,'')
    .replace(/\x1b[78=>\\]/g,'')
    // A truncated CSI at the end of a line and an isolated ESC marker.
    .replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*(?=\r?\n|$)/g,'')
    .replace(/[\x1b\x90\x98\x9b\x9c\x9d\x9e\x9f]/g,'');
}

const $=id=>document.getElementById(id),data=JSON.parse($('report-data').textContent),coverage=JSON.parse($('coverage-data').textContent);
const tests=data.tests,suites=data.suites,modules=data.modules,summary=data.summary,run=data.run;
const byId=new Map(tests.map(t=>[t.id,t])),bySuite=new Map(suites.map(s=>[s.id,s])),byModule=new Map(modules.map(s=>[s.id,s])),art=new Map(data.artifacts.map(a=>[a.id,a]));
const n=(tag,text=null,cls='')=>{const x=document.createElement(tag);if(text!=null)x.textContent=displayText(text);if(cls)x.className=cls;return x};
const add=(el,...children)=>{el.append(...children.filter(Boolean));return el},text=t=>document.createTextNode(displayText(t)),T=s=>String(s||'unknown').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()),E=e=>e?.text??('['+T(e?.state||'not_captured')+'] '+(e?.note||'')),V=v=>v==null?'Not recorded':String(v),ms=v=>v==null?'Not recorded':v<1000?v+' ms':(v/1000).toFixed(3)+'s';
const color=s=>s==='passed'?'pass':['failed','broken'].includes(s)?'fail':['blocked','expected_failure'].includes(s)?'warn':'neutral';
const status=(s,label=T(s))=>n('span',label,'status '+color(s));
const box=(cls,...children)=>add(n('div',null,cls),...children);
const h=(level,t)=>n('h'+level,t);
const pre=(t,cls='')=>n('pre',t,cls);
const p=(t,cls='')=>n('p',t,cls);
const code=t=>n('span',V(t),'inline-tech');
const kv=pairs=>{const dl=n('dl',null,'kv');for(const[k,v]of pairs){dl.append(n('dt',k),add(n('dd'),typeof v==='object'&&v!==null?v:text(V(v))))}return dl};
const sub=(label,...children)=>add(n('section',null,'subpanel'),h(4,label),...children);
const table=(headers,rows,cls='table-min')=>{const t=n('table',null,cls),hr=n('tr');for(const a of headers)add(hr,n('th',a));t.append(add(n('thead'),hr));const b=n('tbody');for(const row of rows){const tr=n('tr');for(const c of row)tr.append(add(n('td'),typeof c==='object'&&c!==null?c:text(V(c))));b.append(tr)}return box('table-wrap',add(t,b))};
const btn=(label,fn,cls='link-button')=>{const b=n('button',label,cls);b.type='button';b.onclick=fn;return b};
const final=t=>t.attempts.find(a=>a.id===t.finalAttemptId);
const rate=summary.passRatePercent==null?'Not available':summary.passRatePercent.toFixed(2)+'%';
let state={view:'tests',selected:tests.find(t=>['failed','broken','blocked'].includes(t.status))?.id||tests[0]?.id||null,status:'all',suite:null,module:null,expanded:new Set()};
if(state.selected)state.expanded.add(byId.get(state.selected).suiteId);
function navigate(view){state.view=view;for(const key of ['overview','tests','run'])$('view-'+key).hidden=key!==view;document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-pressed',String(b.dataset.view===view))})}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>navigate(b.dataset.view));
let theme;try{theme=localStorage.getItem('qa-report-theme')}catch{}
function setTheme(v){document.documentElement.dataset.theme=v;document.querySelectorAll('[data-theme-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===v)));try{localStorage.setItem('qa-report-theme',v)}catch{}}
setTheme(theme==='dark'||theme==='light'?theme:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.querySelectorAll('[data-theme-choice]').forEach(b=>b.onclick=()=>setTheme(b.dataset.themeChoice));
$('brand').textContent=displayText(run.projectName+' QA Report');$('brand-date').textContent=(run.startedAt||'Unknown date')+' · Playwright';
$('run-top-status').append(status(run.runnerStatus==='passed'?'passed':'blocked',run.runnerStatus==='passed'?'Completed':'Review required'));$('run-top-duration').textContent=ms(run.durationMs);
for(const [label,v,cls]of [['Total',summary.total,''],['Passed',summary.counts.passed,'success-text'],['Failed',summary.counts.failed,'danger-text'],['Pass rate',rate,'']])$('test-summary').append(add(n('span',null,'summary-count'),n('b',v,cls),text(label)));
$('suite-count').textContent=$('suite-count-footer').textContent=suites.length+' suites';
function groupStats(arr){const passed=arr.filter(t=>t.status==='passed').length,failed=arr.filter(t=>t.status==='failed').length,broken=arr.filter(t=>t.status==='broken').length,eligible=passed+failed+broken;return {passed,failed,broken,eligible,rate:eligible?100*passed/eligible:null,page:arr.filter(t=>['smoke','routing'].includes(t.type)).length}}
function contextFilter(s,m,id=null){state.suite=s;state.module=m;state.selected=id;if(id&&byId.has(id))state.expanded.add(byId.get(id).suiteId);state.status='all';$('test-search').value='';navigate('tests');renderList()}
const main=$('overview-content'),header=add(n('section',null,'card'),box('header',box('',n('div','QA execution','section-kicker'),h(1,'Execution overview'),p((run.startedAt||'Unknown date')+' · '+suites.length+' suites','date')),status(run.runnerStatus==='passed'?'passed':'blocked',run.runnerStatus==='passed'?'Completed':'Review required')),box('header-note','',text('Results from the native Playwright run. Pass rate excludes skipped, blocked, unrun, unknown and expected-failure cases.')));
main.append(header);
const stats=box('overview-grid');for(const [label,v,cls]of [['Total tests',summary.total,''],['Passed',summary.counts.passed,'success-text'],['Failed',summary.counts.failed,'danger-text'],['Pass rate',rate,'success-text'],['Execution time',ms(run.durationMs),'']])stats.append(box('card stat',n('label',label),n('div',v,'value '+cls)));main.append(stats);
const ring=box('rate-ring',box('',n('strong',rate),n('small','passed')));ring.style.background='conic-gradient(var(--chart-green) 0 '+(summary.passRatePercent||0)+'%,var(--chart-track) '+(summary.passRatePercent||0)+'% 100%)';
const outcome=add(n('section',null,'card pad'),h(3,'Execution outcome'),box('rate-flex',ring,box('',n('strong',summary.counts.passed+' of '+summary.eligibleCount+' eligible tests passed'),p(Object.entries(summary.counts).filter(([k])=>!['passed','failed'].includes(k)).map(([k,v])=>v+' '+T(k)).join(' · '),'muted'),p(summary.flakyCount+' flaky · '+summary.attemptCount+' attempts','muted'))),box('callout',text(coverage?'Implementation coverage: '+coverage.implemented+' / '+coverage.discovered+' discovered items; '+coverage.unknown+' unknown expectations. This is not execution coverage.':'Coverage unknown: no independent coverage inventory supplied.')));
const suiteCard=add(n('section',null,'card pad'),h(3,'Results by suite'));for(const s of suites){const arr=tests.filter(t=>t.suiteId===s.id),g=groupStats(arr),bar=box('bar',n('span'));bar.firstChild.style.width=(g.rate||0)+'%';suiteCard.append(box('metric',box('row',btn(s.title,()=>contextFilter(s.id,null)),n('strong',g.passed+' / '+g.eligible)),bar,p(arr.length+' selected','xs muted')))}main.append(box('layout-two',outcome,suiteCard));
const issueRows=tests.filter(t=>['failed','broken','blocked'].includes(t.status)).map(t=>[n('span',byModule.get(t.moduleId)?.title||'Unclassified'),btn(t.title,()=>contextFilter(null,null,t.id)),T(final(t)?.failure?.classification||t.status),ms(final(t)?.durationMs)]);
main.append(box('section-head',box('',h(2,'Issues requiring investigation'))),box('card',issueRows.length?table(['Module','Test','Classification','Duration'],issueRows):p('No failed, broken or blocked tests recorded.','pad muted')));
const moduleRows=modules.map(m=>{const arr=tests.filter(t=>t.moduleId===m.id),g=groupStats(arr);return [btn(m.title,()=>contextFilter(null,m.id)),g.page,arr.length-g.page,arr.length,g.passed,g.failed,g.rate==null?'—':g.rate.toFixed(1)+'%']});
main.append(box('section-head',box('',h(2,'Module-wise results'),p('Selected cases grouped by application area.'))),box('card',table(['Module','Page checks','Other tests','Total','Passed','Failed','Pass rate'],moduleRows,'module-table')));
function matching(){const words=$('test-search').value.trim().toLowerCase().split(/\s+/).filter(Boolean);return tests.filter(t=>(state.status==='all'||t.status===state.status)&&(!state.suite||t.suiteId===state.suite)&&(!state.module||t.moduleId===state.module)&&words.every(w=>displayText([t.title,t.metadata.route,t.type,t.identity.logicalId,t.metadata.source.file,byModule.get(t.moduleId)?.title,bySuite.get(t.suiteId)?.title].join(' ')).toLowerCase().includes(w)))}
for(const [s,count]of [['all',summary.total],...Object.entries(summary.counts).filter(([k,v])=>v||['passed','failed'].includes(k))]){const b=btn(T(s)+' ',()=>{state.status=s;renderList()},'filter-button');b.dataset.status=s;b.append(n('span',count));$('status-filters').append(b)}
function renderList(){const list=$('suite-list'),scroll=list.scrollTop,matches=matching();$('result-count').textContent=matches.length+' of '+tests.length+' tests';$('context-filter').hidden=!state.suite&&!state.module;$('active-filter-label').textContent=displayText(bySuite.get(state.suite)?.title||byModule.get(state.module)?.title||'');
document.querySelectorAll('[data-status]').forEach(b=>{b.classList.toggle('active',b.dataset.status===state.status);b.setAttribute('aria-pressed',String(b.dataset.status===state.status))});
if(!matches.some(t=>t.id===state.selected)){state.selected=matches[0]?.id||null;if(state.selected)state.expanded.add(byId.get(state.selected).suiteId)}list.replaceChildren();
for(const s of suites){const group=matches.filter(t=>t.suiteId===s.id);if(!group.length)continue;const open=state.expanded.has(s.id),header=btn(null,()=>{open?state.expanded.delete(s.id):state.expanded.add(s.id);renderList()},'suite-button');header.setAttribute('aria-expanded',String(open));header.append(n('span',open?'▾':'▸','suite-arrow'),n('span',s.title,'suite-label'));const counts=n('span',null,'suite-counts');for(const st of Object.keys(summary.counts)){const c=group.filter(t=>t.status===st).length;if(c)counts.append(n('span',(st==='passed'?'✓ ':st==='failed'?'× ':T(st)+' ')+c,'suite-count '+color(st)))}header.append(counts);
const body=box('suite-cases');body.hidden=!open;if(open)for(const t of group){const b=btn(null,()=>{state.selected=t.id;showDetail();renderList()},'test-row'+(t.id===state.selected?' selected':''));b.setAttribute('aria-pressed',String(t.id===state.selected));const dot=n('span',t.status==='passed'?'✓':t.status==='failed'?'×':'–','test-dot'+(t.status==='failed'?' failed':t.status==='passed'?'':' other'));dot.setAttribute('aria-label',T(t.status));b.append(dot,add(n('span'),n('span',t.title,'test-name'),n('span',(byModule.get(t.moduleId)?.title||'Unclassified')+(t.metadata.route?' · '+t.metadata.route:''),'test-context')),n('span',ms(final(t)?.durationMs),'test-time'));body.append(b)}list.append(add(n('section',null,'suite-block'),header,body))}
if(!matches.length)list.append(p('No tests match the current search or filters.','empty-results'));list.scrollTop=scroll;showDetail()}
$('clear-context').onclick=()=>contextFilter(null,null);$('test-search').oninput=renderList;
function collection(label,d){const b=sub(label,p(T(d.state)+(d.note?' — '+d.note:''),'xs muted'));for(const item of d.items)b.append(pre(E(item.message||item.text),'observed-log'));return b}
function orderedNetwork(items){
 // Sequence represents captured request order; completion time puts the newest
 // response first (ties and historical records use sequence/capture order).
 return items.map((x,i)=>({x,i})).sort((a,b)=>{
  const time=o=>Date.parse(o.x.finishedAt||o.x.startedAt||'')||0;
  return time(b)-time(a)||(b.x.sequence??b.i)-(a.x.sequence??a.i)||b.i-a.i;
 }).map(o=>o.x);
}
const isNetworkError=x=>(x.response?.statusCode??0)>=400||x.transportState==='failed';
const isAPI=x=>x.purpose==='api'||['xhr','fetch'].includes(x.resourceType);
const isHtml=b=>typeof b?.text==='string'&&b.text.length>0&&/^text\/html(?:\s*;|$)/i.test(b.mediaType||'');
const htmlSummaries=new WeakMap();
function htmlSummary(body){
 if(htmlSummaries.has(body))return htmlSummaries.get(body);
 // Keep the template detached. Only extracted text is copied into the report.
 const template=document.createElement('template');
 template.innerHTML=body.text;
 const doc=template.content;
 const cleanText=value=>displayText(value).replace(/\s+/g,' ').trim().slice(0,500);
 const uniqueText=selector=>[...new Set(Array.from(doc.querySelectorAll(selector),x=>cleanText(x.textContent)).filter(Boolean))];
 const title=cleanText(doc.querySelector('title')?.textContent||'');
 const headings=uniqueText('h1, main h2').filter(text=>text!==title).slice(0,3);
 const messages=uniqueText('.errornote, .errorlist li, [role="alert"]').slice(0,4);
 const fields=uniqueText('form label').slice(0,8);
 const result={title,headings,messages,fields};
 htmlSummaries.set(body,result);
 return result;
}
function networkSelection(d){
 const ordered=orderedNetwork(d.items),errors=ordered.filter(isNetworkError);
 const htmlSubmit=ordered.find(x=>x.method==='POST'&&isHtml(x.response?.body));
 const primary=errors.length?errors:ordered.length?[ordered.find(isAPI)||htmlSubmit||ordered[0]]:[];
 return {ordered,errors,primary,history:ordered.filter(x=>!primary.includes(x))};
}
function routeFor(t,a){
 const traffic=orderedNetwork(a?.diagnostics?.network?.items||[]);
 const nav=traffic.find(x=>x.purpose==='navigation'||x.resourceType==='document');
 const route=t.metadata.route,base=run.environment.baseUrl;
 if(route){try{return new URL(route,base||nav?.url||undefined).href}catch{return route}}
 return nav?.url||'Not recorded';
}
function routeMessage(t,a){
 const b=add(n('section',null,'subpanel route-message'),box('route-line',n('strong','Route/URL','route-label'),n('span',routeFor(t,a),'inline-tech route-url')),n('h4','Message','message-heading'));
 const stack=box('message-stack'),d=a?.diagnostics,entries=[];
 function observe(value,source,kind,time=null){if(value)entries.push({value,source,kind,time})}
 if(d){
  const {errors,primary}=networkSelection(d.network);
  for(const x of errors.length?errors:primary){
   const r=x.response,err=isNetworkError(x);
   const source=x.method+' '+x.url+(r?' · HTTP '+r.statusCode:' · '+T(x.transportState))+(err&&a.status==='passed'?' · observed in passed test':'');
   if(x.transportState==='failed')observe(E(x.transportError),source,'error',x.finishedAt||x.startedAt);
   else if(r?.message?.text)observe(r.message.text,source+(r.message.note?' · '+r.message.note:''),err?'error':'observed',x.finishedAt||x.startedAt);
   else {
    const html=isHtml(r?.body)?htmlSummary(r.body):null;
    const caption=html?.messages.join('\n')||html?.headings[0]||(err?html?.title:null);
    if(caption)observe(caption,source+' · HTML response',err?'error':'observed',x.finishedAt||x.startedAt);
    else if(err)observe('HTTP '+r.statusCode+(r.statusText?' '+r.statusText:'')+' — '+(r.message?.note||'No response message recorded'),source,'error',x.finishedAt||x.startedAt);
   }
  }
  for(const x of d.uiMessages.items){
   if(x.text?.text&&(x.kind==='validation'||x.kind==='alert'||x.severity==='error'))observe(x.text.text,'Observed UI '+T(x.kind),'observed',x.time);
  }
  if(!errors.length&&['failed','broken','blocked','expected_failure','unknown'].includes(a.status)){
   const check=a.assertions.findLast(x=>x.status==='failed')?.title||a.steps.findLast(s=>s.status==='failed')?.title;
   observe(t.identity.logicalId+(check?'\n'+check:''),'Recorded scenario'+(check?' / failed check':'')+'; no HTTP error recorded','neutral');
  }
 }
 if(!entries.length)observe(t.identity.logicalId,a?'Recorded scenario · no application message captured':'No recorded execution','neutral');
 // Null timestamps are scenario context, not fabricated event times.
 entries.sort((a,b)=>(Date.parse(b.time)||0)-(Date.parse(a.time)||0));
 // Merge identical display messages within this attempt only. Preserve every
 // distinct source and the strongest (error) styling; leave raw evidence intact.
 const merged=[],byMessage=new Map();
 for(const x of entries){
  const key=displayText(x.value).replace(/\r\n/g,'\n').trim();
  const previous=x.kind==='neutral'?null:byMessage.get(key);
  if(previous){
   previous.sources.add(x.source);
   previous.count++;
   if(x.kind==='error')previous.kind='error';
  }else{
   const item={...x,sources:new Set([x.source]),count:1};
   merged.push(item);
   if(x.kind!=='neutral')byMessage.set(key,item);
  }
 }
 for(const x of merged)stack.append(box('message-entry '+x.kind,n('div',x.value,'message-value'),...Array.from(x.sources,source=>n('div',source,'message-source')),x.count>1?n('div',x.count+' recorded observations','message-source'):null));
 b.append(stack);return b;
}
function payload(label,b){
 const value=b?.text??b?.note??'No response recorded',raw=n('pre',null,b?.text==null?'unavailable-payload':'');
 // Keep the full captured payload for inspection.
 raw.textContent=value;
 return box('',h(4,label),raw,b?.text!=null&&b.note?p(b.note,'xs muted payload-note'):null);
}
function responsePayload(body){
 if(!isHtml(body))return payload('Response payload',body);
 const {title,headings,messages,fields}=htmlSummary(body);
 const raw=n('pre');
 raw.textContent=body.text;
 const source=add(n('details',null,'html-source'),n('summary','View raw HTML'),raw);
 const contentType=p(body.mediaType,'xs muted payload-note');
 const summary=box('html-response-summary',
  title?n('strong',title):null,
  ...headings.map(value=>p(value)),
  ...messages.map(value=>p(value,'html-response-message')),
  fields.length?p('Form fields · '+fields.join(' · '),'xs muted'):null);
 return box('',h(4,'Response payload'),contentType,summary.childNodes.length?summary:null,source);
}
function apiCard(x,primary,route){
 const r=x.response,err=isNetworkError(x),codeValue=r?.statusCode;
 let endpoint=x.url;
 try{const u=new URL(x.url),host=new URL(route);if(u.origin===host.origin)endpoint=u.pathname+u.search+u.hash}catch{}
 const endpointText=code(endpoint);endpointText.title=x.url;
 const technical=add(n('details',null,'api-technical'),add(n('summary',null,'api-technical-toggle'),n('span','Headers & technical details'),n('span','›','tech-chevron')),
  box('api-technical-body',kv([['Full URL',code(x.url)],['Transport',T(x.transportState)],['Request order',x.sequence+1],['Started',V(x.startedAt)],['Finished',V(x.finishedAt)],['Expected HTTP status',x.expectedHttpStatuses.join(', ')||'Not specified'],['Expectation',T(x.expectationMatch)],['Request headers',T(x.requestHeaders.state)],['Response headers',T(r?.headers.state||'not_captured')]]),
  p('Response message: '+E(r?.message),'api-capture-note'),x.transportState==='failed'?pre(E(x.transportError),'error-log'):null,
  box('api-grid',payload('Request header values', {text:JSON.stringify(x.requestHeaders.items,null,2),note:x.requestHeaders.note}),payload('Response header values',{text:JSON.stringify(r?.headers.items||[],null,2),note:r?.headers.note}))));
 const card=box('api-demo compact-api'+(err?' api-error':''),box('requestline',n('span',x.method,'method'),status(err?'failed':codeValue>=200&&codeValue<300?'passed':'unknown',r?codeValue+' '+r.statusText:T(x.transportState)),n('span',ms(x.durationMs),'xs muted tabnum')),box('api-endpoint',endpointText),box('api-grid compact-payloads',payload('Request payload',x.requestBody),responsePayload(r?.body)),technical);
 card.dataset.httpStatus=String(codeValue??'unknown');card.dataset.endpoint=x.url;card.dataset.responseVisibility=primary?'primary':'history';
 return card;
}
function network(d,t,a){
 const {ordered,errors,primary,history}=networkSelection(d);
 const route=routeFor(t,a);
 const b=add(n('section',null,'subpanel network-panel'),box('network-title',h(4,'HTTP & API responses'),n('span',ordered.length+' recorded','xs muted tabnum')));
 const note=errors.length?errors.length+' HTTP / transport error'+(errors.length===1?'':'s')+' shown · newest first'+(a.status==='passed'?' · test passed':''):primary.length?(isAPI(primary[0])?'Latest API response':primary[0].method==='POST'&&isHtml(primary[0].response?.body)?'Latest HTML form response':'Latest HTTP response')+' shown':'No HTTP requests recorded.';
 b.append(p(note+(d.note?' · '+d.note:''),'network-note'),box('primary-responses',...primary.map(x=>apiCard(x,true,route))));
 if(history.length){
  const label=history.length+' '+(errors.length?'other':'earlier')+' response'+(history.length===1?'':'s');
  const hist=box('history-responses');
  const details=add(n('details',null,'response-history'),add(n('summary',null,'response-toggle'),n('span','›','toggle-chevron'),n('span','Show '+label,'show-label'),n('span','Hide '+label,'hide-label'),n('span','Newest first','xs muted history-hint')),hist);
  // Build closed history only when opened; full evidence is already in JSON.
  details.addEventListener('toggle',()=>{if(details.open&&!hist.childNodes.length)for(const x of history)hist.append(apiCard(x,false,route))});
  b.append(details);
 }
 return b;
}
function attemptBody(t,a,prior=false){const top=prior?box('prior-attempt',h(4,'Prior attempt '+(a.retryIndex+1)),status(a.status)):box('');
const steps=sub('QA test steps');steps.className+=' qa-steps';const depths=new Map();const rows=a.steps.map((s,i)=>{const depth=s.parentId?(depths.get(s.parentId)||0)+1:0;depths.set(s.id,depth);return [n('span',i+1,'step-no'),add(n('span'),text('  '.repeat(Math.min(depth,5))+s.title),s.error.state==='captured'?pre(E(s.error),'error-log'):null),add(n('span',null,'step-status'),status(s.status),text(' '+ms(s.durationMs)))]});steps.append(rows.length?table(['#','User action / verification','Result'],rows):p('No recorded steps.','result-note'));
const assertions=sub('Expected and actual assertions');for(const x of a.assertions)assertions.append(box('compare',box('expected',h(4,x.title),p(E(x.expected),'evidence-wrap')),box('actual'+(x.status==='passed'?' passed-actual':''),h(4,T(x.status)+' · Actual'),p(E(x.actual),'evidence-wrap'))));if(!a.assertions.length)assertions.append(p('No structured assertion values captured.','result-note'));
const visuals=sub('Screenshot evidence');for(const id of a.artifactIds){const x=art.get(id);if(x?.kind==='screenshot'&&x.state==='captured'&&x.mediaType==='image/png'){const img=n('img');img.src='data:image/png;base64,'+x.content;img.alt=displayText(x.name);img.loading='lazy';img.decoding='async';const zoom=btn(null,()=>{const dialog=$('screenshot-dialog'),image=$('dialog-image');image.src=img.src;image.alt=img.alt;dialog.showModal()},'screenshot-open');zoom.setAttribute('aria-label','View screenshot at full size');zoom.append(img);visuals.append(zoom,p(x.name+' · '+x.sizeBytes+' bytes','xs muted'))}}if(!visuals.querySelector('img'))visuals.append(box('evidence-layout',n('div','IMG','evidence-icon'),box('',n('strong','Screenshot / trace'),p('No approved screenshot captured.','xs muted'))));
const guidance=add(n('section',null,'subpanel investigation'),h(4,a.failure?'Investigation guidance':'QA assessment'),a.failure?kv([['Classification',T(a.failure.classification)],['Confidence',T(a.failure.confidence)],['Severity',T(a.failure.severity)]]):p('Review the captured assertions and evidence; a pass does not establish complete module coverage.','small muted'));if(a.failure){const ul=n('ul');for(const g of a.failure.guidance)ul.append(n('li',g));guidance.append(ul)}
const d=a.diagnostics,developer=add(n('section',null,'subpanel developer'),h(4,'Recorded diagnostics'),kv([['Observed UI / message',T(d.uiMessages.state)],['Browser console',T(d.browserConsole.state)],['Backend / DB errors',T(d.backendLogs.state)+' / '+T(d.databaseLogs.state)]]),box('divider'),collection('UI messages',d.uiMessages),collection('Browser console',d.browserConsole),collection('Page errors',d.pageErrors),collection('Backend logs',d.backendLogs),collection('Database logs',d.databaseLogs));
const logs=box('',h(4,'Execution result'));for(const x of a.runnerErrors)logs.append(pre(E(x.message),'error-log'),pre(E(x.stack),'error-log'));if(!a.runnerErrors.length)logs.append(pre('Native result: '+V(a.rawStatus)+'\nNo runner error recorded.','observed-log'));
const native=add(n('section',null,'automation'),box('row',h(4,'Playwright execution details'),n('span','Test-engine diagnostics','xs muted')),box('automation-grid',box('',kv([['Test identifier',code(t.identity.logicalId)],['Runner test ID',code(t.identity.runnerTestId)],['Test file',code(t.metadata.source.file)],['Source line',V(t.metadata.source.line)],['Recorded status',V(a.rawStatus)],['Execution duration',ms(a.durationMs)],['Retry index',a.retryIndex],['Worker index',a.workerIndex],['Assertion count',a.assertions.length]])),logs));
return add(top,box('detail-stack redesigned-stack',routeMessage(t,a),network(d.network,t,a),visuals,steps,assertions,guidance,developer),native)}
function showDetail(){const detail=$('selected-content'),t=byId.get(state.selected);detail.replaceChildren();$('result-context').replaceChildren();if(!t){detail.append(box('card pad',p('No selected test.','muted')));return}const a=final(t);$('result-context').append(n('span','Test results'),n('span','›'),n('span',bySuite.get(t.suiteId)?.title),n('span','›'),n('strong',byModule.get(t.moduleId)?.title));$('selected-test-position').textContent=(tests.indexOf(t)+1)+' / '+tests.length;const passed=t.status==='passed',article=add(n('article',null,passed?'card result-card pass-detail':'card failure'),box('failure-header',n('div',(byModule.get(t.moduleId)?.title||'Unclassified')+' · '+T(t.type),'section-kicker'),box('failure-title',h(3,t.title),status(t.status)),box('meta',n('span','Duration: '+ms(a?.durationMs)),t.flaky?status('blocked','Flaky'):null,a?.failure?status('blocked',T(a.failure.classification)):null),box(passed?'pass-summary':'summary',n('strong','Result summary: '),text(E(t.summary)))),box('compare',box('expected',h(4,'✓ Expected result'),p(E(t.expected),'evidence-wrap')),box('actual'+(passed?' passed-actual':''),h(4,(passed?'✓':'—')+' Actual result'),p(E(a?.actual),'evidence-wrap'))));
if(a){article.append(attemptBody(t,a));for(const older of t.attempts.filter(x=>x!==a))article.append(attemptBody(t,older,true))}else {article.append(box('detail-stack redesigned-stack',routeMessage(t,null),sub('HTTP & API responses',p('Not captured')),sub('Screenshot evidence',p('Not captured')),sub('QA test steps',p('No recorded execution.'))),add(n('section',null,'automation'),h(4,'Playwright execution details'),kv([['Test identifier',code(t.identity.logicalId)],['Source',code(t.metadata.source.file)],['Status',T(t.status)]])))}detail.append(article)}
const r=$('run-content');r.append(box('section-head',box('',h(1,'Run information'),p('Recorded execution metadata and evidence availability.'))),box('coverage-grid',add(n('section',null,'card'),box('card-head',h(3,'Execution environment')),kv([['Project',run.projectName],['Test engine',run.engine.name+' '+V(run.engine.version)],['Run date',run.startedAt],['Duration',ms(run.durationMs)],['Runner status',run.runnerStatus],['Runner exit code',run.runnerExitCode],...Object.entries(run.environment).map(([k,v])=>[T(k),v])])),add(n('section',null,'card'),box('card-head',h(3,'Coverage assessment')),kv(coverage?[['Discovered items',coverage.discovered],['Implemented',coverage.implemented],['Unknown',coverage.unknown],['Execution coverage','Not inferred from planning data']]:[['Coverage','Unknown — no independent inventory']]))),add(n('section',null,'card pad'),h(3,'Evidence and provenance'),p('Actual Playwright execution data; missing evidence is explicitly labeled. No Allure or external report service.'),...run.warnings.map(w=>p(w.source+': '+w.message,'small muted'))));

// View recorded screenshots locally; no external requests.
const dialog=$('screenshot-dialog'),dialogImage=$('dialog-image');
$('close-screenshot').onclick=()=>dialog.close();
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});
dialog.addEventListener('close',()=>dialogImage.removeAttribute('src'));

// Frame-synchronized splitter: one layout write per animation frame, no DOM
// geometry reads on pointermove. Persist only once at release.
function initSplitPane(){
 const shell=$('results-shell'),handle=$('report-splitter'),mobile=matchMedia('(max-width:699px)'),storage='qa-report-suite-width-v1';
 let desired=null,current=320,frame=0,pending=320,drag=null,available=0,limits={min:220,max:660};
 try{const s=localStorage.getItem(storage);if(s!==null&&Number.isFinite(Number(s)))desired=Number(s)}catch{}
 function measure(){const w=shell.clientWidth;if(!w)return false;available=w;const min=w<850?190:220;limits={min,max:Math.max(min,Math.min(660,w-350-20))};return true}
 const clamp=w=>Math.round(Math.min(limits.max,Math.max(limits.min,w)));
 const initial=()=>Math.min(390,Math.max(245,available*.31));
 function apply(w){current=clamp(w);shell.style.setProperty('--suite-width',current+'px');handle.setAttribute('aria-valuemin',limits.min);handle.setAttribute('aria-valuemax',limits.max);handle.setAttribute('aria-valuenow',current);handle.setAttribute('aria-valuetext',current+' pixels')}
 function persist(){desired=current;try{localStorage.setItem(storage,String(current))}catch{}}
 function schedule(w){pending=w;if(!frame)frame=requestAnimationFrame(()=>{frame=0;apply(pending)})}
 function flush(){if(frame){cancelAnimationFrame(frame);frame=0;apply(pending)}}
 function onResize(){if(mobile.matches||drag)return;const old=available;if(measure()&&(old!==available||!shell.style.getPropertyValue('--suite-width')))apply(desired??initial())}
 function finish(e){
  if(!drag||e.pointerId!==drag.id)return;
  if(e.type==='pointerup')pending=drag.width+e.clientX-drag.x;
  if(frame){cancelAnimationFrame(frame);frame=0}
  apply(pending);const id=drag.id;drag=null;document.documentElement.classList.remove('qa-resizing');handle.classList.remove('is-dragging');
  persist();if(handle.hasPointerCapture(id))handle.releasePointerCapture(id);
 }
 handle.addEventListener('pointerdown',e=>{
  if(mobile.matches||e.button!==0||!measure())return;
  e.preventDefault();flush();drag={id:e.pointerId,x:e.clientX,width:current};pending=current;
  handle.setPointerCapture(e.pointerId);document.documentElement.classList.add('qa-resizing');handle.classList.add('is-dragging');
 });
 handle.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId)schedule(drag.width+e.clientX-drag.x)});
 for(const k of ['pointerup','pointercancel','lostpointercapture'])handle.addEventListener(k,finish);
 const reset=()=>{if(!measure())return;flush();desired=null;try{localStorage.removeItem(storage)}catch{}apply(initial())};
 handle.addEventListener('dblclick',reset);
 handle.addEventListener('keydown',e=>{
  if(mobile.matches||!measure())return;
  const step=e.shiftKey?40:16;
  if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();apply(current+(e.key==='ArrowLeft'?-step:step));persist()}
  else if(e.key==='Home'||e.key==='End'){e.preventDefault();apply(e.key==='Home'?limits.min:limits.max);persist()}
  else if(e.key==='Enter'){e.preventDefault();reset()}
 });
 if(typeof ResizeObserver==='function')new ResizeObserver(onResize).observe(shell);
 window.addEventListener('resize',onResize);onResize();
}
renderList();navigate('tests');initSplitPane();
})();
