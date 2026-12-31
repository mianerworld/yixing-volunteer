import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const CASES = Object.freeze(Object.fromEntries(['list','detail','dashboard'].flatMap(endpoint => [50,100].map(threads => [endpoint+'-'+threads,{endpoint,threads,role:endpoint==='dashboard'?'ORGANIZATION':'VOLUNTEER'}]))))
export const readJson = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
export const sha = value => crypto.createHash('sha256').update(value).digest('hex')
export const fileSha = file => sha(fs.readFileSync(file))
export const canonical = value => value === null || typeof value !== 'object' ? JSON.stringify(value) : Array.isArray(value) ? '['+value.map(canonical).join(',')+']' : '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}'
export const TOOL_FILES = ['plans/issue23.jmx','plans/assert-response.groovy','plans/mark-window.groovy','config/results.properties','scripts/lib.mjs','scripts/perf.mjs','scripts/Launch-JMeter.ps1']
export const toolHashes = () => Object.fromEntries(TOOL_FILES.map(f=>[f,fileSha(path.join(ROOT,f))]))
export function args(argv){ const out={};for(let i=0;i<argv.length;i++){assert.ok(argv[i].startsWith('--'),'Use named options');const k=argv[i].slice(2);assert.ok(!(k in out),'Duplicate option');out[k]=argv[i+1]&&!argv[i+1].startsWith('--')?argv[++i]:true}return out }
export function targetPath(endpoint,c){return endpoint==='list'?'/api/activities?page=1&pageSize=20':endpoint==='detail'?'/api/activities/'+c.expected.detail.id:'/api/statistics/dashboard?page=1&pageSize=20'}
export function protocol(c){return {baseUrl:c.baseUrl,isolatedDatabase:c.isolatedDatabase,environment:c.environment,timing:c.timing,expected:c.expected,datasetValidUntil:c.datasetValidUntil,jmeterVersion:c.jmeterVersion,actors:c.actors,accountModel:'one fixed VOLUNTEER for list/detail, one fixed ORGANIZATION for dashboard',metricWindow:'request-start cohort; complete elapsed; fixed seconds; nearest-rank P90',concurrencySampleMinimum:0.99,planSha256:toolHashes()} }
export function validateCampaign(c){
  assert.equal(c.repository,'mianerworld/yixing-volunteer')
  assert.equal(c.status,'READY_TO_FREEZE','Config is still PREPARATION_ONLY')
  assert.match(c.isolatedDatabase||'',/^yixing_perf_[A-Za-z0-9_]+_test$/,'Freeze the isolated performance database identity')
  for(const k of ['repoPath','baselineCommit','jmeterBin','jmeterVersion','dataSnapshotFile','datasetValidUntil']) assert.ok(typeof c[k]==='string'&&c[k].trim(),'Fill '+k)
  assert.match(c.baselineCommit,/^[a-f0-9]{40}$/)
  if(c.optimizedCommit!==null)assert.match(c.optimizedCommit,/^[a-f0-9]{40}$/)
  for(const v of Object.values(c.environment))assert.ok(v!==null&&v!==''&&!(typeof v==='object'&&Object.keys(v).length===0),'Complete environment inventory')
  for(const k of ['accounts','activities','publishedActivities','registrations','serviceRecords'])assert.ok(Number.isSafeInteger(c.environment.datasetCounts?.[k])&&c.environment.datasetCounts[k]>0,'Fill actual dataset count '+k)
  assert.ok(c.environment.datasetCounts.publishedActivities>=20,'At least one full list page is required')
  for(const k of ['authJarFile','businessJarFile']) assert.ok(typeof c.artifacts?.[k]==='string'&&fs.statSync(c.artifacts[k]).isFile(),'Fill built artifact '+k)
  assert.ok(fs.statSync(c.jmeterBin).isFile(),'JMeter is not installed/configured')
  assert.ok(fs.statSync(c.dataSnapshotFile).isFile(),'Provide a data-only isolated snapshot')
  assert.ok(Number.isSafeInteger(c.actors?.volunteerUserId)&&c.actors.volunteerUserId>0&&Number.isSafeInteger(c.actors?.organizationUserId)&&c.actors.organizationUserId>0,'Freeze the two test account IDs')
  const u=new URL(c.baseUrl);assert.ok(['127.0.0.1','localhost','[::1]'].includes(u.hostname),'Only local isolated targets are allowed');assert.ok(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==='/','Use only a local origin')
  for(const k of ['rampSeconds','warmupSeconds','measureSeconds','cooldownSeconds','tailSeconds','thinkMs','connectTimeoutMs','responseTimeoutMs'])assert.ok(Number.isSafeInteger(c.timing[k])&&c.timing[k]>=0,'Invalid timing '+k)
  assert.ok(c.timing.rampSeconds>=1&&c.timing.warmupSeconds>=1&&c.timing.measureSeconds>=30&&c.timing.cooldownSeconds>=30&&c.timing.responseTimeoutMs>0&&c.timing.connectTimeoutMs>0&&c.timing.tailSeconds>=Math.ceil(c.timing.responseTimeoutMs/1000)+5,'Freeze meaningful timing values')
  assert.ok(Date.parse(c.datasetValidUntil)>Date.now()+3600000,'Dataset/deadlines must stay stable for at least the next hour')
  assert.ok(Number.isSafeInteger(c.expected.listTotal)&&c.expected.listTotal>=20)
  assert.equal(c.expected.listIds.length,20,'Freeze the exact first page of 20 published IDs')
  assert.ok(c.expected.listIds.every(x=>Number.isSafeInteger(x)&&x>0)&&new Set(c.expected.listIds).size===20)
  for(const k of ['id','effectiveVersionId','remainingCapacity','registeredCount'])assert.ok(Number.isSafeInteger(c.expected.detail[k])&&c.expected.detail[k]>=0)
  assert.ok(c.expected.detail.id>0&&c.expected.detail.effectiveVersionId>0&&['OPEN','FULL','CLOSED','ONGOING','ENDED'].includes(c.expected.detail.availability))
  for(const k of ['totalMinutes','volunteerCount','participationCount','activityCount'])assert.ok(Number.isSafeInteger(c.expected.dashboard[k])&&c.expected.dashboard[k]>0,'Dashboard must contain real confirmed-service fixture data')
}
export function validateBody(envelope,endpoint,c){
  assert.equal(envelope.code,'OK');assert.ok(envelope.requestId);const d=envelope.data;assert.ok(d&&typeof d==='object')
  if(endpoint==='list'){assert.equal(d.page,1);assert.equal(d.pageSize,20);assert.equal(d.total,c.expected.listTotal);assert.deepEqual(d.items.map(x=>x.id),c.expected.listIds);assert.ok(d.items.every(x=>Number.isSafeInteger(x.effectiveVersionId)&&x.effectiveVersionId>0))}
  else if(endpoint==='detail'){for(const[k,v]of Object.entries(c.expected.detail))assert.equal(d[k],v);assert.ok(typeof d.descriptionHtml==='string'&&d.descriptionHtml.trim())}
  else {for(const[k,v]of Object.entries(c.expected.dashboard))assert.equal(d[k],v);assert.equal(d.details.page,1);assert.equal(d.details.pageSize,20);assert.ok(d.details.items.length>0)}
}
export function parseCsv(text){
 const rows=[];let row=[],cell='',quoted=false
 for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'&&text[i+1]==='"'){cell+='"';i++}else if(ch==='"')quoted=false;else cell+=ch}else if(ch==='"'){assert.equal(cell,'','Malformed CSV quote');quoted=true}else if(ch===','){row.push(cell);cell=''}else if(ch==='\n'){row.push(cell.replace(/\r$/,''));if(row.some(x=>x!==''))rows.push(row);row=[];cell=''}else cell+=ch}
 assert.ok(!quoted,'Unclosed CSV quote');if(cell||row.length){row.push(cell.replace(/\r$/,''));rows.push(row)}
 if(!rows.length)return[];const header=rows.shift();header[0]=header[0].replace(/^\uFEFF/,'');assert.equal(new Set(header).size,header.length,'Duplicate CSV header')
 return rows.map(r=>{assert.equal(r.length,header.length,'CSV column count mismatch');return Object.fromEntries(header.map((h,i)=>[h,r[i]]))})
}
export function metrics(rows,window,caseId){
 assert.ok(CASES[caseId],'Unknown scenario');const duration=(window.measureEndMs-window.measureStartMs)/1000;assert.ok(duration>0)
 const raw=rows.filter(r=>r.label==='API-'+caseId);assert.ok(raw.length,'No API samples; not a run')
 for(const r of raw){for(const k of ['timeStamp','elapsed','grpThreads'])assert.ok(r[k]!==''&&Number.isFinite(Number(r[k]))&&Number(r[k])>=0,'Missing/invalid JTL '+k);assert.ok(['true','false'].includes(r.success),'Invalid success flag');assert.ok(r.responseCode,'Missing response code')}
 const measured=raw.filter(r=>Number(r.timeStamp)>=window.measureStartMs&&Number(r.timeStamp)<window.measureEndMs);assert.ok(measured.length,'No measurement-window samples')
 const times=measured.map(r=>Number(r.elapsed)).sort((a,b)=>a-b),p90=times[Math.ceil(times.length*.9)-1]
 const errors=measured.filter(r=>r.success!=='true'||r.responseCode!=='200'||/BUSINESS_ASSERTION|FIXTURE_MISMATCH/.test(r.failureMessage||'')).length
 const assertions=measured.filter(r=>/BUSINESS_ASSERTION|FIXTURE_MISMATCH/.test(r.failureMessage||'')).length
 const shortfall=measured.filter(r=>Number(r.grpThreads)!==CASES[caseId].threads).length/measured.length
 const fixtureInvalid=measured.some(r=>['401','403','404'].includes(r.responseCode)||/FIXTURE_MISMATCH/.test(r.failureMessage||''))
 const covered=raw.reduce((m,r)=>Math.min(m,Number(r.timeStamp)),Infinity)<=window.measureStartMs&&raw.reduce((m,r)=>Math.max(m,Number(r.timeStamp)+Number(r.elapsed)),-Infinity)>=window.measureEndMs-1000
 const valid=!fixtureInvalid&&shortfall<=.01&&covered
 const p90Pass=p90<=2000,errorPass=errors*100<measured.length
 return {case:caseId,samples:measured.length,errors,assertionFailures:assertions,meanMs:times.reduce((a,b)=>a+b,0)/times.length,p90Ms:p90,tps:measured.length/duration,errorPercent:100*errors/measured.length,measureSeconds:duration,fixtureInvalid,concurrencyShortfallFraction:shortfall,fullWindowCovered:covered,scenarioValid:valid,p90Pass,errorPass,verdict:!valid?'INVALID':p90Pass&&errorPass?'PASS':'FAIL'}
}
export function compareSummaries(before,after){
 assert.equal(before.phase,'baseline');assert.equal(after.phase,'optimized');assert.equal(before.case,after.case)
 for(const k of ['protocolSha256','dataSha256','baselineCommit'])assert.equal(before[k],after[k],'Before/after mismatch: '+k)
 assert.ok(before.scenarioValid&&after.scenarioValid,'Invalid scenarios must be rerun')
 return {case:before.case,baselineVerdict:before.verdict,optimizedVerdict:after.verdict,delta:{meanMs:after.meanMs-before.meanMs,p90Ms:after.p90Ms-before.p90Ms,tps:after.tps-before.tps,errorPercent:after.errorPercent-before.errorPercent},improvedP90:after.p90Ms<before.p90Ms,note:'Negative latency/error deltas and positive TPS deltas are improvements; report regressions too.'}
}
export function formatCsv(rows){if(!rows.length)return '';const keys=Object.keys(rows[0]);const cell=v=>{const x=String(v??'');return /[",\r\n]/.test(x)?'"'+x.replaceAll('"','""')+'"':x};return [keys,...rows.map(r=>keys.map(k=>r[k]))].map(row=>row.map(cell).join(',')).join('\n')+'\n'}
