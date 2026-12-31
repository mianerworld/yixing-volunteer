// Real registration/verification/review workflow; credentials stay in an explicitly supplied private D-drive config.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const configPath = process.env.YIXING_VERIFICATION_CONFIG
assert.ok(configPath, 'Set YIXING_VERIFICATION_CONFIG to the private isolated configuration')
const cfg = JSON.parse(readFileSync(configPath, 'utf8').replace(/^\uFEFF/, ''))
assert.equal(cfg.DB_HOST, '127.0.0.1')
assert.match(cfg.DB_NAME, /^yixing_rv_[a-f0-9]+_test$/)
const base = `http://127.0.0.1:${cfg.FRONTEND_PORT}/api/`
const checks = [], flow = []
const sql = input => execFileSync(cfg.MYSQL_EXE,
  ['--no-defaults', `--host=${cfg.DB_HOST}`, `--port=${cfg.DB_PORT}`, `--user=${cfg.DB_USER}`,
    `--database=${cfg.DB_NAME}`, '--default-character-set=utf8mb4', '-N', '-B'],
  { input, encoding: 'utf8', env: { ...process.env, MYSQL_PWD: cfg.DB_PASSWORD } }).trim()
async function call(path, token, method = 'GET', body, expected = 200) {
  const response = await fetch(base + path, { method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body) })
  checks.push({ path, method, expected, actual: response.status })
  assert.equal(response.status, expected, `${method} ${path}`)
  if (response.headers.get('content-type')?.startsWith('image/')) {
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    return Buffer.from(await response.arrayBuffer())
  }
  return (await response.json()).data
}
const stamp = Date.now()
const users = {}
async function register(name, role) {
  const username = `rv_${stamp}_${name}`
  const row = await call('auth/register', null, 'POST', { username, password: cfg.TRIAL_PASSWORD, role }, 201)
  assert.equal(row.verificationStatus, 'UNSUBMITTED')
  users[name] = { id: Number(row.userId), username, role }
  return row.userId
}
const login = async name => (await call('auth/login', null, 'POST', { username: users[name].username, password: cfg.TRIAL_PASSWORD })).accessToken
await register('admin', 'VOLUNTEER')
// One-time administrator bootstrap in this brand-new isolated DB only. No verification status is changed by SQL.
sql(`UPDATE user_account SET role='ADMIN' WHERE id=${users.admin.id};`)
const admin = await login('admin')
for (const [name, role] of [['org', 'ORGANIZATION'], ['vol', 'VOLUNTEER'], ['other', 'ORGANIZATION']]) await register(name, role)
const org = await login('org'), vol = await login('vol'), other = await login('other')
const mine = token => call('users/me/verification', token)
let orgState = await mine(org), volState = await mine(vol)
assert.equal(orgState.revision, 0)
assert.equal(volState.revision, 0)
await call('users/me/verification', null, 'GET', undefined, 401)
await call('admin/verifications', vol, 'GET', undefined, 403)
const input = { title: `真实实名活动${stamp}`, category: '虚构联调', location: '虚构公益空间', capacity: 5,
  descriptionHtml: '<p>真实实名审核后的虚构活动。</p>', registrationDeadline: '2035-07-01T08:00:15+08:00',
  startTime: '2035-07-01T09:00:30+08:00', endTime: '2035-07-01T11:00:45+08:00' }
