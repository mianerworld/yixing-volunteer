// Issue #18 acceptance on a fresh private loopback database; not a performance benchmark.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const configPath=process.env.ISSUE18_ACCEPTANCE_CONFIG
assert.ok(configPath,'Set ISSUE18_ACCEPTANCE_CONFIG to a private fresh-run configuration')
const cfg=JSON.parse(readFileSync(configPath,'utf8').replace(/^\uFEFF/,''))
assert.equal(cfg.DB_HOST,'127.0.0.1');assert.match(cfg.DB_USER,/^yi18_[a-f0-9]{8}$/)
assert.equal(cfg.DB_NAME,cfg.DB_USER+'_test')
const sourceRoot=resolve(dirname(fileURLToPath(import.meta.url)),'../../..')
const sha=text=>createHash('sha256').update(text).digest('hex')
const sql=input=>{try{return execFileSync(cfg.MYSQL_EXE,['--no-defaults','--host=127.0.0.1','--port='+cfg.DB_PORT,'--user='+cfg.DB_USER,'--database='+cfg.DB_NAME,'--default-character-set=utf8mb4','-N','-B'],{input:"SET time_zone='+08:00';\n"+input,encoding:'utf8',stdio:['pipe','pipe','pipe'],env:{...process.env,MYSQL_PWD:cfg.DB_PASSWORD}}).trim()}catch{throw Error('Acceptance fixture SQL failed; private input omitted')}}
const TABLES=['user_account','volunteer_profile','organization_profile','file_asset','activity','activity_version','activity_review_application','activity_image','registration','service_record']
const snapshot=()=>sha(TABLES.map(t=>t+'\n'+sql('SELECT * FROM '+t+' ORDER BY 1;')).join('\n'))
const evidence={testedAt:new Date().toISOString(),sourceBaseCommit:execFileSync('git',['-C',sourceRoot,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),mysqlVersion:sql('SELECT VERSION();'),jvmTimezone:process.env.ISSUE18_JVM_ZONE||'UTC',requestCount:0,checks:[],cases:[],invariants:[],result:'FAIL',scope:{formalRegistrationLoginVerification:true,handSignedTokens:false,performanceTest:false,browserRun:false,humanAcceptance:'NOT_COMPLETED',database:cfg.DB_NAME}}
evidence.sourceFilesSha256=Object.fromEntries(['backend/participation/src/main/java/cn/yixing/participation/activity/ActivityService.java','backend/participation/src/test/java/cn/yixing/participation/activity/ActivityServiceTest.java','backend/participation/src/test/java/cn/yixing/participation/activity/ActivityExpiryBoundaryTest.java','backend/participation/tests/issue18_acceptance_test.mjs','backend/participation/tests/issue18_acceptance_environment.mjs','backend/participation/tests/run_issue18_acceptance.mjs'].map(path=>[path,sha(readFileSync(resolve(sourceRoot,path)))]))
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
async function register(name,role){const username='i18_'+stamp+'_'+name;const row=(await http('auth','auth/register',null,'POST',{username,password:cfg.TRIAL_PASSWORD,role},201)).data;assert.equal(row.verificationStatus,'UNSUBMITTED');const item={id:Number(row.userId),username,role};users[name]=item;return item}
async function login(item){const data=(await http('auth','auth/login',null,'POST',{username:item.username,password:cfg.TRIAL_PASSWORD})).data;const claims=JSON.parse(Buffer.from(data.accessToken.split('.')[1],'base64url'));assert.equal(Number(claims.sub),item.id);assert.equal(claims.ver,0);assert.ok(!Object.hasOwn(claims,'tokenVersion'));return data.accessToken}
async function verifyUser(item,token){let fields;if(item.role==='ORGANIZATION'){const form=new FormData();form.append('file',new Blob([readFileSync(new URL('./fixtures/verification.png',import.meta.url))],{type:'image/png'}),'虚构验收证明.png');const proof=(await http('auth','files/proofs',token,'POST',form,201)).data;fields={organizationName:'虚构验收组织'+item.id,leaderName:'虚构负责人',proofId:proof.proofId}}else fields={realName:'虚构志愿者'+item.id,studentNumber:'I18-'+stamp+'-'+item.id};const pending=(await http('auth','users/me/verification',token,'POST',{revision:0,...fields},201)).data;assert.equal(pending.verificationStatus,'PENDING');const approved=(await http('auth','admin/users/'+item.id+'/verification',admin,'PATCH',{revision:pending.revision,decision:'APPROVED',reason:null})).data;assert.equal(approved.verificationStatus,'APPROVED')}
const day=sql("SELECT DATE_FORMAT(CURDATE()+INTERVAL 7 DAY,'%Y-%m-%d');")
const input={title:'虚构#18验收',category:'验收',location:'原地点',capacity:50,descriptionHtml:'<p>独立验收虚构活动</p>',registrationDeadline:day+'T08:00:00+08:00',startTime:day+'T09:00:00+08:00',endTime:day+'T11:00:00+08:00'}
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
 await scenario('I18-01','真实已认证组织建稿、仅管理员审核、首次驳回及修改重提',async()=>{
  await unchanged('未实名组织不能建稿',()=>http('business','activities',unverified,'POST',input,403))
  const e=await draft('首次驳回重提');await http('business','activities/'+e.id,null,'GET',undefined,404);await submit(e);await http('business','activities/'+e.id,null,'GET',undefined,404)
  await unchanged('普通志愿者不能审批',()=>decide(e,'APPROVED',null,403,volunteers[0].token))
  await unchanged('驳回必须提供原因',()=>decide(e,'REJECTED',' ',400))
  await decide(e,'REJECTED','请补充虚构介绍');assert.equal(applicationState(e),'REJECTED');await http('business','activities/'+e.id,null,'GET',undefined,404)
  const retry=(await http('business','activities/'+e.id+'/drafts',org,'POST',{sourceVersionId:e.draft,baseVersionId:null},201)).data;const next={id:e.id,base:null,draft:retry.draftVersionId,revision:retry.draftRevision};await patch(next,{descriptionHtml:'<p>补充后的虚构介绍</p>'});await submit(next);await decide(next);assert.equal((await detail(next)).effectiveVersionId,next.draft)
 })
 await scenario('I18-02','非法时间及名额拒绝、落库内容不变',async()=>{
  for(const bad of [{endTime:day+'T08:30:00+08:00'},{registrationDeadline:day+'T09:30:00+08:00'},{capacity:0},{capacity:-1}])await unchanged('非法新建'+Object.keys(bad)[0],()=>http('business','activities',org,'POST',{...input,...bad},400))
  const e=await publish('小于已报名名额');await bookRange(e,0,3);const d=await copy(e);await unchanged('名额2不能覆盖3人',()=>patch(d,{capacity:2},409))
  for(const bad of [{endTime:day+'T08:30:00+08:00'},{registrationDeadline:day+'T09:30:00+08:00'},{capacity:0}])await unchanged('非法草稿保存'+Object.keys(bad)[0],()=>patch(d,bad,400))
 })
 await scenario('I18-03','归属、唯一草稿/待审、原公开版、批准后报名保留',async()=>{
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
 await scenario('I18-04','已有3人，仅开始09:00改09:30被拒绝',()=>exactThreeTime('startTime'))
 await scenario('I18-05','另起相同初态，已有3人，仅结束11:00改11:30被拒绝',()=>exactThreeTime('endTime'))
 await scenario('I18-06','原50名额、30人申请降35，40人后审批409并可驳回',async()=>{
  const e=await publish('40人名额冲突');await bookRange(e,0,30);const d=await copy(e);await patch(d,{capacity:35});await submit(d);await bookRange(e,30,40)
  const rejected=await unchanged('40人审批降35不改变数据',()=>decide(d,'APPROVED',null,409));assert.equal(rejected.code,'CAPACITY_CONFLICT');assert.equal(rejected.data.registeredCount,40);assert.equal(rejected.data.remainingCapacity,10);assert.equal(applicationState(d),'PENDING');assert.deepEqual(counts(e),[40,40,40,50]);await decide(d,'REJECTED','最新人数超过候选名额');assert.equal(applicationState(d),'REJECTED')
  evidence.invariants.push({case:active,activityId:e.id,counts:[40,40,40,50],pendingAfter409:true,rejectionAfterConflict:true})
 })
 await scenario('I18-07','同活动审批/报名行锁：两种确定顺序及一次同时竞争',async()=>{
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
 await scenario('I18-08','首次截止：禁止迟送审、待审到期落EXPIRED且仍不公开',async()=>{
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
 await scenario('I18-09','复审按原版结束失效，较晚的候选结束不能延长公开版',async()=>{
  const e=await publish('原版结束复审失效');const d=await copy(e);await patch(d,{endTime:day+'T12:00:00+08:00'});const original=await detail(e);const sub=await submit(d);assert.equal(sub.expiresAt,original.endTime)
  sql('UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6) WHERE id='+e.base+' AND activity_id='+e.id+'; UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6)+INTERVAL 1 HOUR WHERE id='+d.draft+' AND activity_id='+e.id+'; UPDATE activity_review_application SET expires_at=(SELECT end_time FROM activity_version WHERE id='+e.base+') WHERE id='+d.application+';')
  const reg=registrationSha(e);await decide(d,'APPROVED',null,409);assert.equal(applicationState(d),'EXPIRED');const after=await detail(e);assert.equal(after.effectiveVersionId,e.base);assert.equal(after.availability,'ENDED');assert.equal(registrationSha(e),reg)
  await unchanged('原版结束后不能再建延后草稿',()=>http('business','activities/'+e.id+'/drafts',org,'POST',{sourceVersionId:e.base,baseVersionId:e.base},409))
  await unchanged('失效复审不能再次批准',()=>decide(d,'APPROVED',null,409));assert.equal((await http('business','admin/activity-review-applications/'+d.application,admin)).data.status,'EXPIRED')
  evidence.invariants.push({case:active,activityId:e.id,candidateEndsLater:true,originalPointerRetained:true,history:'EXPIRED'})
 })
 await scenario('I18-10','候选已结束但原版仍有效，审批失效且保留原版',async()=>{
  const e=await publish('候选独立过期');const d=await copy(e);await submit(d)
  sql('UPDATE activity_version SET registration_deadline=NOW(6)-INTERVAL 3 HOUR,start_time=NOW(6)-INTERVAL 2 HOUR,end_time=NOW(6) WHERE id='+d.draft+' AND activity_id='+e.id+';')
  await decide(d,'APPROVED',null,409);assert.equal(applicationState(d),'EXPIRED');const after=await detail(e);assert.equal(after.effectiveVersionId,e.base);assert.equal(after.endTime,input.endTime);assert.equal(after.availability,'OPEN')
  evidence.invariants.push({case:active,activityId:e.id,originalPointerRetained:true,history:'EXPIRED'})
 })
 await scenario('I18-11','错误候选、错误基线及重复审批409，不覆盖当前生效版',async()=>{
  const e=await publish('旧版本审批');const d=await copy(e);await patch(d,{location:'审核后地点'});await submit(d)
  await unchanged('错误候选版本不能审批',()=>decide(d,'APPROVED',null,409,admin,{candidateVersionId:d.draft+1000000}))
  await unchanged('错误基线不能审批',()=>decide(d,'APPROVED',null,409,admin,{baseVersionId:e.base+1000000}))
  await decide(d);const pointer=(await detail(e)).effectiveVersionId;assert.equal(pointer,d.draft)
  await unchanged('已批准重复审批',()=>decide(d,'APPROVED',null,409));assert.equal((await detail(e)).effectiveVersionId,pointer)
 })
 await scenario('I18-12','仅改地点时完整秒/微秒与原报名在复审后保持',async()=>{
  const raw=(await http('business','activities',org,'POST',{...input,title:'非零秒微秒复审',registrationDeadline:day+'T08:00:15.999999+08:00',startTime:day+'T09:00:30.123456+08:00',endTime:day+'T11:00:45.654321+08:00'},201)).data
  const first={id:raw.id,base:null,draft:raw.draftVersionId,revision:raw.draftRevision};await submit(first);await decide(first);const e={id:first.id,base:first.draft};await bookRange(e,0,3);const before=await detail(e),reg=registrationSha(e);const d=await copy(e)
  await patch(d,{location:'仅地点变化',registrationDeadline:before.registrationDeadline,startTime:before.startTime,endTime:before.endTime});await submit(d);await decide(d)
  const after=await detail(e);for(const key of ['registrationDeadline','startTime','endTime'])assert.equal(after[key],before[key]);assert.equal(after.registeredCount,3);assert.equal(registrationSha(e),reg)
  evidence.invariants.push({case:active,activityId:e.id,registeredCount:3,timestampsPreserved:['registrationDeadline','startTime','endTime'],precision:'microseconds',registrationRowsUnchanged:true})
 })
 evidence.result='PASS'
}catch(error){
 evidence.failure={case:failedCase||active,message:String(error.message).replaceAll(cfg.TRIAL_PASSWORD,'[REDACTED]').replaceAll(cfg.DB_PASSWORD,'[REDACTED]')};process.exitCode=1
}finally{
 evidence.completedAt=new Date().toISOString();evidence.fixtureControls={onlyNewRandomDatabase:true,administratorRoleBootstrapSQL:true,verificationStatusOrProfilesChangedBySQL:false,expiryStatusChangedBySQL:false,timeBoundaries:'Only specific newly created test activity/version/application timestamp fields are shifted to server NOW(6); expiry status/decisions are changed by real application HTTP only. Exact equality is separately tested by JUnit.',concurrencyScope:'Functional correctness: 20 requests at most; not JMeter/performance or exhaustive scheduling.',requestBodiesOrTokensRecorded:false}
 const out=process.env.ISSUE18_ACCEPTANCE_EVIDENCE||resolve(dirname(configPath),'acceptance.json');mkdirSync(dirname(out),{recursive:true});writeFileSync(out,JSON.stringify(evidence,null,2)+'\n')
 console.log(JSON.stringify({result:evidence.result,sourceBaseCommit:evidence.sourceBaseCommit,requestCount:evidence.requestCount,caseCount:evidence.cases.length,invariantChecks:evidence.invariants.length,failed:evidence.failure||null}))
}
