import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { beforeEach, expect, it, vi } from 'vitest'
import LoginView from '../src/views/LoginView.vue'

const controls = vi.hoisted(() => ({ login: vi.fn(), replace: vi.fn() }))
vi.mock('../src/stores/user', () => ({
  demo: false,
  useUserStore: () => ({ profile: { role: 'organization' }, login: controls.login }),
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: controls.replace }),
}))
vi.mock('element-plus', () => ({ ElMessage: { error: vi.fn() } }))

beforeEach(() => vi.clearAllMocks())

async function render(existing) {
  let view = existing
  const app = createSSRApp({
    ...LoginView,
    setup(props, context) {
      view ||= LoginView.setup(props, context)
      return view
    },
  })
  app.component('RouterLink', {
    setup:
      (_, { slots }) =>
      () =>
        h('a', slots.default?.()),
  })
  return { html: await renderToString(app), view }
}

it('defaults to a masked password and the reveal control cannot submit the form', async () => {
  const { html } = await render()
  expect(html).toMatch(/id="login-password"[^>]*type="password"/)
  expect(html).toMatch(/<button[^>]*type="button"[^>]*aria-label="显示密码"/)
  expect(html).toContain('aria-controls="login-password"')
  expect(controls.login).not.toHaveBeenCalled()
})

it('revealing and masking preserve the exact input and accessibility state', async () => {
  const { view } = await render()
  view.password.value = ' Test-only_password-24 '
  view.showPassword.value = true
  let { html } = await render(view)
  expect(html).toMatch(/id="login-password"[^>]*type="text"/)
  expect(html).toContain('aria-label="隐藏密码" aria-pressed="true"')
  expect(view.password.value).toBe(' Test-only_password-24 ')
  view.showPassword.value = false
  ;({ html } = await render(view))
  expect(html).toMatch(/id="login-password"[^>]*type="password"/)
  expect(view.password.value).toBe(' Test-only_password-24 ')
  expect(controls.login).not.toHaveBeenCalled()
})

it('login hides the revealed value and submits the original password without trimming', async () => {
  const { view } = await render()
  view.username.value = ' test_org '
  view.password.value = ' Test-only_password-24 '
  view.showPassword.value = true
  controls.login.mockResolvedValue(undefined)
  await view.enter()
  expect(controls.login).toHaveBeenCalledExactlyOnceWith({
    username: 'test_org',
    password: ' Test-only_password-24 ',
  })
  expect(view.showPassword.value).toBe(false)
  expect(controls.replace).toHaveBeenCalledWith('/organization/activities')
})
