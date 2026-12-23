"use strict";
const DAY=86400000;
const iso=x=>new Date(x).toISOString();
const validId=x=>typeof x==="string"&&x.trim().length>0;
function ts(x){return typeof x==="string"&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;}
function windowFor(monday,tz,asOf){
  if(!/^\d{4}-\d\d-\d\d$/.test(monday))throw Error("Specify ISO Monday");
  const d=Date.parse(monday+"T00:00:00Z");
  if(!Number.isFinite(d)||iso(d).slice(0,10)!==monday||new Date(d).getUTCDay()!==1)throw Error("Invalid Monday");
  const fmt=new Intl.DateTimeFormat("en-CA",{timeZone:tz,year:"numeric",month:"2-digit",day:"2-digit"});
  function dateAt(t){let p=Object.fromEntries(fmt.formatToParts(t).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;}
  function boundary(i){const nominal=d+i*DAY,label=iso(nominal).slice(0,10);let l=nominal-2*DAY,h=nominal+2*DAY;
    while(h-l>1){const m=Math.floor((l+h)/2);if(dateAt(m)<label)l=m;else h=m;}return h;}
  const b=Array.from({length:8},(_,i)=>boundary(i)), now=ts(asOf), end=Math.min(now,b[7]);
  if(!Number.isFinite(now)||end<=b[0])throw Error("Invalid observation cutoff");
  return {start:b[0],end,b,asOf:now,timezone:tz,monday};
}
function pathIsWithin(cwd,roots,path){if(!validId(cwd)||!path.isAbsolute(cwd))return false;const resolved=path.resolve(cwd);return roots.some(r=>{const rel=path.relative(path.resolve(r),resolved);return rel===""||(!rel.startsWith(".."+path.sep)&&rel!==".."&&!path.isAbsolute(rel));});}
function codexEvents(lines,{roots,path}){
  const items=[];let malformed=0;
  for(const l of lines){if(!l.trim())continue;try{const obj=JSON.parse(l);if(!obj||typeof obj!=="object")throw Error();items.push(obj);}catch{malformed++;}}
  const meta=items.find(x=>x.type==="session_meta")?.payload;
  if(!meta)return {records:[],issues:malformed+1};
  if(!pathIsWithin(meta.cwd,roots,path))return {records:[],issues:0,excluded:1};
  const id=meta.id||meta.session_id||meta.thread_id;
  if(!validId(id))return {records:[],issues:malformed+1};
  const parent=meta.source?.subagent?.thread_spawn?.parent_thread_id??meta.parent_thread_id;
  const records=[];let issues=malformed;
  for(const row of items){
    if(row.type!=="event_msg")continue;
    const p=row.payload||{}, state=({task_started:"start",task_complete:"end",turn_aborted:"end"})[p.type];
    if(!state)continue;
    if(!Number.isFinite(ts(row.timestamp))){issues++;continue;}
    records.push({source:"codex",agent_id:id,session_id:id,parent_agent_id:validId(parent)?parent:null,run_id:validId(p.turn_id)?p.turn_id:null,state,at:row.timestamp,kind:"turn_proxy"});
  }
  return {records,issues};
}
function aggregate(records,w){
  const groups=new Map(), observations=new Map(), bad={invalid:0,duplicates:0,unpaired:0,identity_conflict:0};
  const seen=new Set(), sources=Object.create(null);
  for(const r of records){
    if(!r||!validId(r.source)||!validId(r.agent_id)||!validId(r.session_id)||!["active","turn_proxy","request_proxy"].includes(r.kind)||!["start","end","seen"].includes(r.state)||!Number.isFinite(ts(r.at))){bad.invalid++;continue;}
    if(ts(r.at)>w.asOf)continue;
    const key=JSON.stringify([r.source,r.agent_id,r.session_id,r.run_id??null,r.state,ts(r.at),r.kind]);
    if(seen.has(key)){bad.duplicates++;continue;}seen.add(key);
    const agent=JSON.stringify([r.source,r.agent_id]), session=JSON.stringify([r.source,r.session_id]);
    const identity=observations.get(agent)||{session,parent:r.parent_agent_id??null,source:r.source,seen:false,intervals:[]};
    if(identity.session!==session||(identity.parent&&r.parent_agent_id&&identity.parent!==r.parent_agent_id)){bad.identity_conflict++;continue;}
    identity.parent ||= r.parent_agent_id??null;
    if(ts(r.at)>=w.start&&ts(r.at)<w.end)identity.seen=true;
    observations.set(agent,identity);
    if(r.state==="seen")continue;
    const g=JSON.stringify([agent,r.kind,r.run_id??null]);
    if(!groups.has(g))groups.set(g,{agent,kind:r.kind,events:[]});
    groups.get(g).events.push({state:r.state,t:ts(r.at)});
  }
  for(const {agent,kind,events} of groups.values()){
    events.sort((a,b)=>a.t-b.t||Number(a.state==="start")-Number(b.state==="start"));
    let start=null;
    for(const e of events){
      if(e.state==="start"){if(start!==null){bad.unpaired++;start=null;}start=e.t;}
      else if(start!==null&&e.t>start){
        const a=Math.max(start,w.start),b=Math.min(e.t,w.end);
        if(b>a){const i=observations.get(agent);i.seen=true;i.intervals.push({kind,a,b});}
        start=null;
      }else {bad.unpaired++;start=null;}
    }
    if(start!==null)bad.unpaired++;
  }
  const agents=[...observations].filter(([,x])=>x.seen);
  for(const [,x] of agents){const s=sources[x.source]??={agents:0,subagents:0};s.agents++;if(x.parent)s.subagents++;}
  function metrics(kind){
    const intervals=[];
    for(const [id,x] of agents){
      const sorted=x.intervals.filter(i=>i.kind===kind).sort((a,b)=>a.a-b.a);
      let merged=[];for(const i of sorted){const last=merged.at(-1);if(last&&i.a<=last.b)last.b=Math.max(last.b,i.b);else merged.push({...i});}
      intervals.push(...merged.map(i=>({...i,id})));
    }
    function slice(a,b){let t=0;const ends=[];for(const i of intervals){let lo=Math.max(i.a,a),hi=Math.min(i.b,b);if(lo<hi){t+=hi-lo;ends.push([lo,1],[hi,-1]);}}
      ends.sort((x,y)=>x[0]-y[0]||x[1]-y[1]);let peak=0,n=0;for(const [,delta] of ends){n+=delta;peak=Math.max(peak,n);}
      return {peak_concurrency:intervals.length?peak:null,agent_hours:intervals.length?t/3600000:null,mean_concurrency:intervals.length?t/(b-a):null};}
    const daily=[];for(let i=0;i<7&&w.b[i]<w.end;i++){
      const b=Math.min(w.b[i+1],w.end);daily.push({date:iso(Date.parse(w.monday+"T00:00:00Z")+i*DAY).slice(0,10),complete:b===w.b[i+1],weekday:i<5,...slice(w.b[i],b)});
    }
    // Median of fully elapsed Mon-Fri days; missing/no supported evidence yields null.
    const peaks=daily.filter(i=>i.complete&&i.weekday&&i.peak_concurrency!==null).map(i=>i.peak_concurrency).sort((a,b)=>a-b);
    const med=peaks.length?(peaks[Math.floor((peaks.length-1)/2)]+peaks[Math.floor(peaks.length/2)])/2:null;
    return {intervals:intervals.length,...slice(w.start,w.end),daily,weekday_daily_peak_median:med,weekday_days_in_median:peaks.length};
  }
  return {observed_unique_agents:agents.length||null,observed_unique_sessions:new Set(agents.map(([,i])=>i.session)).size||null,observed_subagents:agents.length?agents.filter(([,x])=>x.parent).length:null,sources,issues:bad,metrics:{measured_active:metrics("active"),codex_turn_elapsed_proxy:metrics("turn_proxy"),request_active_proxy:metrics("request_proxy")}};
}
function summarizeReports(entries,w,topN=3){
  const byId=new Map();let rejected=0,duplicates=0,conflicts=0;const conflicted=new Set();
  for(const e of entries){
    const r=e?.record,v=e?.validation;
    if(!r||r.rubric_version!=="builder-v1"||!validId(r.task_id)||!Number.isFinite(ts(r.ended_at))||v?.valid!==true||v.outcome!==r.outcome){rejected++;continue;}
    if(ts(r.ended_at)<w.start||ts(r.ended_at)>=w.end)continue;
    const old=byId.get(r.task_id);if(old){if(JSON.stringify(old)===JSON.stringify(e))duplicates++;else{conflicted.add(r.task_id);conflicts++;}}else byId.set(r.task_id,e);
  }
  const outcomes=Object.create(null), dimensions=Object.create(null), cosens={memory:Object.create(null),recipe:Object.create(null),rsi:Object.create(null)}, feedback=Object.create(null);let provisional=0,qualitySum=0,qualityN=0;
  const increment=(m,k)=>m[k]=(m[k]||0)+1;
  const local=[],highlights=[],unscoredHighlights=[];
  for(const [id,e] of byId){if(conflicted.has(id))continue;const {record:r,validation:v}=e;
    increment(outcomes,r.outcome);
    const evidence=new Map((r.audit_evidence||[]).map(i=>[i.id,i])); const ev=new Set(evidence.keys());
    const hasEvidence=x=>x?.evidence_ids?.length&&x.evidence_ids.every(k=>ev.has(k));
    if(v.provisional||!Number.isFinite(v.task_quality_score)||v.task_quality_score<0||v.task_quality_score>100)provisional++;else{qualityN++;qualitySum+=v.task_quality_score;}
    const changes=[];
    const actions={intent:"Next prompt: state the goal, constraints, context/Memory and observable acceptance before delegating.",orchestration:"Next task: split independent work only where useful, use a relevant verified Recipe, then merge and independently check.",execution:"Next task: select tools suited to the required action and request verifiable artifact/readback rather than progress claims.",evaluation:"Next instruction: specify an executable test or independent readback and require evidence before marking done.",evolution:"Next iteration: retest the correction; reuse a verified Recipe for repeated work rather than blindly remembering a one-off."};
    for(const k of Object.keys(actions)){const d=r.dimensions?.[k];let status=d?.status??"unknown";if(["verified","failed"].includes(status)&&!hasEvidence(d))status="unknown";increment(dimensions[k]??=Object.create(null),status);
      if(status!=="not_applicable"&&(status!=="verified"||d.rating<3))changes.push({dimension:k,evidence_ids:d?.evidence_ids??[],action:["verified","failed"].includes(status)?actions[k]:"Collect task-specific evidence for "+k+" before diagnosing a Builder improvement."});}
    for(const k of Object.keys(cosens)){const x=r.cosens?.[k];let status=x?.status??"unknown";if(["used","adopted","queued","replay_failed","published_verified"].includes(status)&&!hasEvidence(x))status="unknown";if(status==="adopted"&&!x.evidence_ids.some(i=>evidence.get(i)?.kind==="recipe"))status="unknown";if(status==="published_verified"&&!x.evidence_ids.some(i=>["test","review"].includes(evidence.get(i)?.kind)))status="unknown";increment(cosens[k],status);}
    for(const f of r.feedback||[])if(hasEvidence(f))increment(feedback,f.type+":"+f.retest);
    const share=e.sharing; if(share?.approved_team_summary===true&&r.acceptance?.status==="verified"&&r.outcome==="success"&&hasEvidence(r.acceptance)){const safeText=x=>typeof x==="string"&&x.trim()?x.trim().slice(0,300):"unknown";const highlight={title:safeText(share.title),outcome_summary:safeText(share.summary),artifact_summary:safeText(share.artifact_summary),acceptance:"verified",quality_score:!v.provisional&&Number.isFinite(v.task_quality_score)&&v.task_quality_score>=0&&v.task_quality_score<=100?v.task_quality_score:null,coverage_percent:Number.isFinite(v.coverage?.percent)?v.coverage.percent:null,five_layer_strengths:Object.entries(r.dimensions||{}).filter(([k,d])=>d.status==="verified"&&d.rating>=3&&hasEvidence(d)).map(([k])=>k)};if(highlight.quality_score!==null&&highlight.coverage_percent===100)highlights.push(highlight);else unscoredHighlights.push({...highlight,quality_score:null,rank:null});}
    local.push({task_id:id,outcome:r.outcome,task_quality_score:v.provisional?null:v.task_quality_score??null,coverage:v.coverage??null,dimensions:Object.fromEntries(Object.entries(r.dimensions||{}).map(([key,dim])=>[key,{status:dim.status,rating:dim.rating,evidence_ids:dim.evidence_ids??[]}])),coaching_actions:changes});
  }
  highlights.sort((a,b)=>b.quality_score-a.quality_score||a.title.localeCompare(b.title));
  return {highlights:{top:highlights.slice(0,topN).map((x,i)=>({...x,rank:i+1})),verified_unscored:unscoredHighlights.slice(0,topN),candidate_count:highlights.length,note:"Task quality only, not employees; employee-approved summaries only. No unpublished/raw records."},aggregate:{reported_tasks:local.length,quality_score_mean:qualityN?qualitySum/qualityN:null,scored_tasks:qualityN,provisional_tasks:provisional,outcomes,dimensions,cosens,feedback,rejected,duplicates,conflicts},local};
}
module.exports={windowFor,codexEvents,aggregate,summarizeReports};