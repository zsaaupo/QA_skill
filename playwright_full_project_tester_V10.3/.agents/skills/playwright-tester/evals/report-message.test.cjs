// Presentation-only regressions using the actual Message renderer. No browser required.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const client=fs.readFileSync(path.join(__dirname,'../assets/qa-report/client.js'),'utf8');
const n=(tag,text=null,cls='')=>({tag,text,cls,children:[],append(...items){this.children.push(...items.filter(Boolean))}});
const add=(node,...items)=>{node.append(...items);return node};
const box=(cls,...items)=>add(n('div',null,cls),...items);
const render=new vm.Script(
 client.slice(client.indexOf('function displayText('),client.indexOf('const $='))+
 client.slice(client.indexOf('function orderedNetwork('),client.indexOf('function payload('))+'\nrouteMessage'
).runInNewContext({n,add,box,URL,run:{environment:{baseUrl:'http://localhost:8000'}},
 E:e=>e?.text||e?.note,T:s=>String(s)});
const observation=(text,time,kind='validation')=>({text:{text},time,kind});
const exchange=(message,finishedAt,statusCode=400,url='/api/example')=>({
 method:'POST',url:'http://localhost:8000'+url,transportState:'received',purpose:'api',
 finishedAt,response:{statusCode,statusText:'Bad Request',message:{text:message},body:{text:'{}',mediaType:'application/json'}}
});
const scenario={metadata:{route:'/example'},identity:{logicalId:'example.create'}};
const attempt=(network,uiMessages,status='passed')=>({status,diagnostics:{
 network:{items:network},uiMessages:{items:uiMessages}
},assertions:[],steps:[]});
const messages=a=>render(scenario,a).children.find(x=>x.cls==='message-stack').children;
const value=x=>x.children[0].text;
const sources=x=>x.children.slice(1).map(c=>c.text);

test('identical HTTP and UI messages appear once with distinct sources and newest-first order',()=>{
 const repeated='Please enter the correct username and password for a staff account.';
 const x=exchange(repeated,'2026-01-01T00:00:01Z',200,'/admin/login/');
 x.purpose='navigation';x.response.body={text:'<html>example</html>',mediaType:'text/html'};
 const a=attempt([x],[observation(repeated,'2026-01-01T00:00:03Z'),observation('Please fill out this field.','2026-01-01T00:00:02Z')]);
 const before=JSON.stringify(a);
 const result=messages(a);
 assert.deepEqual(Array.from(result,value),[repeated,'Please fill out this field.']);
 assert.match(sources(result[0]).join('\n'),/POST .*\/admin\/login\/.*HTTP 200/);
 assert.ok(sources(result[0]).includes('Observed UI validation'));
 assert.ok(sources(result[0]).includes('2 recorded observations'));
 assert.equal(JSON.stringify(a),before);
});

test('duplicates across errors keep error styling, both endpoints and distinct messages',()=>{
 const a=attempt([
  exchange('Invalid page.','2026-01-01T00:00:01Z',404,'/api/one'),
  exchange('Invalid page.','2026-01-01T00:00:03Z',404,'/api/two'),
  exchange('Record not found.','2026-01-01T00:00:02Z',404,'/api/three')
 ],[observation('Invalid page.','2026-01-01T00:00:04Z')]);
 const result=messages(a);
 assert.deepEqual(Array.from(result,value),['Invalid page.','Record not found.']);
 assert.equal(result[0].cls,'message-entry error');
 assert.match(sources(result[0]).join('\n'),/\/api\/one/);
 assert.match(sources(result[0]).join('\n'),/\/api\/two/);
 assert.match(sources(result[0]).join('\n'),/observed in passed test/);
 assert.ok(sources(result[0]).includes('3 recorded observations'));
 assert.equal(a.status,'passed');
});
test('same-source repeats count once; case and substantive text differences remain',()=>{
 const result=messages(attempt([],[
  observation('Required.','2026-01-01T00:00:04Z'),
  observation('Required.','2026-01-01T00:00:03Z'),
  observation('required.','2026-01-01T00:00:02Z'),
  observation('Required. Another field.','2026-01-01T00:00:01Z')
 ]));
 assert.deepEqual(Array.from(result,value),['Required.','required.','Required. Another field.']);
 assert.deepEqual(Array.from(sources(result[0])),['Observed UI validation','2 recorded observations']);
});
test('retry attempts stay independent and scenario fallback remains separate',()=>{
 const first=attempt([], [observation('example.create','2026-01-01T00:00:01Z')],'failed');
 const second=attempt([], [observation('example.create','2026-01-01T00:00:02Z')]);
 assert.deepEqual(Array.from(messages(first),x=>x.cls),['message-entry observed','message-entry neutral']);
 assert.equal(messages(second).length,1);
 assert.equal(sources(messages(second)[0]).length,1);
});
test('empty HTTP body still uses recorded note, with no invented backend message',()=>{
 const x=exchange(null,'2026-01-01T00:00:01Z',500);
 x.response.statusText='Internal Server Error';
 x.response.body={text:'',mediaType:'text/html'};
 x.response.message={text:null,note:'Empty response body; no message returned'};
 const result=messages(attempt([x],[],'failed'));
 assert.equal(value(result[0]),'HTTP 500 Internal Server Error — Empty response body; no message returned');
 assert.equal(result.length,1);
});
