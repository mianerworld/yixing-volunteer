// Aggregation / final-report generator for Issue #23.
//
// Clean checkout (no raw JTL, no database):
//   node docs/evidence/issue23/scripts/finalize.mjs --check
// verifies the committed results/ aggregation: 6 comparisons, 12 CSV rows,
// and every stored delta recomputed from the before/after values. It also
// states plainly that per-sample recomputation needs the archived raw JTL.
//
// Full recompute after a local campaign:
//   node docs/evidence/issue23/scripts/finalize.mjs --campaign <campaign-dir> \
//     [--root <evidence-dir>] [--baseline-metrics <file>] [--manifest <file>] \
//     [--baseline-results <dir>] [--archive-root <dir>] [--out-dir <dir>]
//     [--baseline-freeze <file>] [--freeze <refrozen-freeze.json>]
// Comparability: measurement parameters are compared field-by-field from the
// two freeze configs (defaults freeze-baseline.json / freeze-optimized.json
// under --root; pass --freeze for a refrozen optimized freeze). Legacy and
// measurement/tool digests are all retained in the output; a measurement
// parameter mismatch is refused.
// Baseline per-sample recomputation: with --baseline-results pointing at
// the archived baseline case directories (each *-baseline-<case> holding
// raw.jtl + timing.json + summary.json), every baseline case is recomputed
// from its raw samples and asserted against the archived summary. Without
// it, baseline values are the archived summary only and the output says so
// (rawBaselineMetricsRecomputed:false, baselineSource:'archived-summary');
// manifest hash checks never substitute for per-sample recomputation.
// --archive-root maps recorded author-machine absolute paths in the
// manifest/evidenceDir onto the receiver's archive copy.
// Defaults are relative to this evidence directory; outputs are written with
// 'wx' (refuse to overwrite) into --out-dir (default <root>/results), so a
// rerun should point --out-dir at a fresh directory. Baseline metrics default
// to results/baseline-metrics-verified.json when present, otherwise the
// before-values recorded in results/comparison-summary.json.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { metrics, parseCsv, readJson, fileSha, formatCsv, compareSummaries, validateSummary, validateCompatibilityRecord, mapArchivePath, parseOptions, CASES, ROOT as EVIDENCE_ROOT } from './lib.mjs'

process.on('uncaughtException', e => { console.error(e.message); process.exit(1) })
const opt = parseOptions(process.argv.slice(2), {
  booleans: ['check'],
  values: ['root', 'campaign', 'baseline-metrics', 'baseline-results', 'baseline-freeze',
    'freeze', 'archive-root', 'manifest', 'out-dir'],
  positional: 'campaign'
})
const root = path.resolve(opt.root || process.env.YIXING_PERF_ROOT || EVIDENCE_ROOT)
const resultsDir = path.join(root, 'results')

