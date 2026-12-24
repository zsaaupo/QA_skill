const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const runDir=process.env.QA_RUN_DIR;
const cfg=require('./config.cjs').config();
const {clean}=require('./diagnostic-text.cjs');
const loc=(v={})=>({file:v.file?path.relative(process.cwd(),v.file):null,line:v.line||null,column:v.column||null});
const er=e=>{const msg=String(e?.message??e?.value??'');return {message:cfg.captureText?clean(msg):'[Runner error text redacted by capture policy]',stack:cfg.captureText&&e?.stack?clean(e.stack):null,location:loc(e?.location),environmentHint:/Executable doesn't exist|Failed to launch|browserType\.launch:.*(not found|closed)|Missing X server/i.test(msg)}};
const simplifyStep=s=>({title:cfg.captureText?clean(s.title):s.category==='test.step'?clean(s.title):s.category,category:s.category,startTime:s.startTime?.toISOString(),duration:s.duration,error:s.error?er(s.error):null,location:loc(s.location),steps:s.steps.map(simplifyStep)});
function persist(x){if(!runDir)throw new Error('Use npm run qa');fs.appendFileSync(path.join(runDir,'journal.jsonl'),JSON.stringify(x)+'\n')}
function safePersist(x){try{persist(x)}catch(e){console.error('QA reporter write failed:',e.message);try{fs.writeFileSync(path.join(runDir,'reporter-error.txt'),clean(e.message))}catch{}}}
function attachment(a){
  if(a.name!=='eqa-diagnostics-v1'&&a.name!=='qa-screenshot'&&a.name!=='screenshot')return null;
  let bytes=a.body;
  if(!bytes&&a.path){const root=fs.realpathSync(runDir);const p=fs.realpathSync(a.path);if(!p.startsWith(root+path.sep))return null;bytes=fs.readFileSync(p)}
  if(!bytes)return null;
  if(a.name==='eqa-diagnostics-v1'){try{return {kind:'diagnostics',data:JSON.parse(bytes.toString())}}catch{return null}}
  if(!cfg.captureScreenshots||a.contentType!=='image/png'||!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')))return null;
  return {kind:'screenshot',name:a.name,base64:bytes.toString('base64'),size:bytes.length,hash:crypto.createHash('sha256').update(bytes).digest('hex')};
}
module.exports=class Reporter {
 onBegin(config,suite){this.suite=suite;safePersist({kind:'discovery',workers:config.workers,tests:suite.allTests().map(t=>({id:t.id,title:clean(t.title),titlePath:t.titlePath().map(clean),project:t.parent.project()?.name||'default',source:loc(t.location),expectedStatus:t.expectedStatus,tags:t.tags||[],annotations:(t.annotations||[]).filter(x=>x.type==='qa'),repeatEachIndex:t.repeatEachIndex}))})}
 onTestBegin(t,r){safePersist({kind:'begin',id:t.id,retry:r.retry,start:r.startTime.toISOString(),workerIndex:r.workerIndex})}
 onTestEnd(t,r){
   const attaches=[];for(const a of r.attachments){try{const x=attachment(a);if(x)attaches.push(x)}catch(e){safePersist({kind:'warning',id:t.id,message:'Attachment unavailable: '+clean(e.message)})}}
   safePersist({kind:'attempt',id:t.id,retry:r.retry,status:r.status,expectedStatus:t.expectedStatus,start:r.startTime.toISOString(),duration:r.duration,workerIndex:r.workerIndex,steps:r.steps.map(simplifyStep),errors:r.errors.map(er),attachments:attaches});
 }
 onError(e){safePersist({kind:'error',error:er(e)})}
 onEnd(r){safePersist({kind:'end',status:r.status,start:r.startTime?.toISOString(),duration:r.duration,outcomes:Object.fromEntries(this.suite?.allTests().map(t=>[t.id,t.outcome()])||[])})}
};
