import { createRenderer, ssrContextKey } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import UserManagementView from '../src/views/UserManagementView.vue'
import * as api from '../src/api/users'

vi.mock('../src/stores/user', () => ({ demo: false }))
vi.mock('../src/api/users', () => ({ users: vi.fn(), editUser: vi.fn(), changeRole: vi.fn() }))
const apps = []
const item = {
  id: 2,
  username: 'fixture2',
  displayName: '虚构用户',
  role: 'VOLUNTEER',
  status: 'ACTIVE',
  verificationStatus: 'APPROVED',
}
function mount() {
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
      view = UserManagementView.setup({}, context)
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
  api.users.mockResolvedValue({ items: [{ ...item }], total: 1 })
  api.editUser.mockResolvedValue({ ...item })
  api.changeRole.mockResolvedValue({
    ...item,
    role: 'ORGANIZATION',
    verificationStatus: 'UNSUBMITTED',
  })
})
afterEach(() => apps.splice(0).forEach((app) => app.unmount()))

it('加载两类账号并传递筛选分页，选择时复制资料且不改变原列表', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  view.filters.keyword = ' 虚构% '
  view.filters.role = 'ORGANIZATION'
  view.filters.status = 'DISABLED'
  await view.load(2)
  expect(api.users).toHaveBeenLastCalledWith({
    keyword: '虚构%',
    role: 'ORGANIZATION',
    status: 'DISABLED',
    page: 2,
    pageSize: 20,
  })
  view.choose(view.result.value.items[0])
  view.form.displayName = '新名字'
  expect(view.result.value.items[0].displayName).toBe('虚构用户')
})

it('仅发送显示名，拒绝空值和超长，成功后重读列表并清除旧详情', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  view.choose(item)
  view.form.displayName = ' '
  await view.saveName()
  view.form.displayName = 'x'.repeat(51)
  await view.saveName()
  expect(api.editUser).not.toHaveBeenCalled()
  view.form.displayName = ' 新名字 '
  await view.saveName()
  expect(api.editUser).toHaveBeenCalledExactlyOnceWith(2, { displayName: '新名字' })
  expect(view.selected.value).toBeNull()
  expect(api.users).toHaveBeenCalledTimes(2)
})

it('停用和恢复携带原状态，冲突后清除旧资料且不能重复操作', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  view.choose(item)
  api.editUser.mockRejectedValueOnce({ response: { status: 409, data: { message: '状态已变更' } } })
  await view.toggleStatus()
  expect(api.editUser).toHaveBeenLastCalledWith(2, { status: 'DISABLED', expectedStatus: 'ACTIVE' })
  expect(view.selected.value).toBeNull()
  expect(view.result.value.items).toEqual([])
  await view.toggleStatus()
  expect(api.editUser).toHaveBeenCalledTimes(1)
  view.choose({ ...item, status: 'DISABLED' })
  await view.toggleStatus()
  expect(api.editUser).toHaveBeenLastCalledWith(2, { status: 'ACTIVE', expectedStatus: 'DISABLED' })
  expect(view.notice.value).toContain('重新登录')
})

it('角色变更须确认影响并发送原角色，服务器拒绝时保留输入', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  view.choose(item)
  view.form.role = 'ORGANIZATION'
  await view.changeRole()
  expect(api.changeRole).not.toHaveBeenCalled()
  view.confirmRole.value = true
  api.changeRole.mockRejectedValueOnce({ response: { status: 403, data: { message: '无权限' } } })
  await view.changeRole()
  expect(view.form.role).toBe('ORGANIZATION')
  expect(view.notice.value).toBe('无权限')
  await view.changeRole()
  expect(api.changeRole).toHaveBeenLastCalledWith(2, {
    role: 'ORGANIZATION',
    expectedRole: 'VOLUNTEER',
  })
  expect(view.selected.value).toBeNull()
  expect(view.notice.value).toContain('重新登录并提交新角色实名资料')
})

it('筛选失败清空列表和编辑对象，按请求页重试且不提交旧账号', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  view.choose(item)
  api.users.mockRejectedValueOnce(new Error('offline'))
  view.filters.status = 'DISABLED'
  await view.load(2)
  expect(view.selected.value).toBeNull()
  expect(view.result.value.items).toEqual([])
  await view.toggleStatus()
  expect(api.editUser).not.toHaveBeenCalled()
  await view.load(view.page.value)
  expect(api.users).toHaveBeenLastCalledWith({
    status: 'DISABLED',
    role: undefined,
    keyword: undefined,
    page: 2,
    pageSize: 20,
  })
})

it('操作进行中重复点击不会发送第二次请求，刷新失败仍提示操作成功', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  view.choose(item)
  let resolve
  api.editUser.mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done
      }),
  )
  const pending = view.toggleStatus()
  await view.toggleStatus()
  view.choose({ ...item, id: 3 })
  expect(view.selected.value.id).toBe(2)
  expect(api.editUser).toHaveBeenCalledTimes(1)
  api.users.mockRejectedValueOnce(new Error('refresh failed'))
  resolve({ ...item, status: 'DISABLED' })
  await pending
  expect(view.notice.value).toContain('账号已停用')
  expect(view.notice.value).toContain('列表读取失败')
  expect(view.selected.value).toBeNull()
})
