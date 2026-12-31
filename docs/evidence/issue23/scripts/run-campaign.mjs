// Six-case optimized campaign orchestrator for Issue #23.
//
// Clean checkout: running without --execute is a dry run that only resolves
// and reports paths/prerequisites; it starts no service and sends no load.
// Real run (after restoring the frozen snapshot into an isolated local lab,
// starting the frozen services, and filling the uncommitted local config):
//   node docs/evidence/issue23/scripts/run-campaign.mjs --execute \
//     [--root <evidence-dir>] [--engine <dir>] [--freeze <file>] \
//     [--baseline-freeze <file>] [--baseline-results <dir>] \
//     [--manifest <file>] [--out <campaign-dir>] [--local-config <file>] \
//     [--mode historical-verify|refreeze] [--archive-root <dir>] \
//     [--refreeze-out <file>]
// Tool compatibility (see ../tool-compatibility.json): the committed
// scripts were desensitized/parameterized after the historical freeze, so
// scripts/perf.mjs no longer hashes to the frozen value. Two explicit
// modes replace asserting current scripts against the historical freeze:
//   historical-verify (dry-run default): verify the archived originals
//     against the historical manifest/freeze hashes. --archive-root maps
//     the manifest's author-machine absolute paths onto the receiver's
//     copy of the archive (the directory that contains claude-run/ and
//     results/, i.e. the former yixing-issue23-prep contents).
//   refreeze (required for --execute): re-freeze the CURRENT tools into a
//     new freeze file (--refreeze-out in dry-run writes it; --execute
//     requires --freeze to already match the current tool hashes).
// Digest split: protocolSha256 in a refrozen freeze is the measurement-only
// digest (measurement-v1); tool identity is toolSha256/toolHashes and the
// historical legacy digest is preserved as historicalProtocolSha256, so a
// refrozen optimized round can be compared with the historical baseline by
// field-by-field measurement-parameter equivalence (see lib.mjs).
// Defaults are relative to this evidence directory. Credentials, account
// names, the lab directory and the dataset freeze file come from
// config/campaign.local.json (git-ignored; see campaign.local.template.json)
// or YIXING_PERF_LOCAL_CONFIG. Nothing machine-specific is baked in.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { sql, sha, verifySignatures, loadLocalConfig, requireFields, labDir, localConfigPath, EVIDENCE_ROOT } from './lab/lib.mjs'
import { readJson, fileSha, toolHashes, validateBody, compareSummaries, validateComparability, validateSummary, validateFreezeShape, bindSummaryToFreeze, mapArchivePath, parseOptions, refrozenFreeze, measurementProtocolSha256, toolSha256, freezeDigests, CASES } from './lib.mjs'

process.on('uncaughtException', e => { console.error(e.message); process.exit(1) })
const opt = parseOptions(process.argv.slice(2), {
  booleans: ['execute'],
  values: ['root', 'engine', 'freeze', 'baseline-freeze', 'baseline-results',
    'manifest', 'out', 'local-config', 'mode', 'archive-root', 'refreeze-out']
})
const ROOT = path.resolve(opt.root || process.env.YIXING_PERF_ROOT || EVIDENCE_ROOT)
const ENGINE = path.resolve(opt.engine || ROOT)
const freezePath = path.resolve(opt.freeze || path.join(ENGINE, 'freeze-optimized.json'))
const baselineFreezePath = path.resolve(opt['baseline-freeze'] || path.join(ROOT, 'freeze-baseline.json'))
const baselineResults = path.resolve(opt['baseline-results'] || process.env.YIXING_PERF_BASELINE_RESULTS || path.join(ROOT, 'results'))
const manifestPath = path.resolve(opt.manifest || path.join(ROOT, 'results', 'original-results-manifest.json'))
const OUT = path.resolve(opt.out || path.join(ROOT, 'campaigns', new Date().toISOString().replace(/[:.]/g, '-')))
const cases = ['list-50', 'list-100', 'detail-50', 'detail-100', 'dashboard-50', 'dashboard-100']

