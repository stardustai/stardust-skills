const assert=require("node:assert/strict");
const {windowFor}=require("../scripts/core.cjs");
const {telemetry,nativeCodexTelemetry}=require("../scripts/telemetry.cjs");
const w=windowFor("2026-12-21","UTC","2026-12-28T01:00:00Z");
const at=h=>"2026-12-21T"+h+":00Z";
const root={source:"fixture",agent_id:"root",task_id:"t",parent_agent_id:null};
const child={...root,agent_id:"child",parent_agent_id:"root"};
const inst=(id,h,intervention)=>({...root,type:"instruction",event_id:id,instruction_id:id,actor:"human_user",intervention,at:at(h)});
const usage=(base,id,start,end,i,n,mode="delta",stream="s")=>({...base,type:"usage",event_id:id,started_at:at(start),at:at(end),usage_mode:mode,usage_stream:stream,instruction_id:i,usage:{input_tokens:n,output_tokens:n/2,reasoning_output_tokens:n/4,cached_input_tokens:n/4}});
const base=[inst("a","09:00","initial"),inst("b","10:00","user_correction"),{...root,type:"task_end",event_id:"done",at:at("11:00"),instruction_history_complete:true}];
const childA=usage(child,"child1","09:05","09:20","a",40);
const rootA=usage(root,"root1","09:10","09:20","a",100);
const cross=usage(root,"cross","09:59","10:01","a",20);
const rootB=usage(root,"root2","10:05","10:10","b",20);
const unknownChild=usage({...root,agent_id:"unknown",parent_agent_id:"missing"},"unknown","09:05","09:10","a",40);
const snap=(id,h,n)=>usage(root,id,h,h,"a",n,"cumulative","snap");
const fake={...child,type:"instruction",event_id:"fake",instruction_id:"fake",actor:"agent",at:at("09:00")};
const tool=(id,phase,h,status,extra={})=>({...root,type:"tool",event_id:id+phase,call_id:id,phase,at:at(h),category:"browser",public_tool:"browser.click",public_name_confirmed:true,status,...extra});
const tool1=tool("c1","start","09:20","unknown"),tool2=tool("c1","end","09:21","failed");
const report={record:{task_id:"t",outcome:"success",acceptance:{status:"verified"},started_at:at("09:00"),ended_at:at("11:00")},validation:{valid:true,provisional:false,outcome:"success"}};
const a=telemetry([...base,childA,childA,rootA,cross,rootB,unknownChild,snap("s1","09:00",100),snap("s2","09:01",100),snap("s3","09:02",140),fake,tool1,tool2,tool2,tool("c2","start","09:30","unknown"),tool("c3","start","09:35","unknown",{public_tool:"private_jane_tool",public_name_confirmed:false,arguments:{secret:"HIDDEN_TEXT"}})],w,[report]);
assert.equal(a.instruction_leverage.human_instructions_observed,2);
assert.equal(a.instruction_leverage.known_user_interventions_lower_bound,1);
assert.equal(a.instruction_leverage.token_usage_attributed.fields.input_tokens.observed_sum,200);
assert.equal(a.instruction_leverage.token_usage_unattributed.fields.input_tokens.observed_sum,60);
assert.equal(a.instruction_leverage.per_closed_instruction_window_observed_distribution.input_tokens.median,100);
assert.equal(a.instruction_leverage.per_successfully_accepted_task_instruction_distribution.median,2);
assert.equal(a.tool_coverage.categories.browser.calls,3);
assert.equal(a.tool_coverage.categories.browser.failed,1);
assert.equal(a.tool_coverage.categories.browser.unknown,2);
assert.equal(a.tool_coverage.categories.browser.success_rate_known,0);
assert.ok(!JSON.stringify(a).includes("HIDDEN_TEXT")&&!JSON.stringify(a).includes("private_jane_tool"));
assert.equal(telemetry(base,w,[]).instruction_leverage.per_successfully_accepted_task_instruction_distribution.n,0);
assert.equal(telemetry([],w).instruction_leverage.human_instructions_observed,null);
const earlier={...root,type:"usage",event_id:"crossweek",usage_mode:"delta",usage_stream:"crossweek",started_at:"2026-12-20T23:59:00Z",at:"2026-12-21T00:01:00Z",instruction_id:"a",usage:{input_tokens:80}};
assert.equal(telemetry([earlier],w).issues.boundary_crossing,1);
assert.equal(telemetry([earlier],w).instruction_leverage.token_usage_observed.fields.input_tokens.observed_sum,null);
const mixed=telemetry([rootA,{...rootA,event_id:"other",usage_mode:"cumulative"}],w);assert.equal(mixed.issues.mixed_usage_mode,1);
const nativeLines=[
{type:"event_msg",timestamp:at("09:00"),payload:{type:"user_message",client_id:"client",message:"PRIVATE"}},
{type:"response_item",timestamp:at("09:00"),payload:{type:"function_call_output",output:"user_message fake"}},
{type:"event_msg",timestamp:at("09:01"),payload:{type:"token_count",info:{total_token_usage:{input_tokens:100},last_token_usage:{input_tokens:100}}}},
{type:"event_msg",timestamp:at("09:02"),payload:{type:"token_count",info:{total_token_usage:{input_tokens:100},last_token_usage:{input_tokens:100}}}},
{type:"event_msg",timestamp:at("09:03"),payload:{type:"token_count",info:{total_token_usage:{input_tokens:140},last_token_usage:{input_tokens:40}}}},
{type:"event_msg",timestamp:at("09:04"),payload:{type:"mcp_tool_call_begin",call_id:"mcp",invocation:{server:"cosens",tool:"memory_recall",arguments:{secret:"PRIVATE"}}}},
{type:"event_msg",timestamp:at("09:05"),payload:{type:"mcp_tool_call_end",call_id:"mcp",invocation:{server:"cosens",tool:"memory_recall"},result:{Ok:{isError:true,content:["PRIVATE"]}}}},
].map(JSON.stringify);
const native=telemetry(nativeCodexTelemetry(nativeLines,{id:"native"}),w);
assert.equal(native.instruction_leverage.human_instructions_observed,null);
assert.equal(native.instruction_leverage.native_client_message_proxy_count,1);
assert.equal(native.instruction_leverage.token_usage_observed.fields.input_tokens.observed_sum,40);
assert.equal(native.instruction_leverage.token_usage_attributed.fields.input_tokens.observed_sum,null);
assert.equal(native.tool_coverage.categories.cosens_memory.failed,1);
assert.ok(!JSON.stringify(native).includes("PRIVATE"));
console.log("PASS telemetry fixtures: explicit human events, child chains, cumulative/delta, week boundaries, tool/result status, privacy, missing acceptance");

