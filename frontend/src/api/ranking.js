import request from '../utils/request'

const yearMonth = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
})
export const monthOf = (date) => yearMonth.format(new Date(date))

function publicRow({ rank, displayName, totalMinutes, participationCount }) {
  const chars = Array.from(displayName.trim())
  return {
    rank,
    displayName: chars.length > 1 ? chars[0] + '**' : '***',
    totalMinutes,
    participationCount,
  }
}

export async function fetchRanking(month) {
  const params = month ? { period: 'MONTH', month } : { period: 'ALL' }
  const { data } = await request.get('/rankings', { params })
  return data.items.map(publicRow)
}

// 模拟 #7 的聚合逻辑。真实接口由后端完成筛选、排名和脱敏。
export function rankServices(records, month) {
  const totals = new Map()
  for (const row of records) {
    if (row.status !== 'CONFIRMED' || (month && monthOf(row.endTime) !== month)) continue
    const item = totals.get(row.volunteerId) ?? {
      displayName: row.displayName,
      totalMinutes: 0,
      participationCount: 0,
    }
    item.totalMinutes += row.minutes
    item.participationCount++
    totals.set(row.volunteerId, item)
  }
  const rows = [...totals.values()].sort(
    (a, b) => b.totalMinutes - a.totalMinutes || b.participationCount - a.participationCount,
  )
  let rank = 0
  return rows.map((item, index) => {
    const prev = rows[index - 1]
    if (
      !prev ||
      prev.totalMinutes !== item.totalMinutes ||
      prev.participationCount !== item.participationCount
    )
      rank = index + 1
    return publicRow({ ...item, rank })
  })
}

export function demoRanking(month, current) {
  const [year, m] = current.split('-').map(Number)
  const previous = monthOf(Date.UTC(year, m - 2, 15))
  const records = [
    [1, '林小满', 120],
    [1, '林小满', 60],
    [2, '余夏', 180],
    [3, '陈星', 180],
    [4, '方晴', 90],
    [5, '苏叶', 150, previous],
    [4, '方晴', 120, previous],
  ].map(([volunteerId, displayName, minutes, period = current]) => ({
    volunteerId,
    displayName,
    minutes,
    status: 'CONFIRMED',
    endTime: period + '-10T16:00:00+08:00',
  }))
  return rankServices(records, month)
}