const mode = opt.mode || (opt.execute ? 'refreeze' : 'historical-verify')
assert.ok(['historical-verify', 'refreeze'].includes(mode), '--mode must be historical-verify or refreeze')
const archiveRoot = opt['archive-root'] ? path.resolve(opt['archive-root']) : null
function toolCompatibility(freezeDoc) {
  const current = toolHashes()
  const files = Object.entries(freezeDoc.toolHashes).map(([file, historicalSha256]) => ({
    file, historicalSha256, currentSha256: current[file] || null,
    match: current[file] === historicalSha256
  }))
  return { files, allMatch: files.every(f => f.match),
    mismatched: files.filter(f => !f.match).map(f => f.file) }
}
function manifestPrecheck() {
  if (!fs.existsSync(manifestPath)) return { manifestPresent: false }
  const entries = readJson(manifestPath)
  let present = 0, hashMatch = 0; const missing = [], mismatch = []
  for (const f of entries) {
    const file = mapArchivePath(f.Path, archiveRoot, ROOT)
    if (!fs.existsSync(file)) { if (missing.length < 5) missing.push(f.Path); continue }
    present++
    if (fileSha(file).toUpperCase() === f.Hash) hashMatch++
    else if (mismatch.length < 5) mismatch.push(f.Path)
  }
  return { manifestPresent: true, entries: entries.length, present, hashMatch,
    missingCount: entries.length - present, mismatchCount: present - hashMatch,
    missingSample: missing, mismatchSample: mismatch,
    archiveRoot, pathMapping: archiveRoot
      ? 'recorded author paths mapped by stripping through yixing-issue23-prep/ (or yixing-issue23-optimization/) onto --archive-root'
      : 'no --archive-root: recorded author absolute paths used as-is (only resolvable on the author machine)' }
}
function toolEquivalenceDecl() {
  const tcPath = path.join(ROOT, 'tool-compatibility.json')
  return fs.existsSync(tcPath)
    ? { ...readJson(tcPath), equivalent: true, basis: 'declared in tool-compatibility.json (metric-impacting plan/Groovy/results files unchanged; differing tool hashes verified exactly against the record)' }
    : undefined
}
// Selected-baseline digest precheck: every case must already have exactly
// one baseline summary whose data/baseline-commit/measurement digest is
// compatible with the freeze about to run. Checked before any service
// login or JMeter request so an incomparable baseline fails immediately,
// not after the first case has run.
function baselineSummaryPrecheck(freezeDoc, baseDoc) {
  const measurement = freezeDoc ? measurementProtocolSha256(freezeDoc.config) : null
  return cases.map(caseId => {
    const dirs = fs.existsSync(baselineResults)
      ? fs.readdirSync(baselineResults).filter(d => d.endsWith('-baseline-' + caseId) && fs.existsSync(path.join(baselineResults, d, 'summary.json')))
      : []
    if (dirs.length !== 1) return { case: caseId, present: false, dirs: dirs.length }
    const s = readJson(path.join(baselineResults, dirs[0], 'summary.json'))
    let bindingError = null
    try {
      assert.equal(s.case, caseId, 'summary case mismatch')
      bindSummaryToFreeze(s, baseDoc, 'baseline')
      validateSummary(s, baseDoc)
    } catch (e) { bindingError = e.message }
    const expectedActor = CASES[caseId].role === 'ORGANIZATION'
      ? baseDoc?.config?.actors?.organizationUserId : baseDoc?.config?.actors?.volunteerUserId
    return { case: caseId, present: true, dir: dirs[0], phase: s.phase,
      dataSha256Match: s.dataSha256 === freezeDoc?.dataSha256,
      baselineCommitMatch: s.baselineCommit === freezeDoc?.baselineCommit,
      measurementDigestMatch: s.measurementProtocolSha256 ? s.measurementProtocolSha256 === measurement : null,
      legacyProtocolSha256: s.protocolSha256 || null,
      actorMatch: expectedActor == null ? null : s.actorId === expectedActor,
      roleMatch: s.role === CASES[caseId].role, scenarioValid: s.scenarioValid === true,
      bindingValid: bindingError === null, bindingError }
  })
}
function assertBaselineComparable(freezeDoc, baseDoc) {
  assert.equal(freezeDoc.dataSha256, baseDoc.dataSha256, 'Before/after mismatch: dataSha256')
  assert.equal(freezeDoc.baselineCommit, baseDoc.baselineCommit, 'Before/after mismatch: baselineCommit')
  // Field-by-field measurement-parameter equivalence + metric-impacting
  // tool files unchanged + declared equivalence for the rest. The legacy
  // digest equality requirement is NOT dropped: differing legacy digests
  // are only accepted through this parameter-level proof, with both real
  // digests retained in the returned record.
  const identity = f => ({ phase: f.phase, commit: f.commit, baselineCommit: f.baselineCommit,
    dataSha256: f.dataSha256, protocolSha256: f.protocolSha256,
    measurementProtocolSha256: f.measurementProtocolSha256 || null,
    historicalProtocolSha256: f.historicalProtocolSha256 || null,
    toolSha256: f.toolSha256 || null })
  const comparability = validateComparability(identity(baseDoc), identity(freezeDoc),
    { beforeFreeze: baseDoc, afterFreeze: freezeDoc, toolEquivalence: toolEquivalenceDecl() })
  for (const b of baselineSummaryPrecheck(freezeDoc, baseDoc)) {
    assert.ok(b.present, 'Baseline summary missing/duplicated for ' + b.case + ' under ' + baselineResults + ' (pass --baseline-results); refusing to start load against an unchecked baseline')
    assert.equal(b.phase, 'baseline', 'Baseline summary phase mismatch: ' + b.case)
    assert.ok(b.dataSha256Match && b.baselineCommitMatch, 'Baseline summary data/commit mismatch: ' + b.case)
    assert.ok(b.measurementDigestMatch !== false, 'Baseline summary measurement digest mismatch: ' + b.case)
    assert.ok(b.actorMatch !== false && b.roleMatch && b.scenarioValid, 'Baseline summary actor/role/validity mismatch: ' + b.case)
    assert.ok(b.bindingValid, 'Baseline summary does not bind to baseline freeze: ' + b.case + ' (' + b.bindingError + ')')
  }
  return comparability
}
function precheck() {
  const freezeDoc = fs.existsSync(freezePath) ? readJson(freezePath) : null
  const baseDoc = fs.existsSync(baselineFreezePath) ? readJson(baselineFreezePath) : null
  const compat = freezeDoc ? toolCompatibility(freezeDoc) : null
  const measurementEqual = freezeDoc && baseDoc
    ? measurementProtocolSha256(freezeDoc.config) === measurementProtocolSha256(baseDoc.config) : null
  const baselineSummaries = freezeDoc && baseDoc ? baselineSummaryPrecheck(freezeDoc, baseDoc) : null
  const manifest = manifestPrecheck()
  const baselineNote = !baselineSummaries ? ''
    : baselineSummaries.every(b => b.present && b.bindingValid)
      ? ' All six selected baseline summaries are present and bound to the baseline freeze.'
      : ' BLOCKER for --execute: selected baseline summaries are missing/invalid (see baselineSummaries); obtain the baseline archive and pass --baseline-results. This dry-run does not verify them as comparable.'
  const manifestNote = manifest.manifestPresent && manifest.missingCount > 0
    ? ' Manifest originals are not all present locally (missingCount=' + manifest.missingCount + '); obtain the archive and pass --archive-root before --execute.'
    : ''
  const conclusion = (measurementEqual === false
    ? 'BLOCKER: measurement protocol parameters differ between the selected baseline freeze and the freeze to run; --execute refuses before any service login or JMeter request. Align the freeze configs (same timing/cases/data/environment) instead of relaxing the comparison.'
    : mode === 'historical-verify'
    ? 'Historical freeze/manifest hashes are the reference; current committed scripts are NOT asserted against them. Obtain the archive, pass --archive-root, and the manifest counts above verify the originals byte-for-byte.'
    : compat?.allMatch
      ? 'Freeze file already matches current tool hashes; formal execution may proceed once lab/config prerequisites are met.'
      : 'Current tools differ from the supplied freeze (see mismatched). Re-freeze first: dry-run with --mode refreeze --refreeze-out <new-freeze.json>, then --execute --freeze <new-freeze.json>. Formal execution against the historical freeze is refused by design.') + baselineNote + manifestNote
  return { mode, toolCompatibility: compat,
    baselineFreezeToolCompatibility: baseDoc ? toolCompatibility(baseDoc) : null,
    digests: freezeDoc ? freezeDigests(freezeDoc) : null,
    baselineDigests: baseDoc ? freezeDigests(baseDoc) : null,
    measurementProtocolEqual: measurementEqual,
    baselineSummaries, manifest, conclusion }
}

