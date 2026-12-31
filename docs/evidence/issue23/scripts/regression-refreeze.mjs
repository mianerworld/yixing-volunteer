// Regression: refreeze -> new optimized results -> finalize succeeds against
// the historical baseline, and a measurement-parameter mismatch is refused.
//
// Clean checkout, no database/JMeter/raw archive needed: everything is
// synthetic in a temp directory. Historical baseline summaries carry the
// legacy protocolSha256 (0eaa66ef...); the refrozen optimized summaries
// carry the measurement-only digest. compareSummaries/finalize must accept
// the pair by field-by-field measurement-parameter equivalence from the
// freeze configs (retaining both real digests), and must refuse when a
// measurement parameter (here measureSeconds) differs, when a summary's
// digests/data do not bind to its own freeze, or when a differing tool
// hash pair is not the exact pair registered in tool-compatibility.json.
//
//   node docs/evidence/issue23/scripts/regression-refreeze.mjs
// Also run by `perf.mjs check`.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { ROOT, CASES, readJson, refrozenFreeze, compareSummaries, formatCsv, metrics, toolSha256, fileSha, sha, canonical, legacyProtocol, measurementProtocolSha256 } from './lib.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'issue23-refreeze-regression-'))
try {
  const baselineFreeze = readJson(path.join(ROOT, 'freeze-baseline.json'))
  const optimizedFreeze = readJson(path.join(ROOT, 'freeze-optimized.json'))
  const refrozen = refrozenFreeze(optimizedFreeze)
  assert.equal(refrozen.historicalProtocolSha256, optimizedFreeze.protocolSha256)
  assert.notEqual(refrozen.protocolSha256, baselineFreeze.protocolSha256,
    'regression premise: measurement digest differs from historical legacy digest')
  const refrozenPath = path.join(tmp, 'freeze-refrozen.json')
  fs.writeFileSync(refrozenPath, JSON.stringify(refrozen, null, 2) + '\n')
  const tc = readJson(path.join(ROOT, 'tool-compatibility.json'))
  const toolEquivalence = { ...tc, equivalent: true,
    basis: 'declared in tool-compatibility.json' }

  // Synthetic raw samples: 150 in-window rows per case (at least the
  // frozen thread count, spanning the whole measurement window).
  const window = { measureStartMs: 100000, measureEndMs: 220000 }
  const rawRows = caseId => [
    // Coverage rows just outside the measurement window (warmup/tail).
    { timeStamp: String(window.measureStartMs - 1000), elapsed: '1000' },
    ...Array.from({ length: 150 }, (_, i) => ({
      timeStamp: String(window.measureStartMs + i * 800), elapsed: '10' })),
    { timeStamp: String(window.measureEndMs), elapsed: '1000' }
  ].map(r => ({ ...r, label: 'API-' + caseId, responseCode: '200',
    success: 'true', grpThreads: String(CASES[caseId].threads), failureMessage: '' }))
  const summaryFor = (caseId, phase, freeze) => ({
    ...metrics(rawRows(caseId), window, caseId),
    phase, commit: freeze.commit, baselineCommit: freeze.baselineCommit,
    protocolSha256: freeze.protocolSha256,
    measurementProtocolSha256: freeze.measurementProtocolSha256 || null,
    historicalProtocolSha256: freeze.historicalProtocolSha256 || freeze.protocolSha256,
    toolSha256: freeze.toolSha256 || null,
    dataSha256: freeze.dataSha256,
    actorId: CASES[caseId].role === 'ORGANIZATION'
      ? freeze.config.actors.organizationUserId : freeze.config.actors.volunteerUserId,
    role: CASES[caseId].role,
    evidenceDir: ''
  })

  const baselineCases = [], completed = []
  const baselineResults = path.join(tmp, 'baseline-results')
  const campaign = path.join(tmp, 'campaign')
  for (const caseId of Object.keys(CASES)) {
    const before = summaryFor(caseId, 'baseline', baselineFreeze)
    const after = summaryFor(caseId, 'optimized', refrozen)
    // Direct compare: legacy baseline digest vs measurement digest passes
    // only via freeze-config parameter equivalence.
    const comparison = compareSummaries(before, after,
      { beforeFreeze: baselineFreeze, afterFreeze: refrozen, toolEquivalence })
    assert.equal(comparison.comparability.measurementProtocolEqual, true)
    assert.equal(comparison.comparability.baselineProtocolSha256, baselineFreeze.protocolSha256)
    assert.equal(comparison.comparability.optimizedProtocolSha256, refrozen.protocolSha256)

    const baseDir = path.join(baselineResults, 'synthetic-baseline-' + caseId)
    fs.mkdirSync(baseDir, { recursive: true })
    before.evidenceDir = baseDir
    fs.writeFileSync(path.join(baseDir, 'raw.jtl'), formatCsv(rawRows(caseId)))
    fs.writeFileSync(path.join(baseDir, 'timing.json'), JSON.stringify(window) + '\n')
    fs.writeFileSync(path.join(baseDir, 'summary.json'), JSON.stringify(before, null, 2) + '\n')
    baselineCases.push(before)

    const dir = path.join(tmp, 'optimized', caseId)
    fs.mkdirSync(dir, { recursive: true })
    after.evidenceDir = dir
    fs.writeFileSync(path.join(dir, 'raw.jtl'), formatCsv(rawRows(caseId)))
    fs.writeFileSync(path.join(dir, 'timing.json'), JSON.stringify(window) + '\n')
    fs.writeFileSync(path.join(dir, 'summary.json'), JSON.stringify(after, null, 2) + '\n')
    completed.push({ case: caseId, evidenceDir: dir, summary: after })
  }
  fs.mkdirSync(campaign, { recursive: true })
  fs.writeFileSync(path.join(campaign, 'status.json'), JSON.stringify(
    { stage: 'completed', completed, freezePath: refrozenPath }, null, 2) + '\n')
  fs.writeFileSync(path.join(campaign, 'cleanup.json'), JSON.stringify(
    { ownedStackStoppedAndPortsClosed: true, dataMatchesFrozenSnapshot: true }) + '\n')
  const baselineMetrics = path.join(tmp, 'baseline-metrics.json')
  fs.writeFileSync(baselineMetrics, JSON.stringify({ cases: baselineCases }, null, 2) + '\n')
  const manifest = path.join(tmp, 'manifest.json')
  fs.writeFileSync(manifest, JSON.stringify([{
    Path: 'freeze-baseline.json',
    Hash: fileSha(path.join(ROOT, 'freeze-baseline.json')).toUpperCase()
  }]) + '\n')
  const outDir = path.join(tmp, 'out')
  const runFinalize = freezePath => spawnSync(process.execPath, [
    path.join(ROOT, 'scripts', 'finalize.mjs'), '--campaign', campaign,
    '--baseline-metrics', baselineMetrics, '--baseline-results', baselineResults,
    '--baseline-freeze', path.join(ROOT, 'freeze-baseline.json'),
    '--freeze', freezePath, '--manifest', manifest, '--out-dir', outDir
  ], { encoding: 'utf8' })
  const ok = runFinalize(refrozenPath)
  assert.equal(ok.status, 0, 'finalize after refreeze failed: ' + (ok.stderr || ok.stdout))
  const summary = readJson(path.join(outDir, 'comparison-summary.json'))
  assert.equal(summary.comparisons.length, 6)
  assert.equal(summary.baselineHistoricalProtocolSha256, baselineFreeze.protocolSha256)
  assert.equal(summary.optimizedProtocolSha256, refrozen.protocolSha256)
  assert.equal(summary.measurementProtocolSha256, refrozen.measurementProtocolSha256)
  assert.ok(summary.baselineToolSha256 && summary.optimizedToolSha256)
  assert.equal(summary.rawBaselineMetricsRecomputed, true)

  // Negative: a measurement-parameter change must still be refused.
  const bad = JSON.parse(JSON.stringify(refrozen))
  bad.config.timing.measureSeconds += 1
  const badPath = path.join(tmp, 'freeze-bad.json')
  fs.writeFileSync(badPath, JSON.stringify(bad, null, 2) + '\n')
  // Refused either by freeze internal-consistency binding (digest no
  // longer recomputes from the tampered config) or parameter comparison.
  assert.throws(() => compareSummaries(baselineCases[0], completed[0].summary,
    { beforeFreeze: baselineFreeze, afterFreeze: bad, toolEquivalence }),
    /measurement protocol parameters|does not recompute from its config/)
  fs.rmSync(outDir, { recursive: true, force: true })
  const refused = runFinalize(badPath)
  assert.notEqual(refused.status, 0, 'finalize must refuse mismatched measurement parameters')
  assert.match(refused.stderr + refused.stdout, /measurement protocol parameters|does not recompute from its config/)

  // Negative: summary digests that do not belong to the supplied freeze
  // must be refused by per-side binding, even with legal freezes and
  // mutually agreeing summaries.
  const bogus = '0'.repeat(64)
  const tamperedAfter = { ...completed[0].summary, protocolSha256: bogus,
    measurementProtocolSha256: bogus, toolSha256: bogus }
  assert.throws(() => compareSummaries(baselineCases[0], tamperedAfter,
    { beforeFreeze: baselineFreeze, afterFreeze: refrozen, toolEquivalence }),
    /summary\/freeze binding/)
  const tamperedBefore = { ...baselineCases[0], dataSha256: bogus }
  const tamperedAfterData = { ...completed[0].summary, dataSha256: bogus }
  assert.throws(() => compareSummaries(tamperedBefore, tamperedAfterData,
    { beforeFreeze: baselineFreeze, afterFreeze: refrozen, toolEquivalence }),
    /summary\/freeze binding/)
  // finalize shares the same entry point: tamper both sides' dataSha256
  // on disk (summaries agree with each other, not with their freezes).
  const tamperedMetrics = path.join(tmp, 'baseline-metrics-tampered.json')
  fs.writeFileSync(tamperedMetrics, JSON.stringify(
    { cases: baselineCases.map(c => ({ ...c, dataSha256: bogus })) }, null, 2) + '\n')
  for (const done of completed) {
    const file = path.join(done.evidenceDir, 'summary.json')
    const saved = readJson(file); saved.dataSha256 = bogus
    fs.writeFileSync(file, JSON.stringify(saved, null, 2) + '\n')
  }
  fs.rmSync(outDir, { recursive: true, force: true })
  const bindingRefused = spawnSync(process.execPath, [
    path.join(ROOT, 'scripts', 'finalize.mjs'), '--campaign', campaign,
    '--baseline-metrics', tamperedMetrics, '--baseline-results', baselineResults,
    '--baseline-freeze', path.join(ROOT, 'freeze-baseline.json'),
    '--freeze', refrozenPath, '--manifest', manifest, '--out-dir', outDir
  ], { encoding: 'utf8' })
  assert.notEqual(bindingRefused.status, 0,
    'finalize must refuse summaries not bound to their freezes')
  assert.match(bindingRefused.stderr + bindingRefused.stdout,
    /summary\/freeze binding|does not match saved summary/)

  // Negative: an unregistered tool-hash combination must be refused even
  // when toolSha256 is recomputed and the summary is rebound to match.
  const unregistered = JSON.parse(JSON.stringify(refrozen))
  unregistered.toolHashes['scripts/perf.mjs'] = 'f'.repeat(64)
  unregistered.toolSha256 = toolSha256(unregistered.toolHashes)
  const reboundAfter = { ...completed[0].summary, dataSha256: refrozen.dataSha256,
    toolSha256: unregistered.toolSha256 }
  assert.throws(() => compareSummaries(baselineCases[0], reboundAfter,
    { beforeFreeze: baselineFreeze, afterFreeze: unregistered, toolEquivalence }),
    /not registered in tool-compatibility record/)


  // --- Adversarial negatives (reviewer-style counterexamples) ---
  const goodBefore = baselineCases[0]
  const goodAfter = { ...completed[0].summary, dataSha256: refrozen.dataSha256 }
  const ctx = { beforeFreeze: baselineFreeze, afterFreeze: refrozen, toolEquivalence }
  const mustRefuse = (label, fn, pattern) => assert.throws(fn, pattern, label)
  // Metric/verdict tampering with digests left binding-clean.
  mustRefuse('p90 tamper', () => compareSummaries(goodBefore, { ...goodAfter, p90Ms: 99999 }, ctx), /p90Pass|verdict/)
  mustRefuse('errors tamper', () => compareSummaries(goodBefore, { ...goodAfter, errors: 100 }, ctx), /errorPercent|errorPass|verdict/)
  mustRefuse('samples/tps tamper', () => compareSummaries(goodBefore, { ...goodAfter, samples: 10 }, ctx), /tps|scenarioValid/)
  mustRefuse('scenarioValid string', () => compareSummaries(goodBefore, { ...goodAfter, scenarioValid: 'false' }, ctx), /must be boolean/)
  mustRefuse('unknown case', () => compareSummaries({ ...goodBefore, case: 'evil-999' }, { ...goodAfter, case: 'evil-999' }, ctx), /case unknown/)
  mustRefuse('wrong role', () => compareSummaries(goodBefore, { ...goodAfter, role: 'ORGANIZATION' }, ctx), /role/)
  mustRefuse('actor tamper', () => compareSummaries(goodBefore, { ...goodAfter, actorId: 999 }, ctx), /actor/)
  mustRefuse('shortened window', () => compareSummaries(
    { ...goodBefore, measureSeconds: 1, tps: goodBefore.samples },
    { ...goodAfter, measureSeconds: 1, tps: goodAfter.samples }, ctx), /measureSeconds/)
  // Stripped/null core identity fields must not no-op the binding.
  for (const mode of ['delete', 'null']) {
    const b = { ...goodBefore }, a = { ...goodAfter }
    for (const s of [b, a]) for (const k of ['dataSha256', 'baselineCommit', 'commit', 'protocolSha256'])
      mode === 'delete' ? delete s[k] : s[k] = null
    mustRefuse('core fields ' + mode, () => compareSummaries(b, a, ctx), /core field|mismatch|must be/)
  }
  // No-freeze / one-freeze comparisons are refused outright.
  mustRefuse('no freezes', () => compareSummaries(goodBefore, goodAfter, {}), /freezes are required/)
  mustRefuse('one freeze', () => compareSummaries(goodBefore, goodAfter, { beforeFreeze: baselineFreeze }), /freezes are required/)
  // Freeze shape: extra/missing tool files, empty config.
  const extraTool = structuredClone(refrozen)
  extraTool.toolHashes['plans/evil.groovy'] = 'c'.repeat(64)
  extraTool.toolSha256 = toolSha256(extraTool.toolHashes)
  mustRefuse('extra tool file', () => compareSummaries(goodBefore,
    { ...goodAfter, toolSha256: extraTool.toolSha256 },
    { ...ctx, afterFreeze: extraTool }), /exactly the frozen tool set/)
  const missingToolB = structuredClone(baselineFreeze), missingToolA = structuredClone(refrozen)
  delete missingToolB.toolHashes['plans/issue23.jmx']; delete missingToolA.toolHashes['plans/issue23.jmx']
  missingToolB.protocolSha256 = sha(canonical(legacyProtocol(missingToolB.config, missingToolB.toolHashes)))
  missingToolA.toolSha256 = toolSha256(missingToolA.toolHashes)
  mustRefuse('missing impactful tool both sides', () => compareSummaries(
    { ...goodBefore, protocolSha256: missingToolB.protocolSha256 },
    { ...goodAfter, toolSha256: missingToolA.toolSha256 },
    { beforeFreeze: missingToolB, afterFreeze: missingToolA, toolEquivalence }), /exactly the frozen tool set/)
  // Tampered compatibility record cannot register an arbitrary pair:
  // current hashes anchor to committed files, historical to the freeze.
  const tamperedRecord = structuredClone(tc)
  tamperedRecord.tools.find(t => t.file === 'scripts/perf.mjs').currentSha256 = 'f'.repeat(64)
  const unreg2 = structuredClone(refrozen)
  unreg2.toolHashes['scripts/perf.mjs'] = 'f'.repeat(64)
  unreg2.toolSha256 = toolSha256(unreg2.toolHashes)
  mustRefuse('tampered compatibility record', () => compareSummaries(goodBefore,
    { ...goodAfter, toolSha256: unreg2.toolSha256 },
    { beforeFreeze: baselineFreeze, afterFreeze: unreg2,
      toolEquivalence: { ...tamperedRecord, equivalent: true } }),
    /not the committed file hash|not registered/)
  const dupRecord = structuredClone(tc)
  dupRecord.tools.push({ ...dupRecord.tools[0] })
  mustRefuse('duplicate compatibility entry', () => compareSummaries(goodBefore, goodAfter,
    { ...ctx, toolEquivalence: { ...dupRecord, equivalent: true } }), /duplicate entry/)
  // Measurement identity: actors / baseUrl / pool settings are protocol.
  for (const [label, mutate] of [
    ['actor config change', f => { f.config.actors.volunteerUserId = 999 }],
    ['baseUrl change', f => { f.config.baseUrl = 'http://127.0.0.1:9999' }],
    ['pool settings change', f => { f.config.environment.connectionPoolSettings.businessMaximum = 100 }]
  ]) {
    const f = structuredClone(refrozen); mutate(f)
    f.measurementProtocolSha256 = f.protocolSha256 = measurementProtocolSha256(f.config)
    mustRefuse(label, () => compareSummaries(goodBefore,
      { ...goodAfter, protocolSha256: f.protocolSha256, measurementProtocolSha256: f.measurementProtocolSha256,
        actorId: f.config.actors.volunteerUserId },
      { ...ctx, afterFreeze: f }), /measurement protocol parameters|actorId/)
  }
  // Metrics: too few samples / non-integer JTL fields are not a PASS.
  const sparse = metrics([
    { timeStamp: '99000', elapsed: '1000' }, { timeStamp: '100000', elapsed: '10' },
    { timeStamp: '220000', elapsed: '1000' }
  ].map(r => ({ ...r, label: 'API-list-50', responseCode: '200', success: 'true',
    grpThreads: '50', failureMessage: '' })), window, 'list-50')
  assert.equal(sparse.scenarioValid, false, 'one measured sample must not be scenario-valid')
  assert.equal(sparse.verdict, 'INVALID')
  assert.throws(() => metrics([
    { timeStamp: '99000', elapsed: '1000' }, { timeStamp: '100000', elapsed: '0xA' },
    { timeStamp: '220000', elapsed: '1000' }
  ].map(r => ({ ...r, label: 'API-list-50', responseCode: '200', success: 'true',
    grpThreads: '50', failureMessage: '' })), window, 'list-50'), /integer expected/)
  // Boolean flag with a value must not start a real run; unknown options refuse.
  for (const [script, argv] of [
    ['scripts/run-campaign.mjs', ['--execute', 'false']],
    ['equivalence/query-parity.mjs', ['--execute', 'false']],
    ['scripts/finalize.mjs', ['--check', '--bogus', 'x']],
    ['scripts/perf.mjs', ['check', '--bogus']]
  ]) {
    const r = spawnSync(process.execPath, [path.join(ROOT, script), ...argv], { encoding: 'utf8' })
    assert.notEqual(r.status, 0, script + ' ' + argv.join(' ') + ' must be refused')
  }

  console.log(JSON.stringify({ status: 'REFREEZE_REGRESSION_PASS',
    cases: 6, baselineHistoricalProtocolSha256: baselineFreeze.protocolSha256,
    optimizedMeasurementProtocolSha256: refrozen.measurementProtocolSha256,
    negativeCases: ['measureSeconds+1 refused by compareSummaries and finalize',
      'summary digest/data mismatch vs its freeze refused (compareSummaries and finalize)',
      'unregistered tool-hash combination refused despite recomputed toolSha256',
      'metric/verdict/actor/role/case/window tampering refused',
      'stripped/null core identity fields refused; no-freeze comparison refused',
      'extra/missing freeze tool files refused; tampered/duplicate compatibility record refused',
      'actor/baseUrl/pool measurement-identity changes refused',
      'sparse/non-integer JTL not PASS; boolean-flag values and unknown options refused'] }))
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
