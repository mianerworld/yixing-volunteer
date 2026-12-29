import { createSSRApp, effectScope, ssrContextKey } from 'vue'
import { expect, it, vi } from 'vitest'
import * as api from '../src/api/activity'
import ActivityManageView from '../src/views/ActivityManageView.vue'

vi.mock('../src/stores/user', () => ({ demo: false }))
vi.mock('../src/api/activity', () => ({
  myActivities: vi.fn(),
  myActivity: vi.fn(),
  activityHistory: vi.fn(),
  saveDraft: vi.fn(),
  submitDraft: vi.fn(),
  createActivity: vi.fn(),
  copyDraft: vi.fn(),
}))

it('送审先保存当前表单，并使用保存后的修订号', async () => {
  const scope = effectScope()
  vi.stubGlobal('window', { confirm: () => true })
  const version = {
    id: 12,
    baseVersionId: 11,
    draftRevision: 2,
    title: '原标题',
    category: '环保',
    location: '公园',
    capacity: 20,
    descriptionHtml: '',
    startTime: '2027-01-10T09:00:00+08:00',
    endTime: '2027-01-10T11:00:00+08:00',
    registrationDeadline: '2027-01-09T09:00:00+08:00',
  }
  api.myActivities.mockResolvedValue({ items: [{ id: 1 }] })
  api.myActivity.mockResolvedValue({ id: 1, draftVersion: version })
  api.activityHistory.mockResolvedValue({ items: [] })
  api.saveDraft.mockResolvedValue({ draftRevision: 3 })
  api.submitDraft.mockResolvedValue({ status: 'PENDING' })
  try {
    const app = createSSRApp(ActivityManageView)
    app.provide(ssrContextKey, {})
    const view = scope.run(() =>
      app.runWithContext(() => ActivityManageView.setup({}, { expose: vi.fn() })),
    )
    await view.select(1)
    view.form.title = '当前表单新标题'
    view.submit()
    await vi.waitFor(() => expect(api.submitDraft).toHaveBeenCalled())
    expect(api.saveDraft).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ title: '当前表单新标题' }),
    )
    expect(api.submitDraft).toHaveBeenCalledWith(1, {
      candidateVersionId: 12,
      baseVersionId: 11,
      draftRevision: 3,
    })
  } finally {
    scope.stop()
    vi.unstubAllGlobals()
  }
})
