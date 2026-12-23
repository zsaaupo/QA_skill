/* Project-configured, dependency-free setup and process lifecycle. */
'use strict';
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto'), net=require('node:net');
const {spawn}=require('node:child_process');
const {setTimeout:sleep}=require('node:timers/promises');
const windows=process.platform==='win32';
const root=fs.realpathSync(process.cwd());
const inside=(p,base=root)=>{
  if(typeof p!=='string'||!p||path.isAbsolute(p))throw Error('Expected a project-relative path');
  const q=path.resolve(base,p), rel=path.relative(root,q);
  if(rel==='..'||rel.startsWith('..'+path.sep)||path.isAbsolute(rel))throw Error('Path must stay inside the project');
  // Reject existing symlink ancestors escaping the project.
  let parent=q;
  while(!fs.existsSync(parent)&&parent!==root)parent=path.dirname(parent);
  const real=path.relative(root,fs.realpathSync(parent));
  if(real==='..'||real.startsWith('..'+path.sep)||path.isAbsolute(real))throw Error('Path resolves outside the project');
  return q;
};
const list=(v,label)=>{if(v==null)return [];if(!Array.isArray(v))throw Error(label+' must be an array');return v};
const commandArray=v=>{if(!Array.isArray(v)||!v.length||v.some(x=>typeof x!=='string'||x.includes('\0'))||!v[0])throw Error('Expected a nonempty command argument array');return v};
const envMap=v=>{if(v==null)return {};if(typeof v!=='object'||Array.isArray(v)||Object.entries(v).some(([k,x])=>!k||k.includes('=')||typeof x!=='string'))throw Error('Environment overrides must be string values');return v};
const bounded=(v,def)=>{if(v==null)return def;if(!Number.isSafeInteger(v)||v<1||v>86_400_000)throw Error('Invalid timeoutMs');return v};
const label=(v,fallback)=>typeof v==='string'&&v.trim()?v.replace(/[\r\n\x00-\x1f]/g,' ').slice(0,120):fallback;
const venvPython=p=>path.join(p,windows?'Scripts':'bin',windows?'python.exe':'python');
const localURL=v=>{
  let u;try{u=new URL(v)}catch{throw Error('A valid local readiness URL is required')}
  if(!['http:','https:'].includes(u.protocol)||!['127.0.0.1','localhost','[::1]'].includes(u.hostname)||u.username||u.password)throw Error('Readiness URL must be a loopback HTTP(S) URL');
  return u;
};
function probePort(u){
  return new Promise(resolve=>{
    const socket=net.connect({host:u.hostname.replace(/^\[|\]$/g,''),port:Number(u.port)||(u.protocol==='https:'?443:80)});
    let done=false;const finish=v=>{if(done)return;done=true;socket.destroy();resolve(v)};
    socket.setTimeout(500,()=>finish(false));socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));
  });
}
function executable(command,cwd,env){
  let [file,...args]=commandArray(command);
  const v=file.match(/^\{venv:(.+)\}$/);
  if(v){const dir=inside(v[1]);file=venvPython(dir);const key=Object.keys(env).find(k=>k.toLowerCase()==='path')||'PATH';env={...env,VIRTUAL_ENV:dir,[key]:path.dirname(file)+path.delimiter+(env[key]||'')}}
  // npm's JS entry point works on Windows without invoking a shell.
  if(/^npm(?:\.cmd)?$/i.test(file)&&process.env.npm_execpath&&/\.[cm]?js$/i.test(process.env.npm_execpath)&&fs.existsSync(process.env.npm_execpath)){
    args=[process.env.npm_execpath,...args];file=process.execPath;
  }else if(file==='node'){file=process.execPath}
  else if(/^[.][\\/]/.test(file)){file=path.resolve(cwd,file)}
  if(windows){
    // Resolve native .cmd/.bat shims (Composer, npm/pnpm/yarn, Gradle etc.).
    // Never interpolate uncontrolled shell syntax. Complex commands should use a project script.
    if(!path.extname(file)||/\.(?:cmd|bat)$/i.test(file)){
      const search=path.isAbsolute(file)?['']:[cwd,...String(env.Path||env.PATH||env.path||'').split(path.delimiter)];
      const names=path.extname(file)?[file]:[file+'.exe',file+'.com',file+'.cmd',file+'.bat'];
      for(const dir of search){const found=names.map(n=>path.resolve(dir,n)).find(p=>fs.existsSync(p)&&fs.statSync(p).isFile());if(found){file=found;break}}
    }
    if(/\.(?:cmd|bat)$/i.test(file)){
      if([file,...args].some(x=>/["%!^&|<>\r\n]/.test(x)))throw Error('Unsafe or unsupported Windows batch argument; use a native executable or project wrapper');
      const line='"'+[file,...args].map(x=>'"'+x+'"').join(' ')+'"';
      return {file:process.env.ComSpec||'cmd.exe',args:['/d','/v:off','/s','/c',line],env,windowsVerbatimArguments:true};
    }
  }
  return {file,args,env};
}
function engine(plan={}){
  if(plan==null||typeof plan!=='object'||Array.isArray(plan))throw Error('execution must be an object');
  const active=new Set(), managed=[], baseEnv={...process.env,...envMap(plan.env)};
  let interrupted=null;
  function start(command,{cwd=root,env={},stdout='inherit'}={}){
    if(interrupted)throw Error('QA interrupted');
    const resolved=executable(command,cwd,{...baseEnv,...env});
    const child=spawn(resolved.file,resolved.args,{cwd,env:resolved.env,stdio:['ignore',stdout,stdout],detached:!windows,windowsHide:true,windowsVerbatimArguments:!!resolved.windowsVerbatimArguments});
    const proc={child,done:false,result:null};
    active.add(proc);
    proc.wait=new Promise(resolve=>{
      const finish=r=>{if(proc.done)return;proc.done=true;proc.result=r;resolve(r)};
      child.once('error',e=>finish({code:null,signal:null,error:e.code||'spawn failed'}));
      child.once('exit',(code,signal)=>finish({code,signal,error:null}));
    });
    return proc;
  }
  function stop(proc){
    if(!proc.stopping)proc.stopping=stopOnce(proc);
    return proc.stopping;
  }
  async function stopOnce(proc){
    const {child}=proc;if(!child.pid){active.delete(proc);return}
    if(windows){
      if(!proc.done)await new Promise(resolve=>{
        const killer=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore',windowsHide:true});
        const timer=setTimeout(()=>{killer.kill();resolve()},5000);
        const finish=()=>{clearTimeout(timer);resolve()};killer.once('exit',finish);killer.once('error',finish);
      });
      if(!proc.done)try{child.kill()}catch{}
    }else{
      const group=-child.pid;
      const alive=()=>{try{process.kill(group,0);return true}catch{return false}};
      try{process.kill(group,'SIGTERM')}catch{}
      for(let i=0;i<20&&alive();i++)await sleep(100);
      if(alive())try{process.kill(group,'SIGKILL')}catch{}
    }
    active.delete(proc);
  }
  async function complete(proc,timeout){
    let timer;
    const result=await Promise.race([proc.wait,...(timeout?[new Promise(resolve=>{timer=setTimeout(()=>resolve({code:null,signal:null,error:'timeout'}),timeout)})]:[])]);
    clearTimeout(timer);
    await stop(proc);return result;
  }
  function settings(step){
    if(!step||typeof step!=='object')throw Error('Invalid execution step');
    return {cwd:inside(step.cwd||'.'),env:envMap(step.env)};
  }
  async function checked(command,opts,name,timeout){
    if(interrupted)throw Error('QA interrupted');
    console.log('[QA] '+name);
    const r=await complete(start(command,opts),timeout);
    if(interrupted)throw Error('QA interrupted');
    if(r.code!==0||r.error||r.signal)throw Error(name+' failed ('+(r.error||r.signal||'exit '+r.code)+')');
  }
  async function prepare(){
    const blockers=list(plan.blocked,'execution.blocked');
    if(blockers.length)throw Error('Unresolved setup prerequisites: '+blockers.map(x=>label(x,'unknown')).join('; '));
    for(const k of list(plan.requiredEnv,'execution.requiredEnv'))if(typeof k!=='string'||!baseEnv[k])throw Error('Required QA environment variable missing: '+label(k,'unknown'));
    for(const item of list(plan.venvs,'execution.venvs')){
      const dest=inside(item.path),py=venvPython(dest);
      if(fs.existsSync(dest)&&(!fs.existsSync(path.join(dest,'pyvenv.cfg'))||!fs.existsSync(py)))throw Error('Incomplete/non-venv directory: '+label(item.path,'venv')+'; inspect or remove it manually');
      if(!fs.existsSync(py)){
        const candidates=item.launcher?[commandArray(item.launcher)]:windows?[['py','-3'],['python']]:[['python3'],['python']];
        let chosen=null;
        for(const c of candidates){const r=await complete(start([...c,'--version'],{stdout:'ignore'}),10000);if(r.code===0&&!r.error){chosen=c;break}}
        if(!chosen)throw Error('Python runtime not available for '+label(item.path,'venv'));
        await checked([...chosen,'-m','venv',dest],{},'Create virtual environment '+label(item.path,'venv'),120000);
        if(!fs.existsSync(py))throw Error('Virtual environment interpreter unavailable');
      }else console.log('[QA] Reuse virtual environment '+label(item.path,'venv'));
      if(/include-system-site-packages\s*=\s*true/i.test(fs.readFileSync(path.join(dest,'pyvenv.cfg'),'utf8')))throw Error('Virtual environment includes global packages: '+label(item.path,'venv')+'; use an isolated venv');
    }
    for(const step of list(plan.setup,'execution.setup')){
      const opts=settings(step),name=label(step.name,'Setup command'),cmd=commandArray(step.command);
      let stamp=null,fingerprint=null,outputs=[];
      if(step.cache){
        const inputs=list(step.cache.inputs,'cache.inputs').map(p=>inside(p,opts.cwd));
        outputs=list(step.cache.outputs,'cache.outputs').map(p=>inside(p,opts.cwd));
        if(!inputs.length||!outputs.length)throw Error('Cache requires input manifests and output markers');
        const h=crypto.createHash('sha256').update(JSON.stringify([cmd,opts.cwd,opts.env,plan.env||{},process.platform,process.arch,process.version]));
        for(const input of inputs)h.update(input).update(fs.readFileSync(input));
        fingerprint=h.digest('hex');
        stamp=inside(path.join('.qa','setup-cache',crypto.createHash('sha256').update(JSON.stringify([opts.cwd,name,cmd])).digest('hex')+'.txt'));
        if(outputs.every(p=>fs.existsSync(p))&&fs.existsSync(stamp)&&fs.readFileSync(stamp,'utf8')===fingerprint){console.log('[QA] Reuse '+name);continue}
      }
      await checked(cmd,opts,name,bounded(step.timeoutMs,20*60*1000));
      if(stamp&&outputs.every(p=>fs.existsSync(p))){fs.mkdirSync(path.dirname(stamp),{recursive:true});fs.writeFileSync(stamp,fingerprint)}
    }
  }
  async function services(){
    for(const service of list(plan.services,'execution.services')){
      const opts=settings(service),name=label(service.name,'Application service'),u=localURL(service.readyUrl);
      if(await probePort(u))throw Error(name+' readiness port is already occupied; refuse to reuse an unverified service');
      const statuses=service.readyStatuses==null?null:list(service.readyStatuses,'readyStatuses');
      if(statuses&&(!statuses.length||statuses.some(s=>!Number.isInteger(s)||s<100||s>499)))throw Error('readyStatuses must contain explicit non-5xx status codes');
      const proc=start(service.command,opts),end=Date.now()+bounded(service.timeoutMs,120000);
      console.log('[QA] Start '+name);
      let ready=false;
      while(Date.now()<end&&!proc.done&&!interrupted){
        try{const r=await fetch(u,{redirect:'manual',signal:AbortSignal.timeout(2000)});ready=statuses?statuses.includes(r.status):r.status>=200&&r.status<400;await r.body?.cancel();if(ready&&!proc.done)break}catch{}
        await sleep(300);
      }
      if(interrupted)throw Error('QA interrupted');
      if(!ready||proc.done)throw Error(name+' did not become ready'+(proc.done?' (process exited)':' (readiness timeout)'));
      managed.push({name,proc});
      console.log('[QA] Ready '+name);
    }
  }
  async function test(command,env){
    if(command.some((x,i)=>x==='qa'&&command[i-1]==='run'&&command.slice(0,i-1).some(v=>/(^|[\\/])npm(?:\.cmd|\.js)?$/i.test(v))))throw Error('Recursive npm run qa is not allowed');
    return complete(start(command,{env}),null);
  }
  async function cleanup(){await Promise.all([...active].reverse().map(stop))}
  function interrupt(signal){if(interrupted)return;interrupted=signal;void cleanup()}
  return {prepare,services,test,cleanup,interrupt,serviceFailures:()=>managed.filter(x=>x.proc.done).map(x=>x.name),get interrupted(){return interrupted}};
}
module.exports={engine};