function checkAggregation() {
  const summary = readJson(path.join(resultsDir, 'comparison-summary.json'))
  const rows = parseCsv(fs.readFileSync(path.join(resultsDir, 'results-comparison.csv'), 'utf8'))
  const beforeFreeze = readJson(path.join(root, 'freeze-baseline.json'))
  const afterFreeze = readJson(path.join(root, 'freeze-optimized.json'))
  const tc = readJson(path.join(root, 'tool-compatibility.json'))
  validateCompatibilityRecord(tc)
  const toolEquivalence = { ...tc, equivalent: true, basis: 'declared in tool-compatibility.json' }
  assert.ok(Array.isArray(summary.comparisons), 'comparisons must be an array')
  assert.deepEqual(summary.comparisons.map(c => c.case).sort(), Object.keys(CASES).sort(),
    'Expected exactly the 6 frozen cases, each once')
  assert.equal(rows.length, 12, 'Expected 12 result rows (6 baseline + 6 optimized)')
  assert.deepEqual(rows.map(r => r.phase + ':' + r.case).sort(),
    Object.keys(CASES).flatMap(c => ['baseline:' + c, 'optimized:' + c]).sort(),
    'CSV must contain each case/phase exactly once')
  assert.equal(summary.baselineCommit, beforeFreeze.baselineCommit, 'Top-level baselineCommit mismatch')
  assert.equal(summary.optimizedCommit, afterFreeze.commit, 'Top-level optimizedCommit mismatch')
  assert.equal(summary.dataSha256, beforeFreeze.dataSha256, 'Top-level dataSha256 mismatch')
  assert.equal(summary.protocolSha256, beforeFreeze.protocolSha256, 'Top-level protocolSha256 mismatch')
  assert.equal(typeof summary.rawOptimizedMetricsRecomputed, 'boolean')
  assert.equal(typeof summary.rawBaselineMetricsRecomputed, 'boolean')
  assert.equal(summary.baselineSource,
    summary.rawBaselineMetricsRecomputed ? 'raw-jtl-recomputed' : 'archived-summary',
    'baselineSource inconsistent with rawBaselineMetricsRecomputed')
  const manifest = readJson(path.join(resultsDir, 'original-results-manifest.json'))
  assert.ok(Array.isArray(manifest) && manifest.length > 0, 'Original-results manifest must be non-empty')
  assert.equal(summary.originalProtectedFiles, manifest.length, 'originalProtectedFiles != manifest length')
  assert.equal(new Set(manifest.map(f => f.Path)).size, manifest.length, 'Manifest paths must be unique')
  for (const f of manifest)
    assert.ok(/^[0-9A-F]{64}$/.test(f.Hash || ''), 'Manifest hash invalid: ' + f.Path)
  const close = (a, b, label) => assert.ok(Math.abs(a - b) < 1e-9, label + ': stored ' + a + ' != recomputed ' + b)
  for (const c of summary.comparisons) {
    // Full shared validation: metric/verdict consistency, per-side
    // summary/freeze binding, measurement-parameter equivalence.
    compareSummaries(c.before, c.after, { beforeFreeze, afterFreeze, toolEquivalence })
    assert.equal(c.baselineVerdict, c.before.verdict); assert.equal(c.optimizedVerdict, c.after.verdict)
    if (c.before.rawMetricsRecomputed !== undefined)
      assert.equal(c.before.rawMetricsRecomputed, summary.rawBaselineMetricsRecomputed,
        c.case + ' before.rawMetricsRecomputed inconsistent with top-level label')
    close(c.meanDecreasePercent, 100 * (c.before.meanMs - c.after.meanMs) / c.before.meanMs, c.case + ' meanDecreasePercent')
    close(c.p90DecreasePercent, 100 * (c.before.p90Ms - c.after.p90Ms) / c.before.p90Ms, c.case + ' p90DecreasePercent')
    close(c.tpsIncreasePercent, 100 * (c.after.tps - c.before.tps) / c.before.tps, c.case + ' tpsIncreasePercent')
    for (const s of [c.before, c.after]) {
      const row = rows.find(r => r.case === s.case && r.phase === s.phase)
      assert.ok(row, 'Missing CSV row ' + s.phase + ' ' + s.case)
      assert.equal(row.commit, s.commit)
      for (const k of ['samples', 'meanMs', 'p90Ms', 'tps', 'errorPercent', 'assertionFailures'])
        close(Number(row[k]), s[k], s.phase + ' ' + s.case + ' CSV ' + k)
      assert.equal(row.scenarioValid, String(s.scenarioValid))
      assert.equal(row.verdict, s.verdict)
      assert.equal(row.evidenceDir.replace(/\\/g, '/'), String(s.evidenceDir || s.evidencePath).replace(/\\/g, '/'))
    }
  }
  // Historical comparability record and equivalence results must agree
  // with the committed freezes, not merely exist.
  const comparabilityPath = path.join(resultsDir, 'comparability.json')
  if (fs.existsSync(comparabilityPath)) {
    const comp = readJson(comparabilityPath)
    assert.equal(comp.protocolSha256, beforeFreeze.protocolSha256, 'comparability.json protocol mismatch')
    assert.equal(comp.dataSha256, beforeFreeze.dataSha256, 'comparability.json data mismatch')
    assert.equal(comp.sourceCommit, afterFreeze.commit, 'comparability.json sourceCommit mismatch')
    assert.equal(comp.toolsIdentical,
      JSON.stringify(beforeFreeze.toolHashes) === JSON.stringify(afterFreeze.toolHashes),
      'comparability.json toolsIdentical does not match freeze tool hashes')
  }
  const parity = readJson(path.join(root, 'equivalence', 'query-parity.json'))
  assert.equal(parity.result, 'PASS', 'query-parity result must be PASS')
  assert.equal(parity.cases.length, 10, 'query-parity must record 10 cases')
  assert.equal(new Set(parity.cases.map(c => c.name)).size, 10, 'query-parity case names must be unique')
  for (const c of parity.cases) {
    assert.equal(c.result, 'PASS', 'query-parity case not PASS: ' + c.name)
    assert.ok(Number.isSafeInteger(c.rows) && c.rows >= 0, 'query-parity rows invalid: ' + c.name)
    assert.ok(/^[a-f0-9]{64}$/.test(c.orderedAllFieldsSha256 || ''), 'query-parity hash invalid: ' + c.name)
  }
  console.log(JSON.stringify({
    status: 'AGGREGATION_CHECK_PASS',
    cases: summary.comparisons.map(c => ({ case: c.case, baselineVerdict: c.baselineVerdict, optimizedVerdict: c.optimizedVerdict, meanDecreasePercent: c.meanDecreasePercent, p90DecreasePercent: c.p90DecreasePercent, tpsIncreasePercent: c.tpsIncreasePercent })),
    csvRows: rows.length,
    rawJtlInRepo: false,
    rawOptimizedMetricsRecomputed: summary.rawOptimizedMetricsRecomputed,
    rawBaselineMetricsRecomputed: summary.rawBaselineMetricsRecomputed,
    baselineSource: summary.baselineSource,
    note: 'Deltas, CSV/JSON consistency, metric/verdict consistency, summary/freeze binding and ' +
      'measurement-parameter equivalence verified from committed results and freezes. ' +
      'Per-sample metric recomputation requires the archived raw JTL + timing.json per case ' +
      '(see the evidence index for how to obtain them), then: finalize.mjs --campaign <campaign-dir> --out-dir <fresh-dir>.'
  }, null, 2))
}

