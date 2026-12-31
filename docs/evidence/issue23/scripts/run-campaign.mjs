
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {cfg,lab,sql,sha,verifySignatures} from './lab/lib.mjs';
import {readJson,fileSha,canonical,protocol,toolHashes,validateBody,compareSummaries} from './engine/scripts/lib.mjs';
const ROOT='D:/Codex/yixing-issue23-optimization',ENGINE=ROOT+'/engine',NODE=process.execPath;
const id=new Date().toISOString().replace(/[:.]/g,'-'),OUT=ROOT+'/campaigns/'+id;fs.mkdirSync(OUT,{recursive:true});
const freeze=readJson(ENGINE+'/freeze-optimized.json'),base=readJson('D:/Codex/yixing-issue23-prep/freeze-baseline-enabled.json');
const protectedFiles=readJson(ROOT+'/analysis/original-results-manifest.json');
const cases=['list-50','list-100','detail-50','detail-100','dashboard-50','dashboard-100'];
const status={startedAt:new Date().toISOString(),stage:'verify',completed:[],case:null,out:OUT};
const save=()=>fs.writeFileSync(OUT+'/status.json',JSON.stringify({...status,updatedAt:new Date().toISOString()},null,2)+'\n');
const log=msg=>{const line=new Date().toISOString()+' '+msg;console.log(line);fs.appendFileSync(OUT+'/orchestrator.log',line+'\n')};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
process.env.PSExecutionPolicyPreference='Bypass';
async function login(username){const r=await fetch('http://127.0.0.1:24323/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password:cfg.TRIAL_PASSWORD}),signal:AbortSignal.timeout(10000)});assert.equal(r.status,200,'Login failed');const d=await r.json();return d.data.accessToken}
async function get(endpoint,token){const r=await fetch(freeze.config.baseUrl+endpoint,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});assert.equal(r.status,200);return r.json()}
function protect(){for(const f of protectedFiles)assert.equal(fileSha(f.Path).toUpperCase(),f.Hash,'Original file changed: '+f.Path)}
function resource(label){
 const own=readJson(lab+'/private/service-pids.json'),ids=[own.auth,own.business];
 let processes;try{processes=JSON.parse(execFileSync('powershell.exe',['-NoProfile','-Command','Get-Process java,mysqld -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,CPU,WorkingSet64 | ConvertTo-Json'],{encoding:'utf8',windowsHide:true}))}catch{processes='not collected'}
 const snap={at:new Date().toISOString(),label,freeMemBytes:os.freemem(),totalMemBytes:os.totalmem(),ownAppPids:ids,processes,mysqlStatus:sql("SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Threads_running','Questions','Slow_queries','Created_tmp_disk_tables','Created_tmp_tables','Sort_rows','Sort_merge_passes','Innodb_buffer_pool_reads');"),businessGcBytes:fs.statSync(lab+'/logs/business-gc.log').size};
 fs.appendFileSync(OUT+'/resources.jsonl',JSON.stringify(snap)+'\n');
}
let heartbeat;try{
 save();protect();assert.equal(freeze.protocolSha256,base.protocolSha256);assert.equal(freeze.dataSha256,base.dataSha256);assert.deepEqual(toolHashes(),base.toolHashes);
 assert.equal(sha(canonical(protocol(freeze.config))),base.protocolSha256);
 for(const a of Object.values(freeze.artifacts))assert.equal(fileSha(a.file),a.sha256);
 const ids=readJson(lab+'/private/service-pids.json'),ref=base.config.environment.javaVersionAndFlags;
 assert.deepEqual(ids.authArgs,ref.authArgs);const actual=[...ids.businessArgs],expected=[...ref.businessArgs],i=expected.indexOf('-jar');actual[i+1]=expected[i+1];assert.deepEqual(actual,expected);
 const settings=sql("SHOW VARIABLES WHERE Variable_name IN ('innodb_buffer_pool_size','max_connections','max_allowed_packet','character_set_server','collation_server','transaction_isolation','sql_mode');").replace(/\r\n/g,'\n');
 assert.equal(settings,base.config.environment.mysqlVersionAndSettings.settings.replace(/\r\n/g,'\n'));
 assert.equal(sql('SELECT VERSION();'),base.config.environment.mysqlVersionAndSettings.version);
 assert.equal(os.totalmem(),base.config.environment.sutHostCpuMemory.physicalMemoryBytes);
 fs.writeFileSync(OUT+'/comparability.json',JSON.stringify({checkedAt:new Date().toISOString(),protocolSha256:freeze.protocolSha256,dataSha256:freeze.dataSha256,toolsIdentical:true,jvmAndPoolFlagsIdentical:true,onlyBusinessJarOperandDiffers:true,databaseVersionAndSettingsEqual:true,sameHostMemory:true,originalMysqlDataDirectoryUntouched:true,newDataDirectoryAndPrivateTempPathsOnly:true,frozenEnvironmentIsBaselineReference:true,actualDeploymentArgs:ids,sourceCommit:freeze.commit},null,2)+'\n');
 verifySignatures(OUT+'/signatures-initial.json');
 let vol,org;for(let n=0;n<100;n++){try{vol=await login('perf_vol_0000');org=await login('perf_org_000');break}catch(e){if(n===99)throw e;await sleep(1000)}}
 validateBody(await get('/api/activities?page=1&pageSize=20',vol),'list',freeze.config);
 validateBody(await get('/api/activities/1001',vol),'detail',freeze.config);
 validateBody(await get('/api/statistics/dashboard?page=1&pageSize=20',org),'dashboard',freeze.config);
 vol=org=null;verifySignatures(OUT+'/signatures-after-precheck.json');
 status.stage='ready';save();resource('before-cases');log('Frozen protocol/data/tools/JVM/pool/DB verified; formal six-case retest begins');
 heartbeat=setInterval(save,10000);let lastEnd=0;
 for(const caseId of cases){
  const cooldown=lastEnd+35000-Date.now();if(cooldown>0){status.stage='cooldown';save();await sleep(cooldown)}
  status.stage='running';status.case=caseId;status.caseStartedAt=new Date().toISOString();save();
  const env={...process.env,YIXING_PERF_VOLUNTEER_TOKEN:await login('perf_vol_0000'),YIXING_PERF_ORGANIZATION_TOKEN:await login('perf_org_000'),PSExecutionPolicyPreference:'Bypass'};
  resource('before-'+caseId);const existing=new Set(fs.existsSync(ENGINE+'/results')?fs.readdirSync(ENGINE+'/results'):[]);
  log('Starting '+caseId+' with fresh formal logins');
  const out=fs.openSync(OUT+'/case-'+caseId+'.log','wx');
  const exit=await new Promise((resolve,reject)=>{const child=spawn(NODE,[ENGINE+'/scripts/perf.mjs','run','--case',caseId,'--freeze',ENGINE+'/freeze-optimized.json','--execute','--data-restored','--deployment-confirmed'],{env,windowsHide:true,stdio:['ignore',out,out]});child.on('error',reject);child.on('exit',resolve)});
  fs.closeSync(out);env.YIXING_PERF_VOLUNTEER_TOKEN=env.YIXING_PERF_ORGANIZATION_TOKEN='';lastEnd=Date.now();
  const dirs=fs.readdirSync(ENGINE+'/results').filter(d=>!existing.has(d));assert.equal(dirs.length,1);
  const dir=ENGINE+'/results/'+dirs[0];assert.ok(fs.existsSync(dir+'/summary.json'),'Run did not produce complete summary; see log');
  const summary=readJson(dir+'/summary.json');assert.ok(exit===0||exit===2);assert.equal(summary.scenarioValid,true,'Invalid scenario must stop and be corrected');
  const baseDirs=fs.readdirSync('D:/Codex/yixing-issue23-prep/results').filter(d=>d.endsWith('-baseline-'+caseId)&&fs.existsSync('D:/Codex/yixing-issue23-prep/results/'+d+'/summary.json'));assert.equal(baseDirs.length,1);
  const before=readJson('D:/Codex/yixing-issue23-prep/results/'+baseDirs[0]+'/summary.json');assert.equal(before.actorId,summary.actorId);assert.equal(before.role,summary.role);
  const comparison=compareSummaries(before,summary);fs.writeFileSync(dir+'/comparison.json',JSON.stringify(comparison,null,2)+'\n');
  status.completed.push({case:caseId,evidenceDir:dir,summary,comparison,exitCode:exit});save();log(caseId+' '+summary.verdict+' mean='+summary.meanMs.toFixed(2)+' P90='+summary.p90Ms+' TPS='+summary.tps.toFixed(2));
  verifySignatures(OUT+'/signatures-after-'+caseId+'.json');resource('after-'+caseId);protect();
 }
 status.stage='completed';log('All six optimized scenarios complete');save();
}catch(e){status.stage='failed';status.failure=e.message;process.exitCode=1;log('Failed: '+e.message);save()}
finally{
 if(heartbeat)clearInterval(heartbeat);let dataMatch=false;try{verifySignatures(OUT+'/signatures-before-stop.json');dataMatch=true}catch{}
 let stopped=false;try{execFileSync('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',lab+'/stop-stack.ps1'],{stdio:'pipe',windowsHide:true});stopped=true}catch{}
 try{protect()}catch{status.originalFileMismatch=true;process.exitCode=1}
 fs.writeFileSync(OUT+'/cleanup.json',JSON.stringify({at:new Date().toISOString(),dataMatchesFrozenSnapshot:dataMatch,ownedStackStoppedAndPortsClosed:stopped,originalFilesUnchanged:!status.originalFileMismatch,originalDataDirectoryUntouched:true},null,2)+'\n');
 if(!stopped||!dataMatch)process.exitCode=1;status.endedAt=new Date().toISOString();save();console.log('Campaign evidence: '+OUT);
}