if (!opt.execute) {
  const exists = p => fs.existsSync(p)
  const pre = precheck()
  let refreezeWritten = null
  if (mode === 'refreeze' && opt['refreeze-out']) {
    const target = path.resolve(opt['refreeze-out'])
    assert.ok(!fs.existsSync(target), 'Refusing to overwrite ' + target)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, JSON.stringify(refrozenFreeze(readJson(freezePath)), null, 2) + '\n', { flag: 'wx' })
    refreezeWritten = target
  }
  console.log(JSON.stringify({
    status: 'DRY_RUN',
    networkRequests: 0,
    servicesStarted: false,
    resolved: { root: ROOT, engine: ENGINE, freezePath, baselineFreezePath, baselineResults, manifestPath, out: OUT },
    present: {
      freeze: exists(freezePath), baselineFreeze: exists(baselineFreezePath),
      manifest: exists(manifestPath), perfEntrypoint: exists(path.join(ENGINE, 'scripts', 'perf.mjs')),
      localConfig: Boolean(localConfigPath(opt['local-config']))
    },
    requires: [
      'isolated local lab restored from the frozen snapshot with frozen auth/business services running',
      'uncommitted local config (config/campaign.local.json from the template, or YIXING_PERF_LOCAL_CONFIG) with AUTH_BASE_URL, VOLUNTEER_USERNAME, ORGANIZATION_USERNAME, TRIAL_PASSWORD, LAB_DIR, MYSQL_EXE/DB_*, DATASET_FREEZE_FILE',
      'baseline per-case result directories under --baseline-results and the original-results manifest files present locally for hash protection',
      'JMeter and built JARs at the paths recorded in the freeze config'
    ],
    precheck: pre,
    refreezeWritten,
    executeCommand: 'node docs/evidence/issue23/scripts/run-campaign.mjs --mode refreeze --execute --freeze <refrozen-freeze.json> --archive-root <archive-copy-dir>'
  }, null, 2))
  process.exit(0)
}

