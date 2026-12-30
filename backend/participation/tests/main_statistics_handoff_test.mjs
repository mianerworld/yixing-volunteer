// Run after real_verification_activity_test.mjs against the same new isolated fixture.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
const configPath = process.env.YIXING_VERIFICATION_CONFIG
assert.ok(configPath, 'Set the private isolated configuration path')
const cfg = JSON.parse(readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''))
assert.equal(cfg.DB_HOST, '127.0.0.1')
assert.match(cfg.DB_NAME, /^yixing_rv_[a-f0-9]+_test$/)
const fixture = JSON.parse(readFileSync(resolve(configPath, '..', 'browser-accounts.json'), 'utf8'))
const checks = []
const base = 'http://127.0.0.1:' + cfg.FRONTEND_PORT + '/api/'
const sql = input => execFileSync(cfg.MYSQL_EXE,
  ['--no-defaults', '--host=' + cfg.DB_HOST, '--port=' + cfg.DB_PORT, '--user=' + cfg.DB_USER,
    '--database=' + cfg.DB_NAME, '--default-character-set=utf8mb4', '-N', '-B'],
  { input: "SET time_zone='+08:00';\n" + input, encoding: 'utf8', env: { ...process.env, MYSQL_PWD: cfg.DB_PASSWORD } }).trim()
async function call(path, token, method = 'GET', body, expected = 200) {
  const response = await fetch(base + path, { method,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) })
  checks.push({ path, method, expected, actual: response.status })
  assert.equal(response.status, expected, method + ' ' + path)
  if (response.headers.get('content-type')?.startsWith('image/')) return Buffer.from(await response.arrayBuffer())
  return (await response.json()).data
}
const tokens = {}
for (const name of ['admin', 'org', 'vol', 'ui_org']) {
  const result = await call('auth/login', null, 'POST', { username: fixture.users[name].username, password: fixture.password })
  const claims = JSON.parse(Buffer.from(result.accessToken.split('.')[1], 'base64url').toString())
  assert.ok(Object.hasOwn(claims, 'ver'))
  assert.ok(!Object.hasOwn(claims, 'tokenVersion'))
  tokens[name] = result.accessToken
}
const { admin, org, vol, ui_org: unverified } = tokens
await call('users/me/profile', org)
await call('users/me/profile', vol)
const activityId = fixture.firstActivityId
assert.ok(Number.isSafeInteger(activityId) && activityId > 0)
await call('users/me/timeline', null, 'GET', undefined, 401)
await call('statistics/dashboard', null, 'GET', undefined, 401)
assert.equal((await call('users/me/timeline?page=1&pageSize=20', vol)).records.total, 0)
assert.equal((await call('statistics/dashboard', org)).totalMinutes, 0)
await call('statistics/dashboard', vol, 'GET', undefined, 403)
await call('statistics/dashboard', unverified, 'GET', undefined, 403)
await call('activities/' + activityId + '/summary', org, 'PUT', { contentHtml: '<p>未结束拒绝</p>' }, 409)
// Historical time setup only in this newly created isolated fixture; not a business edit.
const owner = sql('SELECT organization_id FROM activity WHERE id=' + activityId + ';')
assert.equal(Number(owner), fixture.users.org.id)
sql('UPDATE activity_version v JOIN activity a ON a.effective_version_id=v.id SET v.start_time=NOW(6)-INTERVAL 3 HOUR,v.end_time=NOW(6)-INTERVAL 1 HOUR,v.registration_deadline=NOW(6)-INTERVAL 4 HOUR WHERE a.id=' + activityId + ' AND a.organization_id=' + fixture.users.org.id + ';')
const recordId = Number(sql('SELECT id FROM registration WHERE activity_id=' + activityId + ' AND volunteer_id=' + fixture.users.vol.id + ';'))
assert.ok(Number.isSafeInteger(recordId) && recordId > 0)
await call('registrations/' + recordId + '/confirmation', org, 'POST', { attendance: 'PRESENT', minutes: 60, content: '虚构整理图书60分钟' }, 201)
const form = new FormData()
const png = readFileSync(new URL('./fixtures/verification.png', import.meta.url))
form.append('purpose', 'SUMMARY')
form.append('file', new Blob([png], { type: 'image/png' }), '虚构成果.png')
const picture = await call('files/activity-images', org, 'POST', form, 201)
const html = '<p><strong>虚构服务成果</strong></p><ul><li>整理图书60分钟</li></ul><img src="' + picture.readPath + '">'
const saved = await call('activities/' + activityId + '/summary', org, 'PUT', { contentHtml: html })
assert.ok(saved.contentHtml.includes('<strong>'))
assert.ok(saved.contentHtml.includes(picture.readPath))
const detail = await call('activities/' + activityId)
assert.equal(detail.summaryHtml, saved.contentHtml)
assert.equal(detail.summaryUpdatedAt, saved.updatedAt)
const publicImage = await call(picture.readPath.slice(5))
// Activity uploads are decoded/re-encoded; compare format/dimensions, not original metadata bytes.
assert.ok(publicImage.subarray(0, 8).equals(png.subarray(0, 8)))
assert.equal(publicImage.readUInt32BE(16), png.readUInt32BE(16))
assert.equal(publicImage.readUInt32BE(20), png.readUInt32BE(20))
const timeline = await call('users/me/timeline?page=1&pageSize=20', vol)
assert.equal(timeline.totalMinutes, 60)
assert.equal(timeline.records.total, 1)
assert.equal(timeline.records.items[0].activityId, activityId)
const dashboard = await call('statistics/dashboard?page=1&pageSize=20', org)
for (const [key, value] of Object.entries({ totalMinutes: 60, volunteerCount: 1, participationCount: 1, activityCount: 1 })) assert.equal(dashboard[key], value)
assert.equal((await call('statistics/dashboard?organizationId=' + fixture.users.org.id, admin)).totalMinutes, 60)
assert.equal((await call('statistics/dashboard?organizationId=' + fixture.users.other.id, admin)).totalMinutes, 0)
await call('statistics/dashboard?organizationId=' + fixture.users.other.id, org, 'GET', undefined, 403)
const ranking = await call('rankings')
assert.equal(ranking.items[0].totalMinutes, 60)
assert.match(ranking.items[0].displayName, /\*\*$/)
const current = await call('users/me/verification', org)
const pending = await call('users/me/verification', org, 'POST', {
  revision: current.revision, organizationName: current.organizationName,
  leaderName: current.leaderName + '已整合', proofId: current.proofId }, 201)
