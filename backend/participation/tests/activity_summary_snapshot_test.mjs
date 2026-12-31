// Two sessions against a newly created fictional fixture in the isolated database.
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
const dir = process.env.YIXING_TEST_DIR || 'D:/Codex/yixing-issue18-test'
const env = JSON.parse(readFileSync(dir + '/env.json', 'utf8'))
assert.equal(env.DB_NAME, 'yixing_b_test')
assert.equal(env.DB_HOST, '127.0.0.1')
assert.equal(env.DB_PORT, '23318')
const mysql = process.env.YIXING_MYSQL_EXE || 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe'
const args = ['--no-defaults', '--host=127.0.0.1', '--port=23318', '--user=root', '--database=yixing_b_test', '--default-character-set=utf8mb4', '-N', '-B']
const sql = input => execFileSync(mysql, args, { input, encoding: 'utf8' })
const mysqlVersion = sql('SELECT VERSION();').trim()
async function call(path, token, method = 'GET', body, expected = 200) {
  const response = await fetch('http://127.0.0.1:23818/api/' + path, { method,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  assert.equal(response.status, expected, path)
  return (await response.json()).data
}
const login = async username => (await call('auth/login', null, 'POST', { username, password: env.DEMO_PASSWORD })).accessToken
const owner = await login('org_a'), admin = await login('admin_demo')
const created = await call('activities', owner, 'POST', { title: `总结快照并发验证${Date.now()}`, category: '虚构测试', location: '虚构公园', capacity: 5,
  descriptionHtml: '<p>虚构快照验证</p>', registrationDeadline: '2031-06-01T08:00:00+08:00', startTime: '2031-06-01T09:00:00+08:00', endTime: '2031-06-01T11:00:00+08:00',
}, 201)
const application = await call(`activities/${created.id}/review-applications`, owner, 'POST', { candidateVersionId: created.draftVersionId, baseVersionId: null, draftRevision: 1 }, 201)
await call(`admin/activity-review-applications/${application.applicationId}/decision`, admin, 'POST', { candidateVersionId: created.draftVersionId, baseVersionId: null, decision: 'APPROVED' })
const id = Number(created.id)
const timestamp = revision => new Date(Date.UTC(2026, 0, 1) + revision * 1000).toISOString().slice(0, 19)
sql(`SET time_zone='+08:00'; UPDATE activity_version SET registration_deadline=NOW()-INTERVAL 3 HOUR,start_time=NOW()-INTERVAL 2 HOUR,end_time=NOW()-INTERVAL 1 HOUR WHERE activity_id=${id}; UPDATE activity SET summary_html='<p>pair-0</p>',summary_updated_at='${timestamp(0).replace('T', ' ')}' WHERE id=${id};`)

let writerError = ''
const writer = spawn(mysql, args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] })
writer.stderr.on('data', bytes => { writerError += bytes.toString() })
const finished = new Promise(resolve => { writer.on('error', error => { writerError += error.message; resolve() }); writer.on('exit', code => { if (code) writerError += ` exit=${code}`; resolve() }) })
writer.stdin.end("SET time_zone='+08:00';" + Array.from({ length: 200 }, (_, index) => {
  const revision = index + 1
  return `UPDATE activity SET summary_html='<p>pair-${revision}</p>',summary_updated_at='${timestamp(revision).replace('T', ' ')}' WHERE id=${id}; DO SLEEP(0.005);`
}).join('\n'))
const versions = new Set()
try {
  for (let read = 0; read < 100; read++) {
    const detail = await call(`organization/activities/${id}`, owner)
    const match = /^<p>pair-(\d+)<\/p>$/.exec(detail.summaryHtml)
    assert.ok(match, 'unexpected fixture content')
    const revision = Number(match[1])
    assert.equal(Date.parse(detail.summaryUpdatedAt), Date.parse(timestamp(revision) + '+08:00'), '正文与更新时间必须来自同一版本')
    versions.add(revision)
  }
} finally { await finished }
assert.equal(writerError, '')
assert.ok(versions.size > 1, 'must observe multiple committed writer revisions')
const evidence = { testedAt: new Date().toISOString(), activityId: id, mode: `isolated MySQL ${mysqlVersion} + participation-demo`, writerUpdates: 200, detailReads: 100,
  observedVersions: versions.size, minVersion: Math.min(...versions), maxVersion: Math.max(...versions), result: 'PASS: every observed text/timestamp pair matched',
  scope: 'One MySQL writer session and HTTP reader, fictional fixture; not exhaustive concurrency schedules; not formal A authentication' }
writeFileSync('docs/evidence/activity-summary-snapshot-b.json', JSON.stringify(evidence, null, 2) + '\n')
console.log(JSON.stringify(evidence, null, 2))
