import { afterEach, expect, it, vi } from 'vitest'
import config from '../vite.config'

afterEach(() => vi.unstubAllEnvs())

it('routes formal identity separately without intercepting participation children', () => {
  vi.stubEnv('API_TARGET', 'http://127.0.0.1:23818')
  vi.stubEnv('AUTH_TARGET', 'http://127.0.0.1:23819')
  const proxy = config({ mode: 'test' }).server.proxy
  const target = path => Object.entries(proxy).find(([key]) =>
    key.startsWith('^') ? new RegExp(key).test(path) : path.startsWith(key))[1].target
  expect(target('/api/auth/register')).toBe('http://127.0.0.1:23819')
  expect(target('/api/auth/login')).toBe('http://127.0.0.1:23819')
  expect(target('/api/users/me')).toBe('http://127.0.0.1:23819')
  expect(target('/api/users/me?refresh=1')).toBe('http://127.0.0.1:23819')
  expect(target('/api/users/me/registrations')).toBe('http://127.0.0.1:23818')
  expect(target('/api/activities')).toBe('http://127.0.0.1:23818')
})

it('keeps a single target when no separate auth service is configured', () => {
  vi.stubEnv('API_TARGET', 'http://127.0.0.1:23818')
  vi.stubEnv('AUTH_TARGET', '')
  expect(Object.values(config({ mode: 'test' }).server.proxy).every(
    value => value.target === 'http://127.0.0.1:23818')).toBe(true)
})