const cfg = requireFields(loadLocalConfig(opt['local-config']),
  ['AUTH_BASE_URL', 'VOLUNTEER_USERNAME', 'ORGANIZATION_USERNAME', 'TRIAL_PASSWORD', 'LAB_DIR', 'DATASET_FREEZE_FILE'])
const LAB = labDir(cfg)
const servicePidsFile = cfg.SERVICE_PIDS_FILE ? path.resolve(cfg.SERVICE_PIDS_FILE) : path.join(LAB, 'private', 'service-pids.json')
const gcLog = cfg.BUSINESS_GC_LOG ? path.resolve(cfg.BUSINESS_GC_LOG) : path.join(LAB, 'logs', 'business-gc.log')
const stopScript = cfg.STOP_STACK_SCRIPT ? path.resolve(cfg.STOP_STACK_SCRIPT) : path.join(LAB, 'stop-stack.ps1')

assert.ok(!fs.existsSync(OUT) || fs.readdirSync(OUT).length === 0,
  'Campaign output directory already exists and is not empty: ' + OUT + ' (pass a fresh --out)')
fs.mkdirSync(OUT, { recursive: true })
const freeze = readJson(freezePath), base = readJson(baselineFreezePath)
const protectedFiles = readJson(manifestPath)
const status = { startedAt: new Date().toISOString(), stage: 'verify', completed: [], case: null, out: OUT, freezePath, baselineFreezePath }
const save = () => fs.writeFileSync(path.join(OUT, 'status.json'), JSON.stringify({ ...status, updatedAt: new Date().toISOString() }, null, 2) + '\n')
const log = msg => { const line = new Date().toISOString() + ' ' + msg; console.log(line); fs.appendFileSync(path.join(OUT, 'orchestrator.log'), line + '\n') }
const sleep = ms => new Promise(r => setTimeout(r, ms))
process.env.PSExecutionPolicyPreference = 'Bypass'