if (!opt.campaign) { checkAggregation(); process.exit(0) }

const campaignPath = path.resolve(opt.campaign)
assert.ok(fs.existsSync(path.join(campaignPath, 'status.json')),
  'Campaign directory not found or missing status.json: ' + campaignPath)
const outDir = path.resolve(opt['out-dir'] || resultsDir)
fs.mkdirSync(outDir, { recursive: true })
const status = readJson(path.join(campaignPath, 'status.json'))
const cleanup = readJson(path.join(campaignPath, 'cleanup.json'))
assert.equal(status.stage, 'completed')
assert.ok(Array.isArray(status.completed), 'status.completed must be an array')
assert.deepEqual(status.completed.map(d => d.case).sort(), Object.keys(CASES).sort(),
  'Campaign must contain exactly the 6 frozen cases, each once')
assert.equal(cleanup.ownedStackStoppedAndPortsClosed, true); assert.equal(cleanup.dataMatchesFrozenSnapshot, true)
const baselineFreezePath = path.resolve(opt['baseline-freeze'] || path.join(root, 'freeze-baseline.json'))
const optimizedFreezePath = path.resolve(opt.freeze || status.freezePath || path.join(root, 'freeze-optimized.json'))
assert.ok(fs.existsSync(baselineFreezePath), 'Baseline freeze not found: ' + baselineFreezePath)
assert.ok(fs.existsSync(optimizedFreezePath), 'Optimized freeze not found: ' + optimizedFreezePath)
const beforeFreeze = readJson(baselineFreezePath)
const afterFreeze = readJson(optimizedFreezePath)
const tcPath = path.join(root, 'tool-compatibility.json')
const toolEquivalence = fs.existsSync(tcPath)
  ? { ...readJson(tcPath), equivalent: true, basis: 'declared in tool-compatibility.json (metric-impacting plan/Groovy/results files unchanged; differing tool hashes verified exactly against the record)' }
  : undefined

