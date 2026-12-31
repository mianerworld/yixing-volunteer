// Standalone Windows runner. Launches only task-owned loopback services and always verifies cleanup.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
const [runArg, javaHome, mysqlBin='C:/Program Files/MySQL/MySQL Server 8.0/bin'] = process.argv.slice(2)
assert.ok(runArg && javaHome, 'Usage: node run_issue24_boundaries.mjs <fresh D-drive run directory> <Java home> [MySQL bin]')
const root=resolve(runArg), source=resolve(dirname(fileURLToPath(import.meta.url)),'../../..'), tests=join(source,'backend/participation/tests')
assert.match(root,/^[dD]:[\\/]/);assert.ok(root.toLowerCase()!==source.toLowerCase()&&!root.toLowerCase().startsWith(source.toLowerCase()+'\\'))
const ports={mysql:23624,auth:24423,business:24424}, java=join(javaHome,'bin/java.exe'), mysql=join(mysqlBin,'mysqld.exe')
const jars={auth:join(source,'backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar'),business:join(source,'backend/participation/target/participation-0.1.0.jar')}
for(const path of [java,mysql,...Object.values(jars)])assert.ok(existsSync(path),'Missing prerequisite: '+path)
assert.ok(!existsSync(join(root,'data'))&&!existsSync(join(root,'private-config.json')),'Use a fresh run directory; previous evidence must be preserved')
const jmeter=execFileSync('powershell.exe',['-NoProfile','-Command',"Get-CimInstance Win32_Process -Filter \"Name='java.exe'\" | Where-Object {$_.CommandLine -match 'ApacheJMeter|org\\.apache\\.jmeter|jmeter\\.NewDriver'} | Select-Object -ExpandProperty ProcessId"],{encoding:'utf8',windowsHide:true}).trim()
assert.equal(jmeter,'','Do not run acceptance during active JMeter load')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const listening=port=>new Promise(resolve=>{const s=net.connect({host:'127.0.0.1',port});s.once('connect',()=>{s.destroy();resolve(true)});s.once('error',()=>resolve(false));s.setTimeout(500,()=>{s.destroy();resolve(false)})})
for(const port of Object.values(ports))assert.equal(await listening(port),false,'Task port already in use: '+port)
mkdirSync(root,{recursive:true});const temporary=join(root,'tmp');mkdirSync(temporary);const env={...process.env,TMP:temporary,TEMP:temporary}
for(const key of Object.keys(env))if(/^(DB_|JWT_|SPRING_|PROOF_|YIXING_IMAGE_DIR|MYSQL_PWD|ISSUE24_)/i.test(key))delete env[key]
const children={}, errors=[];let cfg
const save=(name,value)=>writeFileSync(join(root,name),JSON.stringify(value,null,2)+'\n')
function start(name,exe,args,childEnv=env){const out=openSync(join(root,name+'.stdout.log'),'a'),err=openSync(join(root,name+'.stderr.log'),'a');const p=spawn(exe,args,{cwd:root,env:childEnv,windowsHide:true,stdio:['ignore',out,err]});closeSync(out);closeSync(err);children[name]=p;p.on('error',()=>errors.push(name+' launch failed'));return p}
const helper=mode=>execFileSync(process.execPath,[join(tests,'issue24_boundaries_environment.mjs'),mode,root,mysqlBin,String(ports.mysql),String(ports.auth),String(ports.business)],{env,encoding:'utf8',windowsHide:true,stdio:['ignore','pipe','pipe']})
save('run-owner.json',{sourceRoot:source,ports,startedAt:new Date().toISOString(),purpose:'Issue24 functional acceptance only; no pressure test'})
try{
 const initOut=openSync(join(root,'mysql-initialize.log'),'a'),initErr=openSync(join(root,'mysql-initialize-error.log'),'a')
 const initialized=spawn(mysql,['--no-defaults','--initialize-insecure','--basedir='+resolve(mysqlBin,'..'),'--datadir='+join(root,'data'),'--console'],{cwd:root,windowsHide:true,stdio:['ignore',initOut,initErr]})
 closeSync(initOut);closeSync(initErr)
 await new Promise((res,rej)=>{initialized.on('error',rej);initialized.on('exit',code=>code===0?res():rej(Error('MySQL initialization failed; inspect private logs')))})
 start('mysql',mysql,['--no-defaults','--basedir='+resolve(mysqlBin,'..'),'--datadir='+join(root,'data'),'--tmpdir='+temporary,'--bind-address=127.0.0.1','--port='+ports.mysql,'--mysqlx=0','--console'])
 console.log(helper('setup').trim());cfg=JSON.parse(readFileSync(join(root,'private-config.json'),'utf8'))
 const appEnv={...env,DB_HOST:cfg.DB_HOST,DB_PORT:String(cfg.DB_PORT),DB_NAME:cfg.DB_NAME,DB_USER:cfg.DB_USER,DB_USERNAME:cfg.DB_USER,DB_PASSWORD:cfg.DB_PASSWORD,JWT_SECRET_BASE64:cfg.JWT_SECRET_BASE64,PROOF_STORAGE_DIR:join(root,'proofs'),PROOF_MAX_BYTES:'5242880',YIXING_IMAGE_DIR:join(root,'activity-images'),ISSUE24_JVM_ZONE:'UTC',ISSUE24_ACCEPTANCE_CONFIG:join(root,'private-config.json'),ISSUE24_ACCEPTANCE_EVIDENCE:join(root,'acceptance.json')}
 const authEnv={...appEnv,DB_URL:'jdbc:mysql://127.0.0.1:'+ports.mysql+'/'+cfg.DB_NAME+'?connectionTimeZone=%2B08:00&forceConnectionTimeZoneToSession=true&sslMode=REQUIRED'}
 for(const name of ['auth','business'])start(name,java,['-Duser.timezone=UTC','-Djava.io.tmpdir='+temporary,'-jar',jars[name],'--server.address=127.0.0.1','--server.port='+ports[name]],name==='auth'?authEnv:appEnv)
 save('pids.json',Object.fromEntries(Object.entries(children).map(([name,p])=>[name,p.pid])))
 for(const [name,path,status] of [['auth','users/me',401],['business','activities',200]]){
  let ready=false;for(let n=0;n<80;n++){if(children[name].exitCode!==null)throw Error(name+' exited before ready; inspect private logs');try{const r=await fetch('http://127.0.0.1:'+ports[name]+'/api/'+path,{signal:AbortSignal.timeout(1000)});if(r.status===status){ready=true;break}}catch{}await delay(500)}assert.ok(ready,name+' not ready')
 }
 console.log('Isolated formal-auth services ready; starting #24 functional boundary checks')
 await new Promise((res,rej)=>{const p=spawn(process.execPath,[join(tests,'issue24_boundaries_test.mjs')],{cwd:source,env:appEnv,windowsHide:true,stdio:'inherit'});p.on('error',rej);p.on('exit',code=>code===0?res():rej(Error('Acceptance checks failed; see sanitized acceptance.json')))})

 const check=JSON.parse(readFileSync(join(root,'restart-check.json'),'utf8'));
 const old=children.business;old.kill();for(let n=0;n<80&&await listening(ports.business);n++)await delay(100);assert.equal(await listening(ports.business),false,'Business port did not close for restart');
 children.business=start('business-restart',java,['-Duser.timezone=UTC','-Djava.io.tmpdir='+temporary,'-jar',jars.business,'--server.address=127.0.0.1','--server.port='+ports.business],appEnv);
 let restarted=false;for(let n=0;n<80;n++){try{const r=await fetch('http://127.0.0.1:'+ports.business+'/api/activities/'+check.activityId,{signal:AbortSignal.timeout(1000)});if(r.status===200){const j=await r.json();assert.equal(j.data.summaryHtml,check.summaryHtml);restarted=true;break}}catch{}await delay(500)}assert.ok(restarted,'Restarted summary did not match');
 const r=await fetch('http://127.0.0.1:'+ports.business+check.imagePath);assert.equal(r.status,200);const imageHash=createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex');assert.equal(imageHash,check.imageSha256);
 save('restart-verification.json',{checkedAt:new Date().toISOString(),result:'PASS',sameDatabaseAndImageDirectory:true,activityId:check.activityId,summaryIdentical:true,imageBytesSha256Identical:true,oldBusinessPid:old.pid,newBusinessPid:children.business.pid,browserAndHumanTrial:false});
 console.log('B24-08-AUTO restart PASS: summary and image bytes unchanged');
}catch(error){errors.push(error.message);process.exitCode=1;console.error(error.message)}finally{
 for(const name of ['business','auth']){const p=children[name];if(p&&p.exitCode===null&&p.signalCode===null){p.kill();for(let n=0;n<40&&p.exitCode===null&&p.signalCode===null;n++)await delay(250);if(p.exitCode===null&&p.signalCode===null)errors.push(name+' did not stop')}}
 let databaseClean=false
 if(existsSync(join(root,'private-config.json'))){try{console.log(helper('cleanup').trim());databaseClean=true}catch{errors.push('Database cleanup failed; retain private evidence and inspect')}}
 const p=children.mysql
 if(p&&p.exitCode===null&&p.signalCode===null){try{cfg=JSON.parse(readFileSync(join(root,'private-config.json'),'utf8'));execFileSync(join(mysqlBin,'mysqladmin.exe'),['--no-defaults','--host=127.0.0.1','--port='+ports.mysql,'--user=root','shutdown'],{env:{...env,MYSQL_PWD:cfg.rootPasswordSet?cfg.ROOT_PASSWORD:''},windowsHide:true,stdio:'pipe'})}catch{p.kill();errors.push('Graceful MySQL shutdown unavailable; owned process stopped')}for(let n=0;n<40&&p.exitCode===null&&p.signalCode===null;n++)await delay(250)}
 const closed={};for(const [name,port]of Object.entries(ports))closed[name]=!await listening(port)
 const clean={checkedAt:new Date().toISOString(),taskDatabaseAndUserRemoved:databaseClean,taskPortsClosed:closed,originalDataModified:false,errors};save('cleanup.json',clean);console.log(JSON.stringify(clean));if(errors.length||!Object.values(closed).every(Boolean))process.exitCode=1
}