await call('activities', org, 'POST', input, 403)
flow.push('两类真实注册UNSUBMITTED，无实名档案；未通过组织发布403，普通账号访问实名管理403')
const png = readFileSync(process.env.YIXING_FIXTURE_PNG || new URL('./fixtures/verification.png', import.meta.url))
async function proof(token, bytes = png, status = 201) {
  const data = new FormData()
  data.append('file', new Blob([bytes], { type: 'image/png' }), '虚构证明.png')
  return call('files/proofs', token, 'POST', data, status)
}
const proofId = (await proof(org)).proofId
await proof(vol, png, 403)
await proof(org, Buffer.from('not-an-image'), 415)
await call(`files/proofs/${proofId}`, null, 'GET', undefined, 401)
await call(`files/proofs/${proofId}`, other, 'GET', undefined, 403)
const proofBytes = await call(`files/proofs/${proofId}`, org)
assert.ok(proofBytes.equals(await call(`files/proofs/${proofId}`, admin)))
await call(`files/activity-images/${proofId}`, admin, 'GET', undefined, 404)
const orgFields = { organizationName: '虚构真实实名公益组织', leaderName: '虚构负责人', proofId }
const submit = (token, fields, revision) => call('users/me/verification', token, 'POST', { revision, ...fields }, 201)
const decide = (id, revision, decision, reason = null, expected = 200) => call(`admin/users/${id}/verification`, admin,
  'PATCH', { revision, decision, reason }, expected)
