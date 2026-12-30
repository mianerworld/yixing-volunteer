import { beforeEach, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useUserStore } from '../src/stores/user'
import * as auth from '../src/api/auth'

vi.hoisted(() => vi.stubEnv('VITE_AUTH_MODE', 'api'))
vi.mock('../src/api/auth', () => ({ login: vi.fn(), currentUser: vi.fn() }))

let data
const profile = { id: 11, role: 'VOLUNTEER', displayName: '测试志愿者', status: 'ACTIVE' }

beforeEach(() => {
  vi.clearAllMocks()
  data = new Map()
  vi.stubGlobal('sessionStorage', {
    getItem: (key) => data.get(key),
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  })
  setActivePinia(createPinia())
})

it('API 登录保存令牌，刷新从当前用户接口恢复，退出清除全部本地身份', async () => {
  auth.login.mockResolvedValue({ accessToken: 'test-token', user: profile })
  const first = useUserStore()
  await first.login({ username: 'volunteer', password: 'test-only-password' })
  expect(data.get('yixing.token')).toBe('test-token')
  setActivePinia(createPinia())
  auth.currentUser.mockResolvedValue(profile)
  const restored = useUserStore()
  await restored.restore()
  expect(auth.currentUser).toHaveBeenCalledOnce()
  expect(restored.profile.role).toBe('volunteer')
  restored.logout()
  expect(restored.token).toBe('')
  expect(restored.profile).toBeNull()
  expect(data.has('yixing.token')).toBe(false)
})

it('恢复失效令牌时清除缓存，不能继续保持登录身份', async () => {
  data.set('yixing.token', 'expired')
  setActivePinia(createPinia())
  auth.currentUser.mockRejectedValue(new Error('401'))
  const user = useUserStore()
  await expect(user.restore()).rejects.toThrow('401')
  expect(user.token).toBe('')
  expect(user.profile).toBeNull()
  expect(data.size).toBe(0)
})
