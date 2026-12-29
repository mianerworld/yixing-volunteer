import { createSSRApp, effectScope, ssrContextKey } from 'vue'
import { expect, it, vi } from 'vitest'
import { useRoute } from 'vue-router'
import * as api from '../src/api/participation'
import ParticipationView from '../src/views/ParticipationView.vue'

vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn() }, ElButton: {} }))
vi.mock('vue-router', () => ({ useRoute: vi.fn() }))
vi.mock('../src/stores/user', () => ({ demo: false }))
vi.mock('../src/api/participation', () => ({
  activities: vi.fn(),
  registrations: vi.fn(),
  confirm: vi.fn(),
  confirmationBody: vi.fn(() => ({ attendance: 'ABSENT' })),
}))

const events = [101, 102].map((id) => ({ id, availability: 'ENDED' }))

it.each([
  [29, {}],
  [29, { activity: '101' }],
  [30, {}],
  [30, { activity: '101' }],
])('页面 #%i 从 %j 进入，换场失败后刷新保留名单和确认目标', async (issue, query) => {
  vi.clearAllMocks()
  useRoute.mockReturnValue({ meta: { issue }, query, fullPath: '/test' })
  api.activities.mockResolvedValue(events)
  api.registrations.mockImplementation(async (id) => ({
    items: [{ id: id + 1000, activityId: id, name: '同名' }],
    total: 1,
  }))
  const scope = effectScope()
  try {
    const app = createSSRApp(ParticipationView)
    app.provide(ssrContextKey, {})
    const view = scope.run(() =>
      app.runWithContext(() => ParticipationView.setup({}, { expose: vi.fn() })),
    )
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    expect(view.activity.value).toBe(101)
    view.activity.value = 102
    api.registrations.mockRejectedValueOnce(new Error('500'))
    await view.load()
    expect(view.failed.value).toBe(true)
    expect(view.rows.value).toEqual([])
    await view.load(view.page.value, view.failed.value)
    expect(api.registrations.mock.calls.map(([id]) => id)).toEqual([101, 102, 102])
    expect(view.activity.value).toBe(102)
    expect(view.rows.value[0].activityId).toBe(102)
    if (issue === 30) {
      vi.stubGlobal('window', { confirm: () => true })
      await view.save(view.rows.value[0])
      expect(api.confirm).toHaveBeenCalledWith(1102, { attendance: 'ABSENT' })
    }
    api.activities.mockResolvedValueOnce(events.slice(0, 1))
    api.registrations.mockClear()
    await view.load(1, true)
    expect(view.missingActivity.value).toBe(true)
    expect(view.activity.value).toBeNull()
    expect(view.rows.value).toEqual([])
    expect(api.registrations).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
    scope.stop()
  }
})