orgState = await submit(org, orgFields, 0)
assert.equal(orgState.verificationStatus, 'PENDING')
assert.equal(orgState.revision, 1)
await call('users/me/verification', org, 'POST', { revision: 1, ...orgFields }, 409)
await call('activities', org, 'POST', input, 403)
const pending = await call('admin/verifications?status=PENDING&role=ORGANIZATION&page=1&pageSize=20', admin)
assert.ok(pending.items.some(row => row.userId === users.org.id))
assert.equal((await call(`admin/users/${users.org.id}/verification`, admin)).proofId, proofId)
await decide(users.org.id, 1, 'REJECTED', '请补充虚构负责人说明')
orgState = await mine(org)
assert.equal(orgState.verificationStatus, 'REJECTED')
assert.equal(orgState.rejectionReason, '请补充虚构负责人说明')
orgFields.leaderName = '虚构补充负责人'
orgState = await submit(org, orgFields, 1)
assert.equal(orgState.revision, 2)
await decide(users.org.id, 1, 'APPROVED', null, 409)
assert.equal((await mine(org)).verificationStatus, 'PENDING')
orgState = await decide(users.org.id, 2, 'APPROVED')
assert.equal(orgState.verificationStatus, 'APPROVED')
await decide(users.org.id, 2, 'APPROVED', null, 409)
assert.equal((await call('users/me', org)).verificationStatus, 'APPROVED')
flow.push('组织证明私有上传/逐次鉴权；真实提交→退回→查看原因→修改重提→批准，旧revision和重复审批409')
const pictureForm = new FormData()
pictureForm.append('purpose', 'DESCRIPTION')
pictureForm.append('file', new Blob([png], { type: 'image/png' }), '虚构活动图.png')
const picture = await call('files/activity-images', org, 'POST', pictureForm, 201)
input.descriptionHtml += `<img src="${picture.readPath}">`
async function publish(title) {
  const activity = await call('activities', org, 'POST', { ...input, title }, 201)
  await call(`activities/${activity.id}`, null, 'GET', undefined, 404)
  const application = await call(`activities/${activity.id}/review-applications`, org, 'POST', {
    candidateVersionId: activity.draftVersionId, baseVersionId: null, draftRevision: 1 }, 201)
  await call(`admin/activity-review-applications/${application.applicationId}`, admin)
  await call(`admin/activity-review-applications/${application.applicationId}/decision`, admin, 'POST', {
    candidateVersionId: activity.draftVersionId, baseVersionId: null, decision: 'APPROVED' })
  return activity
}
const first = await publish(input.title)
await call(picture.readPath.slice(5))
await call(`activities/${first.id}/registrations`, vol, 'POST', undefined, 403)
const volFields = { realName: '虚构真实实名志愿者', studentNumber: `RV-${stamp}` }
volState = await submit(vol, volFields, 0)
assert.equal(volState.verificationStatus, 'PENDING')
await call(`activities/${first.id}/registrations`, vol, 'POST', undefined, 403)
await decide(users.vol.id, 1, 'REJECTED', '请补充虚构姓名')
assert.equal((await mine(vol)).rejectionReason, '请补充虚构姓名')
volFields.realName = '虚构修订志愿者'
volState = await submit(vol, volFields, 1)
assert.equal(volState.revision, 2)
await decide(users.vol.id, 1, 'APPROVED', null, 409)
volState = await decide(users.vol.id, 2, 'APPROVED')
assert.equal(volState.verificationStatus, 'APPROVED')
const registration = await call(`activities/${first.id}/registrations`, vol, 'POST', undefined, 201)
await call(`activities/${first.id}/registrations`, vol, 'POST', undefined, 409)
const records = await call('users/me/registrations?page=1&pageSize=20', vol)
assert.equal(records.total, 1)
let publicDetail = await call(`activities/${first.id}`, vol)
assert.equal(publicDetail.myRegistrationStatus, 'REGISTERED')
assert.equal(publicDetail.registeredCount, 1)
assert.ok(!JSON.stringify(publicDetail).includes('proofId'))
flow.push('通过组织真实图文发布审核；志愿者提交→退回→重提→通过后报名201，未通过403，分页本人记录与公开余量一致')
const second = await publish(input.title + '第二场')
const beforeRecord = sql(`SELECT id,activity_id,volunteer_id,status,registered_at FROM registration WHERE id=${registration.id};`)
orgState = await submit(org, { ...orgFields, leaderName: '虚构第三版负责人' }, 2)
volState = await submit(vol, { ...volFields, realName: '虚构第三版志愿者' }, 2)
assert.equal(orgState.verificationStatus, 'PENDING')
assert.equal(volState.verificationStatus, 'PENDING')
await call('activities', org, 'POST', input, 403)
await call('organization/activities?page=1', org, 'GET', undefined, 403)
await call(`activities/${second.id}/registrations`, vol, 'POST', undefined, 403)
assert.equal(sql(`SELECT id,activity_id,volunteer_id,status,registered_at FROM registration WHERE id=${registration.id};`), beforeRecord)
assert.equal((await call('users/me/registrations?page=1&pageSize=20', vol)).total, 1)
await decide(users.org.id, 3, 'APPROVED')
await decide(users.vol.id, 3, 'APPROVED')
await call('activities', org, 'POST', { ...input, title: input.title + '恢复权限' }, 201)
await call(`activities/${second.id}/registrations`, vol, 'POST', undefined, 201)
assert.equal((await call('users/me/registrations?page=1&pageSize=20', vol)).total, 2)
assert.equal(sql(`SELECT id,activity_id,volunteer_id,status,registered_at FROM registration WHERE id=${registration.id};`), beforeRecord)
flow.push('已通过资料修改再次PENDING时发布/报名即时403；已有报名保留，管理员再次批准后同一登录令牌恢复业务权限')
// Independent untouched accounts for subsequent manual/browser verification.
await register('ui_org', 'ORGANIZATION')
await register('ui_vol', 'VOLUNTEER')
writeFileSync(resolve(configPath, '..', 'browser-accounts.json'), JSON.stringify({ password: cfg.TRIAL_PASSWORD, users,
  firstActivityId: first.id, secondActivityId: second.id }, null, 2))
const evidence = { testedAt: new Date().toISOString(), mysqlVersion: sql('SELECT VERSION();'), database: cfg.DB_NAME,
  requestCount: checks.length, checks, flow, result: 'PASS', verificationStateChanges: 'Only real submit/decision HTTP endpoints; no SQL changes to verification_status, revision or profiles.',
  bootstrap: 'One newly registered account made ADMIN by isolated setup SQL only; not an admin-management implementation.',
  fixtures: { users: Object.fromEntries(Object.entries(users).map(([name, item]) => [name, item.id])), activities: [first.id, second.id] },
  scope: 'A authentication/verification + C/B business JARs through actual Vite proxy; no participation-demo; not single-JAR deployment or MySQL8.4 validation.' }
writeFileSync('docs/evidence/real-verification-activity-b.json', JSON.stringify(evidence, null, 2) + '\n')
console.log(JSON.stringify({ result: evidence.result, requestCount: checks.length, flow, fixtures: evidence.fixtures }, null, 2))