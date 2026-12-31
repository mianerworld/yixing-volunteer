import { createSSRApp, effectScope, h, ssrContextKey } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ElMessage } from 'element-plus'
import request from '../src/utils/request'
import ParticipationView from '../src/views/ParticipationView.vue'

vi.mock('element-plus', () => ({
  ElMessage: { info: vi.fn() },
  ElButton: (_, { slots }) => h('button', slots.default?.()),
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { issue: 28 }, query: {}, fullPath: '/volunteer/registrations' }),
}))
vi.mock('../src/stores/user', () => ({ demo: false }))
vi.mock('../src/utils/request', () => ({ default: { get: vi.fn() } }))

const first = { id: 501, activityId: 102, status: 'PENDING' }
const second = { id: 498, activityId: 101, status: 'CONFIRMED', minutes: 120 }
const list = { data: { items: [first, second], total: 2 } }
let scope, view

beforeEach(async () => {
  vi.resetAllMocks()
  request.get.mockResolvedValueOnce(list)
  scope = effectScope()
  const app = createSSRApp(ParticipationView)
  app.provide(ssrContextKey, {})
  view = scope.run(() => app.runWithContext(() => ParticipationView.setup({}, { expose: vi.fn() })))
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
})
afterEach(() => scope.stop())

it.each([
  ['PENDING', '等待主办方确认出勤'],
  ['ABSENT', '不累计服务时长'],
  ['CONFIRMED', '本次计入服务时长 60 分钟'],
])('报名详情 %s 直达对应活动，只有确认后显示服务内容和分钟数', async (status, hint) => {
  const data = {
    ...first,
    status,
    title: '陪伴阅读',
    location: '阅览室',
    registeredAt: '2026-12-01T10:00:00+08:00',
    startTime: '2026-12-02T10:00:00+08:00',
    endTime: '2026-12-02T11:00:00+08:00',
    minutes: 60,
    content: '绘本导读',
  }
  view.rows.value = [first]
  request.get.mockResolvedValueOnce({ data })
  await view.openDetail(first)
  const app = createSSRApp({ ...ParticipationView, setup: () => view })
  app.component('RouterLink', {
    props: ['to'],
    setup: (props, { slots }) => () => h('a', { href: props.to }, slots.default?.()),
  })
  const html = await renderToString(app)
  expect(html).toContain('href="/volunteer/activities/102"')
  expect(html).toContain('报名时间 2026-12-01 10:00')
  expect(html).toContain('2026-12-02 10:00 至 2026-12-02 11:00 · 阅览室')
  expect(html).toContain(hint)
  expect(html.includes('绘本导读')).toBe(status === 'CONFIRMED')
  expect(html.includes('60 分钟')).toBe(status === 'CONFIRMED')
})

it('按报名编号重读本人记录，确认后同步卡片和处理时间', async () => {
  const data = {
    ...first,
    status: 'CONFIRMED',
    minutes: 60,
    content: '绘本导读',
    handledAt: '2026-12-30T10:00:00+08:00',
  }
  request.get.mockResolvedValueOnce({ data })
  await view.openDetail(first)
  expect(request.get).toHaveBeenLastCalledWith('/users/me/registrations/501')
  expect(view.detail.value).toEqual({ id: 501, loading: false })
  expect(view.rows.value).toEqual([data, second])
})

it('详情请求失败保留列表，重试后缺席记录不带时长', async () => {
  request.get.mockRejectedValueOnce(new Error('503'))
  await view.openDetail(first)
  expect(view.detail.value.failed).toBe(true)
  expect(view.rows.value).toEqual(list.data.items)
  request.get.mockResolvedValueOnce({ data: { ...first, status: 'ABSENT' } })
  await view.openDetail(first)
  expect(view.detail.value.failed).toBeUndefined()
  expect(view.rows.value[0].status).toBe('ABSENT')
  expect(view.rows.value[0].minutes).toBeUndefined()
})

it('切换记录和刷新列表后忽略早先的详情响应', async () => {
  const old = Promise.withResolvers()
  request.get.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ data: second })
  const pending = view.openDetail(first)
  await view.openDetail(second)
  old.resolve({ data: { ...first, status: 'ABSENT' } })
  await pending
  expect(view.detail.value.id).toBe(498)
  expect(view.rows.value[0].status).toBe('PENDING')
  const late = Promise.withResolvers()
  request.get.mockReturnValueOnce(late.promise).mockResolvedValueOnce(list)
  const stale = view.openDetail(first)
  await view.refresh()
  late.reject(new Error('503'))
  await stale
  expect(view.detail.value).toBeNull()
  expect(view.rows.value).toEqual(list.data.items)
})

it('详情已不符合当前状态时重新查询当前筛选，清空过期卡片', async () => {
  view.status.value = 'PENDING'
  request.get
    .mockResolvedValueOnce({ data: { ...first, status: 'ABSENT' } })
    .mockResolvedValueOnce({ data: { items: [], total: 0 } })
  await view.openDetail(first)
  expect(ElMessage.info).toHaveBeenCalledOnce()
  expect(request.get).toHaveBeenLastCalledWith('/users/me/registrations', {
    params: expect.objectContaining({ status: 'PENDING', page: 1 }),
  })
  expect(view.rows.value).toEqual([])
  expect(view.detail.value).toBeNull()
})
