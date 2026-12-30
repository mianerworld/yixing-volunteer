import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { createServer } from 'vite'
import config from '../vite.config'

afterEach(() => vi.unstubAllEnvs())

it.each([true, false])('真实代理保留请求路径和查询参数（启用双服务：%s）', async (split) => {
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
    vi.stubEnv('PARTICIPATION_TARGET', split ? await marker('participation') : '')
    const options = config({ mode: 'test' })
    vite = await createServer({
      configFile: false,
      appType: 'custom',
      optimizeDeps: { noDiscovery: true },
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
      ['/api/users/me/timeline', 'participation'],
      ['/api/users/me/timeline?page=1&pageSize=10', 'participation'],
      ['/api/rankings', 'participation'],
      ['/api/rankings?month=2026-12', 'participation'],
      ['/api/statistics/dashboard', 'participation'],
      ['/api/statistics/dashboard?page=1&organizationId=21', 'participation'],
      ['/api/auth/me', 'auth'],
      ['/api/users/me/verification?revision=1', 'auth'],
      ['/api/admin/verifications?status=PENDING', 'auth'],
      ['/api/users/me/registrations-extra?page=1', 'auth'],
      ['/api/activities-extra?page=1', 'auth'],
      ['/api/users/me/timeline-extra?page=1', 'auth'],
      ['/api/rankings-extra?month=2026-12', 'auth'],
      ['/api/statistics/dashboard-extra?page=1', 'auth'],
    ]
    const actual = await Promise.all(
      cases.map(async ([path]) => {
        const response = await globalThis.fetch(base + path)
        return response.json()
      }),
    )
    expect(actual).toEqual(cases.map(([url, service]) => ({ service: split ? service : 'auth', url })))
  } finally {
    await vite?.close()
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
  }
})
