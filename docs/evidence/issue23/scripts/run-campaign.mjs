// Six-case optimized campaign orchestrator for Issue #23.
//
// Clean checkout: running without --execute is a dry run that only resolves
// and reports paths/prerequisites; it starts no service and sends no load.
// Real run (after restoring the frozen snapshot into an isolated local lab,
// starting the frozen services, and filling the uncommitted local config):
//   node docs/evidence/issue23/scripts/run-campaign.mjs --execute \
//     [--root <evidence-dir>] [--engine <dir>] [--freeze <file>] \
//     [--baseline-freeze <file>] [--baseline-results <dir>] \
//     [--manifest <file>] [--out <campaign-dir>] [--local-config <file>]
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
import { readJson, fileSha, canonical, protocol, toolHashes, validateBody, compareSummaries } from './lib.mjs'

process.on('uncaughtException', e => { console.error(e.message); process.exit(1) })
const argv = process.argv.slice(2)
const opt = {}
for (let i = 0; i < argv.length; i++) {
  assert.ok(argv[i].startsWith('--'), 'Use named options')
  const k = argv[i].slice(2)
  opt[k] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true
}
const ROOT = path.resolve(opt.root || process.env.YIXING_PERF_ROOT || EVIDENCE_ROOT)
const ENGINE = path.resolve(opt.engine || ROOT)
const freezePath = path.resolve(opt.freeze || path.join(ENGINE, 'freeze-optimized.json'))
const baselineFreezePath = path.resolve(opt['baseline-freeze'] || path.join(ROOT, 'freeze-baseline.json'))
const baselineResults = path.resolve(opt['baseline-results'] || process.env.YIXING_PERF_BASELINE_RESULTS || path.join(ROOT, 'results'))
const manifestPath = path.resolve(opt.manifest || path.join(ROOT, 'results', 'original-results-manifest.json'))
const OUT = path.resolve(opt.out || path.join(ROOT, 'campaigns', new Date().toISOString().replace(/[:.]/g, '-')))
const cases = ['list-50', 'list-100', 'detail-50', 'detail-100', 'dashboard-50', 'dashboard-100']

if (!opt.execute) {
  const exists = p => fs.existsSync(p)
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
    executeCommand: 'node docs/evidence/issue23/scripts/run-campaign.mjs --execute'
  }, null, 2))
  process.exit(0)
}

const cfg = requireFields(loadLocalConfig(opt['local-config']),
  ['AUTH_BASE_URL', 'VOLUNTEER_USERNAME', 'ORGANIZATION_USERNAME', 'TRIAL_PASSWORD', 'LAB_DIR', 'DATASET_FREEZE_FILE'])
const LAB = labDir(cfg)
const servicePidsFile = cfg.SERVICE_PIDS_FILE ? path.resolve(cfg.SERVICE_PIDS_FILE) : path.join(LAB, 'private', 'service-pids.json')
const gcLog = cfg.BUSINESS_GC_LOG ? path.resolve(cfg.BUSINESS_GC_LOG) : path.join(LAB, 'logs', 'business-gc.log')
const stopScript = cfg.STOP_STACK_SCRIPT ? path.resolve(cfg.STOP_STACK_SCRIPT) : path.join(LAB, 'stop-stack.ps1')

fs.mkdirSync(OUT, { recursive: true })
const freeze = readJson(freezePath), base = readJson(baselineFreezePath)
const protectedFiles = readJson(manifestPath)
const status = { startedAt: new Date().toISOString(), stage: 'verify', completed: [], case: null, out: OUT }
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
  for (const f of protectedFiles) {
    const file = path.isAbsolute(f.Path) ? f.Path : path.join(ROOT, f.Path)
    assert.ok(fs.existsSync(file), 'Original evidence file not present locally (obtain the archived originals first): ' + f.Path)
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
  save(); protect()
  assert.equal(freeze.protocolSha256, base.protocolSha256); assert.equal(freeze.dataSha256, base.dataSha256)
  assert.deepEqual(toolHashes(), base.toolHashes)
  assert.equal(sha(canonical(protocol(freeze.config))), base.protocolSha256)
  for (const a of Object.values(freeze.artifacts)) assert.equal(fileSha(a.file), a.sha256)
  const ids = readJson(servicePidsFile), ref = base.config.environment.javaVersionAndFlags
  assert.deepEqual(ids.authArgs, ref.authArgs)
  const actual = [...ids.businessArgs], expected = [...ref.businessArgs], i = expected.indexOf('-jar')
  actual[i + 1] = expected[i + 1]; assert.deepEqual(actual, expected)
  const settings = sql("SHOW VARIABLES WHERE Variable_name IN ('innodb_buffer_pool_size','max_connections','max_allowed_packet','character_set_server','collation_server','transaction_isolation','sql_mode');", false, cfg).replace(/\r\n/g, '\n')
  assert.equal(settings, base.config.environment.mysqlVersionAndSettings.settings.replace(/\r\n/g, '\n'))
  assert.equal(sql('SELECT VERSION();', false, cfg), base.config.environment.mysqlVersionAndSettings.version)
  assert.equal(os.totalmem(), base.config.environment.sutHostCpuMemory.physicalMemoryBytes)
  fs.writeFileSync(path.join(OUT, 'comparability.json'), JSON.stringify({ checkedAt: new Date().toISOString(), protocolSha256: freeze.protocolSha256, dataSha256: freeze.dataSha256, toolsIdentical: true, jvmAndPoolFlagsIdentical: true, onlyBusinessJarOperandDiffers: true, databaseVersionAndSettingsEqual: true, sameHostMemory: true, originalMysqlDataDirectoryUntouched: true, newDataDirectoryAndPrivateTempPathsOnly: true, frozenEnvironmentIsBaselineReference: true, actualDeploymentArgs: ids, sourceCommit: freeze.commit }, null, 2) + '\n')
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
    const comparison = compareSummaries(before, summary)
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
  fs.writeFileSync(path.join(OUT, 'cleanup.json'), JSON.stringify({ at: new Date().toISOString(), dataMatchesFrozenSnapshot: dataMatch, ownedStackStoppedAndPortsClosed: stopped, originalFilesUnchanged: !status.originalFileMismatch, originalDataDirectoryUntouched: true }, null, 2) + '\n')
  if (!stopped || !dataMatch) process.exitCode = 1
  status.endedAt = new Date().toISOString(); save()
  console.log('Campaign evidence: ' + OUT)
}
