import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { ROOT,CASES,TOOL_FILES,readJson,sha,fileSha,canonical,parseOptions,targetPath,protocol,measurementProtocolSha256,toolSha256,MEASUREMENT_PROTOCOL_VERSION,validateCampaign,validateBody,validateSummary,validateFreezeShape,validateCompatibilityRecord,parseCsv,formatCsv,metrics,compareSummaries,toolHashes,isHex } from './lib.mjs'
const git=(repo,...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()
function saveNew(file,value){assert.ok(!fs.existsSync(file),'Refusing to overwrite '+file);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n',{flag:'wx'})}
function check(){
 const c=readJson(path.join(ROOT,'config/campaign.template.json'));assert.equal(c.status,'PREPARATION_ONLY');assert.equal(c.baselineCommit,null);assert.equal(c.optimizedCommit,null)
 for(const f of TOOL_FILES)assert.ok(fs.statSync(path.join(ROOT,f)).isFile(),'Missing '+f)
 const matrix=parseCsv(fs.readFileSync(path.join(ROOT,'templates/scenarios.csv'),'utf8'));assert.deepEqual(matrix.map(x=>x.case).sort(),Object.keys(CASES).sort())
 for(const r of matrix){assert.equal(Number(r.threads),CASES[r.case].threads);assert.equal(r.endpoint,CASES[r.case].endpoint)}
 const results=parseCsv(fs.readFileSync(path.join(ROOT,'templates/results.csv'),'utf8'));assert.equal(results.length,12);assert.ok(results.every(r=>r.verdict==='NOT_RUN'&&r.samples===''&&r.p90_ms===''))
 assert.ok(!fs.existsSync(path.join(ROOT,'freeze.json')),'Unexpected active freeze in preparation root')
 // Every entrypoint and its in-repo dependency must exist on a clean checkout;
 // private values are injected later via config/campaign.local.json (template only here).
 for(const f of ['scripts/run-campaign.mjs','scripts/finalize.mjs','scripts/lab/lib.mjs','equivalence/query-parity.mjs','scripts/regression-refreeze.mjs','config/campaign.local.template.json','sql/inventory-readonly.sql'])assert.ok(fs.statSync(path.join(ROOT,f)).isFile(),'Missing '+f)
 const localTemplate=readJson(path.join(ROOT,'config/campaign.local.template.json'))
 for(const k of ['MYSQL_EXE','DB_NAME','DB_USER','DB_PASSWORD','TRIAL_PASSWORD','LAB_DIR','DATASET_FREEZE_FILE'])assert.match(String(localTemplate[k]),/REPLACE_ME/,'Local template must stay placeholder-only: '+k)
 validateCompatibilityRecord(readJson(path.join(ROOT,'tool-compatibility.json')))
 validateFreezeShape(readJson(path.join(ROOT,'freeze-baseline.json')),'baseline')
 validateFreezeShape(readJson(path.join(ROOT,'freeze-optimized.json')),'optimized')
 const aggregation=spawnSync(process.execPath,[path.join(ROOT,'scripts/finalize.mjs'),'--check'],{encoding:'utf8'})
 assert.equal(aggregation.status,0,'Aggregation check failed: '+(aggregation.stderr||aggregation.stdout))
 assert.equal(JSON.parse(aggregation.stdout).status,'AGGREGATION_CHECK_PASS')
 const regression=spawnSync(process.execPath,[path.join(ROOT,'scripts/regression-refreeze.mjs')],{encoding:'utf8'})
 assert.equal(regression.status,0,'Refreeze regression failed: '+(regression.stderr||regression.stdout))
 const regressionResult=JSON.parse(regression.stdout)
 console.log(JSON.stringify({status:'PREPARATION_ONLY',refreezeRegression:regressionResult.status,selfCheck:'PASS',cases:matrix.length,resultRows:results.length,servicesStarted:false,pressureRequests:0,checks:'local structure, tool-compatibility anchors, freeze shapes, committed aggregation and refreeze regression; JMeter/Groovy runtime not invoked',entrypoints:['scripts/perf.mjs check','scripts/finalize.mjs --check','scripts/run-campaign.mjs (dry-run; --execute for a real campaign)','equivalence/query-parity.mjs (dry-run; --execute needs local DB config)'],localConfig:'copy config/campaign.local.template.json to config/campaign.local.json (git-ignored) or set YIXING_PERF_LOCAL_CONFIG'},null,2))
}
function freeze(o){
 if(!o.write){console.log('DRY RUN: no GitHub request or freeze write. Fill a local config after PR64 merges; --write is required.');return}
 assert.ok(typeof o.config==='string'&&typeof o.output==='string','Provide --config and a NEW --output freeze filename')
 const c=readJson(path.resolve(o.config));validateCampaign(c);const phase=o.phase||'baseline';assert.ok(['baseline','optimized'].includes(phase))
 const commit=phase==='baseline'?c.baselineCommit:c.optimizedCommit;assert.ok(commit,'No optimized commit frozen')
 assert.equal(git(c.repoPath,'status','--porcelain'),'','SUT source worktree must be clean')
 assert.equal(git(c.repoPath,'rev-parse','HEAD'),commit,'Select the intended clean worktree; this tool never checks out/fetches/merges code')
 let pr;try{pr=JSON.parse(execFileSync(process.env.GH_BIN||'gh',['api','repos/mianerworld/yixing-volunteer/pulls/64'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}))}catch{throw Error('Cannot verify PR64 through GitHub CLI; no freeze created')}
 assert.equal(pr.merged,true,'PR64 is not merged; execution remains disabled');assert.equal(pr.base.ref,'main')
 const mergeCommit=pr.merge_commit_sha;assert.match(mergeCommit,/^[a-f0-9]{40}$/)
 git(c.repoPath,'merge-base','--is-ancestor',mergeCommit,c.baselineCommit)
 if(phase==='optimized'){assert.notEqual(commit,c.baselineCommit,'An unchanged source is not an optimization');git(c.repoPath,'merge-base','--is-ancestor',c.baselineCommit,commit)}
 const frozen={status:'FROZEN',executionEnabled:o['enable-execution']===true,phase,commit,baselineCommit:c.baselineCommit,pr64MergeCommit:mergeCommit,frozenAt:new Date().toISOString(),config:c,dataSha256:fileSha(c.dataSnapshotFile),protocolVersion:MEASUREMENT_PROTOCOL_VERSION,protocolSha256:measurementProtocolSha256(c),measurementProtocolSha256:measurementProtocolSha256(c),historicalProtocolSha256:null,toolSha256:toolSha256(),toolHashes:toolHashes(),artifacts:Object.fromEntries(Object.entries(c.artifacts).map(([k,v])=>[k,{file:v,sha256:fileSha(v)}]))}
 saveNew(path.resolve(o.output),frozen);console.log(JSON.stringify({status:frozen.status,phase,commit,executionEnabled:frozen.executionEnabled}))
}
function verifyFreeze(f){
 assert.equal(f.status,'FROZEN');assert.equal(f.executionEnabled,true,'EXECUTION_DISABLED: freeze has not explicitly enabled load')
 validateCampaign(f.config);assert.equal(git(f.config.repoPath,'rev-parse','HEAD'),f.commit,'Source HEAD changed since freeze');assert.equal(git(f.config.repoPath,'status','--porcelain'),'','Source changed since freeze')
 git(f.config.repoPath,'merge-base','--is-ancestor',f.pr64MergeCommit,f.commit)
 assert.equal(fileSha(f.config.dataSnapshotFile),f.dataSha256,'Dataset snapshot file changed')
 assert.deepEqual(toolHashes(),f.toolHashes,'Preparation scripts/plan changed; freeze again')
 assert.equal(f.protocolVersion,MEASUREMENT_PROTOCOL_VERSION,'Legacy freeze: re-freeze current tools (measurement-v1) before executing');assert.equal(measurementProtocolSha256(f.config),f.protocolSha256,'Frozen measurement protocol changed');assert.equal(toolSha256(f.toolHashes),f.toolSha256,'Frozen tool digest changed')
 for(const a of Object.values(f.artifacts))assert.equal(fileSha(a.file),a.sha256,'Built JAR changed since freeze')
}
function tokenFor(c,scenario){
 const role=CASES[scenario].role,token=process.env[role==='ORGANIZATION'?'YIXING_PERF_ORGANIZATION_TOKEN':'YIXING_PERF_VOLUNTEER_TOKEN'];assert.ok(token&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token),'Provide a private fresh token via the specified environment variable')
 let claims;try{claims=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString())}catch{throw Error('Invalid token format')}
 const expected=role==='ORGANIZATION'?c.actors.organizationUserId:c.actors.volunteerUserId
 assert.equal(String(claims.sub),String(expected),'Token account differs from the frozen account');assert.equal(claims.role,role,'Wrong token role')
 assert.ok(Number.isSafeInteger(claims.ver)&&claims.ver>=0,'Missing formal ver claim')
 assert.ok(Number.isFinite(claims.exp)&&claims.exp*1000>Date.now()+(c.timing.rampSeconds+c.timing.warmupSeconds+c.timing.measureSeconds+60)*1000,'Token will expire during the case')
 return {token,actorId:expected,role}
}
const property=(k,v)=>{const s=String(v);assert.ok(!/[\r\n]/.test(s),'Multiline property rejected');return k+'='+s.replace(/\\/g,'\\\\')+'\n'}
function summarize(dir){
 const meta=readJson(path.join(dir,'run.json'));assert.equal(meta.engineExitCode,0,'No complete successful JMeter invocation')
 assert.ok(CASES[meta.case],'run.json case unknown');assert.ok(['baseline','optimized'].includes(meta.phase),'run.json phase invalid')
 assert.equal(meta.role,CASES[meta.case].role,'run.json role does not match case')
 assert.ok(Number.isSafeInteger(meta.actorId)&&meta.actorId>0,'run.json actorId invalid')
 assert.ok(isHex(meta.commit,40)&&isHex(meta.baselineCommit,40)&&isHex(meta.dataSha256,64)&&isHex(meta.protocolSha256,64),'run.json commit/digest identity invalid')
 const rows=parseCsv(fs.readFileSync(path.join(dir,'raw.jtl'),'utf8')),window=readJson(path.join(dir,'timing.json'))
 const result={...metrics(rows,window,meta.case),phase:meta.phase,commit:meta.commit,baselineCommit:meta.baselineCommit,protocolSha256:meta.protocolSha256,measurementProtocolSha256:meta.measurementProtocolSha256,historicalProtocolSha256:meta.historicalProtocolSha256,toolSha256:meta.toolSha256,dataSha256:meta.dataSha256,actorId:meta.actorId,role:meta.role,evidencePath:dir}
 const selected=rows.filter(r=>r.label==='API-'+meta.case&&Number(r.timeStamp)>=window.measureStartMs&&Number(r.timeStamp)<window.measureEndMs)
 fs.writeFileSync(path.join(dir,'measurement.jtl'),formatCsv(selected),{flag:'wx'})
 fs.writeFileSync(path.join(dir,'summary.csv'),formatCsv([result]),{flag:'wx'})
 validateSummary(result)
 saveNew(path.join(dir,'summary.json'),result);console.log(JSON.stringify(result,null,2));return result
}
async function run(o){
 const caseId=o.case;assert.ok(CASES[caseId],'Select one of: '+Object.keys(CASES).join(', '))
 if(!o.execute){console.log(JSON.stringify({status:'DRY_RUN',case:caseId,threads:CASES[caseId].threads,endpoint:CASES[caseId].endpoint,networkRequests:0,requirement:'Future --execute requires merged PR64, enabled freeze, private token, deployment and data-restore confirmations'},null,2));return}
 assert.ok(typeof o.freeze==='string'&&fs.existsSync(o.freeze),'EXECUTION_DISABLED: no enabled freeze; preparation does not run load')
 const f=readJson(o.freeze);verifyFreeze(f);assert.ok(o['data-restored']===true&&o['deployment-confirmed']===true,'Restore the frozen isolated data and deploy the frozen JARs first; explicit confirmations required')
 const c=f.config,identity=tokenFor(c,caseId),runtime=path.join(ROOT,'.runtime');fs.mkdirSync(runtime,{recursive:true})
 const lastFile=path.join(runtime,'last-run.json');if(fs.existsSync(lastFile)){const last=readJson(lastFile);assert.ok(Date.now()-Date.parse(last.endedAt)>=c.timing.cooldownSeconds*1000,'Cooldown has not elapsed')}
 const lock=path.join(runtime,'active.lock');const fd=fs.openSync(lock,'wx');fs.writeSync(fd,String(process.pid));fs.closeSync(fd)
 let dir,secretFile,argsFile
 try{
  const id=new Date().toISOString().replace(/[:.]/g,'-')+'-'+f.phase+'-'+caseId;dir=path.join(ROOT,'results',id);fs.mkdirSync(dir,{recursive:true});secretFile=path.join(runtime,id+'.properties');argsFile=path.join(runtime,id+'.args.json')
  const request=targetPath(CASES[caseId].endpoint,c)
  const response=await fetch(c.baseUrl+request,{headers:{Authorization:'Bearer '+identity.token,Accept:'application/json'},signal:AbortSignal.timeout(c.timing.responseTimeoutMs)})
  assert.equal(response.status,200,'Preflight account/route failed; no load launched');validateBody(await response.json(),CASES[caseId].endpoint,c)
  const u=new URL(c.baseUrl);const values={'execution.allowed':'true','freeze.sha256':fileSha(o.freeze),'case.id':caseId,scenario:CASES[caseId].endpoint,threads:CASES[caseId].threads,'target.host':u.hostname,'target.port':u.port||(u.protocol==='https:'?443:80),'target.protocol':u.protocol.slice(0,-1),'api.path':request,'auth.header':'Bearer '+identity.token,'ramp.seconds':c.timing.rampSeconds,'warmup.seconds':c.timing.warmupSeconds,'measure.seconds':c.timing.measureSeconds,'total.seconds':c.timing.rampSeconds+c.timing.warmupSeconds+c.timing.measureSeconds+c.timing.tailSeconds,'think.ms':c.timing.thinkMs,'connect.timeout.ms':c.timing.connectTimeoutMs,'response.timeout.ms':c.timing.responseTimeoutMs,'timing.file':path.join(dir,'timing.json').replaceAll('\\','/'),'window.script':path.join(ROOT,'plans/mark-window.groovy').replaceAll('\\','/'),'assertion.script':path.join(ROOT,'plans/assert-response.groovy').replaceAll('\\','/'),'expected.list.ids':JSON.stringify(c.expected.listIds),'expected.list.total':c.expected.listTotal}
  for(const [group,fields]of Object.entries({detail:c.expected.detail,dashboard:c.expected.dashboard}))for(const[k,v]of Object.entries(fields))values['expected.'+group+'.'+k]=v
  fs.writeFileSync(secretFile,Object.entries(values).map(([k,v])=>property(k,v)).join(''),{mode:0o600,flag:'wx'})
  const jmeterArgs=['-n','-t',path.join(ROOT,'plans/issue23.jmx'),'-q',path.join(ROOT,'config/results.properties'),'-q',secretFile,'-l',path.join(dir,'raw.jtl'),'-j',path.join(dir,'jmeter.log')]
  fs.writeFileSync(argsFile,JSON.stringify(jmeterArgs),{flag:'wx'})
  const meta={case:caseId,phase:f.phase,commit:f.commit,baselineCommit:f.baselineCommit,pr64MergeCommit:f.pr64MergeCommit,dataSha256:f.dataSha256,protocolSha256:f.protocolSha256,measurementProtocolSha256:f.measurementProtocolSha256,historicalProtocolSha256:f.historicalProtocolSha256,toolSha256:f.toolSha256,actorId:identity.actorId,role:identity.role,startedAt:new Date().toISOString(),preflightRequests:1,preflightIncludedInMetrics:false,artifacts:f.artifacts,jmeterVersion:c.jmeterVersion}
  const result=process.platform==='win32'?spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',path.join(ROOT,'scripts/Launch-JMeter.ps1'),'-JMeter',c.jmeterBin,'-ArgsJson',argsFile],{stdio:'inherit'}):spawnSync(c.jmeterBin,jmeterArgs,{stdio:'inherit'})
  meta.endedAt=new Date().toISOString();meta.engineExitCode=result.status;saveNew(path.join(dir,'run.json'),meta)
  assert.equal(result.status,0,'JMeter did not complete normally; raw output retained, no passing result')
  const summary=summarize(dir);if(summary.verdict!=='PASS')process.exitCode=2
 }finally{
  for(const f of [secretFile,argsFile])if(f&&fs.existsSync(f))fs.unlinkSync(f)
  fs.writeFileSync(lastFile,JSON.stringify({endedAt:new Date().toISOString(),case:caseId})+'\n');if(fs.existsSync(lock))fs.unlinkSync(lock)
 }
}
export async function main(argv){
 const [command,...rest]=argv
 const specs={
  check:{booleans:[],values:[]},'self-check':{booleans:[],values:[]},'--self-check':{booleans:[],values:[]},
  freeze:{booleans:['write','enable-execution'],values:['config','output','phase']},
  run:{booleans:['execute','data-restored','deployment-confirmed'],values:['case','freeze']},
  summarize:{booleans:[],values:['run-dir']},
  compare:{booleans:[],values:['before','after','output','baseline-freeze','freeze','tool-compatibility']}
 }
 assert.ok(specs[command],'Use check | freeze | run | summarize | compare')
 const o=parseOptions(rest,specs[command])
 if(command==='check'||command==='self-check'||command==='--self-check')return check()
 if(command==='freeze')return freeze(o)
 if(command==='run')return run(o)
 if(command==='summarize'){assert.ok(o['run-dir']);return summarize(path.resolve(o['run-dir']))}
 // compare: both freezes are mandatory (defaults are the committed
 // historical freezes); unbound digest-string equality is never accepted.
 assert.ok(o.before&&o.after&&o.output,'compare requires --before --after --output')
 const a=readJson(o.before),b=readJson(o.after)
 const tcPath=path.resolve(o['tool-compatibility']||path.join(ROOT,'tool-compatibility.json'))
 const tc=readJson(tcPath)
 const context={
  beforeFreeze:readJson(path.resolve(o['baseline-freeze']||path.join(ROOT,'freeze-baseline.json'))),
  afterFreeze:readJson(path.resolve(o.freeze||path.join(ROOT,'freeze-optimized.json'))),
  toolEquivalence:{...tc,equivalent:true,basis:'declared in '+tcPath+' (differing tool hashes verified exactly against the record)'}}
 const result=compareSummaries(a,b,context)
 saveNew(path.resolve(o.output),result);console.log(JSON.stringify(result,null,2))
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1})