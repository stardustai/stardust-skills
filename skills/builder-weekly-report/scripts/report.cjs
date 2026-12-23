#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {windowFor,codexEvents,aggregate,summarizeReports}=require("./core.cjs");
const {nativeCodexTelemetry,telemetry}=require("./telemetry.cjs");
function main(argv){
  const opt={roots:[],files:[],reports:[]};
  for(let i=0;i<argv.length;i+=2){const k=argv[i],v=argv[i+1];if(!v||!["--week","--timezone","--as-of","--codex-root","--work-root","--normalized","--reports","--local-detail","--prior-report","--highlights"].includes(k))throw Error("Invalid arguments; read SKILL.md");
    if(k==="--work-root")opt.roots.push(path.resolve(v));else if(k==="--normalized")opt.files.push(v);else if(k==="--reports")opt.reports.push(v);else opt[k.slice(2)]=v;}
  if(!opt.week||!opt.timezone)throw Error("--week (Monday) and --timezone required");
  const topN=opt.highlights===undefined?3:Number(opt.highlights);if(![3,5].includes(topN))throw Error("--highlights must be 3 or 5");
  const w=windowFor(opt.week,opt.timezone,opt["as-of"]||new Date().toISOString()),records=[],reports=[],metadataEvents=[],coverage={codex:{status:"not_requested",files_read:0,excluded:0,parse_errors:0},normalized:{status:"not_requested",files_read:0,parse_errors:0},claude:"unsupported_native",friday_opencode:"unsupported_native",history_completeness:"unknown"};
  if(opt["codex-root"]){
    if(!opt.roots.length)throw Error("Explicit authorized --work-root required with --codex-root");
    const root=path.resolve(opt["codex-root"]),c=coverage.codex;c.status="partial_local_snapshot";
    function walk(dir){
      let children;try{children=fs.readdirSync(dir,{withFileTypes:true});}catch{c.parse_errors++;return;}
      for(const child of children){
        if(child.isSymbolicLink())continue;
        const f=path.join(dir,child.name);
        if(child.isDirectory())walk(f);
        else if(child.isFile()&&/^rollout-.*\.jsonl$/.test(child.name)){
          try{
            const fd=fs.openSync(f,"r");let first;try{const buffer=Buffer.alloc(65536),n=fs.readSync(fd,buffer,0,buffer.length,0),line=buffer.subarray(0,n).toString("utf8").split("\n")[0];first=JSON.parse(line);}finally{fs.closeSync(fd);}
            const meta=first?.type==="session_meta"?first.payload:null;
            if(!meta||typeof meta.cwd!=="string"){c.parse_errors++;continue;}
            const allowed=opt.roots.some(r=>{const rel=path.relative(r,path.resolve(meta.cwd));return path.isAbsolute(meta.cwd)&&(rel===""||(rel!==".."&&!rel.startsWith(".."+path.sep)&&!path.isAbsolute(rel)));});
            if(!allowed){c.excluded++;continue;}
            const lines=fs.readFileSync(f,"utf8").split(/\r?\n/);c.files_read++;
            const result=codexEvents(lines,{roots:opt.roots,path});records.push(...result.records);const identity=meta.id||meta.session_id||meta.thread_id; if(typeof identity==="string") metadataEvents.push(...nativeCodexTelemetry(lines,{id:identity,parent:meta.source?.subagent?.thread_spawn?.parent_thread_id??meta.parent_thread_id}));c.parse_errors+=result.issues;c.excluded+=result.excluded||0;
          }catch{c.parse_errors++;}
        }
      }
    }
    walk(root);if(!c.files_read)c.status="unknown_no_readable_files";
  }
  for(const f of opt.files){const c=coverage.normalized;c.status="partial_user_scoped_export";try{const x=JSON.parse(fs.readFileSync(f,"utf8"));if(x.scope_confirmed!==true||(!Array.isArray(x.events)&&!Array.isArray(x.telemetry)))throw Error();records.push(...(x.events||[]));metadataEvents.push(...(x.telemetry||[]));c.files_read++;}catch{c.parse_errors++;}}
  let reportErrors=0;
  for(const f of opt.reports){try{const x=JSON.parse(fs.readFileSync(f,"utf8"));if(x.scope_confirmed!==true||!Array.isArray(x.entries))throw Error();reports.push(...x.entries);}catch{reportErrors++;}}
  const usage=aggregate(records,w),quality=summarizeReports(reports,w,topN),signals=telemetry(metadataEvents,w,reports);
  const previousMonday=new Date(Date.parse(opt.week+"T00:00:00Z")-7*86400000).toISOString().slice(0,10),prevFull=windowFor(previousMonday,opt.timezone,new Date(w.asOf).toISOString()),previousCutoff=Math.min(prevFull.end,prevFull.start+(w.end-w.start)),pw=windowFor(previousMonday,opt.timezone,new Date(previousCutoff).toISOString());
  const previousUsage=aggregate(records,pw),previousSignals=telemetry(metadataEvents,pw,reports),previousQuality=summarizeReports(reports,pw);
  function summary(u,s,q){const metric=Object.fromEntries(Object.entries(u.metrics).map(([k,x])=>[k,{peak:x.peak_concurrency,weekday_peak_median:x.weekday_daily_peak_median,mean_concurrency:x.mean_concurrency,agent_hours:x.agent_hours,daily_complete_days:x.weekday_days_in_median}]));
    return {unique_agents:u.observed_unique_agents,unique_sessions:u.observed_unique_sessions,subagents:u.observed_subagents,usage:metric,instruction_leverage:s.instruction_leverage,tool_coverage:s.tool_coverage,task_quality:{...q.aggregate,acceptance_verified_success:q.aggregate.outcomes.success??null}};}
  function compareLeaves(a,b,prefix="",out={}){for(const k of new Set([...Object.keys(a||{}),...Object.keys(b||{})])){const x=a?.[k],y=b?.[k],p=prefix?prefix+"."+k:k;
    if((x&&typeof x==="object"&&!Array.isArray(x))||(y&&typeof y==="object"&&!Array.isArray(y))){compareLeaves(x&&typeof x==="object"?x:{},y&&typeof y==="object"?y:{},p,out);continue;}
    if(typeof x==="number"||typeof y==="number"){out[p]={this_week:x??null,previous_week:y??null,observed_delta:Number.isFinite(x)&&Number.isFinite(y)&&w.end-w.start===pw.end-pw.start?x-y:null,comparison_status:"not_comparable_as_full_population; coverage_unknown"};}}
    return out;}
  const currentSummary=summary(usage,signals,quality);let previousSummary=summary(previousUsage,previousSignals,previousQuality),priorReportStatus="local_history_recomputed";
  if(opt["prior-report"]){
    try{const p=JSON.parse(fs.readFileSync(opt["prior-report"],"utf8")),old=p.comparison?.this_week;
      if(p.schema_version!=="builder-weekly-v1"||p.purpose!=="employee_self_coaching_only"||p.window?.timezone!==w.timezone||Date.parse(p.window?.start)!==pw.start||Date.parse(p.window?.end)!==pw.end||!old)throw Error();
      // Only carry current-schema numeric leaves; never forward arbitrary prior-report strings, IDs or unknown fields.
      function numericProjection(template,value){const out={};for(const [k,v] of Object.entries(template||{})){const x=value?.[k];if(v&&typeof v==="object"&&!Array.isArray(v))out[k]=numericProjection(v,x);else if(typeof v==="number"||v===null)out[k]=Number.isFinite(x)?x:null;}return out;}
      previousSummary=numericProjection(currentSummary,old);priorReportStatus="authorized_saved_exact_window_numeric_projection";
    }catch{previousSummary={};priorReportStatus="unknown_invalid_or_mismatched_prior_report";}
  }
  const comparison={prior_report_status:priorReportStatus,coverage:"observed only; universe unknown; raw arithmetic deltas are not comparable population trends. No missing value imputation, no rankings.",this_week_window:{start:new Date(w.start).toISOString(),end:new Date(w.end).toISOString()},previous_week_window:{start:new Date(pw.start).toISOString(),end:new Date(pw.end).toISOString()},this_week:currentSummary,previous_week:previousSummary,changes:compareLeaves(currentSummary,previousSummary)};
  function onePage(comparison,highlights,quality){
    const c=comparison.this_week,p=comparison.previous_week;
    const get=(o,k)=>k.split(".").reduce((a,b)=>a?.[b],o);
    const show=x=>x===null||x===undefined?"未知":typeof x==="number"?String(Math.round(x*100)/100):String(x);
    const row=(label,key)=>"| "+label+" | "+show(get(c,key))+" | "+show(get(p,key))+" | "+show(comparison.changes[key]?.observed_delta)+"（仅观察差，覆盖未知） |";
    const lines=["# Builder 周报（内部授权工作成果；非绩效）","| 指标 | 本周 | 上周 | 变化/可比性 |","|---|---:|---:|---|"];
    for(const [label,k] of [["Agent数","unique_agents"],["会话数","unique_sessions"],["子Agent数","subagents"],["真实活跃小时","usage.measured_active.agent_hours"],["真实活跃峰值","usage.measured_active.peak"],["turn proxy小时","usage.codex_turn_elapsed_proxy.agent_hours"],["turn proxy峰值","usage.codex_turn_elapsed_proxy.peak"],["turn proxy工作日峰中位数","usage.codex_turn_elapsed_proxy.weekday_peak_median"],["turn proxy平均并发","usage.codex_turn_elapsed_proxy.mean_concurrency"],["真实用户指令","instruction_leverage.human_instructions_observed"],["已知介入次数下界","instruction_leverage.known_user_interventions_lower_bound"],["成功验收任务指令次数中位数","instruction_leverage.per_successfully_accepted_task_instruction_distribution.median"],["能力类别数","tool_coverage.observed_categories"],["已确认工具名称数","tool_coverage.observed_confirmed_tool_names"],["任务报告数","task_quality.reported_tasks"],["成功验收任务数","task_quality.acceptance_verified_success"],["正式评分任务数","task_quality.scored_tasks"],["任务质量均分（非人员分）","task_quality.quality_score_mean"]])lines.push(row(label,k));
    for(const f of ["input_tokens","output_tokens","reasoning_output_tokens","cached_input_tokens","cache_write_input_tokens"]){lines.push(row(f+" 归因总量","instruction_leverage.token_usage_attributed.fields."+f+".observed_sum"));lines.push(row(f+" 每闭合指令窗口观察中位数","instruction_leverage.per_closed_instruction_window_observed_distribution."+f+".median"));}
    for(const k of Object.keys(c.tool_coverage.categories||{}))lines.push(row(k+" 已知成功率","tool_coverage.categories."+k+".success_rate_known"));
    for(const k of Object.keys(c.task_quality.dimensions||{}))lines.push(row(k+" 已验证报告数","task_quality.dimensions."+k+".verified"));
    lines.push(row("Recipe实际采用","task_quality.cosens.recipe.adopted"),row("自动纠偏且验证","task_quality.feedback.automatic_correction:verified"));
    const clean=s=>String(s??"未知").replace(/[\r\n|]/g," ").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    lines.push("## 本周高亮任务（仅本人已授权摘要）");
    if(!highlights.top.length)lines.push("无符合正式评分、验收、覆盖和授权条件的任务。");
    for(const h of highlights.top)lines.push(h.rank+". "+clean(h.title)+" — "+clean(h.outcome_summary)+"；产物："+clean(h.artifact_summary)+"；验收："+h.acceptance+"；任务质量："+h.quality_score+"/100，覆盖："+h.coverage_percent+"%，亮点："+h.five_layer_strengths.join(", "));
    for(const h of highlights.verified_unscored)lines.push("- 已验收但未正式评分："+clean(h.title)+" — "+clean(h.outcome_summary)+"；产物："+clean(h.artifact_summary));
    lines.push("## 下一次怎样更好地使用 AI");
    const themes=new Map();for(const t of quality.local)for(const a of t.coaching_actions){if(a.evidence_ids?.length&&a.action&&!a.action.startsWith("Collect task-specific evidence"))themes.set(a.action,(themes.get(a.action)||0)+1);}
    if(!themes.size)lines.push("目前缺可验证的改进证据；下一次请保留任务验收、介入原因和验证过的反馈记录，不推断员工短板。");
    else for(const [action,n] of [...themes].sort((a,b)=>b[1]-a[1]).slice(0,3))lines.push("- "+action+"（"+n+"项已观察任务证据）");
    lines.push("注：原始记录和私密细节不随周报共享；未观察值=未知，观察差不代表完整总体趋势；先预览再由本人决定内部分享范围。");
    return lines.join("\n");
  }
  const exportable={schema_version:"builder-weekly-v1",purpose:"employee_self_coaching_only",audience:"employee_preview_then_authorized_internal_team",submission:{status:"pending_local_only",endpoint:null},window:{start:new Date(w.start).toISOString(),end:new Date(w.end).toISOString(),timezone:w.timezone},coverage,usage,signals,comparison,team_task_highlights:quality.highlights,team_overview_markdown:onePage(comparison,quality.highlights,quality),task_quality:{...quality.aggregate,report_read_errors:reportErrors,coverage:"unknown_total_tasks; independent validator receipts required"},interpretation:"Observed lower-bound counts and interval metrics over the elapsed window only; not employee performance."};
  if(opt["local-detail"]){const dest=path.resolve(opt["local-detail"]);fs.writeFileSync(dest,JSON.stringify({purpose:"private_employee_coaching",tasks:quality.local},null,2)+"\n",{mode:0o600,flag:"wx"});}
  console.log(JSON.stringify(exportable,null,2));return exportable;
}
if(require.main===module){try{main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={main};