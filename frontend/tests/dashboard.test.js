import { expect, it } from 'vitest'
import {
  dashboardParams,
  demoDashboard,
  emptyFilters,
  fillTrendMonths,
  hours,
} from '../src/api/dashboard'

it('matches the project acceptance totals and keeps charts and details in sync', () => {
  const filters = emptyFilters()
  const site = demoDashboard(dashboardParams(filters, true, 1), true)
  expect(site).toMatchObject({
    totalMinutes: 270,
    volunteerCount: 2,
    participationCount: 3,
    activityCount: 2,
    monthlyTrend: [{ month: '2026-12', totalMinutes: 270 }],
    categories: [{ category: '公益阅读', totalMinutes: 270 }],
  })
  expect(hours(site.totalMinutes)).toBe('4.5')
  const own = demoDashboard(dashboardParams({ ...filters, organizationId: '21' }, true, 1), true)
  expect(hours(own.totalMinutes)).toBe('3.5')
  expect(own.details.items).toEqual([{ activityId: 101, totalMinutes: 210 }])
  expect(own.monthlyTrend[0].totalMinutes).toBe(210)
})

it('keeps organization scope on reset and produces zero metrics for empty filters', () => {
  const filters = emptyFilters()
  const params = dashboardParams({ ...filters, organizationId: '22', activityId: '102' }, false, 1)
  expect(params).not.toHaveProperty('organizationId')
  expect(demoDashboard(params, false)).toMatchObject({
    totalMinutes: 0,
    volunteerCount: 0,
    participationCount: 0,
    activityCount: 0,
    monthlyTrend: [],
    categories: [],
    details: { items: [], total: 0 },
  })
  expect(demoDashboard(dashboardParams(filters, false, 1), false).totalMinutes).toBe(210)
})

it('fills gaps from first to last data month without changing totals', () => {
  const rows = [
    { month: '2026-03', totalMinutes: 60 },
    { month: '2026-01', totalMinutes: 120 },
  ]
  expect(fillTrendMonths(rows, {})).toEqual([
    { month: '2026-01', totalMinutes: 120 },
    { month: '2026-02', totalMinutes: 0 },
    { month: '2026-03', totalMinutes: 60 },
  ])
})

it('uses applied endpoints across years and restores the data range on reset', () => {
  const rows = [{ month: '2027-01', totalMinutes: 60 }]
  const applied = dashboardParams(
    { ...emptyFilters(), startDate: '2026-12-31', endDate: '2027-02-02' },
    true,
    1,
  )
  expect(fillTrendMonths(rows, applied)).toEqual([
    { month: '2026-12', totalMinutes: 0 },
    { month: '2027-01', totalMinutes: 60 },
    { month: '2027-02', totalMinutes: 0 },
  ])
  expect(fillTrendMonths(rows, { startDate: '2026-12-31' })).toHaveLength(2)
  expect(fillTrendMonths(rows, { endDate: '2027-02-02' })).toHaveLength(2)
  expect(fillTrendMonths([], applied)).toEqual([])
  expect(fillTrendMonths(rows, dashboardParams(emptyFilters(), true, 1))).toEqual(rows)
})
