// Deterministic collector/reporter regressions. No app, network or real browser.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module'),{EventEmitter}=require('node:events');
const root=path.resolve(__dirname,'../assets/qa-report');
const {errorMessage,clean}=require(path.join(root,'diagnostic-text.cjs'));
const policy={captureText:true};
const paymentBody=JSON.stringify({code:'validation_error',message:'Check the highlighted fields.',errors:{payment_account:['Choose a payment account.']}});
const extract=(value,p=policy,media='application/json',status=400)=>errorMessage(typeof value==='string'?value:JSON.stringify(value),media,p,status);
test('nested validation messages are extracted from actual response',()=>{
 const m=extract(paymentBody);
 assert.equal(m.state,'captured');assert.match(m.text,/errors\.payment_account\.0: Choose a payment account\./);
 assert.match(m.text,/Check the highlighted fields/);
});
test('common API shapes, including field-only errors, without allowlists',()=>{
 assert.match(extract({errors:{items:{0:{quantity:['Too small']}}}}).text,/Too small/);
 assert.match(extract({error:{message:'Invalid entity',code:'BAD'}}).text,/Invalid entity/);
 assert.match(extract({detail:[{msg:'Required',input:'SYNTHETIC_INPUT',loc:['body','name']}]}).text,/Required/);
 assert.match(extract({title:'Conflict',detail:'Duplicate'},policy,'application/problem+json').text,/Duplicate/);
 assert.match(extract({payment_account:['Choose a payment account']}).text,/Choose a payment account/);
});
test('success text, plaintext, HTML, empty and disabled capture are distinct',()=>{
 assert.match(extract({message:'Created'},policy,'application/json',201).text,/Created/);
 assert.equal(extract('Bad request',policy,'text/plain').text,'Bad request');
 assert.equal(extract('<html><h1>Server error &amp; retry</h1><script>alert(1)</script></html>',policy,'text/html',500).text,'Server error & retry');
 assert.equal(extract('',policy,'text/plain',500).state,'not_applicable');
 assert.equal(extract(paymentBody,{captureText:false}).state,'redacted');
 assert.equal(extract({message:'x'.repeat(40000)}).state,'captured');
 assert.equal(extract({id:1},policy,'application/json',200).state,'not_applicable');
});
test('native diagnostic text stays verbatim in full capture',()=>{
 const msg='Fill "SYNTHETIC_PASSWORD" getByLabel(\'Password\')\nBearer SYNTHETIC_TOKEN';
 assert.equal(clean(msg),msg);
});
function mockedEvidence(config){
 const file=path.join(root,'evidence.cjs'),req=createRequire(file),base={extend:fixtures=>fixtures};
 const mockPw={test:base,expect:actual=>({toEqual:expected=>assert.deepEqual(actual,expected)})};
 const mod={exports:{}};
 const mockRequire=name=>name==='@playwright/test'?mockPw:name==='./config.cjs'?{config:()=>config}:req(name);
 vm.runInThisContext('(function(require,module,exports){'+fs.readFileSync(file,'utf8')+'\n})',{filename:file})(mockRequire,mod,mod.exports);
 return mod.exports;
}
const config={baseURL:'http://127.0.0.1:8000',allowedOrigins:['http://127.0.0.1:8000'],captureText:true,captureScreenshots:false};
const url=config.baseURL+'/api/purchase/receive/';
const fakeResponse=(status=400,to=url)=>({status:()=>status,statusText:()=>status===400?'Bad Request':'OK',headers:()=>({'content-type':'application/json'}),allHeaders:async()=>({'content-type':'application/json'}),text:async()=>paymentBody,url:()=>to});
test('direct API fixture records error messages and original response without overriding verdict',async()=>{
 const {test:fixtures}=mockedEvidence(config);
 let recorded;const response=fakeResponse();
 await fixtures.qa[0]({},async qa=>{
  const returned=await qa.api({fetch:async()=>response},'POST',url,{},[200]);
  assert.equal(returned,response);
 },{attach:async(name,a)=>{recorded=JSON.parse(a.body.toString())}});
 const entry=recorded.network.items[0];assert.equal(entry.expectationMatch,'mismatched');assert.equal(entry.response.statusCode,400);
 assert.match(entry.response.message.text,/Choose a payment account/);assert.equal(entry.response.body.text,paymentBody);
});
test('browser context events capture failed response; matched status stays matched',async()=>{
 const {test:fixtures}=mockedEvidence(config);
 let recorded;
 await fixtures.qa[0]({},async qa=>{
  const context=Object.assign(new EventEmitter(),{browser:()=>null,pages:()=>[]});
  const response=fakeResponse();
  const req={url:()=>url,method:()=>'POST',resourceType:()=>'xhr',headers:()=>({'content-type':'application/json'}),headersArray:async()=>[{name:'Cookie',value:'qa=synthetic'}],postDataBuffer:()=>Buffer.from('{"raw":true}'),response:async()=>response};
  response.request=()=>req;
  await fixtures.context({context,qa},async ctx=>{
   ctx.emit('request',req);ctx.emit('response',response);ctx.emit('requestfinished',req);
  },{});
  const r=await qa.api({fetch:async()=>response},'POST',url,{},[400]);
  assert.equal(r,response);
 },{attach:async(name,a)=>{recorded=JSON.parse(a.body.toString())}});
 assert.match(recorded.network.items[0].response.message.text,/Choose a payment account/);
 assert.equal(recorded.network.items[0].expectationMatch,'not_evaluated');assert.equal(recorded.network.items[0].requestBody.text,'{"raw":true}');assert.equal(recorded.network.items[0].requestHeaders.items[0].value,'qa=synthetic');
 assert.equal(recorded.network.items[1].expectationMatch,'matched');
});
test('full request and response capture, disabled policy, exact headers and URL',async()=>{
 for(const captureText of [false,true]){
  const {test:fixtures}=mockedEvidence({...config,captureText});let recorded;
  const raw='{"name":"Example","password":"SYNTHETIC_ONLY","nested":{"ids":[1,2]}}';
  const response=fakeResponse(201);
  response.headersArray=async()=>[{name:'Content-Type',value:'application/json'},{name:'Set-Cookie',value:'qa=synthetic'},{name:'Set-Cookie',value:'other=synthetic'}];
  response.body=async()=>Buffer.from('{"message":"Created","token":"SYNTHETIC_TOKEN"}');
  await fixtures.qa[0]({},async qa=>{
   await qa.api({fetch:async()=>response},'POST',url+'?example=1',{data:raw,headers:{Authorization:'Bearer SYNTHETIC'}},[201]);
  },{attach:async(name,a)=>{recorded=JSON.parse(a.body.toString())}});
  const x=recorded.network.items[0];
  assert.equal(x.response.statusCode,201);assert.equal(x.expectationMatch,'matched');
  if(captureText){
   assert.equal(x.requestBody.text,raw);assert.equal(x.url,url+'?example=1');
   assert.equal(x.response.body.text,'{"message":"Created","token":"SYNTHETIC_TOKEN"}');
   assert.equal(x.requestHeaders.items[0].value,'Bearer SYNTHETIC');assert.equal(x.response.headers.items.length,3);
   assert.match(x.response.message.text,/Created/);
  }else{
   assert.equal(x.response.message.state,'redacted');assert.equal(x.requestBody.text,null);assert.equal(x.response.body.text,null);
   assert.equal(x.response.headers.items.length,0);assert.doesNotMatch(JSON.stringify(recorded),/SYNTHETIC|example=1/);
  }
 }
});
test('binary, form and empty response preserve evidence without inventing a message',async()=>{
 const {test:fixtures}=mockedEvidence(config);let recorded;
 const response=fakeResponse(200);response.body=async()=>Buffer.from([0xff,0,1]);
 const empty=fakeResponse(500);empty.body=async()=>Buffer.alloc(0);
 await fixtures.qa[0]({},async qa=>{
  await qa.api({fetch:async()=>response},'POST',url,{form:{name:'One two',qty:3}});
  await qa.api({fetch:async()=>empty},'POST',url,{},[200]);
 },{attach:async(name,a)=>{recorded=JSON.parse(a.body.toString())}});
 const [bin,none]=recorded.network.items;
 assert.equal(bin.requestBody.text,'name=One+two&qty=3');assert.equal(bin.response.body.format,'binary');assert.equal(bin.response.body.text,'/wAB');
 assert.equal(none.response.statusCode,500);assert.equal(none.response.body.originalBytes,0);assert.equal(none.response.message.state,'not_applicable');
});
test('response body access failure does not discard status or alter return',async()=>{
 const {test:fixtures}=mockedEvidence(config);let recorded;
 const response=fakeResponse(500);response.body=async()=>{throw Error('Not exposed')};
 await fixtures.qa[0]({},async qa=>assert.equal(await qa.api({fetch:async()=>response},'GET',url,{},[200]),response),{attach:async(name,a)=>{recorded=JSON.parse(a.body.toString())}});
 assert.equal(recorded.network.items[0].response.statusCode,500);
 assert.equal(recorded.network.items[0].response.body.state,'unavailable');
 assert.equal(recorded.network.items[0].expectationMatch,'mismatched');
});
test('reporter preserves full native text and large diagnostic attachments',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'qa-journal-'));
 const configPath=path.join(dir,'config.json');fs.writeFileSync(configPath,JSON.stringify(config));
 const file=path.join(root,'reporter.cjs');
 const oldDir=process.env.QA_RUN_DIR,oldConfig=process.env.QA_REPORT_CONFIG;
 try{
  process.env.QA_RUN_DIR=dir;process.env.QA_REPORT_CONFIG=configPath;delete require.cache[file];
  const Reporter=require(file);const reporter=new Reporter();
  reporter.onTestEnd({id:'test',expectedStatus:'passed'},{attachments:[{name:'eqa-diagnostics-v1',body:Buffer.from(JSON.stringify({large:'x'.repeat(2100000)}))}],retry:0,status:'failed',startTime:new Date(),duration:1,workerIndex:0,steps:[{title:'Fill "SYNTHETIC_SECRET" getByLabel(\'Password\')',category:'pw:api',duration:1,steps:[]}],errors:[{message:'Error: password="SYNTHETIC_SECRET"',stack:'locator.fill("SYNTHETIC_SECRET")'}]});
  const journal=fs.readFileSync(path.join(dir,'journal.jsonl'),'utf8');
  assert.match(journal,/SYNTHETIC_SECRET/);assert.equal(JSON.parse(journal).attachments[0].data.large.length,2100000);
 }finally{
  if(oldDir===undefined)delete process.env.QA_RUN_DIR;else process.env.QA_RUN_DIR=oldDir;
  if(oldConfig===undefined)delete process.env.QA_REPORT_CONFIG;else process.env.QA_REPORT_CONFIG=oldConfig;
  delete require.cache[file];fs.rmSync(dir,{recursive:true,force:true});
 }
});
test('redirected response from unapproved origin does not expose diagnostics',async()=>{
 const {test:fixtures}=mockedEvidence(config);let recorded;
 await fixtures.qa[0]({},async qa=>{
  const r=await qa.api({fetch:async()=>fakeResponse(400,'https://other.invalid/error')},'POST',url);
  assert.equal(r.status(),400);
 },{attach:async(name,a)=>{recorded=JSON.parse(a.body.toString())}});
 assert.equal(recorded.network.items[0].response.message.state,'redacted');
 assert.equal(recorded.network.items[0].response.body.text,null);
});
test('field-only validation arrays remain visible even alongside generic message text',()=>{
 const m=extract({message:'Validation failed',payment_account:['Choose a payment account'],quantity:['Enter a quantity']});
 assert.match(m.text,/Choose a payment account/);assert.match(m.text,/Enter a quantity/);
});
test('browser teardown captures standard visible UI observations separately from network',async()=>{
 const {test:fixtures}=mockedEvidence(config);let recorded;
 const p={url:()=>url,isClosed:()=>false,evaluate:async()=>[{kind:'validation',text:'Choose a payment account'}]};
 await fixtures.qa[0]({},async qa=>{
  const context=Object.assign(new EventEmitter(),{browser:()=>null,pages:()=>[p]});
  await fixtures.context({context,qa},async()=>{},{}); 
 },{attach:async(name,a)=>{recorded=JSON.parse(a.body.toString())}});
 assert.equal(recorded.uiMessages.items[0].text.text,'Choose a payment account');
 assert.equal(recorded.uiMessages.items[0].kind,'validation');
});
test('legacy allowlists require explicit migration rather than broadening existing authorization',()=>{
 const {config:read}=require(path.join(root,'config.cjs')),dir=fs.mkdtempSync(path.join(os.tmpdir(),'qa-config-')),file=path.join(dir,'qa-report.config.json'),old=process.env.QA_REPORT_CONFIG;
 try{
  process.env.QA_REPORT_CONFIG=file;
  fs.writeFileSync(file,JSON.stringify({captureText:true,safeFields:[]}));assert.equal(read().captureText,false);
  fs.writeFileSync(file,JSON.stringify({captureText:true}));assert.equal(read().captureText,true);
  fs.writeFileSync(file,JSON.stringify({captureText:false}));assert.equal(read().captureText,false);
 }finally{if(old===undefined)delete process.env.QA_REPORT_CONFIG;else process.env.QA_REPORT_CONFIG=old;fs.rmSync(dir,{recursive:true,force:true})}
});
