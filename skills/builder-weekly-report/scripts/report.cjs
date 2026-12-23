#!/usr/bin/env node
"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {windowFor,codexEvents,aggregate,summarizeReports}=require("./core.cjs");
function main(argv){
  const opt={roots:[],files:[],reports:[]};
  for(let i=0;i<argv.length;i+=2){const k=argv[i],v=argv[i+1];if(!v||!["--week","--timezone","--as-of","--codex-root","--work-root","--normalized","--reports","--local-detail"].includes(k))throw Error("Invalid arguments; read SKILL.md");
    if(k==="--work-root")opt.roots.push(path.resolve(v));else if(k==="--normalized")opt.files.push(v);else if(k==="--reports")opt.reports.push(v);else opt[k.slice(2)]=v;}
  if(!opt.week||!opt.timezone)throw Error("--week (Monday) and --timezone required");
  const w=windowFor(opt.week,opt.timezone,opt["as-of"]||new Date().toISOString()),records=[],reports=[],coverage={codex:{status:"not_requested",files_read:0,excluded:0,parse_errors:0},normalized:{status:"not_requested",files_read:0,parse_errors:0},claude:"unsupported_native",friday_opencode:"unsupported_native",history_completeness:"unknown"};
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
            const result=codexEvents(lines,{roots:opt.roots,path});records.push(...result.records);c.parse_errors+=result.issues;c.excluded+=result.excluded||0;
          }catch{c.parse_errors++;}
        }
      }
    }
    walk(root);if(!c.files_read)c.status="unknown_no_readable_files";
  }
  for(const f of opt.files){const c=coverage.normalized;c.status="partial_user_scoped_export";try{const x=JSON.parse(fs.readFileSync(f,"utf8"));if(x.scope_confirmed!==true||!Array.isArray(x.events))throw Error();records.push(...x.events);c.files_read++;}catch{c.parse_errors++;}}
  let reportErrors=0;
  for(const f of opt.reports){try{const x=JSON.parse(fs.readFileSync(f,"utf8"));if(x.scope_confirmed!==true||!Array.isArray(x.entries))throw Error();reports.push(...x.entries);}catch{reportErrors++;}}
  const usage=aggregate(records,w),quality=summarizeReports(reports,w);
  const exportable={schema_version:"builder-weekly-v1",purpose:"employee_self_coaching_only",submission:{status:"pending_local_only",endpoint:null},window:{start:new Date(w.start).toISOString(),end:new Date(w.end).toISOString(),timezone:w.timezone},coverage,usage,task_quality:{...quality.aggregate,report_read_errors:reportErrors,coverage:"unknown_total_tasks; independent validator receipts required"},interpretation:"Observed lower-bound counts and interval metrics over the elapsed window only; not employee performance."};
  if(opt["local-detail"]){const dest=path.resolve(opt["local-detail"]);fs.writeFileSync(dest,JSON.stringify({purpose:"private_employee_coaching",tasks:quality.local},null,2)+"\n",{mode:0o600,flag:"wx"});}
  console.log(JSON.stringify(exportable,null,2));return exportable;
}
if(require.main===module){try{main(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={main};