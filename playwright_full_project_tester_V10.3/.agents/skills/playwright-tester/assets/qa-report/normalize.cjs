const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {clean}=require('./diagnostic-text.cjs');
const statuses=['passed','failed','broken','skipped','blocked','not_run','unknown','expected_failure'];
const ev=(v,origin='runner',note=null)=>v==null?{state:'not_captured',text:null,origin,note:note||'Not captured'}:{state:'captured',text:String(v),origin,note};
const none=(note,state='not_captured')=>({state,text:null,origin:'unknown',note});
const loc={file:null,line:null,column:null};
const warning=(message,source='runner',caseId=null,attemptId=null)=>({severity:'warning',source,message,caseId,attemptId});
const diagnosticsEmpty=()=>Object.fromEntries(['network','uiMessages','browserConsole','pageErrors','backendLogs','databaseLogs'].map(k=>[k,{state:'not_captured',items:[],note:'No collector evidence available'}]));
const slug=s=>crypto.createHash('sha256').update(s).digest('hex').slice(0,14);
function classifyAttempt(raw){
 if(!raw)return 'unknown';
 if(raw.workerIndex===-1)return raw.status==='skipped'&&raw.expectedStatus==='skipped'?'skipped':'not_run';
 if(raw.status==='skipped')return 'skipped';
 if(raw.errors?.some(e=>e.environmentHint||/Executable doesn't exist|Failed to launch|browserType\.launch:.*(not found|closed)|Missing X server/i.test(e.message)))return 'blocked';
 if(raw.status==='passed')return raw.expectedStatus==='failed'?'failed':'passed';
 if(raw.expectedStatus==='failed'&&raw.status==='failed')return 'expected_failure';
 if(raw.status==='timedOut'||raw.status==='interrupted')return 'broken';
 return raw.status==='failed'?'failed':'unknown';
}
// Summarize saved, policy-filtered evidence; never infer verdicts from traffic.
// Native matcher internals aren't exposed as structured expected/received values.
const compact=v=>String(v??'')
 .replace(/(?:\x1b\]|\x9d)[^\x07\x1b\x9c]*(?:\x07|\x1b\\|\x9c)/g,'')
 .replace(/(?:\x1b[PX^_]|[\x90\x98\x9e\x9f])[^\x1b\x9c]*(?:\x1b\\|\x9c)/g,'')
 .replace(/(?:\x1b\[|\x9b)[0-?]*[ -/]*[@-~]/g,'')
 .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g,'');
const bounded=(v,n=300)=>{const s=String(v??'').trim();return s.length>n?s.slice(0,n-1)+'…':s};
const unique=items=>[...new Set(items.filter(Boolean))];
const isRedacted=v=>/^\[Runner error text redacted by capture policy\]$/i.test(v.trim());
function nativeError(message){
 const lines=compact(message).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 if(!lines.length||isRedacted(lines[0]))return '';
 // Avoid serializing internal response objects and long call logs into the summary.
 const first=bounded(lines[0].replace(/\s+<ref \*\d+>.*$/,'').replace(/\s+\{\s*$/,''));
 const detail=lines.slice(1).filter(s=>/^(?:Locator:|Expected(?:\s+\w+)?:|Received(?:\s+\w+)?:|Error:)/i.test(s));
 return unique([first,...detail.slice(0,4).map(v=>bounded(v))]).join('\n');
}
function actualResult(status,assertions,steps,errors,d){
 const failed=['failed','broken','blocked','expected_failure','unknown'].includes(status);
 const formatAssertion=a=>bounded(a.title,150)+': '+bounded(a.actual.text??'['+a.actual.state+']',500);
 const captured=assertions.filter(a=>['captured','partial'].includes(a.actual?.state)&&a.actual.text!=null);
 const structured=failed?captured.filter(a=>a.status==='failed'):captured;
 const errorTexts=unique(errors.map(e=>nativeError(e.message.text)));
 // A step error is a fallback, not an extra duplicate of a runner error.
 const stepErrors=unique(steps.filter(s=>s.status==='failed').map(s=>nativeError(s.error.text)));
 const native=unique([...errorTexts,...stepErrors]).filter((v,i,all)=>!all.some((w,j)=>j!==i&&w.startsWith(v+'\n'))).slice(0,3);
 const traffic=d.network.items.filter(n=>Number.isInteger(n.response?.statusCode));
 const httpLine=n=>bounded(n.method,12)+' '+bounded(n.path||n.url,180)+' → HTTP '+n.response.statusCode;
 const httpDetail=n=>{
  const m=n.response.message;
  const message=['captured','partial'].includes(m?.state)&&m.text?bounded(compact(m.text),1500):'';
  return httpLine(n)+(n.expectationMatch==='mismatched'?' (expected '+n.expectedHttpStatuses.join('/')+')':'')+
   (message?'\nApplication response: '+message:n.response.statusCode>=400?'\nApplication message: '+(m?.state==='redacted'?'withheld by capture policy':'not captured'):'');
 };
 // Endpoint references are only correlation evidence, not proof of root cause.
 const references=errors.map(e=>e.message.text||'').concat(steps.filter(s=>s.status==='failed').map(s=>s.error.text||'')).join('\n');
 const endpoints=new Set();
 for(const token of references.match(/https?:\/\/[^\s"'<>]+/g)||[]){
  try{const u=new URL(token.replace(/[),.;\]]+$/,''));endpoints.add(u.origin+u.pathname)}catch{}
 }
 const referenced=n=>{
  try{const u=new URL(n.url);if(endpoints.has(u.origin+u.pathname))return true}catch{}
  return n.path&&n.path!=='/'&&n.path!=='/[path redacted]'&&references.split(/[\s"'(),;<>]+/).includes(n.path);
 };
 const mismatches=unique(traffic.filter(n=>n.expectationMatch==='mismatched').map(httpDetail)).slice(0,5);
 const unexpectedErrors=traffic.filter(n=>n.response.statusCode>=400&&n.expectationMatch!=='matched'&&n.expectationMatch!=='mismatched');
 const relevant=unique(unexpectedErrors.filter(referenced).map(httpDetail)).slice(0,5);
 const other=unique(unexpectedErrors.filter(n=>!referenced(n)).map(httpDetail)).slice(0,3);
 const uiErrors=unique(d.uiMessages.items.filter(x=>(x.kind==='validation'||x.severity==='error')&&['captured','partial'].includes(x.text?.state)&&x.text.text).map(x=>bounded(compact(x.text.text),500))).slice(0,4);
 const ui=unique(d.uiMessages.items.filter(x=>x.text?.state==='captured'&&x.text.text!=null).map(x=>bounded(x.text.text,500))).slice(0,4);
 if(status==='skipped'||status==='not_run')return none('No executed outcome for this attempt','not_applicable');
 if(failed){
  const parts=[];
  if(mismatches.length)parts.push('Recorded HTTP expectation mismatches:\n'+mismatches.join('\n'));
  if(relevant.length)parts.push('HTTP errors referenced by failed checks:\n'+relevant.join('\n'));
  if(uiErrors.length)parts.push('Observed UI validation/error messages (cause not established):\n'+uiErrors.join('\n'));
  if(other.length)parts.push('Other HTTP errors observed in this attempt (cause not established):\n'+other.join('\n'));
  if(structured.length)parts.push('Captured failed assertions:\n'+structured.slice(0,8).map(formatAssertion).join('\n'));
  if(native.length)parts.push('Recorded Playwright error'+(native.length>1?'s':'')+':\n'+native.join('\n\n'));
  if(parts.length)return ev(parts.join('\n\n'),structured.length?'assertion':native.length?'runner':mismatches.length||relevant.length||other.length?'network':'ui','Summary of recorded failure evidence, not a new assertion or root-cause classification');
  if(errors.some(e=>isRedacted(e.message.text||''))||steps.some(e=>isRedacted(e.error.text||''))||assertions.some(a=>a.status==='failed'&&a.actual?.state==='redacted'))return {state:'redacted',text:null,origin:'runner',note:'Failure detail withheld by capture policy'};
  return none('Runner reported '+status+'; specific failure evidence was not captured');
 }
 const parts=[];
 if(structured.length)parts.push('Captured assertion values:\n'+structured.slice(0,8).map(formatAssertion).join('\n'));
 if(ui.length)parts.push('Observed UI values:\n'+ui.join('\n'));
 const checks=steps.filter(s=>s.kind==='assertion'&&s.status==='completed'),counts=new Map();
 for(const s of checks){const name=bounded(compact(s.title),100);counts.set(name,(counts.get(name)||0)+1)}
 if(checks.length)parts.push('Native checks completed: '+checks.length+'\n'+[...counts].slice(0,8).map(([name,count])=>name+(count>1?' × '+count:'')).join('; ')+(structured.length?'':'\nExact asserted values were not captured.'));
 const api=unique(traffic.filter(n=>['xhr','fetch'].includes(n.resourceType)||n.purpose==='api').map(httpLine)).slice(0,6);
 if(api.length)parts.push('Observed HTTP exchanges (not additional assertions):\n'+api.join('\n'));
 if(parts.length)return ev(parts.join('\n\n'),structured.length?'assertion':ui.length?'ui':'derived','Recorded checks and observations; exact values only when explicitly captured');
 if(assertions.some(a=>a.actual?.state==='redacted')||d.uiMessages.items.some(x=>x.text?.state==='redacted'))return {state:'redacted',text:null,origin:'runner',note:'Actual values withheld by capture policy'};
 return none('Native test completed; specific actual values were not captured');
}
function normalize(dir){
 const m=JSON.parse(fs.readFileSync(path.join(dir,'run.json'),'utf8'));let events=[],warnings=[];
 try{for(const line of fs.readFileSync(path.join(dir,'journal.jsonl'),'utf8').split('\n').filter(Boolean)){try{events.push(JSON.parse(line))}catch{warnings.push(warning('Incomplete journal record','reporter'))}}}catch{warnings.push(warning('Reporter journal unavailable','reporter'))}
 const discovery=events.find(x=>x.kind==='discovery'),end=events.findLast(x=>x.kind==='end');
 if(!discovery)warnings.push(warning('Test discovery unavailable; total selected tests unknown'));
 if(!end)warnings.push(warning('Runner did not complete reporting lifecycle'));
 if(m.error)warnings.push(warning(m.error));
 for(const e of events.filter(e=>e.kind==='error'||e.kind==='warning'))warnings.push(warning(e.message||e.error.message,'reporter',e.id||null));
 const artifactMap=new Map(),suiteMap=new Map(),moduleMap=new Map();
 const tests=(discovery?.tests||[]).map(t=>{
  let md={};try{md=JSON.parse(t.annotations.find(a=>a.type==='qa')?.description||'{}')}catch{}
  const suiteTitle=t.titlePath.slice(2,-1).filter(Boolean).join(' / ')||'Unclassified suite';
  const suiteId=slug(suiteTitle),moduleTitle=md.module||'Unclassified',moduleId=slug(moduleTitle);
  if(!suiteMap.has(suiteId))suiteMap.set(suiteId,{id:suiteId,title:suiteTitle,description:null,sourceFiles:[]});
  const suite=suiteMap.get(suiteId);if(t.source.file&&!suite.sourceFiles.includes(t.source.file))suite.sourceFiles.push(t.source.file);
  moduleMap.set(moduleId,{id:moduleId,title:moduleTitle});
  const rows=new Map();
  for(const e of events.filter(e=>e.id===t.id&&(e.kind==='begin'||e.kind==='attempt')))rows.set(e.retry,{...(rows.get(e.retry)||{}),...e});
  const attempts=[...rows.values()].sort((a,b)=>a.retry-b.retry).filter(r=>r.workerIndex!==-1).map(raw=>{
   const aid=t.id+'-'+raw.retry,status=classifyAttempt(raw),captured=raw.attachments?.find(a=>a.kind==='diagnostics')?.data,d=diagnosticsEmpty(),artifactIds=new Set();
   for(const k of Object.keys(d))if(captured?.[k])d[k]=captured[k];
   for(const a of raw.attachments||[])if(a.kind==='screenshot'){
    const id='image-'+a.hash;artifactMap.set(id,{id,name:a.name,kind:'screenshot',mediaType:'image/png',state:'captured',encoding:'base64',content:a.base64,sizeBytes:a.size,sha256:a.hash,note:null});artifactIds.add(id);
   }
   const assertions=captured?.assertions||[];
   const steps=[];
   function walk(ss,parent=null){for(const s of ss||[]){const id=aid+'-s'+steps.length;
    steps.push({id,parentId:parent,sequence:steps.length,title:clean(s.title),kind:s.category==='expect'?'assertion':s.category==='fixture'||s.category==='hook'?'other':'action',status:s.error?'failed':s.duration<0?'unknown':'completed',provenance:'recorded',startedAt:s.startTime||null,durationMs:s.duration>=0?s.duration:null,expected:none('Not explicitly captured'),actual:none('See assertions and diagnostics'),error:s.error?ev(clean(s.error.message)):none('No recorded error','not_applicable'),assertionIds:[],requestIds:[],artifactIds:[]});walk(s.steps,id)}
   }walk(raw.steps);
   const errors=(raw.errors||[]).map((e,i)=>({id:aid+'-e'+i,stepId:null,kind:status==='blocked'?'setup':'unknown',message:ev(clean(e.message)),stack:ev(e.stack==null?null:clean(e.stack)),source:e.location||loc}));
   const failure=['failed','broken','blocked','expected_failure','unknown'].includes(status)?{classification:status==='blocked'?'environment_issue':'unclassified',confidence:status==='blocked'?'confirmed':'unknown',severity:'unclassified',summary:ev(errors[0]?.message.text||'No reliable root-cause evidence','runner'),evidenceRefs:errors.map(e=>e.id),guidance:status==='blocked'?['Install the required browser and verify display availability.']:['Inspect recorded assertions and HTTP evidence before classifying a defect.']}:null;
   const actual=actualResult(status,assertions,steps,errors,d);
   return {id:aid,retryIndex:raw.retry,rawStatus:raw.status||null,status,startedAt:raw.start||null,finishedAt:raw.start&&raw.duration>=0?new Date(Date.parse(raw.start)+raw.duration).toISOString():null,durationMs:raw.duration>=0?raw.duration:null,workerIndex:raw.workerIndex??null,actual,steps,assertions,diagnostics:d,runnerErrors:errors,artifactIds:[...artifactIds],failure,warnings:[]}
  });
  const last=attempts.at(-1),outcome=end?.outcomes?.[t.id]||'unknown';
  const status=last?.status||(t.expectedStatus==='skipped'?'skipped':'not_run');
  return {id:t.id,identity:{logicalId:md.id||t.id,runnerTestId:t.id,project:t.project,parameterKey:String(t.repeatEachIndex??0)},suiteId,moduleId,title:t.title,type:md.type||'other',metadata:{description:md.expected||null,route:md.route||null,tags:t.tags,requirementIds:Array.isArray(md.requirementIds)?[...new Set(md.requirementIds.filter(x=>typeof x==='string'&&x.trim()))]:[],source:t.source,sourceTitle:t.title,engineName:'Playwright',expectedRunnerStatus:t.expectedStatus},expected:ev(md.expected,'test_metadata','No structured expectation recorded'),status,frameworkOutcome:['expected','unexpected','flaky','skipped'].includes(outcome)?outcome:'unknown',flaky:outcome==='flaky',summary:ev(status==='blocked'?'Required environment unavailable':status==='passed'?'Native test completed successfully':status==='failed'?'Native test failed; see recorded evidence':status==='not_run'?'Selected but not run':'Native result: '+status,'derived'),finalAttemptId:last?.id||null,attempts};
 });
 const counts=Object.fromEntries(statuses.map(s=>[s,tests.filter(t=>t.status===s).length]));
 const eligibleCount=counts.passed+counts.failed+counts.broken, passRate=eligibleCount?Math.round(counts.passed/eligibleCount*10000)/100:null;
 const browserVersion=events.flatMap(e=>e.attachments||[]).find(a=>a.data?.browserVersion)?.data.browserVersion||null;
 const report={schemaVersion:'1.0.0',run:{id:m.id,projectName:m.projectName||'Project QA',startedAt:m.startedAt,finishedAt:m.finishedAt,durationMs:m.finishedAt?Date.parse(m.finishedAt)-Date.parse(m.startedAt):null,state:!discovery?'setup_failed':!end?'partial':end.status==='interrupted'?'interrupted':end.status==='timedout'?'timed_out':'complete',runnerStatus:end?.status||null,runnerExitCode:m.exitCode,runnerSignal:m.signal,engine:{name:'Playwright',version:m.version,language:'JavaScript'},environment:{os:m.os,osVersion:m.osVersion,browser:null,browserVersion,headed:null,appVersion:null,baseUrl:m.baseURL||null,commit:null,configuration:null,workers:discovery?.workers??null},generatedAt:new Date().toISOString(),generatorVersion:'1.0.0',warnings},summary:{total:tests.length,counts,eligibleCount,passRatePercent:passRate,attemptCount:tests.reduce((a,t)=>a+t.attempts.length,0),flakyCount:tests.filter(t=>t.flaky).length,executedCount:tests.filter(t=>t.attempts.some(a=>a.workerIndex>=0&&a.status!=='skipped')).length},suites:[...suiteMap.values()],modules:[...moduleMap.values()],tests,artifacts:[...artifactMap.values()]};
 return report;
}
module.exports={normalize};
