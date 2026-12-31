import { File } from 'node:buffer'
import { createRenderer, reactive, ssrContextKey } from 'vue'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import VerificationView from '../src/views/VerificationView.vue'
import VerificationReviewView from '../src/views/VerificationReviewView.vue'
import * as api from '../src/api/verification'
const state = vi.hoisted(() => ({
  profile: { role: 'volunteer', verificationStatus: 'UNSUBMITTED' },
}))
vi.mock('../src/stores/user', () => ({ demo: false, useUserStore: () => state }))
vi.mock('../src/api/verification', () => ({
  verification: vi.fn(),
  submitVerification: vi.fn(),
  uploadProof: vi.fn(),
  reviews: vi.fn(),
  review: vi.fn(),
  decide: vi.fn(),
  readProof: vi.fn(),
}))
const apps = []
function mount(component) {
  let view
  const renderer = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  const app = renderer.createApp({
    setup(_, context) {
      view = component.setup({}, context)
      return () => null
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  apps.push(app)
  return view
}
beforeEach(() => {
  vi.resetAllMocks()
  state.profile = reactive({ role: 'volunteer', verificationStatus: 'UNSUBMITTED' })
  api.verification.mockResolvedValue({
    userId: 2,
    role: 'VOLUNTEER',
    verificationStatus: 'UNSUBMITTED',
    revision: 0,
  })
  api.reviews.mockResolvedValue({ items: [{ userId: 2 }], total: 1 })
})
afterEach(() => apps.splice(0).forEach((app) => app.unmount()))
it('志愿者只提交自己的字段和修订号，并立即更新待审状态', async () => {
  const view = mount(VerificationView)
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  view.form.realName = ' 虚构姓名 '
  view.form.studentNumber = ' TEST-12 '
  api.submitVerification.mockResolvedValue({
    userId: 2,
    verificationStatus: 'PENDING',
    revision: 1,
    realName: '虚构姓名',
    studentNumber: 'TEST-12',
  })
  await view.submit()
  expect(api.submitVerification).toHaveBeenCalledExactlyOnceWith({
    revision: 0,
    realName: '虚构姓名',
    studentNumber: 'TEST-12',
  })
  expect(state.profile.verificationStatus).toBe('PENDING')
  await view.submit()
  expect(api.submitVerification).toHaveBeenCalledTimes(1)
})
it('组织上传成功后仅提交证明编号及组织字段，失败保留输入和原证明', async () => {
  state.profile.role = 'organization'
  api.verification.mockResolvedValue({
    userId: 3,
    role: 'ORGANIZATION',
    verificationStatus: 'REJECTED',
    rejectionReason: '补充证明',
    revision: 1,
    proofId: 5,
  })
  const view = mount(VerificationView)
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  view.form.organizationName = '虚构组织'
  view.form.leaderName = '虚构负责人'
  api.uploadProof.mockRejectedValueOnce(new Error('upload'))
  const file = new File(['fixture'], 'x.png', { type: 'image/png' })
  await view.upload({ target: { files: [file], value: 'x' } })
  expect(view.form.proofId).toBe(5)
  api.uploadProof.mockResolvedValue({ proofId: 7 })
  await view.upload({ target: { files: [file], value: 'x' } })
  api.submitVerification.mockRejectedValue({
    response: { status: 409, data: { message: '资料已变化' } },
  })
  await view.submit()
  expect(api.submitVerification).toHaveBeenCalledWith({
    revision: 1,
    organizationName: '虚构组织',
    leaderName: '虚构负责人',
    proofId: 7,
  })
  expect(view.form.organizationName).toBe('虚构组织')
  expect(view.notice.value).toBe('资料已变化')
})
it('刷新能取得审批后的真实状态，并在失败时保留资料', async () => {
  const view = mount(VerificationView)
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  api.verification.mockResolvedValueOnce({
    verificationStatus: 'APPROVED',
    revision: 1,
    realName: '虚构',
  })
  await view.refresh()
  expect(state.profile.verificationStatus).toBe('APPROVED')
  api.verification.mockRejectedValueOnce(new Error('network'))
  await view.refresh()
  expect(view.form.realName).toBe('虚构')
})
it('空内容、待审与上传期间都不会发送提交', async () => {
  const view = mount(VerificationView)
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  await view.submit()
  view.uploading.value = true
  await view.submit()
  expect(api.submitVerification).not.toHaveBeenCalled()
})
it('管理员审核使用已读资料的修订号，409清除旧详情', async () => {
  const view = mount(VerificationReviewView)
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  api.review.mockResolvedValue({ userId: 2, revision: 4, verificationStatus: 'PENDING' })
  await view.choose(2)
  await view.decide('REJECTED')
  expect(api.decide).not.toHaveBeenCalled()
  view.reason.value = '补充虚构资料'
  api.decide.mockRejectedValue({ response: { status: 409, data: { message: '已重新提交' } } })
  await view.decide('REJECTED')
  expect(api.decide).toHaveBeenCalledWith(2, {
    revision: 4,
    decision: 'REJECTED',
    reason: '补充虚构资料',
  })
  expect(view.selected.value).toBeNull()
  expect(view.notice.value).toBe('已重新提交')
})
it('管理员成功通过后移出待审列表，不再重复审核', async () => {
  const view = mount(VerificationReviewView)
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  api.review.mockResolvedValue({ userId: 2, revision: 1, verificationStatus: 'PENDING' })
  await view.choose(2)
  api.decide.mockResolvedValue({ userId: 2, revision: 1, verificationStatus: 'APPROVED' })
  await view.decide('APPROVED')
  expect(view.selected.value.verificationStatus).toBe('APPROVED')
  expect(view.result.value.items).toEqual([])
})

it.each(['status', 'role', 'page'])(
  '管理员切换%s失败后清空旧资料，禁止审批并可重试',
  async (filter) => {
    const view = mount(VerificationReviewView)
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    api.review.mockResolvedValue({ userId: 2, revision: 4, verificationStatus: 'PENDING' })
    await view.choose(2)
    view.reason.value = '旧资料原因'
    if (filter === 'status') view.status.value = 'APPROVED'
    if (filter === 'role') view.role.value = 'ORGANIZATION'
    const next = filter === 'page' ? 2 : 1
    let reject
    api.reviews.mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail
        }),
    )
    const loading = view.load(next)
    expect(view.selected.value).toBeNull()
    expect(view.result.value).toEqual({ items: [], total: 0 })
    expect(view.reason.value).toBe('')
    await view.decide('APPROVED')
    reject(new Error('network'))
    await loading
    expect(view.selected.value).toBeNull()
    expect(view.result.value.items).toEqual([])
    expect(view.notice.value).toContain('读取失败')
    await view.decide('APPROVED')
    expect(api.decide).not.toHaveBeenCalled()
    api.reviews.mockResolvedValueOnce({ items: [{ userId: 3 }], total: 21 })
    await view.load(view.page.value)
    expect(api.reviews).toHaveBeenLastCalledWith({
      status: view.status.value,
      role: view.role.value || undefined,
      page: next,
      pageSize: 20,
    })
    expect(view.result.value.items).toEqual([{ userId: 3 }])
    expect(view.page.value).toBe(next)
    expect(view.selected.value).toBeNull()
  },
)
