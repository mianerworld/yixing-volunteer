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
// Strict option parsing for entrypoints: unknown/duplicate options and a
// value after a boolean flag (e.g. `--execute false`, which would otherwise
// be a truthy string and start a real run) are refused.
export function parseOptions(argv,{booleans=[],values=[],positional=null}={}){
 const out={}
 for(let i=0;i<argv.length;i++){
  const a=argv[i]
  if(!a.startsWith('--')){assert.ok(positional,'Unexpected positional argument: '+a);assert.ok(!(positional in out),'Only one '+positional);out[positional]=a;continue}
  const k=a.slice(2)
  assert.ok(!(k in out),'Duplicate option --'+k)
  if(booleans.includes(k)){out[k]=true;continue}
  assert.ok(values.includes(k),'Unknown option --'+k)
  assert.ok(argv[i+1]&&!argv[i+1].startsWith('--'),'Option --'+k+' requires a value')
  out[k]=argv[++i]
 }
 return out
}
// Map a recorded author-machine archive path onto the receiver's archive
// copy. The marker must be a whole path segment and the mapped result must
// stay inside --archive-root (no `../` escape via a crafted manifest).
export function mapArchivePath(recorded,archiveRoot,root=ROOT){
 const norm=String(recorded).replace(/\\/g,'/')
 if(archiveRoot){
  for(const marker of ['yixing-issue23-prep/','yixing-issue23-optimization/']){
   let at=norm.indexOf('/'+marker)
   const rest=at>=0?norm.slice(at+marker.length+1):norm.startsWith(marker)?norm.slice(marker.length):null
   if(rest!==null){
    const mapped=path.resolve(archiveRoot,...rest.split('/'))
    assert.ok(mapped===path.resolve(archiveRoot)||mapped.startsWith(path.resolve(archiveRoot)+path.sep),
     'Archive path escapes --archive-root: '+recorded)
    return mapped
   }
  }
 }
 return path.isAbsolute(recorded)?recorded:path.join(root,recorded)
}
export const isHex=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(v)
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
 const load=e.loadGeneratorCpuMemory||{}
 return {host:{physicalMemoryBytes:host.physicalMemoryBytes??null,cpu:host.cpu??null,os:host.os??null,topology:host.topology??null},
  loadGenerator:{physicalMemoryBytes:load.physicalMemoryBytes??null,cpu:load.cpu??null,os:load.os??null,topology:load.topology??null},
  java:{version:java.version??null,jmeterGc:java.jmeterGc??null,jmeterHeap:java.jmeterHeap??null,businessArgs:args(java.businessArgs),authArgs:args(java.authArgs)},
  mysql:{version:mysql.version??null,settings:mysql.settings??null},
  connectionPoolSettings:e.connectionPoolSettings??null,datasetCounts:e.datasetCounts??null}
}
export function measurementProtocol(c){return {version:MEASUREMENT_PROTOCOL_VERSION,cases:Object.fromEntries(Object.entries(CASES).map(([id,v])=>[id,{...v,target:targetPath(v.endpoint,c)}])),timing:c.timing,expected:c.expected,jmeterVersion:c.jmeterVersion,baseUrl:c.baseUrl??null,isolatedDatabase:c.isolatedDatabase??null,actors:c.actors??null,environment:normalizedEnvironment(c.environment),accountModel:'one fixed VOLUNTEER for list/detail, one fixed ORGANIZATION for dashboard',metricWindow:'request-start cohort; complete elapsed; fixed seconds; nearest-rank P90',concurrencySampleMinimum:0.99}}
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
// Structural validation of a freeze document. A self-consistent digest
// over an empty/partial config must not pass as a frozen protocol: the
// config must carry the full timing/fixture/actor/environment identity and
// toolHashes must cover exactly the frozen tool set.
export function validateFreezeShape(freeze,side){
 assert.ok(freeze&&typeof freeze==='object',side+' freeze is required')
 assert.equal(freeze.status,'FROZEN',side+' freeze status must be FROZEN')
 assert.ok(['baseline','optimized'].includes(freeze.phase),side+' freeze phase invalid')
 assert.ok(isHex(freeze.commit,40)&&isHex(freeze.baselineCommit,40),side+' freeze commits must be full SHA-1')
 assert.ok(isHex(freeze.dataSha256,64)&&isHex(freeze.protocolSha256,64),side+' freeze digests must be SHA-256')
 for(const k of ['measurementProtocolSha256','historicalProtocolSha256','toolSha256'])
  if(freeze[k]!=null)assert.ok(isHex(freeze[k],64),side+' freeze '+k+' must be SHA-256')
 const c=freeze.config
 assert.ok(c&&typeof c==='object',side+' freeze config is required')
 assert.equal(c.baselineCommit,freeze.baselineCommit,side+' freeze config baselineCommit mismatch')
 assert.ok(typeof c.baseUrl==='string'&&typeof c.isolatedDatabase==='string'&&typeof c.jmeterVersion==='string',side+' freeze config identity incomplete')
 const u=new URL(c.baseUrl);assert.ok(['127.0.0.1','localhost','[::1]'].includes(u.hostname),side+' freeze baseUrl must be loopback')
 for(const k of ['rampSeconds','warmupSeconds','measureSeconds','cooldownSeconds','tailSeconds','thinkMs','connectTimeoutMs','responseTimeoutMs'])
  assert.ok(Number.isSafeInteger(c.timing?.[k])&&c.timing[k]>=0,side+' freeze timing.'+k+' invalid')
 assert.ok(c.timing.measureSeconds>=30&&c.timing.warmupSeconds>=1&&c.timing.rampSeconds>=1,side+' freeze timing too short to be the frozen protocol')
 assert.ok(Number.isSafeInteger(c.expected?.listTotal)&&Array.isArray(c.expected?.listIds)&&c.expected.listIds.length===20,side+' freeze expected list fixture incomplete')
 assert.ok(Number.isSafeInteger(c.expected?.detail?.id)&&c.expected.detail.id>0,side+' freeze expected detail fixture incomplete')
 assert.ok(Number.isSafeInteger(c.actors?.volunteerUserId)&&c.actors.volunteerUserId>0&&Number.isSafeInteger(c.actors?.organizationUserId)&&c.actors.organizationUserId>0,side+' freeze actors incomplete')
 for(const k of ['accounts','activities','publishedActivities','registrations','serviceRecords'])
  assert.ok(Number.isSafeInteger(c.environment?.datasetCounts?.[k])&&c.environment.datasetCounts[k]>0,side+' freeze datasetCounts.'+k+' invalid')
 assert.ok(freeze.toolHashes&&typeof freeze.toolHashes==='object',side+' freeze toolHashes required')
 assert.deepEqual(Object.keys(freeze.toolHashes).sort(),[...TOOL_FILES].sort(),side+' freeze toolHashes must cover exactly the frozen tool set (no missing/extra files)')
 for(const f of TOOL_FILES)assert.ok(isHex(freeze.toolHashes[f],64),side+' freeze toolHashes['+f+'] must be SHA-256')
 return freeze
}
// Internal consistency of one summary's metrics and verdict. A summary is
// evidence: tampered mean/P90/errors/samples or a verdict that does not
// follow from P90/error/validity must be refused even when its digests
// bind to a freeze. With a freeze, the measurement window and actor must
// also be the frozen ones (a shortened cherry-picked window is refused).
export function validateSummary(summary,freeze=null){
 const s=summary
 assert.ok(s&&typeof s==='object','summary is required')
 assert.ok(CASES[s.case],'summary case unknown: '+s.case)
 assert.ok(['baseline','optimized'].includes(s.phase),'summary phase invalid')
 assert.equal(s.role,CASES[s.case].role,'summary role does not match case '+s.case)
 assert.ok(Number.isSafeInteger(s.actorId)&&s.actorId>0,'summary actorId invalid')
 assert.ok(Number.isSafeInteger(s.samples)&&s.samples>0,'summary samples invalid')
 for(const k of ['errors','assertionFailures'])assert.ok(Number.isSafeInteger(s[k])&&s[k]>=0&&s[k]<=s.samples,'summary '+k+' invalid')
 assert.ok(s.assertionFailures<=s.errors,'summary assertionFailures exceeds errors')
 for(const k of ['meanMs','p90Ms','tps','errorPercent','measureSeconds','concurrencyShortfallFraction'])
  assert.ok(typeof s[k]==='number'&&Number.isFinite(s[k]),'summary '+k+' must be a finite number')
 assert.ok(s.meanMs>=0&&s.p90Ms>=0&&s.tps>=0&&s.errorPercent>=0&&s.errorPercent<=100&&s.measureSeconds>0,'summary metric out of range')
 assert.ok(s.concurrencyShortfallFraction>=0&&s.concurrencyShortfallFraction<=1,'summary concurrencyShortfallFraction out of range')
 const close=(a,b,label)=>assert.ok(Math.abs(a-b)<=1e-6*Math.max(1,Math.abs(b)),'summary '+label+' inconsistent: '+a+' vs recomputed '+b)
 close(s.tps,s.samples/s.measureSeconds,'tps')
 close(s.errorPercent,100*s.errors/s.samples,'errorPercent')
 for(const k of ['fixtureInvalid','fullWindowCovered','scenarioValid','p90Pass','errorPass'])
  assert.equal(typeof s[k],'boolean','summary '+k+' must be boolean')
 assert.equal(s.p90Pass,s.p90Ms<=2000,'summary p90Pass does not follow from p90Ms')
 assert.equal(s.errorPass,s.errors*100<s.samples,'summary errorPass does not follow from errors/samples')
 assert.equal(s.scenarioValid,!s.fixtureInvalid&&s.concurrencyShortfallFraction<=0.01&&s.fullWindowCovered&&s.samples>=CASES[s.case].threads,
  'summary scenarioValid does not follow from fixture/concurrency/coverage/sample-count flags')
 assert.equal(s.verdict,!s.scenarioValid?'INVALID':s.p90Pass&&s.errorPass?'PASS':'FAIL',
  'summary verdict does not follow from validity/P90/error判定')
 assert.ok(isHex(s.commit,40)&&isHex(s.baselineCommit,40),'summary commits must be full SHA-1')
 assert.ok(isHex(s.dataSha256,64)&&isHex(s.protocolSha256,64),'summary data/protocol digests must be SHA-256')
 for(const k of ['measurementProtocolSha256','historicalProtocolSha256','toolSha256'])
  if(s[k]!=null)assert.ok(isHex(s[k],64),'summary '+k+' must be SHA-256')
 if(s.phase==='baseline')assert.equal(s.commit,s.baselineCommit,'baseline summary commit must be the baseline commit')
 else assert.notEqual(s.commit,s.baselineCommit,'optimized summary commit must differ from baseline commit')
 if(freeze){
  assert.equal(s.measureSeconds,freeze.config.timing.measureSeconds,
   'summary measureSeconds does not match frozen measurement window')
  const expectedActor=s.role==='ORGANIZATION'?freeze.config.actors.organizationUserId:freeze.config.actors.volunteerUserId
  assert.equal(s.actorId,expectedActor,'summary actorId is not the frozen actor for its role')
 }
 return s
}
// Anchor a tool-compatibility record to the repository itself: registered
// current hashes must be the actual committed files and registered
// historical hashes must be the committed historical freeze values, so a
// tampered record cannot register an arbitrary hash pair as "equivalent".
export function validateCompatibilityRecord(record){
 assert.ok(record&&Array.isArray(record.tools),'tool-compatibility record must carry tools[]')
 const seen=new Set()
 const baselineFreeze=readJson(path.join(ROOT,'freeze-baseline.json'))
 if(record.historicalProtocolSha256!=null)
  assert.equal(record.historicalProtocolSha256,baselineFreeze.protocolSha256,'tool-compatibility historicalProtocolSha256 does not match committed baseline freeze')
 if(record.dataSha256!=null)
  assert.equal(record.dataSha256,baselineFreeze.dataSha256,'tool-compatibility dataSha256 does not match committed baseline freeze')
 for(const entry of record.tools){
  assert.ok(entry&&typeof entry.file==='string'&&!entry.file.includes('..'),'tool-compatibility entry file invalid')
  assert.ok(!seen.has(entry.file),'tool-compatibility duplicate entry: '+entry.file);seen.add(entry.file)
  const actual=path.join(ROOT,entry.file)
  assert.ok(fs.existsSync(actual),'tool-compatibility entry file not in repository: '+entry.file)
  if(entry.currentSha256!=null)assert.equal(entry.currentSha256,fileSha(actual),
   'tool-compatibility currentSha256 is not the committed file hash: '+entry.file)
  if(TOOL_FILES.includes(entry.file))
   assert.equal(entry.historicalSha256,baselineFreeze.toolHashes[entry.file],
    'tool-compatibility historicalSha256 is not the committed historical freeze hash: '+entry.file)
  else assert.equal(entry.historicalSha256??null,null,
   'tool-compatibility historicalSha256 must be null for non-frozen tool: '+entry.file)
 }
 return record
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
 assert.ok(freeze,side+' freeze is required: summaries are never compared unbound to a freeze')
 validateFreezeShape(freeze,side)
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
 // Core identity fields are present on every real summary (historical
 // included); stripping/nulling them must not turn binding into a no-op.
 // Only measurement/historical/tool digests may be absent on legacy records.
 const coreFields=['phase','dataSha256','baselineCommit','commit','protocolSha256']
 for(const[k,want]of Object.entries(expected)){
  const got=summary?.[k]
  if(got===undefined||got===null){
   assert.ok(!coreFields.includes(k),side+' summary core field '+k+' is missing (summary/freeze binding)')
   missingFields.push(k);continue}
  assert.equal(got,want,side+' summary '+k+' does not match its freeze (summary/freeze binding): summary='+got+' freeze='+want)
  checkedFields.push(k)
 }
 return {side,bound:true,checkedFields,missingFields,
  basis:'summary fields present on this side verified against its freeze; absent historical fields listed in missingFields'}
}
export function validateComparability(before,after,context={}){
 const bf=context.beforeFreeze,af=context.afterFreeze
 assert.ok(bf&&af,'Both baseline and optimized freezes are required: unbound summaries with merely equal digest strings are never accepted as comparable')
 // Per-side binding first: a summary whose digests/data/commits do not
 // belong to the supplied freeze is refused even if the two summaries
 // agree with each other and the two freeze configs are equivalent.
 const summaryBinding=[bindSummaryToFreeze(before,bf,'baseline'),bindSummaryToFreeze(after,af,'optimized')]
 assert.equal(bf.dataSha256,af.dataSha256,'Before/after mismatch: freeze dataSha256')
 assert.equal(bf.baselineCommit,af.baselineCommit,'Before/after mismatch: freeze baselineCommit')
 assert.equal(bf.phase,'baseline','beforeFreeze phase must be baseline')
 assert.equal(af.phase,'optimized','afterFreeze phase must be optimized')
 const beforeDigests=freezeDigests(bf),afterDigests=freezeDigests(af)
 // Parameter-by-parameter equivalence from the archived freeze configs;
 // the historical legacy digest is not decomposed or rewritten.
 assert.deepEqual(measurementProtocol(af.config),measurementProtocol(bf.config),'Before/after mismatch: measurement protocol parameters')
 const measurementEqual=true,basis='measurement parameters extracted from both freeze configs compared field-by-field'
 let toolEquivalence={equivalent:true,basis:'tool hashes identical',differingFiles:[]}
 {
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
   validateCompatibilityRecord(declared.record||declared)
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
 for(const r of raw){for(const k of ['timeStamp','elapsed','grpThreads'])assert.ok(/^\d+$/.test(String(r[k]??'')),'Missing/invalid JTL '+k+' (integer expected): '+r[k]);assert.ok(['true','false'].includes(r.success),'Invalid success flag');assert.ok(r.responseCode,'Missing response code')}
 const measured=raw.filter(r=>Number(r.timeStamp)>=window.measureStartMs&&Number(r.timeStamp)<window.measureEndMs);assert.ok(measured.length,'No measurement-window samples')
 const times=measured.map(r=>Number(r.elapsed)).sort((a,b)=>a-b),p90=times[Math.ceil(times.length*.9)-1]
 const errors=measured.filter(r=>r.success!=='true'||r.responseCode!=='200'||/BUSINESS_ASSERTION|FIXTURE_MISMATCH/.test(r.failureMessage||'')).length
 const assertions=measured.filter(r=>/BUSINESS_ASSERTION|FIXTURE_MISMATCH/.test(r.failureMessage||'')).length
 const shortfall=measured.filter(r=>Number(r.grpThreads)!==CASES[caseId].threads).length/measured.length
 const fixtureInvalid=measured.some(r=>['401','403','404'].includes(r.responseCode)||/FIXTURE_MISMATCH/.test(r.failureMessage||''))
 // Coverage means load actually ran through warmup into the window and
 // into the tail, not one stray early row plus one late row.
 const covered=raw.some(r=>Number(r.timeStamp)>=window.measureStartMs-10000&&Number(r.timeStamp)<window.measureStartMs)
  &&raw.some(r=>Number(r.timeStamp)>=window.measureEndMs&&Number(r.timeStamp)<window.measureEndMs+15000)
  &&measured.some(r=>Number(r.timeStamp)<window.measureStartMs+5000)
  &&measured.some(r=>Number(r.timeStamp)>=window.measureEndMs-5000)
 // Every frozen thread must contribute measured samples; a handful of
 // fast samples is not a 50/100-concurrency measurement.
 const enoughSamples=measured.length>=CASES[caseId].threads
 const threadNames=measured.map(r=>r.threadName).filter(x=>x!==undefined&&x!=='')
 if(threadNames.length)assert.ok(threadNames.length===measured.length&&new Set(threadNames).size===CASES[caseId].threads,
  'Measured samples do not come from exactly the frozen thread count')
 const valid=!fixtureInvalid&&shortfall<=.01&&covered&&enoughSamples
 const p90Pass=p90<=2000,errorPass=errors*100<measured.length
 return {case:caseId,samples:measured.length,errors,assertionFailures:assertions,meanMs:times.reduce((a,b)=>a+b,0)/times.length,p90Ms:p90,tps:measured.length/duration,errorPercent:100*errors/measured.length,measureSeconds:duration,fixtureInvalid,concurrencyShortfallFraction:shortfall,fullWindowCovered:covered,scenarioValid:valid,p90Pass,errorPass,verdict:!valid?'INVALID':p90Pass&&errorPass?'PASS':'FAIL'}
}
export function compareSummaries(before,after,context={}){
 assert.equal(before.phase,'baseline');assert.equal(after.phase,'optimized');assert.equal(before.case,after.case)
 for(const k of ['dataSha256','baselineCommit'])assert.equal(before[k],after[k],'Before/after mismatch: '+k)
 assert.equal(before.actorId,after.actorId,'Before/after mismatch: actorId')
 assert.equal(before.role,after.role,'Before/after mismatch: role')
 const comparability=validateComparability(before,after,context)
 validateSummary(before,context.beforeFreeze)
 validateSummary(after,context.afterFreeze)
 assert.ok(before.scenarioValid&&after.scenarioValid,'Invalid scenarios must be rerun')
 return {case:before.case,baselineVerdict:before.verdict,optimizedVerdict:after.verdict,comparability,delta:{meanMs:after.meanMs-before.meanMs,p90Ms:after.p90Ms-before.p90Ms,tps:after.tps-before.tps,errorPercent:after.errorPercent-before.errorPercent},improvedP90:after.p90Ms<before.p90Ms,note:'Negative latency/error deltas and positive TPS deltas are improvements; report regressions too.'}
}
export function formatCsv(rows){if(!rows.length)return '';const keys=Object.keys(rows[0]);const cell=v=>{const x=String(v??'');return /[",\r\n]/.test(x)?'"'+x.replaceAll('"','""')+'"':x};return [keys,...rows.map(r=>keys.map(k=>r[k]))].map(row=>row.map(cell).join(',')).join('\n')+'\n'}
