import { expect, it, vi } from 'vitest'
import { demoTimeline, fetchTimeline, duration, endDate } from '../src/api/timeline'
import request from '../src/utils/request'

it('跨月记录按结束时间倒序，缺席、未确认和他人的服务不计入', () => {
  const { records, totalMinutes, participationCount } = demoTimeline(1)
  expect(records.items.map((r) => r.minutes)).toEqual([60, 120])
  expect(records.items[0].endTime > records.items[1].endTime).toBe(true)
  expect(totalMinutes).toBe(180)
  expect(participationCount).toBe(2)
  expect(duration(totalMinutes)).toBe('3 小时')
})
it('零记录没有服务时长', () => {
  expect(demoTimeline(1, [])).toMatchObject({
    totalMinutes: 0,
    participationCount: 0,
    records: { items: [], total: 0 },
  })
  expect(duration(0)).toBe('0 小时')
})
it('按北京时间归属日期，保留不足一小时的分钟数', () => {
  expect(endDate('2027-02-28T16:01:00Z')).toBe('2027年3月1日 00:01')
  expect(duration(61)).toBe('1 小时 1 分钟')
  expect(duration(25)).toBe('25 分钟')
})
it('仅传分页参数，换页使用服务端全量统计', async () => {
  const data = {
    totalMinutes: 720,
    participationCount: 11,
    records: { page: 2, pageSize: 10, total: 11, items: [{ activityId: 10, minutes: 15 }] },
  }
  const get = vi.spyOn(request, 'get').mockResolvedValue({ data })
  expect(await fetchTimeline(2)).toEqual(data)
  expect(get).toHaveBeenCalledWith('/users/me/timeline', { params: { page: 2, pageSize: 10 } })
  get.mockRestore()
})
