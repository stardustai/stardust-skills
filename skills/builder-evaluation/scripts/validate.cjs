// Dependency-free validator for the deliberately restricted schema vocabulary in v1.
const WEIGHTS = {"intent":15,"orchestration":20,"execution":15,"evaluation":25,"evolution":25};
function checkSchema(s, x, p, errors) {
  if (s.anyOf) {
    if (!s.anyOf.some(a => { const e = []; checkSchema(a,x,p,e); return e.length===0; })) errors.push(p+": no allowed type");
    return;
  }
  if (s.enum && !s.enum.includes(x)) errors.push(p+": invalid enum");
  const valid = {object: x!==null && typeof x==="object" && !Array.isArray(x), array:Array.isArray(x), string:typeof x==="string", number:typeof x==="number"&&Number.isFinite(x), integer:Number.isInteger(x), null:x===null};
  if (s.type && !valid[s.type]) { errors.push(p+": expected "+s.type); return; }
  if(s.type==="object") {
    for(const k of s.required || []) if(!Object.hasOwn(x,k)) errors.push(p+"."+k+": missing");
    for(const [k,v] of Object.entries(x)) {
      if(Object.hasOwn(s.properties,k)) checkSchema(s.properties[k],v,p+"."+k,errors);
      else if(s.additionalProperties===false) errors.push(p+"."+k+": unknown field");
    }
  }
  if(s.type==="array") {
    if(x.length>s.maxItems) errors.push(p+": too many items");
    x.forEach((v,i)=>checkSchema(s.items,v,p+"["+i+"]",errors));
  }
  if(s.type==="string" && ((s.minLength!==undefined&&x.trim().length<s.minLength)||(s.maxLength!==undefined&&x.length>s.maxLength)||(s.pattern&&!new RegExp(s.pattern).test(x)))) errors.push(p+": invalid string");
  if((s.type==="number"||s.type==="integer") && ((s.minimum!==undefined&&x<s.minimum)||(s.maximum!==undefined&&x>s.maximum))) errors.push(p+": out of range");
}
function validate(record,schema) {
  const errors=[];checkSchema(schema,record,"$",errors);
  if(errors.length) return {valid:false,errors};
  const evidence=new Map();
  for(const e of record.audit_evidence) { if(evidence.has(e.id)) errors.push("duplicate evidence "+e.id); evidence.set(e.id,e); }
  function refs(ids,label,required) {
    if(required&&!ids.length) errors.push(label+": evidence required");
    if(new Set(ids).size!==ids.length) errors.push(label+": duplicate references");
    for(const id of ids) if(!evidence.has(id)) errors.push(label+": unresolved evidence "+id);
  }
  let applicable=0, observed=0, weighted=0;
  for(const [name,w] of Object.entries(WEIGHTS)) {
    const d=record.dimensions[name], evaluated=["verified","failed"].includes(d.status);
    refs(d.evidence_ids,name,evaluated);
    if(evaluated !== (d.rating!==null)) errors.push(name+": rating must be present only for verified/failed");
    if(d.status==="failed"&&d.rating!==0) errors.push(name+": failed requires 0");
    if(d.status==="not_applicable") continue;
    applicable+=w;
    if(evaluated){ observed+=w; weighted+=w*d.rating/4; }
  }
  const a=record.acceptance;
  refs(a.evidence_ids,"acceptance",["verified","failed"].includes(a.status));
  if(a.status==="verified"&&!a.evidence_ids.some(i=>["test","receipt","review"].includes(evidence.get(i)?.kind))) errors.push("acceptance: requires independent check or readback");
  if(record.outcome==="success"&&(a.status!=="verified"||record.dimensions.execution.status!=="verified"||record.dimensions.evaluation.status!=="verified")) errors.push("success requires verified acceptance, execution and evaluation");
  if(a.status==="not_applicable"&&record.outcome==="success") errors.push("success cannot waive acceptance");
  for(const f of record.feedback) {
    refs(f.evidence_ids,"feedback",true);
    if(f.retest==="verified"&&!f.evidence_ids.some(i=>["test","receipt","review"].includes(evidence.get(i)?.kind))) errors.push("feedback retest requires independent evidence");
  }
  for(const [name, item] of Object.entries(record.cosens)) {
    refs(item.evidence_ids,"cosens."+name,["used","adopted","queued","replay_failed","published_verified"].includes(item.status));
    if(item.status==="adopted"&&!item.evidence_ids.some(i=>evidence.get(i)?.kind==="recipe")) errors.push("adopted Recipe requires Recipe reference");
    if(item.status==="published_verified"&&!item.evidence_ids.some(i=>["test","review"].includes(evidence.get(i)?.kind))) errors.push("published RSI requires replay proof");
  }
  if(record.model_cost) {
    refs([record.model_cost.evidence_id],"model_cost",true);
    if(evidence.get(record.model_cost.evidence_id)?.kind!=="runtime") errors.push("model_cost must reference runtime settlement");
  }
  for(const k of ["started_at","ended_at"]) if(record[k]!==null && !Number.isFinite(Date.parse(record[k]))) errors.push(k+": invalid timestamp");
  if(record.started_at&&record.ended_at&&Date.parse(record.started_at)>Date.parse(record.ended_at)) errors.push("end precedes start");
  if(record.agent_id&&record.agent_id===record.parent_agent_id) errors.push("agent cannot parent itself");
  const missing=["task_id","conversation_id","agent_id","started_at","ended_at"].filter(k=>record[k]===null);
  if(record.dimensions.intent.status==="not_applicable") errors.push("intent applies to every real task");
  if(record.dimensions.execution.status==="not_applicable"&&record.outcome==="success") errors.push("successful task cannot waive execution");
  if(record.dimensions.evolution.status==="verified"&&!record.feedback.some(f=>f.retest==="verified")) errors.push("verified evolution requires independently retested correction");
  if(record.dimensions.evolution.rating===4&&!record.feedback.some(f=>f.scope==="reusable"&&f.retest==="verified")) errors.push("evolution rating 4 requires reusable verified correction");
  if(errors.length) return {valid:false,errors};
  const provisional=applicable===0||observed!==applicable||missing.length>0||a.status==="unverified";
  return {valid:true,outcome:record.outcome,coverage:{applicable_weight:applicable,observed_weight:observed,percent:applicable?Math.round(10000*observed/applicable)/100:null},missing_identity_or_time:missing,provisional,task_quality_score:provisional?null:Math.round(10000*weighted/applicable)/100,receipt:record.receipt};
}
if(typeof module!=="undefined") module.exports={validate};

if (typeof require !== "undefined" && require.main === module) {
  const fs=require("node:fs"), path=require("node:path");
  try {
    if(process.argv.length!==3) throw new Error("Usage: node validate.cjs record.json");
    const schema=JSON.parse(fs.readFileSync(path.join(__dirname,"../references/task-evaluation.schema.json"),"utf8"));
    const record=JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
    const report=validate(record,schema);
    console.log(JSON.stringify(report,null,2));
    if(!report.valid) process.exitCode=1;
  } catch(error) {
    console.error(error.message);
    process.exitCode=1;
  }
}