const baselineMetricsPath = opt['baseline-metrics']
  ? path.resolve(opt['baseline-metrics'])
  : path.join(resultsDir, 'baseline-metrics-verified.json')
const baseline = fs.existsSync(baselineMetricsPath)
  ? readJson(baselineMetricsPath).cases
  : readJson(path.join(resultsDir, 'comparison-summary.json')).comparisons.map(c => c.before)
assert.ok(Array.isArray(baseline), 'Baseline metrics cases must be an array')
assert.deepEqual(baseline.map(b => b.case).sort(), Object.keys(CASES).sort(),
  'Baseline metrics must contain exactly the 6 frozen cases, each once')
for (const b of baseline) validateSummary(b, beforeFreeze)
const archiveRoot = opt['archive-root'] ? path.resolve(opt['archive-root']) : null
const manifestPath = path.resolve(opt.manifest || path.join(resultsDir, 'original-results-manifest.json'))
const protections = readJson(manifestPath)
assert.ok(Array.isArray(protections) && protections.length > 0,
  'Original-results manifest must be a non-empty array (an empty manifest protects nothing)')
assert.equal(new Set(protections.map(f => f.Path)).size, protections.length, 'Manifest paths must be unique')
for (const f of protections) {
  assert.ok(typeof f.Path === 'string' && /^[0-9A-F]{64}$/.test(f.Hash || ''), 'Manifest entry invalid: ' + JSON.stringify(f))
  const file = mapArchivePath(f.Path, archiveRoot, root)
  assert.ok(fs.existsSync(file), 'Original evidence file not present locally (obtain the archived originals and pass --archive-root <archive-copy-dir>): ' + f.Path + ' -> ' + file)
  assert.equal(fileSha(file).toUpperCase(), f.Hash, 'Original result changed: ' + f.Path)
}

