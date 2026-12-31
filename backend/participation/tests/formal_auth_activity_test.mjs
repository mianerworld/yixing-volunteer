// Real A login + B/C API, only fictional fixtures in the existing isolated loopback test database.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const dir = process.env.YIXING_TEST_DIR || 'D:/Codex/yixing-issue18-test'
const env = JSON.parse(readFileSync(dir + '/env.json', 'utf8'))
assert.equal(env.DB_HOST, '127.0.0.1')
assert.equal(env.DB_PORT, '23318')
assert.equal(env.DB_NAME, 'yixing_b_test')
const sql = input => execFileSync(process.env.YIXING_MYSQL_EXE || 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe',
  ['--no-defaults', '--host=127.0.0.1', '--port=23318', '--user=root', '--database=yixing_b_test', '-N', '-B', '--default-character-set=utf8mb4'],
  { input, encoding: 'utf8' }).trim()
const auth = 'http://127.0.0.1:23819/api/'
const business = 'http://127.0.0.1:23818/api/'
const password = randomBytes(18).toString('base64url')
const stamp = Date.now()
const checks = []
let requests = 0
async function call(base, path, token, method = 'GET', body, expected = 200) {
  const response = await fetch(base + path, { method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  })
  requests++
  assert.equal(response.status, expected, `${method} ${path}: unexpected status`)
  if (response.headers.get('content-type')?.startsWith('image/')) return Buffer.from(await response.arrayBuffer())
  return (await response.json()).data
}
const api = (path, token, method = 'GET', body, expected = 200) => call(business, path, token, method, body, expected)
const users = {}
for (const [name, role] of [['owner', 'ORGANIZATION'], ['other', 'ORGANIZATION'], ['vol', 'VOLUNTEER'], ['admin', 'VOLUNTEER']]) {
  const username = `bf_${stamp}_${name}`
  const registered = await call(auth, 'auth/register', null, 'POST', { username, password, role }, 201)
  assert.equal(registered.verificationStatus, 'UNSUBMITTED')
  users[name] = { username, id: Number(registered.userId) }
}
const login = async name => {
  const result = await call(auth, 'auth/login', null, 'POST', { username: users[name].username, password })
  const claims = JSON.parse(Buffer.from(result.accessToken.split('.')[1], 'base64url'))
  assert.equal(claims.ver, 0)
  assert.ok(!Object.hasOwn(claims, 'tokenVersion'))
  assert.equal(claims.iss, 'yixing')
  assert.ok(claims.aud.includes('yixing-web'))
  return result.accessToken
}
let owner = await login('owner')
let vol = await login('vol')
await api('organization/activities', owner, 'GET', undefined, 403)
checks.push('真实注册为UNSUBMITTED；A签发ver/issuer/audience；未实名组织业务403')
// Only newly registered fictional accounts: this is fixture preparation, not a verification/admin API.
sql(`UPDATE user_account SET verification_status='APPROVED' WHERE id IN (${users.owner.id},${users.other.id},${users.vol.id});
  UPDATE user_account SET role='ADMIN' WHERE id=${users.admin.id};
  INSERT INTO organization_profile(user_id,organization_name,leader_name) VALUES
    (${users.owner.id},'虚构交接公益组织','虚构负责人'),(${users.other.id},'虚构其他组织','虚构负责人');
  INSERT INTO volunteer_profile(user_id,real_name,student_number) VALUES
    (${users.vol.id},'虚构交接志愿者','formal-${stamp}');`)
owner = await login('owner')
vol = await login('vol')
const other = await login('other'), admin = await login('admin')
for (const [name, token] of [['owner', owner], ['vol', vol], ['admin', admin]]) {
  assert.equal((await call(auth, 'users/me', token)).id, users[name].id)
  assert.equal((await api('users/me', token)).id, users[name].id)
}
await api('auth/login', null, 'POST', { username: 'org_a', password }, 404)
checks.push('同一正式令牌在A本人查询与业务本人查询均200；业务服务未启用演示登录')
async function upload(purpose) {
  const form = new FormData()
  form.append('purpose', purpose)
  form.append('file', new Blob([readFileSync(dir + '/sample.png')], { type: 'image/png' }), 'fixture.png')
  return api('files/activity-images', owner, 'POST', form, 201)
}
const image = await upload('DESCRIPTION')
const imagePath = image.readPath.slice(5)
await api(imagePath, null, 'GET', undefined, 401)
await api(imagePath, other, 'GET', undefined, 403)
assert.ok((await api(imagePath, admin)).length > 0)
const input = { title: `正式认证联调${stamp}`, category: '虚构联调', location: '原虚构地点', capacity: 5,
  registrationDeadline: '2031-07-01T08:00:15+08:00', startTime: '2031-07-01T09:00:30+08:00',
  endTime: '2031-07-01T11:00:45+08:00', descriptionHtml: `<p>真实账号虚构活动</p><img src="${image.readPath}">` }
await api('activities', null, 'POST', input, 401)
await api('activities', vol, 'POST', input, 403)
const activity = await api('activities', owner, 'POST', input, 201)
const id = activity.id
await api(`activities/${id}`, null, 'GET', undefined, 404)
await api(`organization/activities/${id}`, other, 'GET', undefined, 403)
const submit = (version, baseVersionId, revision) => api(`activities/${id}/review-applications`, owner, 'POST', {
  candidateVersionId: version, baseVersionId, draftRevision: revision }, 201)
