import { expect, it, vi } from 'vitest'
import { monthOf, rankServices, fetchRanking } from '../src/api/ranking'
import request from '../src/utils/request'

const service = (id, minutes, extra = {}) => ({
  volunteerId: id,
  displayName: '小禾',
  status: 'CONFIRMED',
  minutes,
  endTime: '2027-03-12T12:00:00+08:00',
  ...extra,
})
it('相同显示名按独立账号统计，分钟优先、次数次之，双相同并列且跳号', () => {
  const rows = rankServices([
    service(1, 90),
    service(2, 180),
    service(3, 120),
    service(3, 60),
    service(4, 180),
  ])
  expect(rows.map((r) => [r.rank, r.totalMinutes, r.participationCount])).toEqual([
    [1, 180, 2],
    [2, 180, 1],
    [2, 180, 1],
    [4, 90, 1],
  ])
})
it('按北京时间结束月份筛选，跨年总榜累加，缺席与未确认排除', () => {
  const data = [
    service(1, 120, { endTime: '2026-12-31T15:59:59Z' }),
    service(1, 60, { endTime: '2026-12-31T16:00:00Z' }),
    service(2, 90, { status: 'ABSENT' }),
    service(3, 100, { status: 'REGISTERED' }),
  ]
  expect(monthOf(data[1].endTime)).toBe('2027-01')
  expect(rankServices(data, '2026-12')[0].totalMinutes).toBe(120)
  expect(rankServices(data, '2027-01')[0].totalMinutes).toBe(60)
  expect(rankServices(data, '2027-02')).toEqual([])
  expect(rankServices(data)).toEqual([
    { rank: 1, displayName: '小**', totalMinutes: 180, participationCount: 2 },
  ])
})
it('月榜传月份，总榜不传月份，只保留脱敏展示字段', async () => {
  const get = vi
    .spyOn(request, 'get')
    .mockResolvedValue({
      data: {
        items: [
          {
            rank: 1,
            displayName: '测试甲',
            totalMinutes: 90,
            participationCount: 1,
            studentNumber: 'TEST',
            phone: '示例',
            proofId: 2,
          },
        ],
      },
    })
  try {
    expect(await fetchRanking('2027-03')).toEqual([
      { rank: 1, displayName: '测**', totalMinutes: 90, participationCount: 1 },
    ])
    await fetchRanking()
    expect(get.mock.calls).toEqual([
      ['/rankings', { params: { period: 'MONTH', month: '2027-03' } }],
      ['/rankings', { params: { period: 'ALL' } }],
    ])
  } finally {
    get.mockRestore()
  }
})
