import request from '../utils/request'

const pageSize = 10

export async function fetchTimeline(page) {
  const { data } = await request.get('/users/me/timeline', { params: { page, pageSize } })
  return data
}

const samples = [
  {
    activityId: 101,
    activityTitle: '湿地巡护与净滩',
    organizationDisplayName: '青禾公益服务中心',
    endTime: '2027-02-20T11:30:00+08:00',
    content: '沿湿地步道清理沿岸垃圾，分类回收塑料瓶和纸盒。',
    minutes: 120,
    volunteerId: 1,
    status: 'CONFIRMED',
  },
  {
    activityId: 102,
    activityTitle: '绘本共读 · 春日故事会',
    organizationDisplayName: '春风读书社',
    endTime: '2027-03-12T16:00:00+08:00',
    content: '陪伴小朋友阅读绘本，带领大家分享故事并整理书架。',
    minutes: 60,
    volunteerId: 1,
    status: 'CONFIRMED',
  },
  { volunteerId: 2, status: 'CONFIRMED', minutes: 90 },
  { volunteerId: 1, status: 'ABSENT' },
  { volunteerId: 1, status: 'REGISTERED' },
]

// 演示模式模拟服务端按登录身份筛选、汇总后分页。
export function demoTimeline(page, rows = samples) {
  const mine = rows
    .filter((row) => row.volunteerId === 1 && row.status === 'CONFIRMED')
    .sort((a, b) => Date.parse(b.endTime) - Date.parse(a.endTime))
  return {
    totalMinutes: mine.reduce((sum, row) => sum + row.minutes, 0),
    participationCount: mine.length,
    records: {
      items: mine.slice((page - 1) * pageSize, page * pageSize),
      total: mine.length,
      page,
      pageSize,
    },
  }
}

const day = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export const endDate = (value) => day.format(new Date(value))

export function duration(minutes) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!rest) return hours + ' 小时'
  return (hours ? hours + ' 小时 ' : '') + rest + ' 分钟'
}
