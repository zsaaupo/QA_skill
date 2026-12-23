const { randomUUID }=require('node:crypto');
const {config}=require('./config.cjs');
const {clean,errorMessage}=require('./diagnostic-text.cjs');
const cfg=config();
const pw=()=>{try{return require('@playwright/test')}catch{return require('playwright/test')}};
const allowed=u=>{try{return cfg.allowedOrigins.includes(new URL(u,cfg.baseURL||undefined).origin)}catch{return false}};
const safeURL=u=>{try{const a=new URL(u,cfg.baseURL||undefined);return cfg.captureText?a.href:a.origin+'/[path redacted]'}catch{return '[URL unavailable]'}};
const timestamp=()=>new Date().toISOString();
const evidence=(v,origin='runner',note=null)=>!cfg.captureText&&typeof v!=='number'&&typeof v!=='boolean'&&v!=null?{state:'redacted',text:null,origin,note:'Text capture disabled; authorize synthetic data only'}:v==null?{state:'not_captured',text:null,origin,note:note||'Not recorded'}:{state:'captured',text:clean(typeof v==='string'?v:JSON.stringify(v)),origin,note};
const missing=(note,state='not_captured',origin='unknown')=>({state,text:null,origin,note});
const location=(v={})=>({file:v.file||null,line:v.line||null,column:v.column||null});
const list=(state,note=null,items=[])=>({state,items,note});
const absent=()=>({state:'not_captured',items:[],note:'Not available from direct API request on the wire'});
const noBody=(state,note)=>({state,mediaType:null,format:'none',text:null,originalBytes:null,storedBytes:null,note});
const cleanURL=safeURL;
function headers(input,state='captured',note=null){
  if(!cfg.captureText)return list('redacted','Header values withheld by capture policy');
  const entries=Array.isArray(input)?input:Object.entries(input||{}).map(([name,value])=>({name,value}));
  return list(state,note,entries.map(({name,value})=>({name:String(name),value:String(value)})));
}
async function readHeaders(source){
  if(!cfg.captureText)return headers([]);
  try{if(typeof source.headersArray==='function')return headers(await source.headersArray())}catch{}
  try{if(typeof source.allHeaders==='function')return headers(await source.allHeaders())}catch{}
  try{return headers(source.headers(),'partial','Only headers exposed by the basic Playwright accessor')}catch{return list('unavailable','Headers could not be retrieved')}
}
const mediaOf=h=>h.items.find(x=>x.name.toLowerCase()==='content-type')?.value||null;
function body(value,media=null,note=null,empty='No payload'){
  if(value==null)return noBody('not_applicable',empty);
  if(!cfg.captureText)return noBody('redacted','Payload withheld by capture policy');
  const bytes=Buffer.isBuffer(value)?value:Buffer.from(typeof value==='string'?value:JSON.stringify(value));
  if(bytes.length===0)return {...noBody('not_applicable',empty),mediaType:media,originalBytes:0,storedBytes:0};
  const raw=bytes.toString('utf8'),utf8=Buffer.from(raw).equals(bytes);
  const binary=!utf8||/^(?:image|audio|video|font)\/|application\/(?:octet-stream|pdf|zip|gzip)/i.test(media||'');
  let format=binary?'binary':'text';
  if(!binary){try{JSON.parse(raw);format='json'}catch{}}
  const text=binary?bytes.toString('base64'):raw;
  return {state:'captured',mediaType:media,format,text,originalBytes:bytes.length,storedBytes:Buffer.byteLength(text),note:[note,binary?'Original bytes encoded as base64':null].filter(Boolean).join('; ')||null};
}
function directBody(options,media){
  if(options.data!==undefined)return body(options.data,media||((typeof options.data==='object'&&!Buffer.isBuffer(options.data))?'application/json':null),'Supplied Playwright data; wire serialization may differ');
  if(options.form!==undefined)return body(options.form instanceof URLSearchParams?options.form.toString():new URLSearchParams(Object.entries(options.form).map(([k,v])=>[k,String(v)])).toString(),media||'application/x-www-form-urlencoded','Supplied form fields, URL-encoded; not a wire capture');
  if(options.multipart!==undefined){
   if(!cfg.captureText)return noBody('redacted','Payload withheld by capture policy');
   // Stream contents and generated boundaries are not exposed by APIRequestContext.
   const replacer=(k,v)=>v?.type==='Buffer'&&Array.isArray(v.data)?{encoding:'base64',data:Buffer.from(v.data).toString('base64')}:v&&typeof v.pipe==='function'?'[Stream content not exposed by Playwright]':v;
   const parts=typeof options.multipart.entries==='function'?[...options.multipart.entries()]:options.multipart;
   const b=body(JSON.stringify(parts,replacer),media||'multipart/form-data','Supplied multipart fields; generated wire encoding not exposed');
   if(b.state==='captured')b.state='partial';return b;
  }
  return noBody('not_applicable','No request payload supplied');
}
function newRecord(method,url,expected=[]){return {id:randomUUID(),stepId:null,sequence:0,startedAt:timestamp(),finishedAt:null,durationMs:null,method,url:cleanURL(url),path:cfg.captureText?(()=>{try{return new URL(url,cfg.baseURL||undefined).pathname}catch{return null}})():null,resourceType:null,purpose:'api',requestHeaders:absent(),requestBody:noBody('not_captured','No request captured'),transportState:'pending',response:null,transportError:missing('No transport error','not_applicable'),expectedHttpStatuses:expected,expectationMatch:'not_evaluated'}}
function finish(r,started){r.finishedAt=timestamp();r.durationMs=Math.max(0,Math.round(performance.now()-started))}
async function captureResponse(r,response){
  const statusCode=response.status();
  // Direct Playwright API clients may follow redirects. Do not collect final
  // payloads or headers from destinations outside the approved QA origins.
  if(typeof response.url==='function'&&!allowed(response.url())){
   r.response={statusCode,statusText:response.statusText(),headers:absent(),body:noBody('redacted','Response origin not approved'),message:missing('Response origin not approved','redacted','network')};
   r.transportState='received';if(r.expectedHttpStatuses.length)r.expectationMatch=r.expectedHttpStatuses.includes(statusCode)?'matched':'mismatched';return;
  }
  r.transportState='received';
  if(r.expectedHttpStatuses.length)r.expectationMatch=r.expectedHttpStatuses.includes(statusCode)?'matched':'mismatched';
  // Record status before optional body/header reads, so failure to collect
  // evidence never hides a real HTTP result or changes an assertion.
  const result={statusCode,statusText:response.statusText(),headers:list('not_captured'),body:noBody('not_captured','Body pending completion'),message:missing('Body pending completion','not_captured','network')};
  r.response=result;
  result.headers=await readHeaders(response);
  const media=mediaOf(result.headers);
  if(!cfg.captureText){result.body=noBody('redacted','Payload withheld by capture policy');result.message=missing('Text capture disabled','redacted','network');return}
  try{
   const raw=typeof response.body==='function'?await response.body():await response.text();
   result.body=body(raw,media,null,'Empty response body');
   result.message=result.body.format==='binary'?missing('Binary response; see base64 payload','not_applicable','network'):errorMessage(result.body.text??(result.body.state==='not_applicable'?'':null),media,cfg,statusCode);
  }catch{result.body=noBody('unavailable','Response body could not be retrieved');result.message=missing('Response body unavailable','unavailable','network')}

}
function withEvidence(base,pwExpect=pw().expect){return base.extend({
  qa:[async({},use,info)=>{
    const data={network:list('not_captured','No API/browser collector run'),uiMessages:list('not_captured','No UI collector run'),browserConsole:list('not_captured','No browser collector run'),pageErrors:list('not_captured','No browser collector run'),backendLogs:list('not_captured','No backend log access'),databaseLogs:list('not_captured','No database log access'),assertions:[],browserVersion:null};
    const qa={
      data,
      async api(client,method,url,options={},expected=[]){
        if(!allowed(url))return client.fetch(url,{...options,method}); // Preserve semantics; no collection outside approved origins.
        const r=newRecord(method,url,expected);r.sequence=data.network.items.length;
        try{if(options.headers)r.requestHeaders=headers(options.headers,'partial','Supplied request headers; actual wire headers are not exposed');r.requestBody=directBody(options,mediaOf(r.requestHeaders))}
        catch{r.requestBody=noBody('unavailable','Supplied request payload could not be serialized for evidence')}
        if(data.network.state==='not_captured')data.network=list('captured',null);data.network.items.push(r);
        const start=performance.now();
        let response;
        try {response=await client.fetch(url,{...options,method});}
        catch(e){r.transportState='failed';r.transportError=evidence(e.message,'network');finish(r,start);throw e}
        finish(r,start);
        try{await captureResponse(r,response)}catch(e){if(r.transportState!=='received')r.transportState='unknown';data.network.state='partial';data.network.note='Response collection incomplete'}
        return response;
      },
      async equal(title,actual,expected){
        const a={id:randomUUID(),stepId:null,sequence:data.assertions.length,title,matcher:'toEqual',locator:null,expected:evidence(expected,'assertion'),actual:evidence(actual,'assertion'),status:'unknown',timeoutMs:null,attemptCount:1,message:missing('No assertion error','not_applicable'),source:location()};
        data.assertions.push(a);
        try{pwExpect(actual).toEqual(expected);a.status='passed'}catch(e){a.status='failed';a.message=evidence(e.message,'assertion');throw e}
      },
      ui(text,kind='page_text'){if(data.uiMessages.state==='not_captured')data.uiMessages=list('captured',null);data.uiMessages.items.push({id:randomUUID(),stepId:null,time:timestamp(),kind,severity:'unknown',text:evidence(text,'ui'),locator:null})}
    };
    try{await use(qa)}finally{
      if(data.network.state==='not_captured')data.network.note='No approved requests recorded';
      try{await info.attach('eqa-diagnostics-v1',{body:Buffer.from(JSON.stringify(data)),contentType:'application/json'})}catch{/* Evidence omission must not change test verdict */}
    }
  },{auto:true}],
  context:async({context,qa},use,info)=>{
    const d=qa.data; d.network=list('captured',null,d.network.items);d.browserConsole=list('captured');d.pageErrors=list('captured');
    d.browserVersion=context.browser()?.version()||null;const recorded=new Map(),pending=new Set();
    const addLog=(arr,msg,level,source)=>arr.items.push({id:randomUUID(),stepId:null,time:timestamp(),level,message:evidence(msg,'console'),source,location:location()});
    const onRequest=req=>{
      if(!allowed(req.url())||!['document','xhr','fetch'].includes(req.resourceType()))return;
      const r=newRecord(req.method(),req.url());r.resourceType=req.resourceType();r.purpose=req.resourceType()==='document'?'navigation':'api';r.sequence=d.network.items.length;try{r.requestHeaders=headers(req.headers(),'partial','Basic request headers; full headers pending');r.requestBody=cfg.captureText?body(typeof req.postDataBuffer==='function'?req.postDataBuffer():req.postData(),mediaOf(r.requestHeaders)):noBody('redacted','Payload withheld by capture policy')}catch{r.requestBody=noBody('unavailable','Request payload unavailable')}d.network.items.push(r);recorded.set(req,{r,start:performance.now()});
    };
    const onResponse=res=>{const x=recorded.get(res.request());if(!x)return;try{const h=headers(res.headers(),'partial','Basic response headers; full headers pending');x.r.response={statusCode:res.status(),statusText:res.statusText(),headers:h,body:noBody('not_captured','Body pending completion'),message:missing('Body pending completion')};x.r.transportState='received'}catch{d.network.state='partial';d.network.note='Response headers unavailable'}};
    const onFinish=req=>{const x=recorded.get(req);if(!x)return;finish(x.r,x.start);const task=(async()=>{try{x.r.requestHeaders=await readHeaders(req);const res=await req.response();if(res)await captureResponse(x.r,res)}catch(e){d.network.state='partial';d.network.note='Response collection incomplete'}})();pending.add(task);task.finally(()=>pending.delete(task))};
    const onFail=req=>{const x=recorded.get(req);if(!x)return;x.r.transportState='failed';x.r.transportError=evidence(req.failure()?.errorText,'network');finish(x.r,x.start)};
    const onConsole=m=>{const p=m.page?.();if(p&&!allowed(p.url()))return;addLog(d.browserConsole,m.text(),m.type()==='error'?'error':m.type()==='warning'?'warning':'info','browser')};
    const onError=e=>{const p=e.page?.();if(p&&!allowed(p.url()))return;addLog(d.pageErrors,e.error().message,'error','page')};
    context.on('request',onRequest);context.on('response',onResponse);context.on('requestfinished',onFinish);context.on('requestfailed',onFail);context.on('console',onConsole);context.on('weberror',onError);
    try{await use(context)}finally{
      // Observe standard visible alert/status/validation elements at teardown.
      // Transient or custom UI messages still need explicit qa.ui observations.
      if(cfg.captureText)for(const p of context.pages().filter(p=>!p.isClosed()&&allowed(p.url()))){
       try{
        let timer;const ui=p.evaluate(()=>Array.from(document.querySelectorAll('[role="alert"],[role="status"],[aria-live]:not([aria-live="off"]),[aria-invalid="true"],input:invalid,select:invalid,textarea:invalid')).flatMap(el=>{
         if(!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')return [];
         const invalid=el.getAttribute('aria-invalid')==='true'||Boolean(el.validity&&!el.validity.valid);
         const txt=el.innerText?.trim()||(invalid?el.validationMessage:'')||'';
         return txt?[{text:txt,kind:invalid?'validation':el.getAttribute('role')==='alert'?'alert':'page_text'}]:[];
        }));
        const messages=await Promise.race([ui,new Promise(resolve=>{timer=setTimeout(()=>resolve([]),500)})]).finally(()=>clearTimeout(timer));
        for(const m of messages)if(!d.uiMessages.items.some(x=>x.text.text===m.text))qa.ui(m.text,m.kind);
       }catch{/* Page closed, navigated, or UI evidence unavailable. */}
      }
      // Screenshots are opt-in after confirming isolated synthetic data.
      for(const p of context.pages().filter(p=>cfg.captureScreenshots&&!p.isClosed()&&allowed(p.url())).slice(0,1)){
        try{await info.attach('qa-screenshot',{body:await p.screenshot({timeout:1500}),contentType:'image/png'})}catch(e){d.uiMessages.note='Screenshot unavailable: '+clean(e.message)}
      }
      for(const [ev,fn] of [['request',onRequest],['response',onResponse],['requestfinished',onFinish],['requestfailed',onFail],['console',onConsole],['weberror',onError]])context.off(ev,fn);
      let timer;await Promise.race([Promise.allSettled([...pending]),new Promise(r=>{timer=setTimeout(r,5000)})]);clearTimeout(timer);
      if(pending.size||[...recorded.values()].some(x=>x.r.finishedAt===null)){d.network.state='partial';d.network.note='Some requests or response captures did not complete'}
    }
  }
});
}
const {test:base,expect}=pw();
module.exports={test:withEvidence(base,expect),expect,withEvidence,evidence,missing,location,list,clean,timestamp};
