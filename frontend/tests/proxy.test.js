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
      optimizeDeps: { noDiscovery: true },
      server: { ...options.server, host: '127.0.0.1', port: 0 },
    })
    await vite.listen()
    const base = `http://127.0.0.1:${vite.httpServer.address().port}`
    const cases = [
      ['/api/users/me/registrations', 'participation'],
      ['/api/users/me/registrations/501', 'participation'],
      ['/api/users/me/registrations?page=1&pageSize=20', 'participation'],
      ['/api/users/me/registrations?status=REGISTERED&page=2', 'participation'],
      ['/api/activities?keyword=test&page=1', 'participation'],
      ['/api/registrations?status=PENDING', 'participation'],
      ['/api/participation?activityId=103', 'participation'],
      ['/api/activities/103/registrations?page=1', 'participation'],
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
