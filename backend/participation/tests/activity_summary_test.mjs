// Only creates fictional fixtures in the isolated loopback yixing_b_test database.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const dir = process.env.YIXING_TEST_DIR || 'D:/Codex/yixing-issue18-test'
const env = JSON.parse(readFileSync(dir + '/env.json', 'utf8'))
assert.equal(env.DB_NAME, 'yixing_b_test')
assert.equal(env.DB_HOST, '127.0.0.1')
assert.equal(env.DB_PORT, '23318')
const root = 'http://127.0.0.1:23818/api/'
const stamp = Date.now()
const checks = []
const sql = command => execFileSync(process.env.YIXING_MYSQL_EXE || 'C:/Program Files/MySQL/MySQL Server 8.0/bin/mysql.exe',
  ['--no-defaults', '-h127.0.0.1', '-P23318', '-uroot', '--default-character-set=utf8mb4', '-N', '-B'],
  { input: 'USE yixing_b_test; ' + command, encoding: 'utf8' }).trim()
const mysqlVersion = sql('SELECT VERSION();')

async function call(path, token, method = 'GET', body, status = 200) {
  const response = await fetch(root + path, {
    method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  })
  assert.equal(response.status, status, `${method} ${path}: ${response.status} ${await response.clone().text()}`)
  if (response.headers.get('content-type')?.startsWith('image/')) return Buffer.from(await response.arrayBuffer())
  return (await response.json()).data
}
const login = async username => (await call('auth/login', null, 'POST', { username, password: env.DEMO_PASSWORD })).accessToken
const owner = await login('org_a'), other = await login('org_b'), admin = await login('admin_demo'), volunteer = await login('vol_a')
async function upload(token, purpose = 'SUMMARY') {
  const form = new FormData()
  form.append('file', new Blob([readFileSync(dir + '/sample.png')], { type: 'image/png' }), '成果.png')
  form.append('purpose', purpose)
  return call('files/activity-images', token, 'POST', form, 201)
}
const imageA = await upload(owner), imageB = await upload(owner), foreignImage = await upload(other), descriptionImage = await upload(owner, 'DESCRIPTION')
const proofId = Number(sql(`INSERT INTO file_asset(owner_user_id,purpose,storage_key,mime_type) VALUES(21,'PROOF','proof/summary-fixture-${stamp}.pdf','application/pdf'); SELECT LAST_INSERT_ID();`))
const imagePath = file => file.readPath.slice(5)
const proofPath = `files/activity-images/${proofId}`
await call(proofPath, owner, 'GET', undefined, 404)
await call(proofPath, admin, 'GET', undefined, 404)

