import { createRenderer, ssrContextKey } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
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
const apps = []
const version = {
  id: 12,
  baseVersionId: 11,
  draftRevision: 1,
  title: '虚构活动',
  category: '环保',
  location: '原地点',
  capacity: 20,
  descriptionHtml: '<p>介绍</p>',
  startTime: '2030-01-10T09:00:30.123456+08:00',
  endTime: '2030-01-10T11:00:45.654321+08:00',
  registrationDeadline: '2030-01-10T08:00:20.250000+08:00',
}
function mount() {
  let view
  const renderer = createRenderer({
    createComment: () => ({}),
    insert: () => {},
    remove: () => {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  const app = renderer.createApp({
    setup(_, context) {
      view = ActivityManageView.setup({}, context)
      return () => null
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  apps.push(app)
  return view
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('window', { confirm: () => true })
  api.myActivities.mockResolvedValue({ items: [{ id: 1 }] })
  api.myActivity.mockResolvedValue({ id: 1, registeredCount: 1, draftVersion: version })
  api.activityHistory.mockResolvedValue({ items: [] })
  api.saveDraft.mockResolvedValue({ draftRevision: 2 })
  api.submitDraft.mockResolvedValue({ status: 'PENDING' })
})
afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount())
  vi.unstubAllGlobals()
})

it.each(['save', 'submit'])('仅改地点后 %s 保留三个时间字段的秒和微秒', async (action) => {
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  await view.select(1)
  view.form.location = '新地点'
  view[action]()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  expect(api.saveDraft).toHaveBeenCalledWith(
    1,
    expect.objectContaining({
      location: '新地点',
      startTime: version.startTime,
      endTime: version.endTime,
      registrationDeadline: version.registrationDeadline,
    }),
  )
  if (action === 'submit')
    expect(api.submitDraft).toHaveBeenCalledWith(1, {
      candidateVersionId: 12,
      baseVersionId: 11,
      draftRevision: 2,
    })
})
it('编辑时间只转换已编辑值，其余原值保持完整', async () => {
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  await view.select(1)
  view.form.startTime = '2030-01-10T09:15'
  view.save()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  expect(api.saveDraft).toHaveBeenCalledWith(
    1,
    expect.objectContaining({
      startTime: '2030-01-10T09:15:00+08:00',
      endTime: version.endTime,
      registrationDeadline: version.registrationDeadline,
    }),
  )
})
