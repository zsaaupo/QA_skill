const fs=require('node:fs'),path=require('node:path');
function config(){
 const file=process.env.QA_REPORT_CONFIG||path.resolve('qa-report.config.json');
 let c={};if(fs.existsSync(file))c=JSON.parse(fs.readFileSync(file,'utf8'));
 return {projectName:c.projectName||path.basename(process.cwd()),baseURL:c.baseURL||null,
  allowedOrigins:Array.isArray(c.allowedOrigins)?c.allowedOrigins:[],
  captureText:c.captureText===true&&!('safeFields' in c)&&!('safeErrorFields' in c),captureScreenshots:c.captureScreenshots===true,
  outputDir:c.outputDir||'qa-reports',testCommand:c.testCommand||null,
  execution:c.execution??{},reportServer:c.reportServer??{}};
}
module.exports={config};