const decide = (application, version, baseVersionId) => api(`admin/activity-review-applications/${application}/decision`, admin, 'POST', {
  candidateVersionId: version, baseVersionId, decision: 'APPROVED' })
let application = await submit(activity.draftVersionId, null, 1)
assert.ok((await api(`admin/activity-review-applications/${application.applicationId}`, admin)).candidateVersion.descriptionHtml.includes(image.readPath))
await decide(application.applicationId, activity.draftVersionId, null)
await api(imagePath)
checks.push('正式组织创建/初审发布；匿名和志愿者创建拒绝、他组织隔离；候选图管理员可读、匿名仅生效后可读')
const registration = await api(`activities/${id}/registrations`, vol, 'POST', undefined, 201)
let detail = await api(`activities/${id}`, vol)
assert.equal(detail.myRegistrationStatus, 'REGISTERED')
assert.equal(detail.registeredCount, 1)
const baseVersion = detail.effectiveVersionId
const draft = await api(`activities/${id}/drafts`, owner, 'POST', { sourceVersionId: baseVersion, baseVersionId: baseVersion }, 201)
const saved = await api(`activities/${id}`, owner, 'PATCH', { versionId: draft.draftVersionId, draftRevision: 1,
  baseVersionId: baseVersion, location: '新虚构地点', startTime: detail.startTime, endTime: detail.endTime,
  registrationDeadline: detail.registrationDeadline })
application = await submit(draft.draftVersionId, baseVersion, saved.draftRevision)
assert.equal((await api(`activities/${id}`, vol)).location, input.location)
await decide(application.applicationId, draft.draftVersionId, baseVersion)
detail = await api(`activities/${id}`, vol)
assert.equal(detail.location, '新虚构地点')
assert.equal(detail.id, id)
assert.equal(detail.registeredCount, 1)
assert.equal(detail.startTime, input.startTime)
assert.equal((await api(`users/me/registrations/${registration.id}`, vol)).activityId, id)
const search = await api(`activities?keyword=${encodeURIComponent(input.title)}&pageSize=20`, vol)
assert.ok(search.items.some(item => item.id === id && item.myRegistrationStatus === 'REGISTERED'))
checks.push('正式志愿者报名；修改复审期间展示原版，通过后换地点、非零秒与原报名保留；搜索回读本人报名状态')
const future = await api('activities', owner, 'POST', { ...input, title: input.title + '待浏览器' }, 201)
const futureApplication = await api(`activities/${future.id}/review-applications`, owner, 'POST', {
  candidateVersionId: future.draftVersionId, baseVersionId: null, draftRevision: 1 }, 201)
await api(`admin/activity-review-applications/${futureApplication.applicationId}/decision`, admin, 'POST', {
  candidateVersionId: future.draftVersionId, baseVersionId: null, decision: 'APPROVED' })
sql(`UPDATE activity_version SET registration_deadline=NOW()-INTERVAL 3 HOUR,start_time=NOW()-INTERVAL 2 HOUR,end_time=NOW()-INTERVAL 1 HOUR WHERE activity_id=${Number(id)};`)
const summaryImage = await upload('SUMMARY')
const summary = await api(`activities/${id}/summary`, owner, 'PUT', { contentHtml: `<p>虚构成果：完成正式身份联调。</p><img src="${summaryImage.readPath}">` })
assert.equal((await api(`activities/${id}`)).summaryHtml, summary.contentHtml)
assert.equal((await api(`organization/activities/${id}`, owner)).summaryUpdatedAt, summary.updatedAt)
await api(summaryImage.readPath.slice(5))
checks.push('结束夹具的正式组织图文总结保存，组织/匿名正文及更新时间一致，成果图公开')
const accountBefore = sql(`SELECT status,token_version,verification_status FROM user_account WHERE id=${users.owner.id};`)
try {
  sql(`UPDATE user_account SET status='DISABLED' WHERE id=${users.owner.id};`)
  await call(auth, 'users/me', owner, 'GET', undefined, 403)
  await api('organization/activities', owner, 'GET', undefined, 403)
  sql(`UPDATE user_account SET status='ACTIVE',token_version=token_version+1 WHERE id=${users.owner.id};`)
  await call(auth, 'users/me', owner, 'GET', undefined, 401)
  await api('organization/activities', owner, 'GET', undefined, 401)
} finally {
  sql(`UPDATE user_account SET status='ACTIVE',token_version=0 WHERE id=${users.owner.id};`)
}
assert.equal(sql(`SELECT status,token_version,verification_status FROM user_account WHERE id=${users.owner.id};`), accountBefore)
checks.push('同一正式会话停用两服务均403、恢复并增版本后旧令牌均401；虚构账号状态/版本已恢复并核对')
writeFileSync(dir + '/formal-browser-accounts.json', JSON.stringify({ password, users, activityId: id,
  futureActivityId: future.id, applicationId: futureApplication.applicationId }, null, 2))
const evidence = { testedAt: new Date().toISOString(), mysqlVersion: sql('SELECT VERSION();'), mode: 'real A registration/login, normal B/C service (no participation-demo)',
  httpChecks: requests, checks, fixtures: { users: Object.fromEntries(Object.entries(users).map(([name, user]) => [name, user.id])), activityId: id, futureActivityId: future.id },
  boundary: 'Verification approval, admin role and ended time prepared by SQL only for these new fictional fixtures; not verification/admin workflow or single-JAR integration.' }
writeFileSync('docs/evidence/formal-auth-activity-b.json', JSON.stringify(evidence, null, 2) + '\n')
console.log(JSON.stringify(evidence, null, 2))
