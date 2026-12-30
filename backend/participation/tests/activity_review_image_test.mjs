// First-submission private-image fixtures for the isolated demo API only.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const dir = process.env.YIXING_TEST_DIR || 'D:/Codex/yixing-issue18-test'
const env = JSON.parse(readFileSync(dir + '/env.json', 'utf8'))
assert.equal(env.DB_NAME, 'yixing_b_test')
assert.equal(env.DB_HOST, '127.0.0.1')
assert.equal(env.DB_PORT, '23318')
const base = 'http://127.0.0.1:23818/api/'
async function call(path, token, method = 'GET', body, status = 200) {
  const r = await fetch(base + path, { method,
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  })
  assert.equal(r.status, status, `${path}: ${r.status}`)
  if (r.headers.get('content-type')?.startsWith('image/')) return Buffer.from(await r.arrayBuffer())
  return (await r.json()).data
}
const login = async username => (await call('auth/login', null, 'POST', { username, password: env.DEMO_PASSWORD })).accessToken
const owner = await login('org_a'), admin = await login('admin_demo')
const stamp = Date.now(), fixtures = []
for (let i = 1; i <= 2; i++) {
  const form = new FormData()
  form.append('file', new Blob([readFileSync(dir + '/sample.png')], { type: 'image/png' }), '候选.png')
  form.append('purpose', 'DESCRIPTION')
  const image = await call('files/activity-images', owner, 'POST', form, 201)
  const title = `审核私图${stamp}-${i}`
  const activity = await call('activities', owner, 'POST', { title, category: '预览验证', location: '虚构公园', capacity: 5,
    registrationDeadline: '2031-05-01T08:00:00+08:00', startTime: '2031-05-01T09:00:00+08:00', endTime: '2031-05-01T11:00:00+08:00',
    descriptionHtml: `<img src="${image.readPath}" alt="待审候选图片">`,
  }, 201)
  const application = await call(`activities/${activity.id}/review-applications`, owner, 'POST', {
    candidateVersionId: activity.draftVersionId, draftRevision: 1, baseVersionId: null,
  }, 201)
  const detail = await call(`admin/activity-review-applications/${application.applicationId}`, admin)
  assert.ok(detail.candidateVersion.descriptionHtml.includes(image.readPath))
  assert.equal(detail.baseVersion, null)
  await call(image.readPath.slice(5), null, 'GET', undefined, 401)
  assert.ok((await call(image.readPath.slice(5), admin)).length > 0)
  fixtures.push({ activityId: activity.id, applicationId: application.applicationId, title, imagePath: image.readPath })
}
const evidence = { testedAt: new Date().toISOString(), fixtures, passed: ['两份首次送审仅图片候选', '匿名图片读取401', '管理员带身份读取成功'], browser: '待浏览器核验', formalAuth: '等待A正式模块联调' }
writeFileSync('docs/evidence/activity-review-images-b.json', JSON.stringify(evidence, null, 2) + '\n')
console.log(JSON.stringify(evidence, null, 2))
