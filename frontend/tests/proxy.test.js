import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { createServer } from 'vite'
import config from '../vite.config'

afterEach(() => vi.unstubAllEnvs())

it('真实代理将分页、状态及根路径查询送往报名端，实名与相似路径仍送往认证端', async () => {
  const servers = []
  let vite
  async function marker(name) {
    const server = createHttpServer((request, response) => {
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify({ service: name, url: request.url }))
    })
    servers.push(server)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    return `http://127.0.0.1:${server.address().port}`
  }
  try {
    vi.stubEnv('API_TARGET', await marker('auth'))
    vi.stubEnv('PARTICIPATION_TARGET', await marker('participation'))
    const options = config({ mode: 'test' })
    vite = await createServer({
      configFile: false,
      appType: 'custom',
      optimizeDeps: { noDiscovery: true, include: [] },
      server: { ...options.server, host: '127.0.0.1', port: 0 },
    })
    await vite.listen()
    const base = `http://127.0.0.1:${vite.httpServer.address().port}`
    const cases = [
      ['/api/users/me/registrations', 'participation'],
      ['/api/users/me/registrations?page=1&pageSize=20', 'participation'],
      ['/api/users/me/registrations?status=REGISTERED&page=2', 'participation'],
      ['/api/activities?keyword=test&page=1', 'participation'],
      ['/api/registrations?status=PENDING', 'participation'],
      ['/api/participation?activityId=103', 'participation'],
      ['/api/activities/103/registrations?page=1', 'participation'],
      ['/api/organization/activities?page=1', 'participation'],
      ['/api/admin/activity-review-applications?status=PENDING', 'participation'],
      ['/api/files/activity-images/1', 'participation'],
      ['/api/files/proofs/1', 'auth'],
      ['/api/users/me/verification?revision=1', 'auth'],
      ['/api/admin/verifications?status=PENDING', 'auth'],
      ['/api/users/me/registrations-extra?page=1', 'auth'],
      ['/api/activities-extra?page=1', 'auth'],
    ]
    for (const [path, service] of cases) {
      const response = await globalThis.fetch(base + path)
      expect(await response.json(), path).toEqual({ service, url: path })
    }
  } finally {
    await vite?.close()
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
  }
})

it('routes formal identity separately without intercepting participation children', () => {
  vi.stubEnv('API_TARGET', 'http://127.0.0.1:23818')
  vi.stubEnv('AUTH_TARGET', 'http://127.0.0.1:23819')
  vi.stubEnv('PARTICIPATION_TARGET', '')
  const proxy = config({ mode: 'test' }).server.proxy
  const target = (path) =>
    Object.entries(proxy).find(([key]) =>
      key.startsWith('^') ? new RegExp(key).test(path) : path.startsWith(key),
    )[1].target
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
  vi.stubEnv('PARTICIPATION_TARGET', '')
  expect(
    Object.values(config({ mode: 'test' }).server.proxy).every(
      (value) => value.target === 'http://127.0.0.1:23818',
    ),
  ).toBe(true)
})
