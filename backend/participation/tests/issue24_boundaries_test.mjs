// Issue #24 acceptance on a fresh private loopback database; not a performance benchmark.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const configPath=process.env.ISSUE24_ACCEPTANCE_CONFIG
assert.ok(configPath,'Set ISSUE24_ACCEPTANCE_CONFIG to a private fresh-run configuration')
const cfg=JSON.parse(readFileSync(configPath,'utf8').replace(/^\uFEFF/,''))
assert.equal(cfg.DB_HOST,'127.0.0.1');assert.match(cfg.DB_USER,/^yi24_[a-f0-9]{8}$/)
assert.equal(cfg.DB_NAME,cfg.DB_USER+'_test')
const sourceRoot=resolve(dirname(fileURLToPath(import.meta.url)),'../../..')
const sha=text=>createHash('sha256').update(text).digest('hex')
const sql=input=>{try{return execFileSync(cfg.MYSQL_EXE,['--no-defaults','--host=127.0.0.1','--port='+cfg.DB_PORT,'--user='+cfg.DB_USER,'--database='+cfg.DB_NAME,'--default-character-set=utf8mb4','-N','-B'],{input:"SET time_zone='+08:00';\n"+input,encoding:'utf8',stdio:['pipe','pipe','pipe'],env:{...process.env,MYSQL_PWD:cfg.DB_PASSWORD}}).trim()}catch{throw Error('Acceptance fixture SQL failed; private input omitted')}}
const TABLES=['user_account','volunteer_profile','organization_profile','file_asset','activity','activity_version','activity_review_application','activity_image','registration','service_record']
const snapshot=()=>sha(TABLES.map(t=>t+'\n'+sql('SELECT * FROM '+t+' ORDER BY 1;')).join('\n'))
const evidence={testedAt:new Date().toISOString(),sourceBaseCommit:execFileSync('git',['-C',sourceRoot,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),mysqlVersion:sql('SELECT VERSION();'),jvmTimezone:process.env.ISSUE24_JVM_ZONE||'UTC',requestCount:0,checks:[],cases:[],invariants:[],result:'FAIL',scope:{formalRegistrationLoginVerification:true,handSignedTokens:false,performanceTest:false,browserRun:false,humanAcceptance:'NOT_COMPLETED',database:cfg.DB_NAME}}
evidence.sourceFilesSha256=Object.fromEntries(['backend/participation/src/main/java/cn/yixing/participation/activity/ActivityService.java','backend/participation/src/test/java/cn/yixing/participation/activity/ActivityServiceTest.java','backend/participation/src/test/java/cn/yixing/participation/activity/ActivityExpiryBoundaryTest.java','backend/participation/tests/issue24_boundaries_test.mjs','backend/participation/tests/issue24_boundaries_environment.mjs','backend/participation/tests/run_issue24_boundaries.mjs'].map(path=>[path,sha(readFileSync(resolve(sourceRoot,path)))]))
evidence.executedJarsSha256=Object.fromEntries(['backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar','backend/participation/target/participation-0.1.0.jar'].map(path=>[path,sha(readFileSync(resolve(sourceRoot,path)))]))
let active='SETUP';let failedCase=null
async function http(service,path,token,method='GET',body,expected=200){
 const response=await fetch('http://127.0.0.1:'+(service==='auth'?cfg.AUTH_PORT:cfg.BUSINESS_PORT)+'/api/'+path,{method,headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body instanceof FormData?{}:body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body),signal:AbortSignal.timeout(20000)})
 const json=await response.json();evidence.checks.push({case:active,service,method,path,expected,actual:response.status,code:json.code});evidence.requestCount++
 assert.ok((Array.isArray(expected)?expected:[expected]).includes(response.status),service+' '+method+' '+path+' unexpected HTTP '+response.status)
 return {status:response.status,...json}
}
async function scenario(id,title,fn){active=id;try{await fn();evidence.cases.push({id,title,result:'PASS'});console.log(id+' PASS')}catch(error){failedCase=id;evidence.cases.push({id,title,result:'FAIL'});throw error}}
async function unchanged(label,fn){const before=snapshot();const result=await fn();const after=snapshot();assert.equal(after,before,label+' changed persisted rows');evidence.invariants.push({case:active,label,tables:TABLES,beforeSha256:before,afterSha256:after,unchanged:true});return result}
const users={},volunteers=[];let admin,org,other,unverified
const stamp=Date.now().toString()
async function register(name,role){const username='i24_'+stamp+'_'+name;const row=(await http('auth','auth/register',null,'POST',{username,password:cfg.TRIAL_PASSWORD,role},201)).data;assert.equal(row.verificationStatus,'UNSUBMITTED');const item={id:Number(row.userId),username,role};users[name]=item;return item}
async function login(item){const data=(await http('auth','auth/login',null,'POST',{username:item.username,password:cfg.TRIAL_PASSWORD})).data;const claims=JSON.parse(Buffer.from(data.accessToken.split('.')[1],'base64url'));assert.equal(Number(claims.sub),item.id);assert.equal(claims.ver,0);assert.ok(!Object.hasOwn(claims,'tokenVersion'));return data.accessToken}
async function verifyUser(item,token){let fields;if(item.role==='ORGANIZATION'){const form=new FormData();form.append('file',new Blob([readFileSync(new URL('./fixtures/verification.png',import.meta.url))],{type:'image/png'}),'虚构验收证明.png');const proof=(await http('auth','files/proofs',token,'POST',form,201)).data;fields={organizationName:'虚构验收组织'+item.id,leaderName:'虚构负责人',proofId:proof.proofId}}else fields={realName:'虚构志愿者'+item.id,studentNumber:'B24-LEGACY-'+stamp+'-'+item.id};const pending=(await http('auth','users/me/verification',token,'POST',{revision:0,...fields},201)).data;assert.equal(pending.verificationStatus,'PENDING');const approved=(await http('auth','admin/users/'+item.id+'/verification',admin,'PATCH',{revision:pending.revision,decision:'APPROVED',reason:null})).data;assert.equal(approved.verificationStatus,'APPROVED')}