// Baseline per-sample recomputation when the archived raw files are given.
let rawBaselineMetricsRecomputed = false
if (opt['baseline-results']) {
  const baselineResultsDir = path.resolve(opt['baseline-results'])
  for (const before of baseline) {
    const dirs = fs.existsSync(baselineResultsDir)
      ? fs.readdirSync(baselineResultsDir).filter(d => d.endsWith('-baseline-' + before.case))
      : []
    assert.equal(dirs.length, 1, 'Expected exactly one *-baseline-' + before.case + ' directory under ' + baselineResultsDir)
    const dir = path.join(baselineResultsDir, dirs[0])
    for (const name of ['raw.jtl', 'timing.json', 'summary.json'])
      assert.ok(fs.existsSync(path.join(dir, name)), 'Baseline raw file missing: ' + path.join(dir, name))
    const saved = readJson(path.join(dir, 'summary.json'))
    assert.equal(saved.case, before.case, 'Baseline saved summary case mismatch in ' + dir)
    assert.equal(saved.phase, 'baseline', 'Baseline saved summary phase mismatch in ' + dir)
    validateSummary(saved, beforeFreeze)
    const actual = metrics(parseCsv(fs.readFileSync(path.join(dir, 'raw.jtl'), 'utf8')), readJson(path.join(dir, 'timing.json')), before.case)
    for (const [k, v] of Object.entries(actual)) {
      assert.equal(saved[k], v, 'Baseline ' + before.case + ' archived summary ' + k + ' != raw recomputation')
      assert.equal(before[k], v, 'Baseline ' + before.case + ' summary value ' + k + ' != raw recomputation')
    }
    before.rawMetricsRecomputed = true
    before.evidenceDir = dir
  }
  rawBaselineMetricsRecomputed = true
}
const rows = [], comparisons = []
for (const done of status.completed) {
  const dir = path.isAbsolute(done.evidenceDir) ? done.evidenceDir : path.join(root, done.evidenceDir)
  assert.ok(fs.existsSync(path.join(dir, 'raw.jtl')),
    'Raw JTL not present locally for ' + done.case + ': ' + dir + ' (obtain the archived case directory first)')
  const saved = readJson(path.join(dir, 'summary.json'))
  assert.equal(saved.case, done.case, 'Optimized saved summary case does not match campaign status: ' + dir)
  assert.equal(saved.phase, 'optimized', 'Optimized saved summary phase mismatch: ' + dir)
  if (done.summary) assert.deepEqual(done.summary, saved,
    'Campaign status summary does not match saved summary.json for ' + done.case)
  const actual = metrics(parseCsv(fs.readFileSync(path.join(dir, 'raw.jtl'), 'utf8')), readJson(path.join(dir, 'timing.json')), saved.case)
  for (const [k, v] of Object.entries(actual)) assert.equal(saved[k], v)
  const before = baseline.find(x => x.case === saved.case); assert.ok(before)
  assert.equal(saved.actorId, before.actorId); assert.equal(saved.role, before.role)
  const comparison = compareSummaries(before, saved, { beforeFreeze, afterFreeze, toolEquivalence })
  comparisons.push({ ...comparison, before, after: saved, meanDecreasePercent: 100 * (before.meanMs - saved.meanMs) / before.meanMs, p90DecreasePercent: 100 * (before.p90Ms - saved.p90Ms) / before.p90Ms, tpsIncreasePercent: 100 * (saved.tps - before.tps) / before.tps, optimizedEvidenceDir: dir })
  for (const s of [before, saved]) rows.push({ case: s.case, phase: s.phase, commit: s.commit, samples: s.samples, meanMs: s.meanMs, p90Ms: s.p90Ms, tps: s.tps, errorPercent: s.errorPercent, assertionFailures: s.assertionFailures, scenarioValid: s.scenarioValid, verdict: s.verdict, evidenceDir: s === before ? (before.evidenceDir || before.evidencePath) : dir })
}
const summary = { checkedAt: new Date().toISOString(), baselineCommit: baseline[0].baselineCommit, optimizedCommit: comparisons[0].after.commit, protocolSha256: baseline[0].protocolSha256,
  measurementProtocolSha256: comparisons[0].comparability.measurementProtocolSha256,
  baselineProtocolSha256: baseline[0].protocolSha256,
  optimizedProtocolSha256: comparisons[0].after.protocolSha256,
  baselineHistoricalProtocolSha256: comparisons[0].comparability.baselineHistoricalProtocolSha256,
  optimizedHistoricalProtocolSha256: comparisons[0].comparability.optimizedHistoricalProtocolSha256,
  baselineToolSha256: comparisons[0].comparability.baselineToolSha256,
  optimizedToolSha256: comparisons[0].comparability.optimizedToolSha256,
  comparability: comparisons[0].comparability, dataSha256: baseline[0].dataSha256, rawOptimizedMetricsRecomputed: true, rawBaselineMetricsRecomputed, baselineSource: rawBaselineMetricsRecomputed ? 'raw-jtl-recomputed' : 'archived-summary', originalProtectedFiles: protections.length, originalFilesUnchanged: true, originalDataDirectoryUntouched: 'operator-declared-not-independently-verified', cleanup, comparisons }
