import { createRenderer, ssrContextKey } from 'vue'
import { beforeEach, expect, it, vi } from 'vitest'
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
  saveSummary: vi.fn(),
}))

// Mount the component script in a real Vue lifecycle; no DOM adapter is needed for API-flow tests.
function mountScript() {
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
  app.provide(ssrContextKey, {})
  app.mount({})
  return { view, unmount: () => app.unmount() }
}

beforeEach(() => {
  vi.resetAllMocks()
  api.myActivities.mockResolvedValue({ items: [{ id: 1 }, { id: 2 }] })
  api.activityHistory.mockResolvedValue({ items: [] })
})

it('送审先保存当前表单，并使用保存后的修订号', async () => {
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
  api.myActivity.mockResolvedValue({ id: 1, draftVersion: version })
  api.activityHistory.mockResolvedValue({ items: [] })
  api.saveDraft.mockResolvedValue({ draftRevision: 3 })
  api.submitDraft.mockResolvedValue({ status: 'PENDING' })
  const { view, unmount } = mountScript()
  try {
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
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
    unmount()
    vi.unstubAllGlobals()
  }
})

const draft = (id) => ({
  id: id * 10 + 2,
  draftRevision: 1,
  baseVersionId: null,
  title: `活动${id}`,
  category: '环保',
  location: '公园',
  capacity: 20,
  descriptionHtml: '',
  startTime: '2030-01-10T09:00:00+08:00',
  endTime: '2030-01-10T11:00:00+08:00',
  registrationDeadline: '2030-01-09T09:00:00+08:00',
})

it('创建成功后历史加载失败，只重试原 ID，后续编辑不重复创建', async () => {
  api.createActivity.mockResolvedValue({ id: 1, draftVersionId: 12 })
  api.myActivity.mockResolvedValue({ id: 1, draftVersion: draft(1) })
  const { view, unmount } = mountScript()
  try {
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    Object.assign(view.form, draft(1))
    view.form.startTime = '2030-01-10T09:00'
    view.form.endTime = '2030-01-10T11:00'
    view.form.registrationDeadline = '2030-01-09T09:00'
    api.activityHistory.mockRejectedValueOnce(new Error('timeout'))
    view.save()
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    expect(api.createActivity).toHaveBeenCalledTimes(1)
    expect(view.createdId.value).toBe(1)
    expect(view.notice.value).toContain('草稿已创建，详情加载失败')
    view.save()
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    expect(api.createActivity).toHaveBeenCalledTimes(1)
    expect(view.createdId.value).toBeNull()
    expect(view.selectedId.value).toBe(1)
    view.form.title = '原草稿继续编辑'
    view.save()
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    expect(api.saveDraft).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ versionId: 12, title: '原草稿继续编辑' }),
    )
    expect(api.createActivity).toHaveBeenCalledTimes(1)
  } finally {
    unmount()
  }
})

it('切换历史失败时保留原活动与表单，重试后只保存新活动内容', async () => {
  api.myActivity.mockImplementation(async (id) => ({ id, draftVersion: draft(id) }))
  const { view, unmount } = mountScript()
  try {
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    await view.select(1)
    api.activityHistory.mockRejectedValueOnce(new Error('timeout'))
    const control = { value: '2' }
    await view.changeSelection({ target: control })
    expect(control.value).toBe(1)
    expect(view.selectedId.value).toBe(1)
    expect(view.detail.value.draftVersion.id).toBe(12)
    expect(view.form.title).toBe('活动1')
    view.save()
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    expect(api.saveDraft).toHaveBeenLastCalledWith(
      1,
      expect.objectContaining({ versionId: 12, title: '活动1' }),
    )
    await view.changeSelection({ target: { value: '2' } })
    view.save()
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    expect(api.saveDraft).toHaveBeenLastCalledWith(
      2,
      expect.objectContaining({ versionId: 22, title: '活动2' }),
    )
  } finally {
    unmount()
  }
})

it.each([true, false])(
  '普通复制优先当前生效版；无公开版时保留首次驳回重提（published=%s）',
  async (published) => {
    api.myActivity.mockResolvedValue({
      id: 1,
      effectiveVersion: published ? { ...draft(3), id: 33 } : null,
    })
    api.activityHistory.mockResolvedValue({
      items: [
        ...(published ? [{ status: 'APPROVED', candidateVersion: { id: 33 } }] : []),
        { status: 'REJECTED', candidateVersion: { id: 32 } },
      ],
    })
    const { view, unmount } = mountScript()
    try {
      await vi.waitFor(() => expect(view.busy.value).toBe(false))
      await view.select(1)
      view.copy()
      await vi.waitFor(() => expect(view.busy.value).toBe(false))
      expect(api.copyDraft).toHaveBeenCalledWith(1, {
        sourceVersionId: published ? 33 : 32,
        baseVersionId: published ? 33 : null,
      })
      view.copy(32)
      await vi.waitFor(() => expect(view.busy.value).toBe(false))
      expect(api.copyDraft).toHaveBeenLastCalledWith(1, {
        sourceVersionId: 32,
        baseVersionId: published ? 33 : null,
      })
    } finally {
      unmount()
    }
  },
)

