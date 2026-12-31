import { createServer as createHttpServer } from 'node:http'
import { once } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { createServer } from 'vite'
import config from '../vite.config'

afterEach(() => vi.unstubAllEnvs())

it('keeps the B AUTH_TARGET pair without intercepting registration children', () => {
  vi.stubEnv('API_TARGET', 'http://127.0.0.1:23818')
  vi.stubEnv('AUTH_TARGET', 'http://127.0.0.1:23819')
  vi.stubEnv('PARTICIPATION_TARGET', '')
  const proxy = config({ mode: 'test' }).server.proxy
  const target = (path) =>
    Object.entries(proxy).find(([key]) =>
      key.startsWith('^') ? new RegExp(key).test(path) : path.startsWith(key),
    )[1].target
  for (const path of [
    '/api/auth/register',
    '/api/auth/login',
    '/api/users/me',
    '/api/users/me?refresh=1',
    '/api/users/me/profile',
    '/api/users/me/verification',
    '/api/files/proofs/1',
    '/api/admin/verifications?status=PENDING',
  ]) {
    expect(target(path), path).toBe('http://127.0.0.1:23819')
  }
  for (const path of [
    '/api/activities',
    '/api/users/me/registrations?page=1',
    '/api/users/me/registrations/501',
    '/api/organization/activities',
    '/api/admin/activity-review-applications?status=PENDING',
    '/api/files/activity-images/1',
  ]) {
    expect(target(path), path).toBe('http://127.0.0.1:23818')
  }
})

it('keeps one target when neither split-service option is configured', () => {
  vi.stubEnv('API_TARGET', 'http://127.0.0.1:23818')
  vi.stubEnv('AUTH_TARGET', '')
  vi.stubEnv('PARTICIPATION_TARGET', '')
  expect(
    Object.values(config({ mode: 'test' }).server.proxy).every(
      (value) => value.target === 'http://127.0.0.1:23818',
    ),
  ).toBe(true)
})

it.each(['PARTICIPATION_TARGET', 'AUTH_TARGET', 'single'])(
  'real HTTP proxy preserves activity and statistics routing, query boundaries, and proof isolation: %s',
  async (split) => {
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
      const auth = await marker('auth'),
        business = await marker('participation')
      vi.stubEnv('API_TARGET', split === 'PARTICIPATION_TARGET' ? auth : business)
      vi.stubEnv('AUTH_TARGET', split === 'AUTH_TARGET' ? auth : '')
      vi.stubEnv('PARTICIPATION_TARGET', split === 'PARTICIPATION_TARGET' ? business : '')
      const options = config({ mode: 'test' })
      vite = await createServer({
        configFile: false,
        cacheDir: '../other/runtime/proxy-cache',
        optimizeDeps: { noDiscovery: true, include: [] },
        appType: 'custom',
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
        ['/api/organization/activities?page=2', 'participation'],
        ['/api/admin/activity-review-applications?status=PENDING', 'participation'],
        ['/api/files/activity-images/7', 'participation'],
        ['/api/users/me/timeline', 'participation'],
        ['/api/users/me/timeline?page=1&pageSize=10', 'participation'],
        ['/api/rankings', 'participation'],
        ['/api/rankings?month=2026-12', 'participation'],
        ['/api/statistics/dashboard', 'participation'],
        ['/api/statistics/dashboard?page=1&organizationId=21', 'participation'],
        ['/api/users/me/verification?revision=1', 'auth'],
        ['/api/users/me/profile', 'auth'],
        ['/api/users/me/profile?refresh=1', 'auth'],
        ['/api/admin/verifications?status=PENDING', 'auth'],
        ['/api/admin/users/21/verification', 'auth'],
        ['/api/files/proofs/7', 'auth'],
        ['/api/users/me', 'auth'],
        ['/api/auth/login', 'auth'],
        ['/api/users/me/registrations-extra?page=1', 'auth'],
        ['/api/activities-extra?page=1', 'auth'],
        ['/api/files/activity-images-extra/7', 'auth'],
        ['/api/users/me/timeline-extra?page=1', 'auth'],
        ['/api/rankings-extra?month=2026-12', 'auth'],
        ['/api/statistics/dashboard-extra?page=1', 'auth'],
        ['/api/auth/me', 'auth'],
      ]
      for (const [path, service] of cases) {
        const response = await globalThis.fetch(base + path)
        expect(await response.json(), path).toEqual({
          service: split === 'single' ? 'participation' : service,
          url: path,
        })
      }
    } finally {
      await vite?.close()
      await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
    }
  },
)
