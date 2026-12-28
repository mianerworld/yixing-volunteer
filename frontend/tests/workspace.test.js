import * as auth from '../src/api/auth'
import router from '../src/router'
import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useUserStore } from '../src/stores/user'
import { pages } from '../src/navigation'
import { errorText } from '../src/utils/request'

vi.hoisted(() => vi.stubEnv('VITE_AUTH_MODE', 'demo'))
vi.mock('vue-router', async (importOriginal) => {
  const vueRouter = await importOriginal()
  return {
    ...vueRouter,
    createRouter: (options) => vueRouter.createRouter({ ...options, scrollBehavior: undefined }),
    createWebHashHistory: () => vueRouter.createMemoryHistory('/'),
  }
})
beforeEach(() => {
  setActivePinia(createPinia())
  const data = new Map()
  vi.stubGlobal('sessionStorage', {
    getItem: (k) => data.get(k),
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  })

  vi.stubGlobal('document', { title: '' })
})
it('未登录访问子页面时记录原地址', async () => {
  await router.push('/volunteer/timeline')
  expect(router.currentRoute.value.name).toBe('login')
  expect(router.currentRoute.value.query.redirect).toBe('/volunteer/timeline')
})
it.each(Object.keys(pages))('%s 只能进入本角色菜单，刷新后仍能恢复', async (role) => {
  useUserStore().selectDemo(role)
  setActivePinia(createPinia())
  await router.push('/' + role + '/home')
  expect(useUserStore().profile.role).toBe(role)
  for (const item of pages[role]) {
    await router.push('/' + role + '/' + item.path)
    expect(router.currentRoute.value.meta.title).toBe(item.title)
  }
  const other = role === 'admin' ? 'organization' : 'admin'
  await router.push('/' + other + '/home')
  expect(router.currentRoute.value.name).toBe('forbidden')
  useUserStore().logout()
  setActivePinia(createPinia())
  await router.push('/' + role + '/home')
  expect(router.currentRoute.value.name).toBe('login')
})
it('拒绝未知的演示身份', async () => {
  const user = useUserStore()
  user.selectDemo('constructor')
  expect(user.profile).toBeNull()
})
it('网络失败、超时和服务错误都有提示，不展示服务器堆栈', () => {
  expect(errorText({})).toContain('网络')
  expect(errorText({ code: 'ECONNABORTED' })).toContain('超时')
  expect(errorText({ response: { status: 500, data: { message: 'Stacktrace' } } })).toContain(
    '服务暂时不可用',
  )
  expect(errorText({ response: { status: 409, data: { message: '已报名' } } })).toBe('已报名')
})

it.each([
  ['volunteer', 'activities', 5],
  ['organization', 'activities', 5],
  ['admin', 'reviews', 4],
])('%s 从旧首页进入首个业务模块', async (role, path, count) => {
  useUserStore().selectDemo(role)
  await router.push('/' + role + '/home')
  expect(router.currentRoute.value.path).toBe('/' + role + '/' + path)
  expect(pages[role]).toHaveLength(count)
})
it('注册仅开放志愿者和公益组织入口', async () => {
  for (const role of ['volunteer', 'organization']) {
    await router.push('/register/' + role)
    expect(router.currentRoute.value.meta.issue).toBe(11)
  }
  await router.push('/register/admin')
  expect(router.currentRoute.value.meta.title).toBe('页面不存在')
})
it('待审核组织进入组织中心，认证通过后才可查看名单和历史', async () => {
  const user = useUserStore()
  user.selectDemo('organization')
  user.profile.verificationStatus = 'PENDING'
  await router.push('/organization/registrations')
  expect(router.currentRoute.value.path).toBe('/organization/profile')
  user.profile.verificationStatus = 'APPROVED'
  await router.push('/organization/activities/history')
  expect(router.currentRoute.value.meta.title).toBe('审核历史')
})

it('登录时解析接口数据并规范角色，停用账号不能建立会话', async () => {
  const user = useUserStore()
  const response = {
    accessToken: 'sample',
    user: { role: 'VOLUNTEER', displayName: '志愿者甲', status: 'DISABLED' },
  }
  const login = vi.spyOn(auth, 'login').mockResolvedValue(response)
  await expect(user.login({})).rejects.toThrow('账号不可用')
  expect(user.token).toBe('')
  response.user.status = 'ACTIVE'
  await user.login({})
  expect(user.profile).toMatchObject({ role: 'volunteer', name: '志愿者甲' })
  expect(user.token).toBe('sample')
  login.mockRestore()
})