async function login(username) {
  const r = await fetch(cfg.AUTH_BASE_URL.replace(/\/$/, '') + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password: cfg.TRIAL_PASSWORD }),
    signal: AbortSignal.timeout(10000)
  })
  assert.equal(r.status, 200, 'Login failed')
  const d = await r.json(); return d.data.accessToken
}
async function get(endpoint, token) {
  const r = await fetch(freeze.config.baseUrl + endpoint, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000) })
  assert.equal(r.status, 200); return r.json()
}
function protect() {
  assert.ok(Array.isArray(protectedFiles) && protectedFiles.length > 0,
    'Original-results manifest must be a non-empty array (an empty manifest protects nothing)')
  assert.equal(new Set(protectedFiles.map(f => f.Path)).size, protectedFiles.length, 'Manifest paths must be unique')
  for (const f of protectedFiles) {
    assert.ok(typeof f.Path === 'string' && /^[0-9A-F]{64}$/.test(f.Hash || ''), 'Manifest entry invalid: ' + JSON.stringify(f))
    const file = mapArchivePath(f.Path, archiveRoot, ROOT)
    assert.ok(fs.existsSync(file), 'Original evidence file not present locally (obtain the archived originals and pass --archive-root <archive-copy-dir>): ' + f.Path + ' -> ' + file)
    assert.equal(fileSha(file).toUpperCase(), f.Hash, 'Original file changed: ' + f.Path)
  }
}
function resource(label) {
  const own = readJson(servicePidsFile), ids = [own.auth, own.business]
  let processes
  try {
    processes = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Get-Process java,mysqld -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,CPU,WorkingSet64 | ConvertTo-Json'], { encoding: 'utf8', windowsHide: true }))
  } catch { processes = 'not collected' }
  const snap = {
    at: new Date().toISOString(), label, freeMemBytes: os.freemem(), totalMemBytes: os.totalmem(),
    ownAppPids: ids, processes,
    mysqlStatus: sql("SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Threads_running','Questions','Slow_queries','Created_tmp_disk_tables','Created_tmp_tables','Sort_rows','Sort_merge_passes','Innodb_buffer_pool_reads');", false, cfg),
    businessGcBytes: fs.existsSync(gcLog) ? fs.statSync(gcLog).size : null
  }
  fs.appendFileSync(path.join(OUT, 'resources.jsonl'), JSON.stringify(snap) + '\n')
}

