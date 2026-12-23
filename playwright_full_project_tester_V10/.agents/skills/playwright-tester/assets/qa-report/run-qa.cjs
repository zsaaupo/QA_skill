/* One command: prepare, start, test, clean up, finalize, host. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {renderRun}=require('./render.cjs');
const {config}=require('./config.cjs'),{engine}=require('./execution.cjs'),{hostReport}=require('./report-server.cjs');
const runnerPackage=()=>{try{return require.resolve('playwright/package.json')}catch{try{return require.resolve('@playwright/test/package.json')}catch{return null}}};
async function main(){
  let cfg,configError;
  try{cfg=config()}catch{configError='Invalid QA report configuration';cfg={projectName:path.basename(process.cwd()),outputDir:'qa-reports',execution:{},reportServer:{}}}
  const runId=new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomBytes(3).toString('hex');
  const runDir=path.resolve(cfg.outputDir,runId);fs.mkdirSync(runDir,{recursive:true});
  const meta={id:runId,projectName:cfg.projectName,baseURL:cfg.baseURL||null,captureText:!!cfg.captureText,startedAt:new Date().toISOString(),finishedAt:null,exitCode:null,signal:null,error:null,os:os.platform(),osVersion:os.release(),version:null};
  const save=()=>fs.writeFileSync(path.join(runDir,'run.json'),JSON.stringify(meta,null,2));save();
  let manager,signal=null,phase='configuration';
  const interrupt=s=>{if(signal)return;signal=s;manager?.interrupt(s)};
  const sigint=()=>interrupt('SIGINT'),sigterm=()=>interrupt('SIGTERM');
  process.on('SIGINT',sigint);process.on('SIGTERM',sigterm);
  try{
    if(configError)throw Error(configError);
    manager=engine(cfg.execution);
    phase='environment setup';await manager.prepare();
    if(signal)throw Error('QA interrupted');
    // Resolve Playwright AFTER dependency setup, including a first-time npm install.
    const pkg=runnerPackage();meta.version=pkg?require(pkg).version:null;save();
    const args=process.argv.slice(2);
    const cli=pkg?path.join(path.dirname(pkg),'cli.js'):null;
    if(!cfg.testCommand&&!cli)throw Error('Playwright is not installed. Ensure the QA setup plan installs the declared local dependency.');
    const command=cfg.testCommand||[process.execPath,cli,'test'];
    if(!Array.isArray(command)||!command.length||command.some(x=>typeof x!=='string'))throw Error('testCommand must be an executable/argument array');
    phase='application startup';await manager.services();
    phase='test execution';
    const configFile=path.resolve(process.env.QA_REPORT_CONFIG||'qa-report.config.json');
    const r=await manager.test([...command,...args],{QA_RUN_DIR:runDir,QA_REPORT_CONFIG:configFile});
    meta.exitCode=r.code;meta.signal=r.signal;
    if(r.error)meta.error='Unable to run test command ('+r.error+')';
    const stopped=manager.serviceFailures();
    if(stopped.length&&!meta.error&&!signal)meta.error='Managed service exited during testing: '+stopped.join(', ');
    if(!fs.existsSync(path.join(runDir,'journal.jsonl'))&&!meta.error)meta.error='No Playwright reporter journal; verify reporter registration and QA_RUN_DIR propagation';
  }catch(e){
    // Only report the setup stage and controlled error text; never serialize environment values.
    const message=String(e.message||'unknown failure').replace(/[\x00-\x1f]/g,' ').slice(0,500);
    meta.error='QA '+phase+': '+message;console.error('[QA] '+meta.error);
  }finally{
    try{await manager?.cleanup()}catch{meta.error=meta.error||'Cannot confirm QA process cleanup'}
    if(signal){meta.signal=signal;meta.error=meta.error||'QA interrupted by user'}
    meta.finishedAt=new Date().toISOString();save();
    let report;
    try{
      report=renderRun(runDir);
      const file=path.join(runDir,'qa-report.html');
      console.log('QA report: '+file);
      fs.copyFileSync(file,path.resolve(cfg.outputDir,'latest.html'));
      if(!signal)try{await hostReport(file,cfg.reportServer)}catch(e){console.error('[QA] Report hosting unavailable: '+e.message+'; open the saved HTML manually.');process.exitCode=1}
      if(['setup_failed','partial','interrupted','timed_out'].includes(report.run.state)||report.run.runnerStatus==='failed')process.exitCode=1;
    }catch(e){console.error('QA finalization failed:',e.message);process.exitCode=1}
    process.removeListener('SIGINT',sigint);process.removeListener('SIGTERM',sigterm);
  }
  return signal?(signal==='SIGINT'?130:143):(meta.exitCode||process.exitCode||(meta.error||meta.signal?1:0));
}
main().then(code=>{process.exitCode=code}).catch(e=>{console.error('[QA] '+e.message);process.exitCode=1});
