const fs=require('node:fs'),path=require('node:path');
const {normalize}=require('./normalize.cjs'),{validate}=require('./validate.cjs');
const serialize=v=>JSON.stringify(v).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
function coverage(){
 try{
 const f=JSON.parse(fs.readFileSync(path.resolve('.qa/playwright-coverage.json'),'utf8'));
 if(!Array.isArray(f.items))return null;
 return {discovered:f.items.length,implemented:f.items.filter(i=>i.implementation==='implemented'||(f.version===1&&['implemented','passed','failed','not-executed','skipped'].includes(i.status))).length,unknown:f.items.filter(i=>i.confidence==='unknown'||i.status==='needs-spec').length};
 }catch{return null}
}
function renderRun(dir){
 const report=normalize(dir);validate(report);
 const get=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
 const font=fs.readFileSync(path.join(__dirname,'fonts','pt-root-ui.woff2')).toString('base64');
 const license=get('fonts/OFL.txt').replace(/\*\//g,'* /').replace(/</g,'&lt;');
 const fontCss='/* '+license+' */\n@font-face{font-family:"QA Report PT Root UI";src:url(data:font/woff2;base64,'+font+') format("woff2");font-style:normal;font-weight:300 700;font-display:swap;}\n';
 const parts={'__REPORT_CSS__':fontCss+get('template.css'),'__REPORT_JS__':get('client.js'),'__REPORT_JSON__':serialize(report),'__COVERAGE_JSON__':serialize(coverage())};
 const html=get('template.html').replace(/__REPORT_CSS__|__REPORT_JS__|__REPORT_JSON__|__COVERAGE_JSON__/g,k=>parts[k]);
 const write=(file,value)=>{const tmp=path.join(dir,file+'.tmp');fs.writeFileSync(tmp,value);fs.renameSync(tmp,path.join(dir,file))};
 write('qa-report.json',JSON.stringify(report,null,2));write('qa-report.html',html);return report;
}
if(require.main===module){const arg=process.argv[2];if(!arg)throw Error('Usage: node qa/report/render.cjs <run-directory>');renderRun(path.resolve(arg))}
module.exports={renderRun};
