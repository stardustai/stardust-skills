"use strict";
// Only metadata, never prompts, command arguments, paths, result content or raw traces.
const FIELDS=["input_tokens","output_tokens","reasoning_output_tokens","cached_input_tokens","cache_write_input_tokens"];
const CATEGORIES=["web_search","deep_research","browser","computer_use","mcp","connector","skill","cosens_memory","cosens_recipe","subagent_orchestration","background_long_task","automation_schedule","file_document","spreadsheet","presentation","image_generation","video_generation","audio_generation","shell_code","data_analysis","collaboration_publish","other","unknown"];
const TRANSPORTS=["native","mcp","connector","sdk","unknown"];
const id=x=>typeof x==="string"&&x.length>0&&x.length<=256;
const time=x=>typeof x==="string"&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const inWeek=(t,w)=>t>=w.start&&t<w.end;
const key=(...v)=>JSON.stringify(v);
const count=x=>Number.isSafeInteger(x)&&x>=0;
const counters=()=>({records:0,fields:Object.fromEntries(FIELDS.map(f=>[f,{known:0,sum:0}]))});
function recordCounts(acc,usage){acc.records++;for(const f of FIELDS)if(count(usage[f])){acc.fields[f].sum+=usage[f];acc.fields[f].known++;}}
function totals(acc){return {records:acc.records,fields:Object.fromEntries(FIELDS.map(f=>{const a=acc.fields[f];return [f,{observed_sum:a.known?a.sum:null,known_records:a.known,total_records:acc.records,complete:acc.records>0&&a.known===acc.records}]}))};}
const med=a=>a.length?([...a].sort((x,y)=>x-y)[Math.floor((a.length-1)/2)]+[...a].sort((x,y)=>x-y)[Math.floor(a.length/2)])/2:null;
const dist=a=>({n:a.length,min:a.length?Math.min(...a):null,median:med(a),max:a.length?Math.max(...a):null,total:a.length?a.reduce((s,x)=>s+x,0):null});
const safeName=x=>typeof x==="string"&&/^[A-Za-z][A-Za-z0-9_.:-]{0,79}$/.test(x);
function nativeCodexTelemetry(lines,identity){
  const out=[];const base={source:"codex_native",agent_id:identity.id,parent_agent_id:identity.parent??null};
  for(let i=0;i<lines.length;i++){
    let obj;try{obj=JSON.parse(lines[i]);}catch{continue;}
    if(obj.type!=="event_msg"||!Number.isFinite(time(obj.timestamp)))continue;
    const p=obj.payload||{}, at=obj.timestamp;
    if(p.type==="token_count"&&p.info?.total_token_usage)
      out.push({...base,type:"usage",usage_mode:"cumulative",usage_stream:"session_snapshot",event_id:key(at,FIELDS.map(f=>p.info.total_token_usage[f]??null)),at,usage:Object.fromEntries(FIELDS.map(f=>[f,p.info.total_token_usage[f]]))});
    // client_id identifies UI messages, not necessarily the human who authored them or a business-task ID.
    if(p.type==="user_message"&&id(p.client_id))
      out.push({...base,type:"client_message_proxy",event_id:p.client_id,at});
    if(!id(p.call_id))continue;
    let category,tool,status,phase,transport="native";
    if(/^mcp_tool_call_(begin|end)$/.test(p.type)){
      const server=p.invocation?.server, name=p.invocation?.tool;
      transport=p.connector_id?"connector":"mcp";category=transport;
      tool=category==="connector"?"connector_call":"mcp_call";
      if(/^(cosens|cosens_mcp)$/.test(server)){
        if(["memory_recall","memory_get","memory_write","timeline_get","recall_feedback"].includes(name)){category="cosens_memory";tool=name;}
        else if(["rsi_recipe_list","rsi_recipe_get","rsi_recipe_create","rsi_execution_create","rsi_execution_get"].includes(name)){category="cosens_recipe";tool=name;}
      }
      if(p.type.endsWith("_end")){
        // Rust Result externally tagged Ok/Err; a returned isError=true is failure.
        if(Object.hasOwn(p.result||{},"Err"))status="failed";
        else if(Object.hasOwn(p.result||{},"Ok")){
          const result=p.result.Ok;status=result&&typeof result==="object"?(result.isError===true||result.is_error===true?"failed":"succeeded"):null;
        }
      }
    }else if(/^exec_command_(begin|end)$/.test(p.type)&&p.source!=="user_shell"&&p.source!=="UserShell"){
      category="shell_code";tool="exec_command";if(p.type.endsWith("_end"))status=p.status==="declined"||p.status==="Declined"?"declined":Number.isInteger(p.exit_code)?(p.exit_code===0?"succeeded":"failed"):null;
    }else if(/^patch_apply_(begin|end)$/.test(p.type)){
      category="file_document";tool="apply_patch";if(p.type.endsWith("_end")&&typeof p.success==="boolean")status=p.success?"succeeded":"failed";
    }else if(/^web_search_(begin|end)$/.test(p.type)){
      category="web_search";tool="web_search"; // Search end alone doesn't prove result quality or explicit success.
    }
    if(category){phase=p.type.endsWith("_begin")?"start":"end";out.push({...base,type:"tool",event_id:key(p.call_id,phase),call_id:p.call_id,at,phase,category,transport,public_tool:tool,public_name_confirmed:true,status:status??"unknown"});}
  }
  return out;
}
function telemetry(events,w,reports=[]){
  const issues={invalid:0,duplicate:0,conflict:0,unknown_usage_interval:0,counter_reset:0,mixed_usage_mode:0,boundary_crossing:0,unattributed_usage:0,tool_unknown_status:0};
  const accepted=[],seen=new Map(),conflicted=new Set();
  // Identity-scoped event IDs; copied exports/rollouts do not count twice. Conflict fails closed.
  for(const raw of events){
    if(!raw||!id(raw.source)||!id(raw.agent_id)||!id(raw.event_id)||!Number.isFinite(time(raw.at))||!["instruction","usage","tool","task_end","client_message_proxy"].includes(raw.type)){issues.invalid++;continue;}
    if(time(raw.at)>w.asOf)continue;
    const e={source:raw.source,agent_id:raw.agent_id,event_id:raw.event_id,type:raw.type,at:raw.at,task_id:id(raw.task_id)?raw.task_id:null,parent_agent_id:id(raw.parent_agent_id)?raw.parent_agent_id:null,instruction_id:id(raw.instruction_id)?raw.instruction_id:null,actor:raw.actor,intervention:raw.intervention,usage_mode:raw.usage_mode,usage_stream:raw.usage_stream,usage:Object.fromEntries(FIELDS.map(f=>[f,raw.usage?.[f]])),started_at:raw.started_at,call_id:raw.call_id,phase:raw.phase,category:raw.category,transport:TRANSPORTS.includes(raw.transport)?raw.transport:"unknown",public_tool:raw.public_name_confirmed===true&&safeName(raw.public_tool)?raw.public_tool:null,status:raw.status,instruction_history_complete:raw.instruction_history_complete===true};
    const k=key(e.source,e.agent_id,e.type,e.event_id),sig=JSON.stringify(e);
    if(seen.has(k)){if(seen.get(k).sig===sig)issues.duplicate++;else{conflicted.add(k);issues.conflict++;}}else seen.set(k,{e,sig});
  }
  for(const [k,{e}] of seen)if(!conflicted.has(k))accepted.push(e);
  const taskKey=e=>key(e.source,e.task_id);
  let unknownInstructions=0;
  const rootIdentity=new Map(),windows=new Map(),tasks=new Map(),streams=new Map(),toolCalls=new Map(),clientProxy=new Set(),edges=new Map(),badEdges=new Set();
  for(const e of accepted){
    if(e.task_id){const k=key(e.source,e.task_id,e.agent_id),parent=e.parent_agent_id;if(edges.has(k)&&edges.get(k)!==parent)badEdges.add(k);else edges.set(k,parent);}
    if(e.type==="client_message_proxy"&&inWeek(time(e.at),w))clientProxy.add(key(e.source,e.agent_id,e.event_id));
    if(e.type==="instruction"){
      // Explicit actor and task; user_message text in response/tool content cannot create an instruction.
      if(e.actor!=="human_user"||!e.task_id||!e.instruction_id||e.parent_agent_id!==null){issues.invalid++;if(inWeek(time(e.at),w))unknownInstructions++;continue;}
      const k=taskKey(e); if(rootIdentity.has(k)&&rootIdentity.get(k)!==e.agent_id){rootIdentity.set(k,null);issues.conflict++;}else if(!rootIdentity.has(k))rootIdentity.set(k,e.agent_id);
      if(!tasks.has(k))tasks.set(k,{instructions:[],ends:[]});tasks.get(k).instructions.push(e);
    }else if(e.type==="task_end"&&e.task_id){if(!tasks.has(taskKey(e)))tasks.set(taskKey(e),{instructions:[],ends:[]});tasks.get(taskKey(e)).ends.push(e);}
    else if(e.type==="usage"){
      if(!id(e.usage_stream)||!["delta","cumulative"].includes(e.usage_mode)){issues.invalid++;continue;}
      const k=key(e.source,e.agent_id,e.usage_stream);if(!streams.has(k))streams.set(k,[]);streams.get(k).push(e);
    }else if(e.type==="tool"){
      if(!id(e.call_id)||!["start","end"].includes(e.phase)){issues.invalid++;continue;}
      const k=key(e.source,e.agent_id,e.call_id);if(!toolCalls.has(k))toolCalls.set(k,[]);toolCalls.get(k).push(e);
    }
  }
  const interventions=Object.create(null);
  let humanCount=0,closedWindows=0,unobservedWindows=0;
  for(const [k,t] of tasks){
    const root=rootIdentity.get(k);if(!root)continue;
    const grouped=new Map(),idConflict=new Set();for(const i of t.instructions){const prev=grouped.get(i.instruction_id);if(prev&&time(prev.at)!==time(i.at)){idConflict.add(i.instruction_id);issues.conflict++;}else if(!prev)grouped.set(i.instruction_id,i);}
    const list=[...grouped.values()].filter(i=>!idConflict.has(i.instruction_id)).sort((a,b)=>time(a.at)-time(b.at));
    // Equal time, distinct instructions can't be ordered: exclude attribution to both.
    const ends=t.ends.filter(e=>e.agent_id===root).sort((a,b)=>time(a.at)-time(b.at));
    t.list=list;t.end=ends.length===1?ends[0]:null;
    for(let j=0;j<list.length;j++){
      const i=list[j],start=time(i.at),finish=Math.min(list[j+1]?time(list[j+1].at):Infinity,t.end?time(t.end.at):Infinity);
      if(inWeek(start,w)){humanCount++;const cat=["initial","necessary_clarification","user_correction","other_intervention"].includes(i.intervention)?i.intervention:"unknown";interventions[cat]=(interventions[cat]||0)+1;}
      if(finish<=start||(j>0&&time(list[j-1].at)===start)){issues.conflict++;continue;}
      if(start>=w.end||finish<=w.start)continue;
      windows.set(key(k,i.instruction_id),{start,finish,root,task:k,i,counts:counters(),complete:start>=w.start&&finish<=w.end&&Number.isFinite(finish)});
    }
  }
  function chain(e,win){let a=e.agent_id;const visited=new Set();while(a!==win.root){if(visited.has(a))return false;visited.add(a);const k=key(e.source,e.task_id,a);if(badEdges.has(k)||!edges.has(k)||!edges.get(k))return false;a=edges.get(k);}const rootKey=key(e.source,e.task_id,a);return !badEdges.has(rootKey)&&edges.get(rootKey)===null;}
  const all=counters(),attributed=counters(),unattributed=counters();
  function addUsage(e,u,a,b){
    if(!Number.isFinite(a)||!Number.isFinite(b)||b<a){if(inWeek(b,w))issues.unknown_usage_interval++;return;}
    if(b<w.start||a>=w.end)return;
    if(a<w.start||b>=w.end){issues.boundary_crossing++;return;}
    if(!FIELDS.some(f=>count(u[f]))){issues.invalid++;return;}
    recordCounts(all,u);const k=e.task_id&&e.instruction_id?key(taskKey(e),e.instruction_id):null,win=windows.get(k);
    if(!win||!chain(e,win)||a<win.start||b>=win.finish){recordCounts(unattributed,u);issues.unattributed_usage++;return;}
    recordCounts(attributed,u);recordCounts(win.counts,u);
  }
  for(const stream of streams.values()){
    if(new Set(stream.map(e=>e.usage_mode)).size!==1){issues.mixed_usage_mode++;continue;}
    stream.sort((a,b)=>time(a.at)-time(b.at));
    if(stream[0].usage_mode==="delta"){
      for(const e of stream)addUsage(e,e.usage,time(e.started_at),time(e.at));
    }else{
      let prev=null;
      for(const e of stream){
        if(!prev){prev=e;if(inWeek(time(e.at),w))issues.unknown_usage_interval++;continue;}
        const current=e.usage,old=prev.usage;
        if(time(e.at)===time(prev.at)&&FIELDS.some(f=>current[f]!==old[f])){issues.conflict++;prev=e;continue;}
        if(FIELDS.some(f=>count(current[f])&&count(old[f])&&current[f]<old[f])){issues.counter_reset++;prev=e;continue;}
        const delta=Object.fromEntries(FIELDS.map(f=>[f,count(current[f])&&count(old[f])?current[f]-old[f]:null]));
        if(!FIELDS.some(f=>delta[f]>0)){prev=e;continue;}
        // Snapshot differential can be attributed only with the same explicit task/instruction on both samples.
        const info=prev.task_id===e.task_id&&prev.instruction_id===e.instruction_id?e:{...e,task_id:null,instruction_id:null};
        addUsage(info,delta,time(prev.at),time(e.at));prev=e;
      }
    }
  }
  const distributions={};
  for(const f of FIELDS){const a=[];for(const win of windows.values())if(win.complete&&win.counts.records>0&&win.counts.fields[f].known===win.counts.records)a.push(win.counts.fields[f].sum);distributions[f]=dist(a);}
  for(const win of windows.values()){if(win.complete)closedWindows++;if(!win.counts.records)unobservedWindows++;}
  const taskCounts=[],seenReports=new Set(),reportConflict=new Set(),reportList=[];
  for(const e of reports){const r=e?.record,v=e?.validation;if(!r?.task_id||v?.valid!==true||v.provisional||r.outcome!=="success"||v.outcome!=="success"||r.acceptance?.status!=="verified"||!inWeek(time(r.started_at),w)||!inWeek(time(r.ended_at),w))continue;const sig=JSON.stringify(e);if(seenReports.has(r.task_id)){if(reportList.find(x=>x.record.task_id===r.task_id)?.sig!==sig)reportConflict.add(r.task_id);continue;}seenReports.add(r.task_id);reportList.push({...e,sig});}
  for(const {record:r} of reportList){if(reportConflict.has(r.task_id))continue;const matches=[...tasks.values()].filter(t=>t.end?.task_id===r.task_id&&t.end.instruction_history_complete&&t.list?.length&&inWeek(time(t.list[0].at),w)&&inWeek(time(t.end.at),w)&&time(t.end.at)===time(r.ended_at)&&time(t.list[0].at)>=time(r.started_at)&&t.list.every(i=>time(i.at)<time(t.end.at)));if(matches.length===1)taskCounts.push(matches[0].list.length);}
  const categories=Object.create(null),tools=Object.create(null),transports=Object.create(null);
  function tally(m,k,status){let x=m[k]??={calls:0,succeeded:0,failed:0,declined:0,unknown:0};x.calls++;x[status]++;}
  function finalize(m){for(const x of Object.values(m)){x.resolved=x.succeeded+x.failed+x.declined;x.success_rate_known=x.resolved?x.succeeded/x.resolved:null;x.coverage=x.calls?x.resolved/x.calls:null;}return m;}
  for(const call of toolCalls.values()){
    const uniq=phase=>[...new Map(call.filter(e=>e.phase===phase).map(e=>[key(e.at,e.category,e.transport,e.status,e.public_tool),e])).values()];
    const starts=uniq("start"),ends=uniq("end");
    const start=starts.length===1?starts[0]:null,end=ends.length===1?ends[0]:null;
    if(!start&&!end){issues.conflict++;continue;}
    const anchor=start||end;if(!inWeek(time(anchor.at),w))continue;
    const category=CATEGORIES.includes(anchor.category)?anchor.category:"unknown";
    const label=safeName(anchor.public_tool)?anchor.public_tool:null;
    let status="unknown";
    if(start&&end&&time(end.at)>=time(start.at)&&start.category===end.category&&start.transport===end.transport&&time(end.at)<w.end&&["succeeded","failed","declined"].includes(end.status))status=end.status;
    if(status==="unknown")issues.tool_unknown_status++;
    tally(categories,category,status);tally(transports,anchor.transport,status);if(label)tally(tools,category+":"+label,status);
  }
  return {coverage:{mode:"observed_metadata_only_partial",native_user_messages_are_proxy_not_human_instructions:true,counts_are_not_performance:true,missing_categories_are_unknown_not_zero:true},instruction_leverage:{human_instructions_observed:humanCount||null,native_client_message_proxy_count:clientProxy.size||null,human_intervention_types:interventions,known_user_interventions_lower_bound:humanCount?Object.entries(interventions).filter(([k])=>["necessary_clarification","user_correction","other_intervention"].includes(k)).reduce((a,[,v])=>a+v,0):null,unknown_intervention_type_count:humanCount?interventions.unknown||0:null,closed_windows:closedWindows,windows_without_attributed_usage:unobservedWindows,token_usage_observed:totals(all),token_usage_attributed:totals(attributed),token_usage_unattributed:totals(unattributed),per_closed_instruction_window_observed_distribution:distributions,per_successfully_accepted_task_instruction_distribution:dist(taskCounts),success_report_candidates:reportList.length,unknown_instruction_scope:unknownInstructions},tool_coverage:{observed_categories:Object.keys(categories).length||null,observed_confirmed_tool_names:Object.keys(tools).length||null,categories:finalize(categories),transports:finalize(transports),tools:finalize(tools),category_coverage:Object.fromEntries(CATEGORIES.map(c=>[c,Object.hasOwn(categories,c)?"observed":"unknown"])),not_applicable_not_inferred:true},issues};
}
module.exports={nativeCodexTelemetry,telemetry};
