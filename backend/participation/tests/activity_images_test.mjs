// Integration fixture for the isolated loopback yixing_b_test database only.
// Credentials are read from a private local file, never included in test evidence.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const dir = process.env.YIXING_TEST_DIR || 'D:/Codex/yixing-issue18-test'
const env = JSON.parse(readFileSync(dir + '/env.json', 'utf8'))
assert.equal(env.DB_NAME, 'yixing_b_test')
assert.equal(env.DB_PORT, '23318')
const base = 'http://127.0.0.1:23818/api/'
const checks = []
async function call(path, token, method = 'GET', body, expected = 200) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  })
  assert.equal(response.status, expected, `${method} ${path}: ${response.status} ${await response.clone().text()}`)
  if (response.headers.get('content-type')?.startsWith('image/')) {
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    return Buffer.from(await response.arrayBuffer())
  }
  return (await response.json()).data
}
const login = async username => (await call('auth/login', null, 'POST', { username, password: env.DEMO_PASSWORD })).accessToken
const owner = await login('org_a'), other = await login('org_b'), admin = await login('admin_demo'), volunteer = await login('vol_a')
async function upload(token, purpose = 'DESCRIPTION', bytes = readFileSync(dir + '/sample.png'), type = 'image/png', expected = 201) {
  const form = new FormData()
  form.append('file', new Blob([bytes], { type }), 'same-name.png')
  form.append('purpose', purpose)
  return call('files/activity-images', token, 'POST', form, expected)
}
const one = await upload(owner), two = await upload(owner), foreign = await upload(other)
assert.notEqual(one.fileId, two.fileId)
assert.notEqual(one.readPath, two.readPath)
const path = image => image.readPath.slice(5)
await call(path(one), null, 'GET', undefined, 401)
await call(path(one), other, 'GET', undefined, 403)
await call(path(one), volunteer, 'GET', undefined, 403)
const original = await call(path(one), owner)
assert.deepEqual(await call(path(one), admin), original)
checks.push('同名独立存储；未引用图片匿名401、他组织及志愿者403、本人和管理员可读')
await upload(volunteer, 'DESCRIPTION', undefined, undefined, 403)
await upload(owner, 'PROOF', undefined, undefined, 400)
await upload(owner, 'DESCRIPTION', Buffer.from('<svg onload="alert(1)"/>'), 'image/png', 415)
await upload(owner, 'DESCRIPTION', readFileSync(dir + '/sample.png'), 'image/jpeg', 415)
await upload(owner, 'DESCRIPTION', Buffer.alloc(5 * 1024 * 1024 + 1), 'image/png', 413)
await upload(owner, 'DESCRIPTION', Buffer.alloc(0), 'image/png', 400)
await call('files/activity-images', owner, 'POST', new FormData(), 400)
const missingFile = new FormData()
missingFile.append('purpose', 'DESCRIPTION')
await call('files/activity-images', owner, 'POST', missingFile, 400)
const jpeg = await upload(owner, 'DESCRIPTION', readFileSync(dir + '/sample.jpg'), 'image/jpeg')
await call(path(jpeg), owner)
checks.push('真实JPEG/PNG可上传；空文件400、SVG与MIME伪装415、超5MiB413、志愿者403、非法用途400')
const tag = `富文本图片${Date.now()}`
const input = {
  title: tag, category: '图片验证', location: '测试公园', capacity: 5,
  startTime: '2031-02-01T09:00:00+08:00', endTime: '2031-02-01T11:00:00+08:00',
  registrationDeadline: '2031-02-01T08:00:00+08:00',
  descriptionHtml: `<p onclick="alert(1)">介绍<strong>加粗</strong></p><ul><li>第一项</li></ul><img src="${one.readPath}" onerror="alert(1)"><script>alert(1)</script>`,
}
const summaryImage = await upload(owner, 'SUMMARY')
for (const [src, expected] of [[foreign.readPath, 403], [summaryImage.readPath, 403], ['https://example.org/image.png', 400], ['/api/files/proofs/1', 400]]) {
  await call('activities', owner, 'POST', { ...input, descriptionHtml: `<img src="${src}">` }, expected)
}
const draft = await call('activities', owner, 'POST', input, 201)
const id = draft.id
const detail = await call(`organization/activities/${id}`, owner)
const html = detail.draftVersion.descriptionHtml
assert.ok(html.includes('<strong>加粗</strong>') && html.includes('<li>第一项</li>') && html.includes(one.readPath))
assert.ok(!/script|onerror|onclick/.test(html))
await call(`activities/${id}`, owner, 'PATCH', {
  versionId: draft.draftVersionId, draftRevision: 1, baseVersionId: null,
  descriptionHtml: `<img src="${foreign.readPath}">`,
}, 403)
const unchanged = (await call(`organization/activities/${id}`, owner)).draftVersion
assert.equal(unchanged.draftRevision, 1)
assert.equal(unchanged.descriptionHtml, html)
await call(path(one), null, 'GET', undefined, 401)
await call(`activities/${id}/summary`, owner, 'PUT', { contentHtml: '<p>提前总结</p>' }, 409)
async function publish(version, revision, baseVersionId) {
  const application = await call(`activities/${id}/review-applications`, owner, 'POST', { candidateVersionId: version, draftRevision: revision, baseVersionId }, 201)
  await call(`admin/activity-review-applications/${application.applicationId}/decision`, admin, 'POST', { candidateVersionId: version, baseVersionId, decision: 'APPROVED' })
}
await publish(draft.draftVersionId, 1, null)
assert.deepEqual(await call(path(one)), original)
checks.push('非法跨组织/跨用途引用拒绝；脚本和事件被移除；加粗列表与平台图片保存回显，审核通过后图片才公开')
const copied = await call(`activities/${id}/drafts`, owner, 'POST', { sourceVersionId: draft.draftVersionId, baseVersionId: draft.draftVersionId }, 201)
assert.ok((await call(`organization/activities/${id}`, owner)).draftVersion.descriptionHtml.includes(one.readPath))
const saved = await call(`activities/${id}`, owner, 'PATCH', {
  versionId: copied.draftVersionId, draftRevision: 1, baseVersionId: draft.draftVersionId,
  descriptionHtml: `<p>新版</p><img src="${two.readPath}">`,
})
const application = await call(`activities/${id}/review-applications`, owner, 'POST', {
  candidateVersionId: copied.draftVersionId, draftRevision: saved.draftRevision, baseVersionId: draft.draftVersionId,
}, 201)
await call(path(one))
await call(path(two), null, 'GET', undefined, 401)
assert.ok((await call(`activities/${id}`)).descriptionHtml.includes(one.readPath))
await call(`admin/activity-review-applications/${application.applicationId}/decision`, admin, 'POST', {
  candidateVersionId: copied.draftVersionId, baseVersionId: draft.draftVersionId, decision: 'APPROVED',
})
await call(path(one), null, 'GET', undefined, 401)
await call(path(two))
checks.push('复制草稿保留引用；修改待审仍展示原版及原图；通过后新图公开、仅旧版本引用图片撤回匿名权限')
// Move only this script's new fixture to the ended state; never mutate existing activities.
const sql = `USE yixing_b_test; UPDATE activity_version SET registration_deadline=NOW()-INTERVAL 3 HOUR,start_time=NOW()-INTERVAL 2 HOUR,end_time=NOW()-INTERVAL 1 HOUR WHERE activity_id=${Number(id)};`
execFileSync('C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe', ['--no-defaults', '-h127.0.0.1', '-P23318', '-uroot', '--default-character-set=utf8mb4'], { input: sql })
assert.equal((await call(`organization/activities/${id}`, owner)).summaryAllowed, true)
await call(`activities/${id}/summary`, other, 'PUT', { contentHtml: '<p>越权</p>' }, 403)
await call(`activities/${id}/summary`, owner, 'PUT', { contentHtml: `<img src="${two.readPath}">` }, 403)
await call(path(summaryImage), null, 'GET', undefined, 401)
const summary = await call(`activities/${id}/summary`, owner, 'PUT', {
  contentHtml: `<p>总结<strong>收获</strong></p><ol><li>第一项</li></ol><img src="${summaryImage.readPath}" onerror="x()"><script>x()</script>`,
})
assert.ok(summary.updatedAt && summary.contentHtml.includes('<strong>收获</strong>') && !summary.contentHtml.includes('script'))
await call(path(summaryImage))
await call(`activities/${id}/summary`, owner, 'PUT', { contentHtml: '<p>已更新总结</p>' })
await call(path(summaryImage), null, 'GET', undefined, 401)
checks.push('活动结束后本人可发布富文本总结；错误用途和其他组织拒绝；总结图片随当前引用公开/撤回')
const evidence = { testedAt: new Date().toISOString(), mode: 'isolated MySQL + participation-demo', activityId: id,
  title: tag, currentImagePath: two.readPath, checks, passed: checks.length, formalAuth: '等待 A 模块联调，未验证' }
writeFileSync('docs/evidence/activity-images-b.json', JSON.stringify(evidence, null, 2) + '\n')
console.log(JSON.stringify(evidence, null, 2))