assert.equal(pending.verificationStatus, 'PENDING')
await call('statistics/dashboard', org, 'GET', undefined, 403)
await call('admin/users/' + fixture.users.org.id + '/verification', admin, 'PATCH', {
  revision: pending.revision, decision: 'APPROVED', reason: null })
assert.equal((await call('statistics/dashboard', org)).totalMinutes, 60)
assert.equal((await call('users/me/timeline', vol)).totalMinutes, 60)
mkdirSync('docs/evidence/approved-main', { recursive: true })
const evidence = { testedAt: new Date().toISOString(), result: 'PASS', requestCount: checks.length,
  mysqlVersion: sql('SELECT VERSION();'), checks, expectedMinutes: 60,
  verified: ['同步个人中心后普通资料接口和实名接口均经认证服务正常读取', '真实登录令牌仅签发ver，无tokenVersion；时间轴和组织/管理员看板均200',
    '匿名统计401、错误角色/未实名组织/跨组织403，公开排行榜200',
    '新隔离库历史活动经真实组织服务确认形成60分钟数据，时间轴和看板一致且组织隔离',
    '真实图文总结保存与匿名回读正文、更新时间一致，成果图可公开读取',
    '组织重提实名后同一令牌看板403，再批准恢复200，历史统计和本人记录保持'],
  fixtureBoundary: 'Only fresh isolated database; one owned activity effective version dates adjusted by SQL for historical service/summary fixture. Verification, confirmation, summary and review changes use real HTTP. No existing user data modified.' }
writeFileSync('docs/evidence/approved-main/statistics-summary.json', JSON.stringify(evidence, null, 2) + '\n')
console.log(JSON.stringify({ result: evidence.result, requestCount: checks.length, expectedMinutes: 60 }))
