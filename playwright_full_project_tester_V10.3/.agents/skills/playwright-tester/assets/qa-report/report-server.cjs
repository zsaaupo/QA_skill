/* Serve only one generated standalone report on loopback; no packages or file browsing. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {fork,spawn}=require('node:child_process');

function settings(value={}){
  const c=value&&typeof value==='object'?value:{};
  const port=c.port??9323,idleMinutes=c.idleMinutes??30;
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('Invalid reportServer.port');
  if(!Number.isFinite(idleMinutes)||idleMinutes<0.01||idleMinutes>1440)throw Error('Invalid reportServer.idleMinutes');
  return {enabled:c.enabled!==false,openBrowser:c.openBrowser!==false,port,idleMinutes};
}
function openBrowser(url){
  let cmd,args;
  if(process.platform==='win32'){cmd='rundll32.exe';args=['url.dll,FileProtocolHandler',url]}
  else if(process.platform==='darwin'){cmd='open';args=[url]}
  else{
    if(!process.env.DISPLAY&&!process.env.WAYLAND_DISPLAY){console.log('[QA] No graphical desktop; open the report URL manually.');return}
    cmd='xdg-open';args=[url];
  }
  const child=spawn(cmd,args,{stdio:'ignore',detached:true,windowsHide:true});
  child.once('error',()=>console.log('[QA] Browser could not be opened automatically; use the URL.'));
  child.unref();
}
async function serve(file,options={}){
  const opts=settings(options);
  if(!/\.html?$/i.test(file))throw Error('Expected a generated HTML report');
  const html=fs.readFileSync(file);
  let idle,closed=false;
  const server=http.createServer((req,res)=>{
    const port=server.address()?.port;
    if(!['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host||'')){
      res.writeHead(403);res.end('Forbidden');return;
    }
    if(!['GET','HEAD'].includes(req.method)||!['/','/qa-report.html'].includes(req.url)){
      res.writeHead(404);res.end('Not found');return;
    }
    reset();
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Content-Length':html.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; base-uri 'none'; frame-ancestors 'none'"});
    res.end(req.method==='HEAD'?undefined:html);
  });
  server.requestTimeout=10000;server.headersTimeout=10000;server.keepAliveTimeout=1000;
  const reset=()=>{clearTimeout(idle);idle=setTimeout(()=>{server.close();server.closeAllConnections?.()},opts.idleMinutes*60000)};
  server.once('close',()=>{closed=true;clearTimeout(idle)});
  const listen=port=>new Promise((resolve,reject)=>{
    const error=e=>{server.removeListener('listening',ok);reject(e)};
    const ok=()=>{server.removeListener('error',error);resolve()};
    server.once('error',error);server.once('listening',ok);server.listen(port,'127.0.0.1');
  });
  try{await listen(opts.port)}catch(e){if(e.code!=='EADDRINUSE')throw e;await listen(0)}
  if(!closed)reset();
  const url='http://127.0.0.1:'+server.address().port+'/';
  return {server,url};
}
async function hostReport(file,value){
  const opts=settings(value);
  if(!opts.enabled)return null;
  const child=fork(__filename,['--worker',path.resolve(file),JSON.stringify(opts)],{stdio:['ignore','ignore','ignore','ipc'],detached:true,windowsHide:true});
  const url=await new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(err,result)=>{if(settled)return;settled=true;clearTimeout(timer);if(child.connected)child.disconnect();child.unref();if(err){try{child.kill()}catch{};reject(err)}else resolve(result)};
    const timer=setTimeout(()=>finish(Error('Report server startup timed out')),5000);
    child.once('error',()=>finish(Error('Unable to launch report server')));
    child.once('exit',()=>finish(Error('Report server exited during startup')));
    child.once('message',m=>m?.url?finish(null,m.url):finish(Error(m?.error||'Report server failed')));
  });
  console.log('[QA] Report URL: '+url);
  if(opts.openBrowser)openBrowser(url);
  return url;
}
if(require.main===module){
  const worker=process.argv[2]==='--worker';
  const file=process.argv[worker?3:2];
  (async()=>{
    if(!file)throw Error('Usage: node qa/report/report-server.cjs <qa-report.html>');
    const opts=worker?JSON.parse(process.argv[4]):require('./config.cjs').config().reportServer;
    const {url}=await serve(path.resolve(file),opts);
    if(worker){if(process.send)process.send({url});}
    else{console.log('[QA] Report URL: '+url+' (Ctrl+C to stop)');if(settings(opts).openBrowser)openBrowser(url)}
  })().catch(e=>{if(worker&&process.send)process.send({error:'Unable to host generated report'});else console.error(e.message);process.exitCode=1});
}
module.exports={hostReport,serve,settings};
