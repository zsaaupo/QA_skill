// Minimal validator for the supplied fixed schema, not a general JSON Schema engine.
const schema=require('./qa-report.schema.json');
const isType=(v,t)=>t==='null'?v===null:t==='array'?Array.isArray(v):t==='object'?v!==null&&typeof v==='object'&&!Array.isArray(v):t==='integer'?Number.isInteger(v):t==='number'?typeof v==='number'&&Number.isFinite(v):typeof v===t;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function check(v,s,p='$'){
 let err=[];
 const add=m=>err.push(p+': '+m);
 if(s.$ref)return check(v,schema.$defs[s.$ref.split('/').pop()],p);
 if(s.type&&!([s.type].flat().some(t=>isType(v,t)))){add('wrong type');return err}
 if(s.enum&&!s.enum.some(x=>same(x,v)))add('invalid enum');
 if('const'in s&&!same(s.const,v))add('invalid constant');
 if(typeof v==='string'){
  if(s.minLength!=null&&v.length<s.minLength)add('too short');
  if(s.pattern&&!new RegExp(s.pattern).test(v))add('pattern mismatch');
  if(s.format==='date-time'&&(!/^\d{4}-\d\d-\d\dT/.test(v)||!Number.isFinite(Date.parse(v))))add('invalid date-time');
 }
 if(typeof v==='number'){if(s.minimum!=null&&v<s.minimum)add('below minimum');if(s.maximum!=null&&v>s.maximum)add('above maximum')}
 if(Array.isArray(v)){
  if(s.uniqueItems&&new Set(v.map(x=>JSON.stringify(x))).size!==v.length)add('duplicate array item');
  if(s.items)v.forEach((x,i)=>err.push(...check(x,s.items,p+'['+i+']')));
 }else if(isType(v,'object')){
  for(const k of s.required||[])if(!Object.hasOwn(v,k))add('missing '+k);
  for(const [k,x] of Object.entries(v)){if(s.properties?.[k])err.push(...check(x,s.properties[k],p+'.'+k));else if(s.additionalProperties===false)add('extra '+k)}
 }
 if(s.oneOf&&s.oneOf.filter(x=>!check(v,x,p).length).length!==1)add('oneOf mismatch');
 for(const x of s.allOf||[])err.push(...check(v,x,p));
 if(s.if&&!check(v,s.if,p).length&&s.then)err.push(...check(v,s.then,p));
 return err;
}
function validate(data){
 const errors=check(data,schema);if(errors.length)throw Error(errors.slice(0,8).join('\n'));
 const unique=(a,n)=>{if(a.length!==new Set(a).size)throw Error('Duplicate '+n)};
 unique(data.tests.map(t=>t.id),'test');unique(data.suites.map(t=>t.id),'suite');unique(data.modules.map(t=>t.id),'module');unique(data.artifacts.map(t=>t.id),'artifact');
 const artifactIds=new Set(data.artifacts.map(a=>a.id));
 for(const t of data.tests){
  if(!data.suites.some(s=>s.id===t.suiteId)||!data.modules.some(s=>s.id===t.moduleId))throw Error('Missing suite/module');
  unique(t.attempts.map(a=>a.id),'attempt');unique(t.attempts.map(a=>a.retryIndex),'retry index');
  if(t.finalAttemptId&&!t.attempts.some(a=>a.id===t.finalAttemptId))throw Error('Missing final attempt');
  for(const a of t.attempts){unique(a.steps.map(s=>s.id),'step');unique(a.assertions.map(s=>s.id),'assertion');
   const stepIds=new Set(a.steps.map(s=>s.id));const assertIds=new Set(a.assertions.map(s=>s.id));const requestIds=new Set(a.diagnostics.network.items.map(s=>s.id));
   for(const s of a.steps){if(s.parentId&&!stepIds.has(s.parentId))throw Error('Invalid parent');if(s.assertionIds.some(i=>!assertIds.has(i))||s.requestIds.some(i=>!requestIds.has(i))||s.artifactIds.some(i=>!artifactIds.has(i)))throw Error('Unknown step reference')}
   if(a.artifactIds.some(i=>!artifactIds.has(i)))throw Error('Missing artifact');
  }
 }
 if(Object.values(data.summary.counts).reduce((a,b)=>a+b,0)!==data.tests.length)throw Error('Summary mismatch');
 for(const [s,n] of Object.entries(data.summary.counts))if(n!==data.tests.filter(t=>t.status===s).length)throw Error('Wrong count: '+s);
 return true;
}
module.exports={validate};
