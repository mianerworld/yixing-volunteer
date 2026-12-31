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
// Digest semantics are split so a desensitized/parameterized tool rewrite
// does not masquerade as a measurement-protocol change:
// - measurementProtocol(): only parameters that can move the metrics
//   (cases/targets, timing, expected fixture, dataset counts, runtime
//   versions/flags/settings). Tool file hashes are NOT included.
// - toolSha256: digest of the per-file tool hashes, recorded separately.
// - legacyProtocol(): the historical definition (measurement fields plus
//   planSha256=toolHashes). Historical freezes/summaries keep their
//   original protocolSha256 values; they are never rewritten.
export const MEASUREMENT_PROTOCOL_VERSION='measurement-v1'
export const IMPACTFUL_TOOL_FILES=['plans/issue23.jmx','plans/assert-response.groovy','plans/mark-window.groovy','config/results.properties']
function normalizedEnvironment(e={}){
 const java=e.javaVersionAndFlags||{},mysql=e.mysqlVersionAndSettings||{},host=e.sutHostCpuMemory||{}
 const args=a=>(a||[]).map((v,i,all)=>all[i-1]==='-jar'?'JAR':String(v).replace(/--server\.port=\d+/,'--server.port=PORT'))
 return {host:{physicalMemoryBytes:host.physicalMemoryBytes??null,cpu:host.cpu??null,os:host.os??null},
  java:{version:java.version??null,jmeterGc:java.jmeterGc??null,jmeterHeap:java.jmeterHeap??null,businessArgs:args(java.businessArgs),authArgs:args(java.authArgs)},
  mysql:{version:mysql.version??null,settings:mysql.settings??null},datasetCounts:e.datasetCounts??null}
}
export function measurementProtocol(c){return {version:MEASUREMENT_PROTOCOL_VERSION,cases:Object.fromEntries(Object.entries(CASES).map(([id,v])=>[id,{...v,target:targetPath(v.endpoint,c)}])),timing:c.timing,expected:c.expected,jmeterVersion:c.jmeterVersion,environment:normalizedEnvironment(c.environment),accountModel:'one fixed VOLUNTEER for list/detail, one fixed ORGANIZATION for dashboard',metricWindow:'request-start cohort; complete elapsed; fixed seconds; nearest-rank P90',concurrencySampleMinimum:0.99}}
export const measurementProtocolSha256=c=>sha(canonical(measurementProtocol(c)))
export const toolSha256=(hashes=toolHashes())=>sha(canonical(hashes))
export function legacyProtocol(c,hashes=toolHashes()){return {baseUrl:c.baseUrl,isolatedDatabase:c.isolatedDatabase,environment:c.environment,timing:c.timing,expected:c.expected,datasetValidUntil:c.datasetValidUntil,jmeterVersion:c.jmeterVersion,actors:c.actors,accountModel:'one fixed VOLUNTEER for list/detail, one fixed ORGANIZATION for dashboard',metricWindow:'request-start cohort; complete elapsed; fixed seconds; nearest-rank P90',concurrencySampleMinimum:0.99,planSha256:hashes}}
export const protocol=measurementProtocol
export function freezeDigests(freezeDoc){
 const hashes=freezeDoc.toolHashes||{}
 return {protocolVersion:freezeDoc.protocolVersion||'legacy',protocolSha256:freezeDoc.protocolSha256,
  measurementProtocolSha256:freezeDoc.measurementProtocolSha256||(freezeDoc.config?measurementProtocolSha256(freezeDoc.config):null),
  historicalProtocolSha256:freezeDoc.historicalProtocolSha256||(freezeDoc.protocolVersion?null:freezeDoc.protocolSha256),
  toolSha256:freezeDoc.toolSha256||toolSha256(hashes),toolHashes:hashes}
}
export function refrozenFreeze(freezeDoc){
 const next=JSON.parse(JSON.stringify(freezeDoc))
 next.toolHashes=toolHashes();next.toolSha256=toolSha256(next.toolHashes)
 next.protocolVersion=MEASUREMENT_PROTOCOL_VERSION
 next.measurementProtocolSha256=measurementProtocolSha256(next.config)
 next.protocolSha256=next.measurementProtocolSha256
 next.historicalProtocolSha256=freezeDoc.historicalProtocolSha256||freezeDoc.protocolSha256
 next.refrozenAt=new Date().toISOString()
 next.refreezeNote='Current committed tools re-frozen for a new execution; historical freeze files are unchanged. protocolSha256 is now the measurement-only digest (measurement-v1, no tool hashes); tool identity is toolSha256/toolHashes; historicalProtocolSha256 preserves the original legacy digest.'
 return next
}
// Bind one summary to its own freeze before any cross-round equivalence
// judgement. Fields the summary actually carries must match the freeze;
// fields historical records genuinely lack (measurementProtocolSha256 /
// historicalProtocolSha256 / toolSha256 on legacy summaries) are skipped
// and reported as missing, never invented. The freeze itself is also
// checked for internal consistency (digests recomputed from its config
// and toolHashes), so a summary cannot be bound to a doctored freeze by
// editing only the summary side.
export function bindSummaryToFreeze(summary,freeze,side){
 if(!freeze)return {side,bound:false,checkedFields:[],missingFields:[],basis:'no freeze supplied for this side'}
 const digests=freezeDigests(freeze)
 if(freeze.config){
  const measurement=measurementProtocolSha256(freeze.config)
  if(freeze.measurementProtocolSha256)assert.equal(freeze.measurementProtocolSha256,measurement,side+' freeze measurementProtocolSha256 does not recompute from its config')
  if(freeze.protocolVersion===MEASUREMENT_PROTOCOL_VERSION)assert.equal(freeze.protocolSha256,measurement,side+' freeze protocolSha256 is not the measurement-v1 digest of its config')
  else if(freeze.protocolSha256)assert.equal(freeze.protocolSha256,sha(canonical(legacyProtocol(freeze.config,freeze.toolHashes||{}))),side+' freeze legacy protocolSha256 does not recompute from its config and toolHashes')
 }
 if(freeze.toolSha256&&freeze.toolHashes)assert.equal(toolSha256(freeze.toolHashes),freeze.toolSha256,side+' freeze toolSha256 does not recompute from its toolHashes')
 const expected={phase:freeze.phase,dataSha256:freeze.dataSha256,baselineCommit:freeze.baselineCommit,
  commit:freeze.commit,protocolSha256:freeze.protocolSha256,
  measurementProtocolSha256:digests.measurementProtocolSha256,
  historicalProtocolSha256:digests.historicalProtocolSha256,
  toolSha256:digests.toolSha256}
 const checkedFields=[],missingFields=[]
 for(const[k,want]of Object.entries(expected)){
  const got=summary?.[k]
  if(got===undefined||got===null){missingFields.push(k);continue}
  assert.equal(got,want,side+' summary '+k+' does not match its freeze (summary/freeze binding): summary='+got+' freeze='+want)
  checkedFields.push(k)
 }
 return {side,bound:true,checkedFields,missingFields,
  basis:'summary fields present on this side verified against its freeze; absent historical fields listed in missingFields'}
}
export function validateComparability(before,after,context={}){
 const bf=context.beforeFreeze,af=context.afterFreeze
 // Per-side binding first: a summary whose digests/data/commits do not
 // belong to the supplied freeze is refused even if the two summaries
 // agree with each other and the two freeze configs are equivalent.
 const summaryBinding=[bindSummaryToFreeze(before,bf,'baseline'),bindSummaryToFreeze(after,af,'optimized')]
 if(bf&&af){
  assert.equal(bf.dataSha256,af.dataSha256,'Before/after mismatch: freeze dataSha256')
  assert.equal(bf.baselineCommit,af.baselineCommit,'Before/after mismatch: freeze baselineCommit')
 }
 const beforeDigests=bf?freezeDigests(bf):null,afterDigests=af?freezeDigests(af):null
 let measurementEqual=false,basis=null
 if(bf&&af){
  // Parameter-by-parameter equivalence from the archived freeze configs;
  // the historical legacy digest is not decomposed or rewritten.
  assert.deepEqual(measurementProtocol(af.config),measurementProtocol(bf.config),'Before/after mismatch: measurement protocol parameters')
  measurementEqual=true;basis='measurement parameters extracted from both freeze configs compared field-by-field'
 }else if(before.measurementProtocolSha256&&after.measurementProtocolSha256){
  assert.equal(before.measurementProtocolSha256,after.measurementProtocolSha256,'Before/after mismatch: measurementProtocolSha256')
  measurementEqual=true;basis='measurementProtocolSha256 recorded on both summaries'
 }else if(before.protocolSha256&&before.protocolSha256===after.protocolSha256){
  measurementEqual=true;basis='legacy protocolSha256 identical on both summaries (historical pair)'
 }else assert.fail('Before/after mismatch: protocolSha256 (legacy digests differ and no freeze configs were supplied to compare measurement parameters; pass --baseline-freeze/--freeze)')
 let toolEquivalence={equivalent:true,basis:'tool hashes identical',differingFiles:[]}
 if(bf&&af){
  const differing=TOOL_FILES.filter(f=>bf.toolHashes?.[f]!==af.toolHashes?.[f])
  if(differing.length){
   const impactful=differing.filter(f=>IMPACTFUL_TOOL_FILES.includes(f))
   assert.deepEqual(impactful,[],'Before/after mismatch: metric-impacting tool files differ: '+impactful.join(', '))
   const declared=context.toolEquivalence
   assert.ok(declared?.equivalent===true,'Before/after mismatch: tool files differ ('+differing.join(', ')+') without a declared equivalence record')
   // Exact-hash check against the full compatibility record, not just
   // the file name: each differing file's before/after SHA-256 pair must
   // be the registered historical/current pair. An unregistered digest
   // combination is refused even if toolSha256 was recomputed to match.
   const recordTools=declared.tools||declared.record?.tools
   assert.ok(Array.isArray(recordTools),'Tool equivalence declaration must carry the full tool-compatibility record (tools with historical/current SHA-256), not only file names')
   const verified=[]
   for(const f of differing){
    const entry=recordTools.find(t=>t.file===f)
    assert.ok(entry,'Tool difference not declared equivalent: '+f)
    const beforeHash=bf.toolHashes?.[f],afterHash=af.toolHashes?.[f]
    const registered=(beforeHash===entry.historicalSha256&&afterHash===entry.currentSha256)||
      (beforeHash===entry.currentSha256&&afterHash===entry.historicalSha256)
    assert.ok(registered,'Tool hash combination not registered in tool-compatibility record: '+f+
     ' before='+beforeHash+' after='+afterHash+
     ' registered historical='+entry.historicalSha256+' current='+entry.currentSha256)
    verified.push({file:f,beforeSha256:beforeHash,afterSha256:afterHash,
     historicalSha256:entry.historicalSha256,currentSha256:entry.currentSha256})
   }
   toolEquivalence={equivalent:true,basis:declared.basis||'declared in tool-compatibility.json',differingFiles:differing,verifiedHashes:verified}
  }
 }
 return {measurementProtocolEqual:measurementEqual,measurementBasis:basis,summaryBinding,
  measurementProtocolSha256:afterDigests?.measurementProtocolSha256||after.measurementProtocolSha256||beforeDigests?.measurementProtocolSha256||before.measurementProtocolSha256||null,
  baselineProtocolSha256:before.protocolSha256,optimizedProtocolSha256:after.protocolSha256,
  baselineHistoricalProtocolSha256:beforeDigests?.historicalProtocolSha256||before.historicalProtocolSha256||before.protocolSha256,
  optimizedHistoricalProtocolSha256:afterDigests?.historicalProtocolSha256||after.historicalProtocolSha256||null,
  baselineToolSha256:beforeDigests?.toolSha256||before.toolSha256||null,
  optimizedToolSha256:afterDigests?.toolSha256||after.toolSha256||null,
  toolEquivalence}
}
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
export function compareSummaries(before,after,context={}){
 assert.equal(before.phase,'baseline');assert.equal(after.phase,'optimized');assert.equal(before.case,after.case)
 for(const k of ['dataSha256','baselineCommit'])assert.equal(before[k],after[k],'Before/after mismatch: '+k)
 const comparability=validateComparability(before,after,context)
 assert.ok(before.scenarioValid&&after.scenarioValid,'Invalid scenarios must be rerun')
 return {case:before.case,baselineVerdict:before.verdict,optimizedVerdict:after.verdict,comparability,delta:{meanMs:after.meanMs-before.meanMs,p90Ms:after.p90Ms-before.p90Ms,tps:after.tps-before.tps,errorPercent:after.errorPercent-before.errorPercent},improvedP90:after.p90Ms<before.p90Ms,note:'Negative latency/error deltas and positive TPS deltas are improvements; report regressions too.'}
}
export function formatCsv(rows){if(!rows.length)return '';const keys=Object.keys(rows[0]);const cell=v=>{const x=String(v??'');return /[",\r\n]/.test(x)?'"'+x.replaceAll('"','""')+'"':x};return [keys,...rows.map(r=>keys.map(k=>r[k]))].map(row=>row.map(cell).join(',')).join('\n')+'\n'}