async function binary(path,token,expected){
 const r=await fetch('http://127.0.0.1:'+cfg.BUSINESS_PORT+path,{headers:token?{Authorization:'Bearer '+token}:{},signal:AbortSignal.timeout(10000)});
 const bytes=Buffer.from(await r.arrayBuffer());evidence.requestCount++;evidence.checks.push({case:active,service:'business',method:'GET',path,expected,actual:r.status,binary:true});assert.equal(r.status,expected);return sha(bytes);
}
const registrationRows=e=>sql('SELECT id,activity_id,volunteer_id,status,registered_at,handled_at,handled_by FROM registration WHERE activity_id='+e.id+' ORDER BY id;').split('\n').filter(Boolean).map(line=>{const fields=line.trim().split('\t');return {id:Number(fields[0]),values:fields}});
const rootSql=input=>{try{return execFileSync(cfg.MYSQL_EXE,['--no-defaults','--host=127.0.0.1','--port='+cfg.DB_PORT,'--user=root','-N','-B'],{input,encoding:'utf8',env:{...process.env,MYSQL_PWD:cfg.ROOT_PASSWORD},stdio:['pipe','pipe','pipe']}).trim()}catch{throw Error('Isolated lock observation failed')}};
async function waitForLocks(minimum){
 for(let n=0;n<100;n++){const count=Number(rootSql('SELECT COUNT(*) FROM performance_schema.data_lock_waits;'));if(count>=minimum)return count;await new Promise(r=>setTimeout(r,30))}throw Error('Did not observe '+minimum+' actual data lock waits');
}
async function hold(id){
 const child=spawn(cfg.MYSQL_EXE,['--no-defaults','--host=127.0.0.1','--port='+cfg.DB_PORT,'--user='+cfg.DB_USER,'--database='+cfg.DB_NAME,'--raw','-N','-B','--unbuffered'],{windowsHide:true,env:{...process.env,MYSQL_PWD:cfg.DB_PASSWORD},stdio:['pipe','pipe','pipe']});
 let output='',closed=false;child.stdout.on('data',b=>{output+=b.toString()});child.stderr.on('data',()=>{});child.on('error',()=>{});
 async function marker(word){for(let n=0;n<100;n++){if(output.includes(word))return;if(child.exitCode!==null)throw Error('Lock helper exited');await new Promise(r=>setTimeout(r,30))}throw Error('Lock marker timeout')}
 child.stdin.write("SET time_zone='+08:00'; BEGIN; SELECT id FROM activity WHERE id="+id+" FOR UPDATE; SELECT 'B24_LOCKED';\n");await marker('B24_LOCKED');
 return {release:async(extra='')=>{if(closed)return;closed=true;child.stdin.end(extra+" COMMIT; SELECT 'B24_RELEASED';\n");await marker('B24_RELEASED')}};
}
const day=sql("SELECT DATE_FORMAT(CURDATE()+INTERVAL 7 DAY,'%Y-%m-%d');")
const input={title:'虚构#24验收',category:'验收',location:'原地点',capacity:50,descriptionHtml:'<p>独立验收虚构活动</p>',registrationDeadline:day+'T08:00:00+08:00',startTime:day+'T09:00:00+08:00',endTime:day+'T11:00:00+08:00'}
async function draft(title){const d=(await http('business','activities',org,'POST',{...input,title},201)).data;return{id:d.id,base:null,draft:d.draftVersionId,revision:d.draftRevision}}
const submission=e=>({candidateVersionId:e.draft,baseVersionId:e.base,draftRevision:e.revision})
async function submit(e){const d=(await http('business','activities/'+e.id+'/review-applications',org,'POST',submission(e),201)).data;e.application=d.applicationId;e.expiresAt=d.expiresAt;return d}
const decision=(e,choice='APPROVED',reason=null)=>({candidateVersionId:e.draft,baseVersionId:e.base,decision:choice,reason})
const decide=(e,choice='APPROVED',reason=null,expected=200,token=admin,override={})=>http('business','admin/activity-review-applications/'+e.application+'/decision',token,'POST',{...decision(e,choice,reason),...override},expected)
const detail=async(e,token)=> (await http('business','activities/'+e.id,token)).data
async function publish(title){const e=await draft(title);await submit(e);await decide(e);return{id:e.id,base:e.draft,firstApplication:e.application}}
async function copy(e){const d=(await http('business','activities/'+e.id+'/drafts',org,'POST',{sourceVersionId:e.base,baseVersionId:e.base},201)).data;return{...e,draft:d.draftVersionId,revision:d.draftRevision}}
async function patch(e,fields,expected=200,token=org){const r=await http('business','activities/'+e.id,token,'PATCH',{versionId:e.draft,baseVersionId:e.base,draftRevision:e.revision,...fields},expected);if(r.status===200)e.revision=r.data.draftRevision;return r}
async function book(e,who,expected=201){return http('business','activities/'+e.id+'/registrations',who.token,'POST',undefined,expected)}
async function bookRange(e,from,to){for(const who of volunteers.slice(from,to))await book(e,who)}
const registrationSha=(e,ids)=>sha(sql('SELECT * FROM registration WHERE activity_id='+e.id+(ids?' AND volunteer_id IN ('+ids.join(',')+')':'')+' ORDER BY id;'))
const applicationState=e=>sql('SELECT status FROM activity_review_application WHERE id='+e.application+';')
function counts(e){const values=sql('SELECT a.registered_count,COUNT(r.id),COUNT(DISTINCT r.volunteer_id),v.capacity FROM activity a JOIN activity_version v ON v.id=a.effective_version_id LEFT JOIN registration r ON r.activity_id=a.id WHERE a.id='+e.id+' GROUP BY a.id,v.capacity;').split('\t').map(Number);assert.equal(values[0],values[1]);assert.equal(values[0],values[2]);assert.ok(values[0]<=values[3]);return values}
async function exactThreeTime(field){const e=await publish('独立3人-'+field);await bookRange(e,0,3);const d=await copy(e);const before=await detail(e);const bookings=registrationSha(e);const result=await unchanged('3人仅改'+field,()=>patch(d,{[field]:day+(field==='startTime'?'T09:30:00+08:00':'T11:30:00+08:00')},409));assert.equal(result.message,'已有报名，不能修改活动开始或结束时间');const after=await detail(e);assert.equal(after.startTime,before.startTime);assert.equal(after.endTime,before.endTime);assert.equal(after.registeredCount,3);assert.equal(registrationSha(e),bookings);assert.deepEqual(counts(e),[3,3,3,50]);evidence.invariants.push({case:active,activityId:e.id,onlyChangedField:field,registeredCount:3,originalStartTime:before.startTime,originalEndTime:before.endTime,unchangedAfterRejection:true})}
try{
 assert.equal(sql('SELECT COUNT(*) FROM user_account;'),'0','Use a fresh setup, not an earlier partially used fixture')
 const a=await register('admin','VOLUNTEER');sql("UPDATE user_account SET role='ADMIN' WHERE id="+a.id+';');admin=await login(a)
 for(const name of ['org','other']){const u=await register(name,'ORGANIZATION');const token=await login(u);await verifyUser(u,token);if(name==='org')org=token;else other=token}
 const no=await register('unverified','ORGANIZATION');unverified=await login(no)
 for(let i=0;i<50;i++){const u=await register('v'+String(i).padStart(2,'0'),'VOLUNTEER');u.token=await login(u);await verifyUser(u,u.token);volunteers.push(u)}
 await scenario('B24-LEGACY-01','真实已认证组织建稿、仅管理员审核、首次驳回及修改重提',async()=>{
  await unchanged('未实名组织不能建稿',()=>http('business','activities',unverified,'POST',input,403))
  const e=await draft('首次驳回重提');await http('business','activities/'+e.id,null,'GET',undefined,404);await submit(e);await http('business','activities/'+e.id,null,'GET',undefined,404)
  await unchanged('普通志愿者不能审批',()=>decide(e,'APPROVED',null,403,volunteers[0].token))
  await unchanged('驳回必须提供原因',()=>decide(e,'REJECTED',' ',400))
  await decide(e,'REJECTED','请补充虚构介绍');assert.equal(applicationState(e),'REJECTED');await http('business','activities/'+e.id,null,'GET',undefined,404)
  const retry=(await http('business','activities/'+e.id+'/drafts',org,'POST',{sourceVersionId:e.draft,baseVersionId:null},201)).data;const next={id:e.id,base:null,draft:retry.draftVersionId,revision:retry.draftRevision};await patch(next,{descriptionHtml:'<p>补充后的虚构介绍</p>'});await submit(next);await decide(next);assert.equal((await detail(next)).effectiveVersionId,next.draft)
 })
 await scenario('B24-LEGACY-02','非法时间及名额拒绝、落库内容不变',async()=>{
  for(const bad of [{endTime:day+'T08:30:00+08:00'},{registrationDeadline:day+'T09:30:00+08:00'},{capacity:0},{capacity:-1}])await unchanged('非法新建'+Object.keys(bad)[0],()=>http('business','activities',org,'POST',{...input,...bad},400))
  const e=await publish('小于已报名名额');await bookRange(e,0,3);const d=await copy(e);await unchanged('名额2不能覆盖3人',()=>patch(d,{capacity:2},409))
  for(const bad of [{endTime:day+'T08:30:00+08:00'},{registrationDeadline:day+'T09:30:00+08:00'},{capacity:0}])await unchanged('非法草稿保存'+Object.keys(bad)[0],()=>patch(d,bad,400))
 })
 await scenario('B24-LEGACY-03','归属、唯一草稿/待审、原公开版、批准后报名保留',async()=>{
  const e=await publish('复审公开版保留');await bookRange(e,0,3);const original=await detail(e);const reg=registrationSha(e);const d=await copy(e)
  await unchanged('他组织不得改写',()=>patch(d,{location:'越权地点'},403,other))
  await unchanged('禁止第二份草稿',()=>http('business','activities/'+e.id+'/drafts',org,'POST',{sourceVersionId:e.base,baseVersionId:e.base},409))
  await patch(d,{location:'候选地点'});await submit(d)
  await unchanged('禁止重复送审',()=>http('business','activities/'+e.id+'/review-applications',org,'POST',submission(d),409))
  await unchanged('冻结候选不能保存',()=>patch(d,{location:'冻结后误写'},409))
  const pending=await detail(e,volunteers[0].token);assert.equal(pending.location,original.location);assert.equal(pending.effectiveVersionId,e.base);assert.equal(pending.myRegistrationStatus,'REGISTERED')
  await decide(d,'REJECTED','请补充地点');const rejected=await detail(e);assert.equal(rejected.location,original.location);assert.equal(rejected.effectiveVersionId,e.base)
  const next=await copy(e);await patch(next,{location:'已批准新地点'});await submit(next);await decide(next)
  const after=await detail(e,volunteers[0].token);assert.equal(after.id,e.id);assert.equal(after.location,'已批准新地点');assert.equal(after.effectiveVersionId,next.draft);assert.equal(after.myRegistrationStatus,'REGISTERED');assert.equal(after.registeredCount,3);assert.equal(registrationSha(e),reg)
  evidence.invariants.push({case:active,activityId:e.id,registeredCount:3,registrationRowsUnchanged:true,originalDuringPendingAndRejected:true,approvedVersion:next.draft})
 })
 await scenario('B24-LEGACY-04','已有3人，仅开始09:00改09:30被拒绝',()=>exactThreeTime('startTime'))
 await scenario('B24-LEGACY-05','另起相同初态，已有3人，仅结束11:00改11:30被拒绝',()=>exactThreeTime('endTime'))
 await scenario('B24-LEGACY-06','原50名额、30人申请降35，40人后审批409并可驳回',async()=>{
  const e=await publish('40人名额冲突');await bookRange(e,0,30);const d=await copy(e);await patch(d,{capacity:35});await submit(d);await bookRange(e,30,40)
  const rejected=await unchanged('40人审批降35不改变数据',()=>decide(d,'APPROVED',null,409));assert.equal(rejected.code,'CAPACITY_CONFLICT');assert.equal(rejected.data.registeredCount,40);assert.equal(rejected.data.remainingCapacity,10);assert.equal(applicationState(d),'PENDING');assert.deepEqual(counts(e),[40,40,40,50]);await decide(d,'REJECTED','最新人数超过候选名额');assert.equal(applicationState(d),'REJECTED')
  evidence.invariants.push({case:active,activityId:e.id,counts:[40,40,40,50],pendingAfter409:true,rejectionAfterConflict:true})
 })
 await scenario('B24-LEGACY-07','同活动审批/报名行锁：两种确定顺序及一次同时竞争',async()=>{
  for(const mode of ['APPROVAL_FIRST','BOOKING_FIRST','SIMULTANEOUS']){
   const e=await publish('行锁-'+mode);await bookRange(e,0,30);const d=await copy(e);await patch(d,{capacity:35});await submit(d)
   const ids=volunteers.slice(0,30).map(v=>v.id),original=registrationSha(e,ids);let approval,bookings
   const add=()=>Promise.all(volunteers.slice(30,50).map(v=>book(e,v,[201,409])))
   if(mode==='APPROVAL_FIRST'){approval=await decide(d);bookings=await add()}
   else if(mode==='BOOKING_FIRST'){bookings=await add();approval=await decide(d,'APPROVED',null,409)}
   else [approval,bookings]=await Promise.all([decide(d,'APPROVED',null,[200,409]),add()])
   const result=counts(e),accepted=bookings.filter(x=>x.status===201).length
   if(approval.status===200){assert.deepEqual(result,[35,35,35,35]);assert.equal(accepted,5);assert.equal(applicationState(d),'APPROVED')}
   else {assert.deepEqual(result,[50,50,50,50]);assert.equal(accepted,20);assert.equal(approval.code,'CAPACITY_CONFLICT');assert.equal(applicationState(d),'PENDING')}
   assert.equal(registrationSha(e,ids),original)
   evidence.invariants.push({case:active,mode,activityId:e.id,approvalHttp:approval.status,acceptedNewBookings:accepted,counts:result,originalThirtyRowsUnchanged:true})
  }
 })
 await scenario('B24-LEGACY-08','首次截止：禁止迟送审、待审到期落EXPIRED且仍不公开',async()=>{
  const late=await draft('首次迟送审');sql('UPDATE activity_version SET registration_deadline=NOW(6) WHERE id='+late.draft+' AND activity_id='+late.id+';')
  await unchanged('截止后的首次送审不落申请',()=>http('business','activities/'+late.id+'/review-applications',org,'POST',submission(late),409))
  const e=await draft('首次待审到截止');const submitted=await submit(e)
  // Verify the original application before changing any timestamp fixture.
  assert.equal(submitted.expiresAt,input.registrationDeadline,'首次送审响应必须采用初始报名截止')
  const originalTimes=sql("SELECT DATE_FORMAT(a.expires_at,'%Y-%m-%dT%H:%i:%s.%f'),DATE_FORMAT(v.registration_deadline,'%Y-%m-%dT%H:%i:%s.%f') FROM activity_review_application a JOIN activity_version v ON v.id=a.candidate_version_id WHERE a.id="+e.application+' AND a.activity_id='+e.id+' AND v.id='+e.draft+';').split('\t')
  assert.equal(originalTimes.length,2)
  const expectedOriginalExpiry=input.registrationDeadline.replace('+08:00','.000000')
  assert.equal(originalTimes[0],expectedOriginalExpiry,'首次申请数据库原始 expires_at 必须等于初始报名截止')
  assert.equal(originalTimes[1],expectedOriginalExpiry,'原始候选报名截止必须保持输入值')
  sql('UPDATE activity_version SET registration_deadline=NOW(6) WHERE id='+e.draft+' AND activity_id='+e.id+'; UPDATE activity_review_application SET expires_at=(SELECT registration_deadline FROM activity_version WHERE id='+e.draft+') WHERE id='+e.application+';')
  const boundary=sql("SELECT DATE_FORMAT(expires_at,'%Y-%m-%dT%H:%i:%s.%f') FROM activity_review_application WHERE id="+e.application+';')
  await decide(e,'APPROVED',null,409);assert.equal(applicationState(e),'EXPIRED');assert.equal(sql('SELECT effective_version_id IS NULL FROM activity WHERE id='+e.id+';'),'1');await http('business','activities/'+e.id,null,'GET',undefined,404)
  await unchanged('失效首次申请重复审批不改写',()=>decide(e,'APPROVED',null,409))
  assert.equal((await http('business','admin/activity-review-applications/'+e.application,admin)).data.status,'EXPIRED')
  evidence.invariants.push({case:active,activityId:e.id,originalExpiryCheckedBeforeFixture:true,expectedInitialDeadline:input.registrationDeadline,submittedExpiresAt:submitted.expiresAt,originalPersistedExpiresAtBeijing:originalTimes[0],originalPersistedDeadlineBeijing:originalTimes[1],atOrAfterDatabaseBoundary:true,boundaryBeijing:boundary,history:'EXPIRED',unpublished:true})
 })
 await scenario('B24-LEGACY-09','复审按原版结束失效，较晚的候选结束不能延长公开版',async()=>{
  const e=await publish('原版结束复审失效');const d=await copy(e);await patch(d,{endTime:day+'T12:00:00+08:00'});const original=await detail(e);const sub=await submit(d);assert.equal(sub.expiresAt,original.endTime)
  sql('UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6) WHERE id='+e.base+' AND activity_id='+e.id+'; UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6)+INTERVAL 1 HOUR WHERE id='+d.draft+' AND activity_id='+e.id+'; UPDATE activity_review_application SET expires_at=(SELECT end_time FROM activity_version WHERE id='+e.base+') WHERE id='+d.application+';')
  const reg=registrationSha(e);await decide(d,'APPROVED',null,409);assert.equal(applicationState(d),'EXPIRED');const after=await detail(e);assert.equal(after.effectiveVersionId,e.base);assert.equal(after.availability,'ENDED');assert.equal(registrationSha(e),reg)
  await unchanged('原版结束后不能再建延后草稿',()=>http('business','activities/'+e.id+'/drafts',org,'POST',{sourceVersionId:e.base,baseVersionId:e.base},409))
  await unchanged('失效复审不能再次批准',()=>decide(d,'APPROVED',null,409));assert.equal((await http('business','admin/activity-review-applications/'+d.application,admin)).data.status,'EXPIRED')
  evidence.invariants.push({case:active,activityId:e.id,candidateEndsLater:true,originalPointerRetained:true,history:'EXPIRED'})
 })
 await scenario('B24-LEGACY-10','候选已结束但原版仍有效，审批失效且保留原版',async()=>{
  const e=await publish('候选独立过期');const d=await copy(e);await submit(d)
  sql('UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6) WHERE id='+d.draft+' AND activity_id='+e.id+';')
  await decide(d,'APPROVED',null,409);assert.equal(applicationState(d),'EXPIRED');const after=await detail(e);assert.equal(after.effectiveVersionId,e.base);assert.equal(after.endTime,input.endTime);assert.equal(after.availability,'OPEN')
  evidence.invariants.push({case:active,activityId:e.id,originalPointerRetained:true,history:'EXPIRED'})
 })
 await scenario('B24-LEGACY-11','错误候选、错误基线及重复审批409，不覆盖当前生效版',async()=>{
  const e=await publish('旧版本审批');const d=await copy(e);await patch(d,{location:'审核后地点'});await submit(d)
  await unchanged('错误候选版本不能审批',()=>decide(d,'APPROVED',null,409,admin,{candidateVersionId:d.draft+1000000}))
  await unchanged('错误基线不能审批',()=>decide(d,'APPROVED',null,409,admin,{baseVersionId:e.base+1000000}))
  await decide(d);const pointer=(await detail(e)).effectiveVersionId;assert.equal(pointer,d.draft)
  await unchanged('已批准重复审批',()=>decide(d,'APPROVED',null,409));assert.equal((await detail(e)).effectiveVersionId,pointer)
 })
 await scenario('B24-LEGACY-12','仅改地点时完整秒/微秒与原报名在复审后保持',async()=>{
  const raw=(await http('business','activities',org,'POST',{...input,title:'非零秒微秒复审',registrationDeadline:day+'T08:00:15.999999+08:00',startTime:day+'T09:00:30.123456+08:00',endTime:day+'T11:00:45.654321+08:00'},201)).data
  const first={id:raw.id,base:null,draft:raw.draftVersionId,revision:raw.draftRevision};await submit(first);await decide(first);const e={id:first.id,base:first.draft};await bookRange(e,0,3);const before=await detail(e),reg=registrationSha(e);const d=await copy(e)
  await patch(d,{location:'仅地点变化',registrationDeadline:before.registrationDeadline,startTime:before.startTime,endTime:before.endTime});await submit(d);await decide(d)
  const after=await detail(e);for(const key of ['registrationDeadline','startTime','endTime'])assert.equal(after[key],before[key]);assert.equal(after.registeredCount,3);assert.equal(registrationSha(e),reg)
  evidence.invariants.push({case:active,activityId:e.id,registeredCount:3,timestampsPreserved:['registrationDeadline','startTime','endTime'],precision:'microseconds',registrationRowsUnchanged:true})
 })

 // #24 additional cases; each case is freshly created in this run's dedicated database.
 await scenario('B24-01','图文首次驳回重提逐阶段公开性、原因与角色校验',async()=>{
  const form=new FormData();form.append('purpose','DESCRIPTION');form.append('file',new Blob([readFileSync(new URL('./fixtures/verification.png',import.meta.url))],{type:'image/png'}),'虚构活动.png');
  const image=(await http('business','files/activity-images',org,'POST',form,201)).data;
  const title='B24图文-'+stamp,e=await draft(title);await patch(e,{descriptionHtml:'<p><strong>图文草稿</strong></p><img src="'+image.readPath+'">'});
  const publicState=async(published)=>{
   const list=(await http('business','activities?keyword='+encodeURIComponent(title),null)).data;
   assert.equal(list.items.some(x=>x.id===e.id),published);
   await http('business','activities/'+e.id,null,'GET',undefined,published?200:404);
   await binary(image.readPath,null,published?200:401);
  };
  await publicState(false);await submit(e);await publicState(false);
  await unchanged('他组织不得审批',()=>decide(e,'APPROVED',null,403,other));
  await unchanged('普通组织不得自批',()=>decide(e,'APPROVED',null,403,org));
  const reason='B24请补充内容';await decide(e,'REJECTED',reason);await publicState(false);
  assert.equal((await http('business','admin/activity-review-applications/'+e.application,admin)).data.reason,reason);
  const d=(await http('business','activities/'+e.id+'/drafts',org,'POST',{sourceVersionId:e.draft,baseVersionId:null},201)).data;
  const next={id:e.id,base:null,draft:d.draftVersionId,revision:d.draftRevision};
  await patch(next,{descriptionHtml:'<p><strong>已补充</strong></p><img src="'+image.readPath+'">'});await submit(next);assert.notEqual(next.application,e.application);await publicState(false);await decide(next);await publicState(true);
  assert.equal((await detail(e)).effectiveVersionId,next.draft);
  evidence.invariants.push({case:active,activityId:e.id,firstApplication:e.application,retryApplication:next.application,sameActivity:true,reasonRecalled:true,imagePrivateUntilApproval:true});
 });
 await scenario('B24-02','40条报名逐条比对：降名额冲突和驳回均保留',async()=>{
  const e=await publish('B24-完整40人');await bookRange(e,0,30);const d=await copy(e);await patch(d,{capacity:35});await submit(d);await bookRange(e,30,40);
  const rows=registrationRows(e);assert.equal(rows.length,40);await unchanged('40人冲突全表不变',()=>decide(d,'APPROVED',null,409));assert.deepEqual(registrationRows(e),rows);
  await decide(d,'REJECTED','人数超过35');assert.deepEqual(registrationRows(e),rows);assert.deepEqual(counts(e),[40,40,40,50]);
  evidence.invariants.push({case:active,activityId:e.id,rowsCompared:rows.length,registrationRows:rows,afterConflictAndRejectionIdentical:true});
 });
 for(const mode of ['BOOKING_FIRST','APPROVAL_FIRST'])await scenario(mode==='BOOKING_FIRST'?'B24-03A':'B24-03B','35人起点实际行锁等待顺序 '+mode,async()=>{
  const e=await publish('B24-35人-'+mode);await bookRange(e,0,35);const before=registrationRows(e),d=await copy(e);await patch(d,{capacity:35});await submit(d);
  const lock=await hold(e.id);let approval,booking,waits=[];
  try{
   const first=mode==='BOOKING_FIRST'?book(e,volunteers[35],[201,409]):decide(d,'APPROVED',null,[200,409]);
   waits.push(await waitForLocks(1));await lock.release();
   const firstResult=await first; // Confirm the first transaction committed; queue order alone is insufficient.
   const secondResult=mode==='BOOKING_FIRST'?await decide(d,'APPROVED',null,[200,409]):await book(e,volunteers[35],[201,409]);
   [booking,approval]=mode==='BOOKING_FIRST'?[firstResult,secondResult]:[secondResult,firstResult];
  }finally{await lock.release()}
  if(mode==='BOOKING_FIRST'){assert.equal(booking.status,201);assert.equal(approval.status,409);assert.equal(approval.code,'CAPACITY_CONFLICT');assert.deepEqual(counts(e),[36,36,36,50]);assert.equal((await detail(e)).remainingCapacity,14)}
  else{assert.equal(approval.status,200);assert.equal(booking.status,409);assert.equal(booking.code,'FULL');assert.deepEqual(counts(e),[35,35,35,35]);assert.equal((await detail(e)).remainingCapacity,0)}
  assert.deepEqual(registrationRows(e).filter(r=>before.some(x=>x.id===r.id)),before);
  evidence.invariants.push({case:active,mode,activityId:e.id,startingRegistrations:35,approvalHttp:approval.status,bookingHttp:booking.status,observedDataLockWaits:waits,originalRows:before,originalRowsUnchanged:true,orderControl:"first HTTP commit confirmed before second request",finalCounts:counts(e)});
 });
 for(const kind of ['FIRST','REVIEW'])await scenario(kind==='FIRST'?'B24-04':'B24-05','审批等待活动锁期间跨过失效边界 '+kind,async()=>{
  const e=kind==='FIRST'?await draft('B24首次锁后过期'):await copy(await publish('B24复审锁后过期'));if(kind==='REVIEW')await patch(e,{endTime:day+'T12:00:00+08:00'});await submit(e);
  const before=registrationRows(e),lock=await hold(e.id);let request,waiting;
  try{
   request=decide(e,'APPROVED',null,409);waiting=await waitForLocks(1);
   const change=kind==='FIRST'
    ?'UPDATE activity_version SET registration_deadline=NOW(6) WHERE id='+e.draft+'; UPDATE activity_review_application SET expires_at=(SELECT registration_deadline FROM activity_version WHERE id='+e.draft+') WHERE id='+e.application+';'
    :'UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6) WHERE id='+e.base+'; UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6)+INTERVAL 1 HOUR WHERE id='+e.draft+'; UPDATE activity_review_application SET expires_at=(SELECT end_time FROM activity_version WHERE id='+e.base+') WHERE id='+e.application+';';
   await lock.release(change);const r=await request;assert.ok(['EXPIRED','ACTIVITY_CONFLICT'].includes(r.code)); // Expiry may commit in REQUIRES_NEW before the decision transaction observes it.
  }finally{await lock.release()}
  assert.equal(applicationState(e),'EXPIRED');
  const history=(await http('business','activities/'+e.id+'/review-applications',org)).data;
  assert.ok(history.items.some(x=>x.applicationId===e.application&&x.status==='EXPIRED'));
  const pending=(await http('business','admin/activity-review-applications?status=PENDING&pageSize=100',admin)).data;
  assert.ok(!pending.items.some(x=>x.applicationId===e.application));
  if(kind==='FIRST')await http('business','activities/'+e.id,null,'GET',undefined,404);else{assert.equal((await detail(e)).effectiveVersionId,e.base);assert.equal((await detail(e)).availability,'ENDED')}
  assert.deepEqual(registrationRows(e),before);
  evidence.invariants.push({case:active,activityId:e.id,observedDataLockWaits:waiting,boundaryShiftWhileApprovalBlocked:true,expiryCommittedByBusiness:true,historyContainsExpired:true,pendingListRemoved:true,exactEqualityScope:'JUnit only; HTTP proves lock wait crossing, not exact same microsecond'});
 });
 await scenario('B24-06','已驳回/批准/失效重复请求及并发互斥决定',async()=>{
  for(const terminal of ['APPROVED','REJECTED','EXPIRED']){
   const e=await draft('B24重复-'+terminal);await submit(e);
   if(terminal==='EXPIRED'){sql('UPDATE activity_review_application SET expires_at=NOW(6) WHERE id='+e.application+';');await decide(e,'APPROVED',null,409)}
   else await decide(e,terminal,terminal==='REJECTED'?'需要修改':null);
   for(const next of ['APPROVED','REJECTED'])await unchanged(terminal+'不能被'+next+'覆盖',()=>decide(e,next,next==='REJECTED'?'重复请求':null,409));
   assert.equal(applicationState(e),terminal);
  }
  for(const firstDecision of ['APPROVED','REJECTED']){
   const e=await draft('B24并发决定-'+firstDecision);await submit(e);const lock=await hold(e.id);let results;
   try{const first=decide(e,firstDecision,firstDecision==='REJECTED'?'先到驳回':null,[200,409]);await waitForLocks(1);const second=decide(e,firstDecision==='APPROVED'?'REJECTED':'APPROVED',firstDecision==='APPROVED'?'后到驳回':null,[200,409]);await waitForLocks(2);await lock.release();results=await Promise.all([first,second])}finally{await lock.release()}
   assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);const winner=results[0].status===200?firstDecision:(firstDecision==='APPROVED'?'REJECTED':'APPROVED');assert.equal(applicationState(e),winner);
   assert.equal(sql('SELECT COUNT(*) FROM activity_review_application WHERE activity_id='+e.id+';'),'1');
   evidence.invariants.push({case:active,activityId:e.id,firstDecision,decisionStatuses:results.map(r=>r.status),finalDecision:applicationState(e)});
  }
 });
 await scenario('B24-07','报名截止后图文复审、搜索换版、禁止报名且原名单保留',async()=>{
  const e=await publish('B24截止后原标题');await bookRange(e,0,3);const before=registrationRows(e);
  sql('UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 1 SECOND WHERE id='+e.base+';');
  const d=await copy(e);await patch(d,{title:'B24截止后新标题',location:'截止后新地点',descriptionHtml:'<p><strong>截止后图文内容</strong></p>'});await submit(d);
  assert.equal((await detail(e)).effectiveVersionId,e.base);await decide(d);
  const after=await detail(e);assert.equal(after.effectiveVersionId,d.draft);assert.equal(after.availability,'CLOSED');assert.equal(after.title,'B24截止后新标题');assert.equal(after.location,'截止后新地点');
  const list=(await http('business','activities?keyword='+encodeURIComponent(after.title),null)).data;assert.ok(list.items.some(x=>x.id===e.id&&x.effectiveVersionId===d.draft));
  await unchanged('截止后仍禁止新增报名',()=>book(e,volunteers[3],409));assert.deepEqual(registrationRows(e),before);
  evidence.invariants.push({case:active,activityId:e.id,originalRows:before,allRegistrationRowsPreserved:true,availability:'CLOSED',publicListAndDetailUseCandidate:true});
 });
 await scenario('B24-08-AUTO','真实图片上传、历史总结、匿名公开读取和重启检查准备',async()=>{
  const e=await publish('B24历史图文总结');const form=new FormData();form.append('purpose','SUMMARY');form.append('file',new Blob([readFileSync(new URL('./fixtures/verification.png',import.meta.url))],{type:'image/png'}),'虚构总结.png');
  const image=(await http('business','files/activity-images',org,'POST',form,201)).data;
  await binary(image.readPath,null,401);
  sql('UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6)-INTERVAL 1 HOUR WHERE id='+e.base+';');
  const html='<p><strong>历史成果</strong></p><img src="'+image.readPath+'">';
  const saved=(await http('business','activities/'+e.id+'/summary',org,'PUT',{contentHtml:html})).data;assert.equal(saved.contentHtml,html.replace('</p><img','</p>\n<img'));assert.equal((await detail(e)).summaryHtml,saved.contentHtml);
  const imageSha=await binary(image.readPath,null,200);
  writeFileSync(resolve(dirname(configPath),'restart-check.json'),JSON.stringify({activityId:e.id,summaryHtml:saved.contentHtml,imagePath:image.readPath,imageSha256:imageSha})+'\n');
  evidence.invariants.push({case:active,activityId:e.id,summaryImage:image.readPath,imageSha256:imageSha,realMultipartUpload:true,browserFirstFileSelection:'NOT_RUN',nonAuthorHumanTrial:'NOT_RUN',restartResult:'See restart-verification.json'});
 });
 evidence.result='PASS'
}catch(error){
 evidence.failure={case:failedCase||active,message:String(error.message).replaceAll(cfg.TRIAL_PASSWORD,'[REDACTED]').replaceAll(cfg.DB_PASSWORD,'[REDACTED]')};process.exitCode=1
}finally{
 evidence.completedAt=new Date().toISOString();evidence.fixtureControls={onlyNewRandomDatabase:true,administratorRoleBootstrapSQL:true,verificationStatusOrProfilesChangedBySQL:false,expiryStatusChangedBySQL:false,timeBoundaries:'Only specific newly created test activity/version/application timestamp fields are shifted to server NOW(6); expiry status/decisions are changed by real application HTTP only. Exact equality is separately tested by JUnit.',concurrencyScope:'Functional correctness: 20 requests at most; not JMeter/performance or exhaustive scheduling.',requestBodiesOrTokensRecorded:false}
 const out=process.env.ISSUE24_ACCEPTANCE_EVIDENCE||resolve(dirname(configPath),'acceptance.json');mkdirSync(dirname(out),{recursive:true});writeFileSync(out,JSON.stringify(evidence,null,2)+'\n')
 console.log(JSON.stringify({result:evidence.result,sourceBaseCommit:evidence.sourceBaseCommit,requestCount:evidence.requestCount,caseCount:evidence.cases.length,invariantChecks:evidence.invariants.length,failed:evidence.failure||null}))
}
