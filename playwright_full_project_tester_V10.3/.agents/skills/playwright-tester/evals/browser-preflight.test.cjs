// Test the bundled helper with fake browser/installer calls; no host changes.
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const helper=fs.readFileSync(path.join(__dirname,'../assets/qa-report/browser-preflight.cjs'),'utf8');
function setup(errors=[]){
 const commands=[],launches=[];let closed=0;
 const mockRequire=name=>name==='node:child_process'?{execFileSync:(file,args)=>commands.push([file,...args])}:require(name);
 mockRequire.resolve=name=>{assert.equal(name,'playwright/package.json');return path.join(__dirname,'fake-playwright/package.json')};
 const {check,installCommand,launchSettings}=new vm.Script(helper.slice(0,helper.indexOf('\nmain().catch'))+
 '\n({check,installCommand,launchSettings})').runInNewContext({require:mockRequire,process,console:{log(){}}});
 const playwright={chromium:{async launch(options){
  launches.push(options);if(errors.length){const error=errors.shift();if(error)throw new Error(error)}
  return {newPage:async()=>({goto:async url=>assert.match(url,/^data:text\/html,/),title:async()=>'QA browser ready'}),version:()=> 'test',close:async()=>{closed++}};
 }}};
 return {check:(project,install)=>check(playwright,project,install),installCommand:project=>installCommand(project,launchSettings(project)),commands,launches,closed:()=>closed};
}
const managed={name:'Chromium',use:{browserName:'chromium',headless:false}};
const branded={name:'Chrome',use:{browserName:'chromium',channel:'chrome',headless:false}};
const missing="Executable doesn't exist at /example/browser";
test('missing managed browser installs with supported command then retries same mode',async()=>{
 const s=setup([missing]);
 await s.check(managed,true);
 assert.equal(s.commands.length,1);
 assert.deepEqual(Array.from(s.commands[0].slice(2)),['install','chromium']);
 assert.equal(s.commands[0][0],process.execPath);
 assert.match(s.commands[0][1],/cli\.js$/);
 assert.equal(s.launches.length,2);
 assert.ok(s.launches.every(x=>x.headless===false));
 assert.equal(s.closed(),1);
});
test('check-only launch never installs missing browser',async()=>{
 const s=setup([missing]);
 await assert.rejects(s.check(managed,false),/installation is disabled/);
 assert.equal(s.commands.length,0);assert.equal(s.launches.length,1);
});
test('installed browser is verified without installing',async()=>{
 const s=setup();
 await s.check(branded,true);
 assert.equal(s.commands.length,0);assert.equal(s.launches[0].channel,'chrome');assert.equal(s.closed(),1);
});
test('branded browser needs authorized system installer or explicit installer',async()=>{
 const s=setup([missing]);
 await assert.rejects(s.check(branded,true),/authorized installer/);
 assert.equal(s.commands.length,0);
 assert.deepEqual(Array.from(s.installCommand({...branded,installSystem:true}).slice(2)),['install','chrome']);
 assert.equal(s.installCommand({...managed,use:{...managed.use,launchOptions:{executablePath:'/custom/browser'}}}),null);
 assert.deepEqual(Array.from(s.installCommand({...branded,installCommand:['trusted-installer','chrome']})),['trusted-installer','chrome']);
});
test('non-missing launch error does not trigger install or browser substitution',async()=>{
 const s=setup(['Missing X server or DISPLAY']);
 await assert.rejects(s.check(branded,true),/DISPLAY/);
 assert.equal(s.commands.length,0);assert.equal(s.launches.length,1);
 assert.equal(s.launches[0].channel,'chrome');assert.equal(s.launches[0].headless,false);
});
