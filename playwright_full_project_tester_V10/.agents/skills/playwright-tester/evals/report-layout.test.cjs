// Deterministic layout-selection regression: no browser or application needed.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const client=fs.readFileSync(path.join(__dirname,'../assets/qa-report/client.js'),'utf8');
const start=client.indexOf('function orderedNetwork('),end=client.indexOf('function routeFor(',start);
const selection=new vm.Script(client.slice(start,end)+'\nnetworkSelection').runInNewContext();
function exchange(sequence,status,purpose='api',transportState='received'){return {sequence,purpose,response:status?{statusCode:status}:null,transportState}}
test('all errors first, newest first; successes remain in history',()=>{
 const records=[exchange(0,201),exchange(1,400),exchange(2,200),exchange(3,500),exchange(4,null,'api','failed')];
 const picked=selection({items:records});
 assert.deepEqual(Array.from(picked.primary,x=>x.sequence),[4,3,1]);
 assert.deepEqual(Array.from(picked.history,x=>x.sequence),[2,0]);
});
test('last API wins instead of newer page navigation; fall back to last HTTP',()=>{
 const records=[exchange(0,200,'navigation'),exchange(1,201),exchange(2,200,'navigation')];
 assert.equal(selection({items:records}).primary[0].sequence,1);
 assert.equal(selection({items:[records[0],records[2]]}).primary[0].sequence,2);
 assert.equal(selection({items:[]}).primary.length,0);
});
test('actual completion order supersedes request sequence',()=>{
 const a={...exchange(0,400),finishedAt:'2026-01-01T00:00:02Z'};
 const b={...exchange(1,400),finishedAt:'2026-01-01T00:00:01Z'};
 assert.equal(selection({items:[a,b]}).primary[0],a);
});
