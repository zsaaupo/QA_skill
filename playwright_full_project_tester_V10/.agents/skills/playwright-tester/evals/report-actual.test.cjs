// Development-only deterministic regressions. No browser, server or npm packages.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {normalize}=require('../assets/qa-report/normalize.cjs');
const stamp='2026-01-01T00:00:00.000Z';
function report({status='passed',errors=[],steps=[],assertions=[],network=[],uiMessages=[]}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qa-actual-'));
 const error=message=>({message,location:{file:null,line:null,column:null}});
 const list=items=>({state:'captured',items,note:null});
 const events=[
 {kind:'discovery',workers:1,tests:[{id:'a',title:'Example',titlePath:['','chrome','spec.ts','Example'],project:'chrome',source:{file:'spec.ts',line:1,column:1},annotations:[],tags:[],expectedStatus:'passed'}]},
 {kind:'attempt',id:'a',retry:0,status,expectedStatus:'passed',workerIndex:0,start:stamp,duration:10,steps,errors:errors.map(error),attachments:[{kind:'diagnostics',data:{assertions,network:list(network),uiMessages:list(uiMessages)}}]},
 {kind:'end',status:status==='passed'?'passed':'failed',outcomes:{a:status==='passed'?'expected':'unexpected'}}
 ];
 try{
  fs.writeFileSync(path.join(dir,'run.json'),JSON.stringify({id:'run',startedAt:stamp,finishedAt:stamp,exitCode:1}));
  fs.writeFileSync(path.join(dir,'journal.jsonl'),events.map(x=>JSON.stringify(x)).join('\n'));
  return normalize(dir).tests[0].attempts[0];
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
}
const step=(title,error)=>({category:'expect',title,duration:1,error:error?{message:error}:null,steps:[]});
const evidence=text=>({state:'captured',text,origin:'assertion',note:null});
const http=(status,match='not_evaluated')=>({method:'POST',path:'/api/items/',purpose:'api',response:{statusCode:status},expectationMatch:match,expectedHttpStatuses:match==='mismatched'?[201]:[]});
test('native assertion error supplies actual and preserves failure',()=>{
 const a=report({status:'failed',errors:['\x1b[31mError: expect(received).toBe(expected)\x1b[0m\nExpected: 201\nReceived: 500']});
 assert.equal(a.status,'failed');assert.equal(a.actual.origin,'runner');assert.match(a.actual.text,/Received: 500/);assert.doesNotMatch(a.actual.text,/\x1b/);
});
test('earlier passing assertions cannot conceal later failure',()=>{
 const a=report({status:'failed',assertions:[{title:'Earlier check',status:'passed',actual:evidence('OK')}],steps:[step('Expect "toBeVisible"','Error: element(s) not found')]});
 assert.match(a.actual.text,/element\(s\) not found/);assert.doesNotMatch(a.actual.text,/Earlier check/);
});
test('explicit failed assertion and recorded native error both retained',()=>{
 const a=report({status:'failed',assertions:[{title:'Quantity',status:'failed',actual:evidence('0')}],errors:['Error: quantity mismatch']});
 assert.equal(a.actual.origin,'assertion');assert.match(a.actual.text,/Quantity: 0/);assert.match(a.actual.text,/quantity mismatch/);
});
test('passing checks and HTTP observation do not fabricate successful actual values',()=>{
 const a=report({steps:[step('Expect "toBeVisible"')],network:[http(400)]});
 assert.equal(a.status,'passed');assert.match(a.actual.text,/Exact asserted values were not captured/);assert.match(a.actual.text,/HTTP 400/);assert.match(a.actual.text,/not additional assertions/);
});
test('explicit HTTP expectation mismatch used without claiming verdict from traffic',()=>{
 const a=report({status:'failed',network:[http(500,'mismatched')]});
 assert.equal(a.actual.origin,'network');assert.match(a.actual.text,/HTTP 500 \(expected 201\)/);
});
test('redacted failure text remains redacted',()=>{
 const a=report({status:'failed',errors:['[Runner error text redacted by capture policy]']});
 assert.equal(a.actual.state,'redacted');assert.equal(a.actual.text,null);
});
test('missing evidence remains unavailable and skipped is not applicable',()=>{
 assert.equal(report({status:'failed'}).actual.state,'not_captured');
 assert.equal(report({status:'skipped'}).actual.state,'not_applicable');
});
test('native matcher misuse summary excludes internal object dump',()=>{
 const a=report({status:'failed',errors:['Error: toBeOK can be only used with APIResponse object, was called with _Response <ref *1> _Response {\n  _internal: huge dump\n}']});
 assert.match(a.actual.text,/APIResponse object/);assert.doesNotMatch(a.actual.text,/huge dump|<ref/);
});
test('stock receipt failure includes observed API validation before native assertion',()=>{
 const n=http(400);n.url='http://127.0.0.1:8765/api/items/';n.response.message={...evidence('errors.payment_account: Choose a payment account.'),origin:'network'};
 const a=report({status:'failed',network:[n],errors:['Error: Expected success response from '+n.url+'\nExpected: true\nReceived: false']});
 assert.equal(a.status,'failed');assert.match(a.actual.text,/HTTP 400/);assert.match(a.actual.text,/Choose a payment account/);assert.match(a.actual.text,/Received: false/);
 assert.match(a.actual.text,/referenced by failed checks/);
 assert.ok(a.actual.text.indexOf('Application response:')<a.actual.text.indexOf('Recorded Playwright error'));
});
test('matched negative API response is not presented as a failure cause',()=>{
 const n=http(400,'matched');n.response.message=evidence('Expected validation error');
 const a=report({status:'failed',network:[n],errors:['Error: UI assertion failed']});
 assert.doesNotMatch(a.actual.text,/Expected validation error|HTTP 400/);
 assert.equal(report({network:[n]}).status,'passed');
});
test('unrelated HTTP failure is labeled observation, not root cause',()=>{
 const n=http(500);n.response.message=evidence('Background refresh failed');
 const a=report({status:'failed',network:[n],errors:['Error: UI assertion failed']});
 assert.match(a.actual.text,/cause not established/);assert.match(a.actual.text,/Background refresh failed/);
});
test('explicit UI validation is included, unavailable API text stays unavailable',()=>{
 const n=http(400);n.response.message={state:'redacted',text:null,origin:'network',note:'disabled'};
 const a=report({status:'failed',network:[n],errors:['Error: assertion failed'],uiMessages:[{kind:'validation',text:evidence('Choose a payment account')}]});
 assert.match(a.actual.text,/Observed UI validation/);assert.match(a.actual.text,/withheld by capture policy/);
});
test('historical recorded native input values are preserved; prior redactions remain',()=>{
 const a=report({steps:[step('Fill "SYNTHETIC_PASSWORD" getByLabel("Password")')]});
 assert.match(a.steps[0].title,/SYNTHETIC_PASSWORD/);assert.match(report({steps:[step('Fill "[redacted]"')]}).steps[0].title,/redacted/);
});
