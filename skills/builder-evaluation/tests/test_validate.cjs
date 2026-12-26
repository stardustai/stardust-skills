const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {spawnSync}=require("node:child_process");
const {validate}=require("../scripts/validate.cjs");
const schema=require("../references/task-evaluation.schema.json");
const fixtures=require("../evals/records.json");
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"builder-evaluation-"));
try{
  for (const {name,record,expected} of fixtures) {
    const result=validate(record,schema);
    const actual=result.valid?{valid:true,outcome:result.outcome,provisional:result.provisional,task_quality_score:result.task_quality_score,coverage:result.coverage.percent}:{valid:false};
    assert.deepEqual(actual,expected,name);
    const input=path.join(dir,name+".json");
    fs.writeFileSync(input,JSON.stringify(record));
    const cli=spawnSync(process.execPath,[path.join(__dirname,"../scripts/validate.cjs"),input],{encoding:"utf8"});
    assert.equal(cli.status,expected.valid?0:1,name+" CLI exit code");
    assert.deepEqual(JSON.parse(cli.stdout),result,name+" CLI output");
  }
  const baseline=require("../evals/baseline.json");
  for(const record of baseline.tasks) assert.equal(validate(record,schema).valid,false,"RED baseline must not satisfy record contract");
  console.log(fixtures.length+" fixtures: validator and CLI passed; "+baseline.tasks.length+" baseline records correctly rejected");
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
