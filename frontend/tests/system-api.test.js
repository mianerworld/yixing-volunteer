import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/utils/request', () => ({ default: { get: vi.fn() } }))
import request from '../src/utils/request'
import { echoMessage, readDatabaseStatus, readHealth } from '../src/api/system'

describe('backend foundation API contract', () => {
  beforeEach(() => vi.resetAllMocks())

  it('reads unified response data through the shared request client', async () => {
    request.get.mockResolvedValue({ code: 'OK', data: { status: 'UP' }, requestId: 'example-id' })
    expect(await readHealth()).toEqual({ status: 'UP' })
    expect(request.get).toHaveBeenCalledWith('/system/health')
    request.get.mockResolvedValue({ code: 'OK', data: { databaseReachable: true, probe: 1 } })
    expect(await readDatabaseStatus()).toEqual({ databaseReachable: true, probe: 1 })
    expect(request.get).toHaveBeenCalledWith('/system/database')
  })

  it('passes query input and preserves rejected requests for the common error handler', async () => {
    const error = new Error('request rejected')
    request.get.mockRejectedValue(error)
    await expect(echoMessage('')).rejects.toBe(error)
    expect(request.get).toHaveBeenCalledWith('/system/echo', { params: { message: '' } })
  })
})
