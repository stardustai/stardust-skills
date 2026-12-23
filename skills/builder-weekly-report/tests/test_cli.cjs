"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),os=require("node:os"),path=require("node:path"),cp=require("node:child_process");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"builder-weekly-test-"));
try{
  const input=path.join(dir,"fixture.json"),prior=path.join(dir,"prior.json");
  const events=[{source:"fixture",agent_id:"a",task_id:"t",type:"instruction",actor:"human_user",event_id:"u",instruction_id:"u",at:"2026-12-14T10:00:00Z"}];
  fs.writeFileSync(input,JSON.stringify({scope_confirmed:true,telemetry:events}));
  const run=(week,end,extra=[])=>{const r=cp.spawnSync(process.execPath,[path.join(__dirname,"../scripts/report.cjs"),"--week",week,"--timezone","UTC","--as-of",end,"--normalized",input,...extra],{encoding:"utf8"});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
  const p=run("2026-12-14","2026-12-16T00:00:00Z");
  fs.writeFileSync(prior,JSON.stringify(p));
  const c=run("2026-12-21","2026-12-23T00:00:00Z",["--prior-report",prior]);
  assert.equal(c.comparison.prior_report_status,"authorized_saved_exact_window_numeric_projection");
  assert.equal(c.comparison.previous_week.human_instructions,undefined);
  assert.equal(c.comparison.previous_week.instruction_leverage.human_instructions_observed,1);
  assert.equal(c.comparison.this_week.instruction_leverage.human_instructions_observed,null);
  assert.ok(c.team_overview_markdown.includes("本周高亮任务"));
  const bad=run("2026-12-21","2026-12-24T00:00:00Z",["--prior-report",prior]);
  assert.equal(bad.comparison.prior_report_status,"unknown_invalid_or_mismatched_prior_report");
  console.log("PASS installed CLI synthetic prior report and one-page rendering");
}finally{fs.rmSync(dir,{recursive:true,force:true});}