it('总结保存直接使用服务端结果更新状态，不因额外读取失败重复提交', async () => {
  api.myActivity.mockResolvedValue({ id: 1, summaryAllowed: true, summaryHtml: null })
  api.saveSummary.mockResolvedValue({
    activityId: 1,
    contentHtml: '<p>服务<strong>成果</strong></p>',
    updatedAt: '2030-01-10T12:00:00+08:00',
  })
  const { view, unmount } = mountScript()
  try {
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    await view.select(1)
    api.myActivity.mockClear()
    view.summaryHtml.value = '<p>服务<strong>成果</strong><script>x()</script></p>'
    await view.publishSummary()
    expect(api.saveSummary).toHaveBeenCalledWith(1, {
      contentHtml: '<p>服务<strong>成果</strong><script>x()</script></p>',
    })
    expect(view.summaryHtml.value).toBe('<p>服务<strong>成果</strong></p>')
    expect(view.detail.value.summaryUpdatedAt).toBe('2030-01-10T12:00:00+08:00')
    expect(view.notice.value).toBe('活动总结已发布。')
    expect(api.myActivity).not.toHaveBeenCalled()
    view.summaryHtml.value = '<p>已修订成果</p>'
    api.saveSummary.mockResolvedValueOnce({
      activityId: 1,
      contentHtml: '<p>已修订成果</p>',
      updatedAt: '2030-01-10T12:01:00+08:00',
    })
    await view.publishSummary()
    expect(view.notice.value).toBe('总结修改已保存并公开。')
    expect(view.summaryHtml.value).toBe('<p>已修订成果</p>')
  } finally {
    unmount()
  }
})

it('总结提交失败保留未保存正文、原已发布版本和活动选择', async () => {
  api.myActivity.mockResolvedValue({
    id: 1,
    summaryAllowed: true,
    summaryHtml: '<p>原成果</p>',
    summaryUpdatedAt: '2030-01-10T12:00:00+08:00',
  })
  api.saveSummary.mockRejectedValue({
    response: { status: 409, data: { message: '活动状态已变化' } },
  })
  const { view, unmount } = mountScript()
  try {
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    await view.select(1)
    api.myActivity.mockClear()
    view.summaryHtml.value = '<p>待保存成果</p>'
    await view.publishSummary()
    expect(view.summaryHtml.value).toBe('<p>待保存成果</p>')
    expect(view.detail.value.summaryHtml).toBe('<p>原成果</p>')
    expect(view.selectedId.value).toBe(1)
    expect(view.notice.value).toBe('活动状态已变化')
    expect(view.busy.value).toBe(false)
    expect(api.myActivity).not.toHaveBeenCalled()
  } finally {
    unmount()
  }
})

it('两个活动切换加载各自总结，切换失败保留原表单，新建时清空', async () => {
  api.myActivity.mockImplementation(async (id) => ({
    id,
    summaryAllowed: true,
    summaryHtml: `<p>活动${id}成果</p>`,
  }))
  const { view, unmount } = mountScript()
  try {
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    await view.select(1)
    view.summaryHtml.value = '<p>活动1未保存修改</p>'
    api.activityHistory.mockRejectedValueOnce(new Error('读取失败'))
    await expect(view.select(2)).rejects.toThrow('读取失败')
    expect(view.selectedId.value).toBe(1)
    expect(view.summaryHtml.value).toBe('<p>活动1未保存修改</p>')
    await view.select(2)
    expect(view.summaryHtml.value).toBe('<p>活动2成果</p>')
    api.saveSummary.mockResolvedValue({
      activityId: 2,
      contentHtml: '<p>活动2修订成果</p>',
      updatedAt: '2030-01-10T12:00:00+08:00',
    })
    view.summaryHtml.value = '<p>活动2修订成果</p>'
    await view.publishSummary()
    expect(api.saveSummary).toHaveBeenCalledWith(2, { contentHtml: '<p>活动2修订成果</p>' })
    await view.select('')
    expect(view.summaryHtml.value).toBe('')
  } finally {
    unmount()
  }
})

it('未结束或图片上传期间不能提交总结', async () => {
  api.myActivity.mockResolvedValue({ id: 1, summaryAllowed: false })
  const { view, unmount } = mountScript()
  try {
    await vi.waitFor(() => expect(view.busy.value).toBe(false))
    await view.select(1)
    await view.publishSummary()
    view.detail.value.summaryAllowed = true
    view.uploading.value = true
    await view.publishSummary()
    expect(api.saveSummary).not.toHaveBeenCalled()
  } finally {
    unmount()
  }
})
