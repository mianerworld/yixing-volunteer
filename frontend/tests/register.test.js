import { beforeEach, expect, it, vi } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createPinia, setActivePinia } from 'pinia'
import router from '../src/router'
import RegisterView from '../src/views/RegisterView.vue'
import { register } from '../src/api/auth'

vi.hoisted(() => vi.stubEnv('VITE_AUTH_MODE', 'api'))
vi.mock('../src/api/auth', () => ({ register: vi.fn(), currentUser: vi.fn() }))
vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn(), error: vi.fn() } }))
vi.mock('vue-router', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    createWebHashHistory: () => original.createMemoryHistory(),
    createRouter: (options) => original.createRouter({ ...options, scrollBehavior: undefined }),
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('sessionStorage', { getItem: () => null })
  vi.stubGlobal('document', { title: '' })
  setActivePinia(createPinia())
  register.mockResolvedValue({ userId: 11 })
})

it.each([
  ['/register/organization', '公益组织注册', 'ORGANIZATION'],
  ['/register/organization/', '公益组织注册', 'ORGANIZATION'],
  ['/register/volunteer', '志愿者注册', 'VOLUNTEER'],
  ['/register/volunteer/', '志愿者注册', 'VOLUNTEER'],
])('%s 的标题和提交角色一致', async (path, title, role) => {
  await router.push(path)
  let form
  const app = createSSRApp({
    ...RegisterView,
    setup(props, context) {
      form = RegisterView.setup(props, context)
      return form
    },
  })
  app.use(router)
  const html = await renderToString(app)
  expect(html.match(/<h1\b[^>]*>(.*?)<\/h1>/)?.[1]).toBe(title)
  form.username.value = 'test_user'
  form.password.value = 'test-password-11'
  form.confirmation.value = 'test-password-11'
  await form.submit()
  expect(register).toHaveBeenCalledExactlyOnceWith({
    username: 'test_user',
    password: 'test-password-11',
    role,
  })
  expect(router.currentRoute.value.name).toBe('login')
})
