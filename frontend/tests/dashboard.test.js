import { expect, it } from 'vitest'
import { dashboardParams, demoDashboard, emptyFilters, hours } from '../src/api/dashboard'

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