let heartbeat
try {
  save()
  // Baseline comparability preflight FIRST: measurement parameters,
  // data/commit, metric-impacting tools and every selected baseline
  // summary digest are verified before any SQL check, service login or
  // JMeter request; an incomparable baseline stops the campaign here.
  validateFreezeShape(freeze, 'optimized'); validateFreezeShape(base, 'baseline')
  assert.equal(freeze.executionEnabled, true,
    'EXECUTION_DISABLED: freeze to run has not explicitly enabled load (executionEnabled must be true in the local refrozen freeze)')
  const comparabilityPreflight = assertBaselineComparable(freeze, base)
  log('Baseline comparability preflight passed (measurement parameters equal, baseline summaries checked) before any login/load')
  const compat = toolCompatibility(freeze)
  assert.ok(compat.allMatch, 'Supplied freeze does not match current tool hashes (mismatched: ' + compat.mismatched.join(', ') + '). Historical freeze files describe the original tools; re-freeze current tools first (dry-run --mode refreeze --refreeze-out <new-freeze.json>) and pass that file via --freeze. See tool-compatibility.json.')
  assert.equal(measurementProtocolSha256(freeze.config), freeze.measurementProtocolSha256 || freeze.protocolSha256,
    'Freeze measurement-protocol digest does not match frozen config; re-freeze instead of editing hashes by hand')
  assert.equal(toolSha256(freeze.toolHashes), freeze.toolSha256, 'Freeze tool digest does not match its per-file hashes')
  protect()
  for (const a of Object.values(freeze.artifacts)) assert.equal(fileSha(a.file), a.sha256)
  const ids = readJson(servicePidsFile), ref = base.config.environment.javaVersionAndFlags
  assert.deepEqual(ids.authArgs, ref.authArgs)
  const actual = [...ids.businessArgs], expected = [...ref.businessArgs], i = expected.indexOf('-jar')
  actual[i + 1] = expected[i + 1]; assert.deepEqual(actual, expected)
  const settings = sql("SHOW VARIABLES WHERE Variable_name IN ('innodb_buffer_pool_size','max_connections','max_allowed_packet','character_set_server','collation_server','transaction_isolation','sql_mode');", false, cfg).replace(/\r\n/g, '\n')
  assert.equal(settings, base.config.environment.mysqlVersionAndSettings.settings.replace(/\r\n/g, '\n'))
  assert.equal(sql('SELECT VERSION();', false, cfg), base.config.environment.mysqlVersionAndSettings.version)
  assert.equal(os.totalmem(), base.config.environment.sutHostCpuMemory.physicalMemoryBytes)
  fs.writeFileSync(path.join(OUT, 'comparability.json'), JSON.stringify({ checkedAt: new Date().toISOString(), protocolSha256: freeze.protocolSha256, measurementProtocolSha256: freeze.measurementProtocolSha256, historicalProtocolSha256: freeze.historicalProtocolSha256, baselineHistoricalProtocolSha256: base.protocolSha256, toolSha256: freeze.toolSha256, baselineToolSha256: toolSha256(base.toolHashes), dataSha256: freeze.dataSha256, measurementParametersEqualToBaseline: measurementProtocolSha256(freeze.config) === measurementProtocolSha256(base.config), comparabilityPreflight, toolsIdenticalToHistoricalFreeze: toolCompatibility(base).allMatch, jvmAndPoolFlagsIdentical: true, onlyBusinessJarOperandDiffers: true, databaseVersionAndSettingsEqual: true, sameHostMemory: true, originalMysqlDataDirectoryUntouched: 'operator-declared-not-independently-verified', newDataDirectoryAndPrivateTempPathsOnly: 'operator-declared-not-independently-verified', frozenEnvironmentIsBaselineReference: true, actualDeploymentArgs: ids, sourceCommit: freeze.commit }, null, 2) + '\n')
  verifySignatures(path.join(OUT, 'signatures-initial.json'), { cfg })
  let vol, org
  for (let n = 0; n < 100; n++) {
    try { vol = await login(cfg.VOLUNTEER_USERNAME); org = await login(cfg.ORGANIZATION_USERNAME); break }
    catch (e) { if (n === 99) throw e; await sleep(1000) }
  }
  validateBody(await get('/api/activities?page=1&pageSize=20', vol), 'list', freeze.config)
  validateBody(await get('/api/activities/' + freeze.config.expected.detail.id, vol), 'detail', freeze.config)
  validateBody(await get('/api/statistics/dashboard?page=1&pageSize=20', org), 'dashboard', freeze.config)
  vol = org = null
  verifySignatures(path.join(OUT, 'signatures-after-precheck.json'), { cfg })
  status.stage = 'ready'; save(); resource('before-cases')
  log('Frozen protocol/data/tools/JVM/pool/DB verified; formal six-case retest begins')
  heartbeat = setInterval(save, 10000)
  let lastEnd = 0
  for (const caseId of cases) {
    const cooldown = lastEnd + 35000 - Date.now()
    if (cooldown > 0) { status.stage = 'cooldown'; save(); await sleep(cooldown) }
    status.stage = 'running'; status.case = caseId; status.caseStartedAt = new Date().toISOString(); save()
    const env = { ...process.env, YIXING_PERF_VOLUNTEER_TOKEN: await login(cfg.VOLUNTEER_USERNAME), YIXING_PERF_ORGANIZATION_TOKEN: await login(cfg.ORGANIZATION_USERNAME), PSExecutionPolicyPreference: 'Bypass' }
    resource('before-' + caseId)
    const engineResults = path.join(ENGINE, 'results')
    const existing = new Set(fs.existsSync(engineResults) ? fs.readdirSync(engineResults) : [])
    log('Starting ' + caseId + ' with fresh formal logins')
    const out = fs.openSync(path.join(OUT, 'case-' + caseId + '.log'), 'wx')
    const exit = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [path.join(ENGINE, 'scripts', 'perf.mjs'), 'run', '--case', caseId, '--freeze', freezePath, '--execute', '--data-restored', '--deployment-confirmed'], { env, windowsHide: true, stdio: ['ignore', out, out] })
      child.on('error', reject); child.on('exit', resolve)
    })
    fs.closeSync(out)
    env.YIXING_PERF_VOLUNTEER_TOKEN = env.YIXING_PERF_ORGANIZATION_TOKEN = ''
    lastEnd = Date.now()
    const dirs = fs.readdirSync(engineResults).filter(d => !existing.has(d))
    assert.equal(dirs.length, 1)
    const dir = path.join(engineResults, dirs[0])
    assert.ok(fs.existsSync(path.join(dir, 'summary.json')), 'Run did not produce complete summary; see log')
    const summary = readJson(path.join(dir, 'summary.json'))
    assert.ok(exit === 0 || exit === 2); assert.equal(summary.scenarioValid, true, 'Invalid scenario must stop and be corrected')
    assert.ok(fs.existsSync(baselineResults), 'Baseline results directory not present locally: ' + baselineResults + ' (pass --baseline-results)')
    const baseDirs = fs.readdirSync(baselineResults).filter(d => d.endsWith('-baseline-' + caseId) && fs.existsSync(path.join(baselineResults, d, 'summary.json')))
    assert.equal(baseDirs.length, 1, 'Expected exactly one baseline directory for ' + caseId + ' under ' + baselineResults)
    const before = readJson(path.join(baselineResults, baseDirs[0], 'summary.json'))
    assert.equal(before.actorId, summary.actorId); assert.equal(before.role, summary.role)
    const toolEquivalence = toolEquivalenceDecl()
    const comparison = compareSummaries(before, summary, { beforeFreeze: base, afterFreeze: freeze, toolEquivalence })
    fs.writeFileSync(path.join(dir, 'comparison.json'), JSON.stringify(comparison, null, 2) + '\n')
    status.completed.push({ case: caseId, evidenceDir: dir, summary, comparison, exitCode: exit }); save()
    log(caseId + ' ' + summary.verdict + ' mean=' + summary.meanMs.toFixed(2) + ' P90=' + summary.p90Ms + ' TPS=' + summary.tps.toFixed(2))
    verifySignatures(path.join(OUT, 'signatures-after-' + caseId + '.json'), { cfg })
    resource('after-' + caseId); protect()
  }
  status.stage = 'completed'; log('All six optimized scenarios complete'); save()
} catch (e) {
  status.stage = 'failed'; status.failure = e.message; process.exitCode = 1; log('Failed: ' + e.message); save()
} finally {
  if (heartbeat) clearInterval(heartbeat)
  let dataMatch = false
  try { verifySignatures(path.join(OUT, 'signatures-before-stop.json'), { cfg }); dataMatch = true } catch {}
  let stopped = false
  try { execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', stopScript], { stdio: 'pipe', windowsHide: true }); stopped = true } catch {}
  try { protect() } catch { status.originalFileMismatch = true; process.exitCode = 1 }
  fs.writeFileSync(path.join(OUT, 'cleanup.json'), JSON.stringify({ at: new Date().toISOString(), dataMatchesFrozenSnapshot: dataMatch, ownedStackStoppedAndPortsClosed: stopped, originalFilesUnchanged: !status.originalFileMismatch, originalDataDirectoryUntouched: 'operator-declared-not-independently-verified' }, null, 2) + '\n')
  if (!stopped || !dataMatch) process.exitCode = 1
  status.endedAt = new Date().toISOString(); save()
  console.log('Campaign evidence: ' + OUT)
}
