import request from '../utils/request'

export const emptyFilters = () => ({
  startDate: '',
  endDate: '',
  category: '',
  activityId: '',
  organizationId: '',
})

export function dashboardParams(filters, admin, page) {
  const params = { page, pageSize: 20 }
  for (const key of ['startDate', 'endDate', 'category', 'activityId']) {
    if (filters[key].trim()) params[key] = filters[key].trim()
  }
  if (admin && filters.organizationId.trim()) params.organizationId = filters.organizationId.trim()
  return params
}

export async function fetchDashboard(params) {
  return (await request.get('/statistics/dashboard', { params })).data
}

function monthIndex(value) {
  const [year, month] = value.split('-').map(Number)
  return year * 12 + month - 1
}

export function fillTrendMonths(rows, { startDate, endDate }) {
  if (!rows.length) return []
  const totals = new Map(rows.map(({ month, totalMinutes }) => [monthIndex(month), totalMinutes]))
  const months = [...totals.keys()]
  const first = startDate ? monthIndex(startDate) : Math.min(...months)
  const last = endDate ? monthIndex(endDate) : Math.max(...months)
  const result = []
  for (let index = first; index <= last; index++) {
    const year = String(Math.floor(index / 12)).padStart(4, '0')
    const month = String((index % 12) + 1).padStart(2, '0')
    result.push({ month: year + '-' + month, totalMinutes: totals.get(index) ?? 0 })
  }
  return result
}

// Fictional fixtures match the #6 acceptance example.
const sample = [
  { volunteer: 11, activityId: 101, organizationId: 21, date: '2026-12-10', minutes: 120 },
  { volunteer: 12, activityId: 101, organizationId: 21, date: '2026-12-10', minutes: 90 },
  { volunteer: 11, activityId: 102, organizationId: 22, date: '2026-12-12', minutes: 60 },
]

export function demoDashboard(params, admin) {
  const category = '公益阅读'
  const rows = sample.filter(
    (row) =>
      (admin || row.organizationId === 21) &&
      (!params.organizationId || Number(params.organizationId) === row.organizationId) &&
      (!params.activityId || Number(params.activityId) === row.activityId) &&
      (!params.category || params.category === category) &&
      (!params.startDate || params.startDate <= row.date) &&
      (!params.endDate || params.endDate >= row.date),
  )
  const totalMinutes = rows.reduce((sum, row) => sum + row.minutes, 0)
  const activities = new Map()
  for (const { activityId, minutes } of rows) {
    activities.set(activityId, (activities.get(activityId) || 0) + minutes)
  }
  const items = Array.from(activities, ([activityId, totalMinutes]) => ({
    activityId,
    totalMinutes,
  }))
  const { page, pageSize } = params
  return {
    totalMinutes,
    volunteerCount: new Set(rows.map((row) => row.volunteer)).size,
    participationCount: rows.length,
    activityCount: items.length,
    monthlyTrend: rows.length ? [{ month: '2026-12', totalMinutes }] : [],
    categories: rows.length ? [{ category, totalMinutes }] : [],
    details: {
      items: items.slice((page - 1) * pageSize, page * pageSize),
      page,
      pageSize,
      total: items.length,
    },
  }
}

export const hours = (minutes) =>
  new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(minutes / 60)