async function fixture(suffix, ended, published = true) {
  const created = await call('activities', owner, 'POST', {
    title: `成果展示${stamp}-${suffix}`, category: '总结验证', location: '虚构服务中心', capacity: 10,
    registrationDeadline: '2031-04-01T08:00:00+08:00', startTime: '2031-04-01T09:00:00+08:00',
    endTime: '2031-04-01T11:00:00+08:00', descriptionHtml: '<p>虚构的公益服务活动。</p>',
  }, 201)
  if (published) {
    const application = await call(`activities/${created.id}/review-applications`, owner, 'POST', {
      candidateVersionId: created.draftVersionId, baseVersionId: null, draftRevision: 1,
    }, 201)
    await call(`admin/activity-review-applications/${application.applicationId}/decision`, admin, 'POST', {
      candidateVersionId: created.draftVersionId, baseVersionId: null, decision: 'APPROVED',
    })
  }
  if (ended) sql(`UPDATE activity_version SET registration_deadline=NOW()-INTERVAL 3 HOUR,start_time=NOW()-INTERVAL 2 HOUR,end_time=NOW()-INTERVAL 1 HOUR WHERE activity_id=${Number(created.id)};`)
  return created.id
}
const a = await fixture('甲', true), b = await fixture('乙', true), future = await fixture('未结束', false), draft = await fixture('未发布', true, false)
const snapshot = id => sql(`SELECT JSON_OBJECT('content',summary_html,'updatedAt',summary_updated_at,'effective',effective_version_id,'registered',registered_count,'images',(SELECT GROUP_CONCAT(file_id ORDER BY file_id) FROM activity_image WHERE activity_id=${Number(id)} AND version_id IS NULL)) FROM activity WHERE id=${Number(id)};`)
async function rejectUnchanged(id, token, contentHtml, status) {
  const before = snapshot(id)
  await call(`activities/${id}/summary`, token, 'PUT', { contentHtml }, status)
  assert.equal(snapshot(id), before, `拒绝后原总结、时间、引用和活动数据必须不变: ${id}`)
}
let detail = await call(`activities/${a}`)
assert.equal(detail.summaryHtml, null)
assert.equal(detail.summaryUpdatedAt, null)
assert.equal((await call(`organization/activities/${a}`, owner)).summaryAllowed, true)
await rejectUnchanged(future, owner, '<p>提前发布</p>', 409)
await rejectUnchanged(draft, owner, '<p>从未公开</p>', 409)
await rejectUnchanged(a, other, '<p>他组织发布</p>', 403)
await rejectUnchanged(a, volunteer, '<p>志愿者发布</p>', 403)
await rejectUnchanged(a, admin, '<p>管理员代发布</p>', 403)
await rejectUnchanged(a, null, '<p>匿名发布</p>', 401)
checks.push('未总结返回null；未结束/未发布409、非主办方403、匿名401，数据库快照不变')
const contentA = `<p>服务内容：虚构图书整理<strong>20册</strong>。</p><ul><li>实际成果：完成分类与上架。</li></ul><img src="${imageA.readPath}" onerror="x()"><script>x()</script>`
const first = await call(`activities/${a}/summary`, owner, 'PUT', { contentHtml: contentA })
assert.equal(first.activityId, a)
assert.match(first.updatedAt, /\+08:00$/)
assert.ok(first.contentHtml.includes('<strong>20册</strong>') && first.contentHtml.includes('<li>实际成果'))
assert.ok(!/script|onerror/.test(first.contentHtml))
detail = await call(`activities/${a}`)
assert.equal(detail.summaryHtml, first.contentHtml)
assert.equal(detail.summaryUpdatedAt, first.updatedAt)
assert.equal((await call(`organization/activities/${a}`, owner)).summaryUpdatedAt, first.updatedAt)
await call(imagePath(imageA))
await call(`activities/${b}/summary`, owner, 'PUT', { contentHtml: '<p>服务内容：虚构社区清洁。实际成果：清理2处宣传栏。</p>' })
const bSnapshot = snapshot(b)
checks.push('主办方首次发布图文、清洗、公开图片及组织/匿名详情更新时间一致；甲乙活动各自保存')
for (const value of [null, '', '<p>&nbsp;\u200b<br></p>', '<script>only()</script>', 'x'.repeat(20001)]) {
  await rejectUnchanged(a, owner, value, 400)
}
for (const [src, status] of [[foreignImage.readPath, 403], [descriptionImage.readPath, 403],
  [`/api/files/activity-images/${proofId}`, 403], ['/api/files/proofs/1', 400], ['https://example.org/proof.png', 400]]) {
  await rejectUnchanged(a, owner, `<p>非法引用</p><img src="${src}">`, status)
}
await rejectUnchanged(a, other, '<p>覆盖原成果</p>', 403)
assert.equal((await call(`activities/${a}`)).summaryHtml, first.contentHtml)
await call(imagePath(imageA))
checks.push('空白/仅脚本/超长400；跨组织/错误用途/PROOF引用403，外链及证明路径400；原正文、更新时间、图片引用完全不变')
const modified = await call(`activities/${a}/summary`, owner, 'PUT', {
  contentHtml: `<p>修订服务内容：虚构图书整理<strong>25册</strong>。</p><ol><li>实际成果：补充5册。</li></ol><img src="${imageB.readPath}">`,
})
assert.equal((await call(`activities/${a}`)).summaryHtml, modified.contentHtml)
assert.equal((await call(`activities/${a}`)).summaryUpdatedAt, modified.updatedAt)
assert.equal(snapshot(b), bSnapshot)
await call(imagePath(imageA), null, 'GET', undefined, 401)
await call(imagePath(imageB))
assert.equal((await call(`activities/${future}`)).summaryHtml, null)
checks.push('修改后重读为25册与新图；乙活动不变；旧图撤回匿名权限，新图公开；未结束活动仍未总结')
const final = await call(`activities/${a}`)
for (const field of ['proof', 'storageKey', 'ownerUserId', 'certificate', 'credential']) assert.ok(!JSON.stringify(final).includes(field))
await call(proofPath, null, 'GET', undefined, 404)
checks.push('公开详情仅成果字段，无证明、磁盘路径等字段，PROOF图片入口对本人/管理员/匿名均404')
const evidence = { testedAt: new Date().toISOString(), mode: `isolated MySQL ${mysqlVersion} + participation-demo`,
  fixtures: { activityA: a, activityB: b, future, unpublished: draft, imageA: imageA.readPath, imageB: imageB.readPath },
  checks, passed: checks.length, formalAuth: '待A完成后联调，未验证' }
writeFileSync('docs/evidence/activity-summary-b.json', JSON.stringify(evidence, null, 2) + '\n')
console.log(JSON.stringify(evidence, null, 2))