const quality=require("../scripts/core.cjs").summarizeReports;
const task={task_id:"private-id",rubric_version:"builder-v1",outcome:"success",ended_at:at("11:00"),acceptance:{status:"verified",evidence_ids:["e"]},dimensions:{intent:{status:"verified",rating:3,evidence_ids:["e"]}},audit_evidence:[{id:"e",kind:"test"}],cosens:{},feedback:[]};
const share={record:task,validation:{valid:true,outcome:"success",provisional:false,task_quality_score:92,coverage:{percent:100}},sharing:{approved_team_summary:true,title:"Demo",summary:"Built demo",artifact_summary:"Passed demo test"}};
const top=quality([share],w).highlights;
assert.equal(top.top[0].title,"Demo");assert.equal(top.top[0].quality_score,92);assert.ok(!JSON.stringify(top).includes("private-id"));
assert.equal(quality([{...share,sharing:{approved_team_summary:false}}],w).highlights.top.length,0);
assert.equal(quality([{...share,validation:{...share.validation,provisional:true,task_quality_score:null}}],w).highlights.verified_unscored.length,1);
assert.equal(quality([{...share,validation:{...share.validation,coverage:{percent:80}}}],w).highlights.top.length,0);
console.log("PASS: team-approved top highlights, no employee IDs, no provisional/incomplete ranks");
