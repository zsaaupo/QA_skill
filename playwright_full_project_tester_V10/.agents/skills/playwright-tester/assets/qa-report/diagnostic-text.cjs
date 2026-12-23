// Report evidence is verbatim in authorized full-text mode. No field allowlists
// or secret-pattern masking. Missing data stays missing; the payload is separate.
const clean=value=>String(value??'');
const messageKey=k=>/^(?:message|messages|msg|error|errors|detail|details|title|reason|description|validation|validation_errors|non_field_errors|error_description|error_message|errorMessage|errorMessages)$/i.test(k);
const messageContainer=k=>/^(?:error|errors|validation|validation_errors|non_field_errors)$/i.test(k);
function htmlText(raw){
 return raw.replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
  .replace(/<\/(?:p|div|h[1-6]|li|tr|section|pre)>|<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,' ')
  .replace(/&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/gi,s=>{
   const k=s.slice(1,-1).toLowerCase(),map={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
   if(k in map)return map[k];
   try{return String.fromCodePoint(k.startsWith('#x')?parseInt(k.slice(2),16):Number(k.slice(1)))}catch{return s}
  }).split(/\r?\n/).map(s=>s.replace(/[ \t]+/g,' ').trim()).filter(Boolean).join('\n');
}
function errorMessage(raw,media,policy,status=400){
 const none=(state,note)=>({state,text:null,origin:'network',note});
 const found=(text,note)=>({state:'captured',text,origin:'network',note});
 if(!policy.captureText)return none('redacted','Text capture disabled');
 if(typeof raw!=='string')return none('not_captured','Response text unavailable');
 if(!raw.trim())return none('not_applicable','Empty response body; no message returned');
 let parsed,valid=false;try{parsed=JSON.parse(raw);valid=true}catch{}
 if(valid){
  if(typeof parsed==='string')return parsed.trim()?found(parsed,'JSON string response'):none('not_applicable','Empty JSON string');
  const lines=[],fallback=[],stack=[{value:parsed,parts:[],within:false}];
  while(stack.length){
   const {value,parts,within}=stack.pop(),key=parts.at(-1)||'';
   if(value!==null&&typeof value==='object'){
    const nested=within||messageContainer(key);
    // Preserve source ordering, with no field allowlist or payload projection.
    for(const [k,v] of Object.entries(value).reverse())stack.push({value:v,parts:[...parts,k],within:nested||(status>=400&&Array.isArray(value)&&value.every(x=>typeof x==='string'))});
   }else if(typeof value==='string'&&value.trim()){
    const line=parts.join('.')+': '+value;
    if(within||messageKey(key)||Array.isArray(parsed))lines.push(line);
    else fallback.push(line);
   }
  }
  if(lines.length)return found([...new Set(lines)].join('\n'),'Observed JSON message fields');
  if(status>=400&&fallback.length)return found([...new Set(fallback)].join('\n'),'Observed response fields; no explicit message field');
  return none('not_applicable','No message field returned; see original response payload');
 }
 if(/html/i.test(media||'')||/^\s*<(?:!doctype|html)\b/i.test(raw)){
  // Preserve the full markup in the body; the separate message is only readable
  // text extracted from the returned HTML, not a backend diagnosis.
  if(status<400)return none('not_applicable','HTML page; see original response payload');
  const visible=htmlText(raw);
  return visible?found(visible,'Text extracted from returned HTML'):none('not_applicable','HTML response contained no readable message');
 }
 return found(raw,'Original response text');
}
module.exports={clean,errorMessage};
