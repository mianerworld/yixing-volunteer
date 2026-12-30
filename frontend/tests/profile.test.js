import { createRenderer, reactive, ssrContextKey } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProfileView from '../src/views/ProfileView.vue'
import PortalLayout from '../src/layouts/PortalLayout.vue'
import * as api from '../src/api/profile'

const state = vi.hoisted(() => ({ profile: null }))
vi.mock('../src/stores/user', () => ({ demo: false, useUserStore: () => reactive(state) }))
vi.mock('../src/api/profile', () => ({ profile: vi.fn(), updateProfile: vi.fn() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ replace: vi.fn() }) }))
const apps = []
const original = {
  id: 2,
  username: 'fixture2',
  displayName: '虚构显示名',
  contact: 'fixture@example.invalid',
  role: 'VOLUNTEER',
  status: 'ACTIVE',
  verificationStatus: 'APPROVED',
}
function mount(component = ProfileView) {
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
  state.profile = reactive({
    name: original.displayName,
    role: 'volunteer',
    verificationStatus: 'APPROVED',
  })
  api.profile.mockResolvedValue({ ...original })
  api.updateProfile.mockImplementation(async (body) => ({ ...original, ...body }))
})
afterEach(() => apps.splice(0).forEach((app) => app.unmount()))

it('布局显示名随个人中心保存立即更新，退出后安全清空', () => {
  const layout = mount(PortalLayout)
  expect(layout.name.value).toBe(original.displayName)
  state.profile.name = '新的显示名'
  expect(layout.name.value).toBe('新的显示名')
  reactive(state).profile = null
  expect(layout.name.value).toBe('')
})

it('加载本人资料，保存只发送变化普通字段并同步显示名，保留最新实名状态', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  expect(view.form.contact).toBe(original.contact)
  view.form.displayName = ' 新显示名 '
  state.profile.verificationStatus = 'PENDING'
  await view.save()
  expect(api.updateProfile).toHaveBeenCalledExactlyOnceWith({ displayName: '新显示名' })
  expect(state.profile.name).toBe('新显示名')
  expect(state.profile.verificationStatus).toBe('PENDING')
  expect(state.profile.role).toBe('volunteer')
  expect(state.profile.contact).toBeUndefined()
  expect(view.form.contact).toBe(original.contact)
  expect(view.notice.value).toContain('已保存')
})

it('联系方式可留空清除，无变化不发请求', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  await view.save()
  expect(api.updateProfile).not.toHaveBeenCalled()
  view.form.contact = ' '
  api.updateProfile.mockResolvedValueOnce({ ...original, contact: null })
  await view.save()
  expect(api.updateProfile).toHaveBeenCalledExactlyOnceWith({ contact: '' })
  expect(view.form.contact).toBe('')
  api.profile.mockResolvedValueOnce({ ...original, contact: null })
  await view.refresh()
  expect(view.form.contact).toBe('')
})

it.each([
  ['displayName', ' ', '显示名'],
  ['displayName', 'x'.repeat(51), '显示名'],
  ['displayName', 'a\nb', '显示名'],
  ['contact', 'x'.repeat(101), '联系方式'],
  ['contact', 'a\u0085b', '联系方式'],
])('非法 %s 输入提示原因且不覆盖原资料', async (field, input, message) => {
  const view = mount()
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  view.form[field] = input
  await view.save()
  expect(api.updateProfile).not.toHaveBeenCalled()
  expect(view.form[field]).toBe(input)
  expect(view.detail.value).toEqual(original)
  expect(view.notice.value).toContain(message)
})

it('服务器拒绝保留输入和原资料，不报告保存成功', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  view.form.contact = 'new@example.invalid'
  api.updateProfile.mockRejectedValueOnce({
    response: { status: 400, data: { message: '联系方式不符合要求' } },
  })
  await view.save()
  expect(view.form.contact).toBe('new@example.invalid')
  expect(view.detail.value.contact).toBe(original.contact)
  expect(view.notice.value).toContain('联系方式不符合要求')
  expect(view.notice.value).not.toContain('已保存')
  await view.save()
  expect(api.updateProfile).toHaveBeenCalledTimes(2)
})

it('回读失败清除旧详情和联系方式，重试成功前禁止提交', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  api.profile.mockRejectedValueOnce(new Error('network'))
  await view.refresh()
  expect(view.detail.value).toBeNull()
  expect(view.form.contact).toBe('')
  await view.save()
  expect(api.updateProfile).not.toHaveBeenCalled()
  await view.refresh()
  expect(view.detail.value).toEqual(original)
})

it('保存时冻结重复提交和回读，成功结果立即成为下一次比较基线', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  let resolve
  api.updateProfile.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  view.form.displayName = '新显示名'
  const pending = view.save()
  await view.save()
  await view.refresh()
  expect(api.updateProfile).toHaveBeenCalledTimes(1)
  expect(api.profile).toHaveBeenCalledTimes(1)
  resolve({ ...original, displayName: '新显示名' })
  await pending
  await view.save()
  expect(api.updateProfile).toHaveBeenCalledTimes(1)
})

it('组织读取未提交状态与空联系方式，同样只能修改普通字段', async () => {
  state.profile.role = 'organization'
  api.profile.mockResolvedValueOnce({
    ...original,
    role: 'ORGANIZATION',
    contact: null,
    verificationStatus: 'UNSUBMITTED',
  })
  const view = mount()
  await vi.waitFor(() => expect(view.detail.value).toBeTruthy())
  expect(view.form.contact).toBe('')
  view.form.contact = 'organization@example.invalid'
  await view.save()
  expect(api.updateProfile).toHaveBeenCalledWith({ contact: 'organization@example.invalid' })
  expect(state.profile.role).toBe('organization')
})