const writeNew = (name, content) => {
  const file = path.join(outDir, name)
  assert.ok(!fs.existsSync(file), 'Refusing to overwrite ' + file + '; pass a fresh --out-dir')
  fs.writeFileSync(file, content, { flag: 'wx' })
  return file
}
writeNew('comparison-summary.json', JSON.stringify(summary, null, 2) + '\n')
writeNew('results-comparison.csv', formatCsv(rows))
const p = v => v.toFixed(2)
const table = comparisons.map(c => '| ' + c.case + ' | ' + p(c.before.meanMs) + ' → ' + p(c.after.meanMs) + ' | ' + c.before.p90Ms + ' → ' + c.after.p90Ms + ' | ' + p(c.before.tps) + ' → ' + p(c.after.tps) + ' | ' + p(c.before.errorPercent) + ' → ' + p(c.after.errorPercent) + ' | ' + c.after.verdict + ' |')
const lines = [
  '# Issue #23 列表查询优化及六组复测',
  '',
  '状态：六组优化后有效复测完成。每组独立判定，不跨组平均；原始基线、失败轮、模板和冻结清单未覆盖。是否通过见下表，不将优化后结果等同于整套系统或人工验收。',
  '',
  '## 六组前后对照',
  '',
  '| 场景 | 平均ms：基线→优化 | P90ms：基线→优化 | TPS：基线→优化 | 错误率%：基线→优化 | 优化判定 |',
  '| --- | --- | --- | --- | --- | --- |',
  ...table,
  '',
  rawBaselineMetricsRecomputed
    ? 'TPS以120秒测量窗内发起请求数为分子，P90采用nearest-rank；超时、非200和业务断言失败均计错误。完整JTL含预热，测量结果只按原冻结窗口计算。基线与优化两轮均已逐样本重算并与归档汇总核对；原始失败轮不删，详情/看板微小波动也如实保留。'
    : 'TPS以120秒测量窗内发起请求数为分子，P90采用nearest-rank；超时、非200和业务断言失败均计错误。完整JTL含预热，测量结果只按原冻结窗口计算。本报告仅逐样本重算优化轮，基线沿用归档汇总（清单哈希核对不代替逐样本重算；传入 --baseline-results 可逐组重算基线）；原始失败轮不删，详情/看板微小波动也如实保留。',
  '',
  '## 同条件及可比性',
  '',
  '基线源码' + summary.baselineCommit + '，优化源码' + summary.optimizedCommit + '。原快照SHA256 ' + summary.dataSha256 + '；测量协议SHA256（measurement-v1，不含工具哈希）' + summary.measurementProtocolSha256 + '；基线历史协议SHA256 ' + summary.baselineHistoricalProtocolSha256 + '，优化轮协议SHA256 ' + summary.optimizedProtocolSha256 + '；工具SHA256 基线' + summary.baselineToolSha256 + ' / 优化' + summary.optimizedToolSha256 + '。测量参数逐项等价与工具等价性见 comparison-summary.json 的 comparability；环境、数据规模与协议细节见仓库内 freeze-baseline.json / freeze-optimized.json 与成员B记录文档。',
  '',
  '## 文件和复现',
  '',
  '- comparison-summary.json：逐组差值、有效性、原/新指标与源码及协议摘要。',
  '- results-comparison.csv：12行完整基线/优化值。',
  '- results/original-results-manifest.json：基线原始证据保护清单。',
  '- equivalence/query-parity.json：十种有序结果等价性。',
  '- freeze-optimized.json / freeze-baseline.json：两轮冻结清单。',
  '- ' + campaignPath + '：编排状态、同条件核对、签名、资源、每组日志和最终清理。',
  '',
  '干净副本自检：node docs/evidence/issue23/scripts/perf.mjs check；聚合核对：node docs/evidence/issue23/scripts/finalize.mjs --check；等价性启动（dry-run）：node docs/evidence/issue23/equivalence/query-parity.mjs。真实复测先在独立目录恢复同一快照、核对源码/JAR/环境、启动实验服务，填写未入库的 config/campaign.local.json（模板见 config/campaign.local.template.json），再运行 run-campaign.mjs --execute；该脚本只允许冻结目标并拒绝数据/工具/协议漂移，每组新目录。口令、令牌、数据快照与数据库数据目录只留本机，不要公开。',
  ''
]
const report = writeNew('REPORT.md', lines.join('\n'))
console.log(JSON.stringify({ result: 'COMPLETE', cases: comparisons.map(c => ({ case: c.case, verdict: c.after.verdict, meanDecreasePercent: c.meanDecreasePercent, p90DecreasePercent: c.p90DecreasePercent, tpsIncreasePercent: c.tpsIncreasePercent })), report }))
