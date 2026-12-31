// SQL equivalence check for the Issue #23 list-query optimization:
// original vs narrow-key pagination SQL must return byte-identical ordered
// rows (dynamic serverTime replaced by a fixed value) for 10 filter cases.
//
// Clean checkout: running without --execute only prints the plan and what
// local material is needed; it opens no database connection.
// Real run (isolated local MySQL restored from the frozen snapshot):
//   node docs/evidence/issue23/equivalence/query-parity.mjs --execute \
//     [--local-config <campaign.local.json>] [--output <file>] \
//     [--signatures-output <file>] [--volunteer-id <id>] [--detail-id <id>]
// DB credentials come from the uncommitted local config (see
// config/campaign.local.template.json), never from this file.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { sql, verifySignatures, sha, loadLocalConfig, localConfigPath, EVIDENCE_ROOT } from '../scripts/lab/lib.mjs'
import { readJson, parseOptions } from '../scripts/lib.mjs'

process.on('uncaughtException', e => { console.error(e.message); process.exit(1) })
const opt = parseOptions(process.argv.slice(2), {
  booleans: ['execute', 'overwrite'],
  values: ['local-config', 'output', 'signatures-output', 'volunteer-id', 'detail-id']
})

// Frozen actor/detail defaults come from the committed freeze record so a
// rerun on the same snapshot needs no extra arguments; override when the
// local snapshot was rebuilt with different fixture ids.
const freeze = readJson(path.join(EVIDENCE_ROOT, 'freeze-baseline.json'))
const volunteerId = String(opt['volunteer-id'] ?? freeze.config.actors.volunteerUserId)
const detailId = String(opt['detail-id'] ?? freeze.config.expected.detail.id)
assert.match(volunteerId, /^\d+$/); assert.match(detailId, /^\d+$/)
const output = path.resolve(opt.output || path.join(EVIDENCE_ROOT, 'equivalence', 'query-parity.local.json'))
const signaturesOutput = path.resolve(opt['signatures-output'] || path.join(EVIDENCE_ROOT, 'equivalence', 'after-sql-parity-signatures.local.json'))

const from = ' FROM activity a JOIN activity_version v ON v.id=a.effective_version_id JOIN organization_profile o ON o.user_id=a.organization_id '
const fieldBase = "a.id,a.effective_version_id,v.title,v.category,v.location,o.organization_name,v.capacity,a.registered_count,v.start_time,v.end_time,v.registration_deadline,'stable' AS server_time,v.description_html,a.summary_html,a.summary_updated_at"
const cases = [
  { name: 'first-page-volunteer', where: '1=1', user: volunteerId, limit: 20, offset: 0 },
  { name: 'second-page-volunteer', where: '1=1', user: volunteerId, limit: 20, offset: 20 },
  { name: 'later-page-anonymous', where: '1=1', user: 'NULL', limit: 100, offset: 500 },
  { name: 'past-last-page', where: '1=1', user: volunteerId, limit: 20, offset: 10000 },
  { name: 'keyword-location', where: "(LOCATE('虚构',v.title)>0 OR LOCATE('虚构',v.location)>0 OR LOCATE('虚构',o.organization_name)>0)", user: volunteerId, limit: 20, offset: 0 },
  { name: 'no-match-literal-percent', where: "LOCATE('%_missing',v.title)>0", user: volunteerId, limit: 20, offset: 0 },
  { name: 'date-category-combination', where: "v.start_time>='2035-07-01' AND v.start_time<'2035-08-01' AND v.category=(SELECT category FROM activity_version WHERE id=" + detailId + ')', user: volunteerId, limit: 20, offset: 20 },
  { name: 'history-range', where: "v.start_time>='2025-01-01' AND v.start_time<'2026-01-01'", user: 'NULL', limit: 20, offset: 0 },
  { name: 'one-result-size', where: '1=1', user: volunteerId, limit: 1, offset: 1 },
  { name: 'unknown-volunteer-empty-mine', where: '1=1', user: '999999', limit: 20, offset: 0 }
]

if (!opt.execute) {
  console.log(JSON.stringify({
    status: 'DRY_RUN',
    cases: cases.map(c => c.name),
    databaseRequests: 0,
    localConfigFound: Boolean(localConfigPath(opt['local-config'])),
    requires: [
      'isolated local MySQL restored from the frozen data snapshot (not a shared/demo database)',
      'uncommitted local config: copy config/campaign.local.template.json to config/campaign.local.json and fill MYSQL_EXE/DB_HOST/DB_PORT/DB_NAME/DB_USER/DB_PASSWORD/DATASET_FREEZE_FILE, or set YIXING_PERF_LOCAL_CONFIG',
      'dataset-freeze.json recorded at snapshot freeze time (tableSignatures) for the post-check signature comparison'
    ],
    executeCommand: 'node docs/evidence/issue23/equivalence/query-parity.mjs --execute',
    output, signaturesOutput
  }, null, 2))
  process.exit(0)
}

for (const target of [output, signaturesOutput]) {
  assert.ok(opt.overwrite || !fs.existsSync(target),
    'Refusing to overwrite ' + target + ' (pass a fresh --output/--signatures-output or --overwrite)')
  assert.ok(!/equivalence\/(query-parity|sql-equivalence)\.json$/.test(target.replace(/\\/g, '/')),
    'Refusing to overwrite committed equivalence evidence: ' + target)
}
const cfg = loadLocalConfig(opt['local-config'])
const results = cases.map(c => {
  const fields = fieldBase + ', (SELECT r.status FROM registration r WHERE r.activity_id=a.id AND r.volunteer_id=' + c.user + ') AS mine'
  const oldSql = 'SELECT ' + fields + from + ' WHERE ' + c.where + ' ORDER BY v.start_time DESC,a.id DESC LIMIT ' + c.limit + ' OFFSET ' + c.offset
  const nextSql = 'SELECT ' + fields + ' FROM (SELECT a.id,a.effective_version_id,v.start_time' + from + ' WHERE ' + c.where + ' ORDER BY v.start_time DESC,a.id DESC LIMIT ' + c.limit + ' OFFSET ' + c.offset + ') page JOIN activity a ON a.id=page.id JOIN activity_version v ON v.id=page.effective_version_id JOIN organization_profile o ON o.user_id=a.organization_id ORDER BY page.start_time DESC,page.id DESC'
  const a = sql(oldSql, false, cfg), b = sql(nextSql, false, cfg)
  assert.equal(b, a, c.name)
  return { name: c.name, result: 'PASS', rows: a ? a.split('\n').length : 0, orderedAllFieldsSha256: sha(a) }
})
verifySignatures(signaturesOutput, { cfg })
fs.mkdirSync(path.dirname(output), { recursive: true })
fs.writeFileSync(output, JSON.stringify({ checkedAt: new Date().toISOString(), result: 'PASS', serverTimeExcludedFromByteEquality: true, cases: results }, null, 2) + '\n')
console.log(JSON.stringify(results, null, 2))
