import { createRenderer, reactive, ssrContextKey } from 'vue'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import request from '../src/utils/request'
import ActivityBrowseView from '../src/views/ActivityBrowseView.vue'

const { route, router } = vi.hoisted(() => ({
  route: {},
  router: { push: vi.fn(), replace: vi.fn(), resolve: vi.fn() },
}))
vi.mock('vue-router', () => ({ useRoute: () => route.current, useRouter: () => router }))
vi.mock('../src/stores/user', () => ({ demo: false, useUserStore: vi.fn() }))
vi.mock('../src/utils/request', () => ({ default: { get: vi.fn() } }))
const apps = []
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
      view = ActivityBrowseView.setup({}, context)
      return () => null
    },
  })
  app.provide(ssrContextKey, {})
  app.mount({})
  apps.push(app)
  return view
}
beforeEach(() => {
  vi.resetAllMocks()
  route.current = reactive({ fullPath: '/volunteer/activities', params: {}, query: {} })
  router.resolve.mockReturnValue({ fullPath: '/different' })
  request.get.mockResolvedValue({ data: { items: [], total: 0 } })
})
afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount())
})

it('翻页保留筛选，重置清除条件，路由载入服务端页码', async () => {
  route.current.query = {
    keyword: '净滩',
    category: '环保',
    startDate: '2031-01-01',
    endDate: '2031-01-03',
    page: '2',
  }
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  expect(request.get).toHaveBeenCalledWith('/activities', {
    params: { ...view.filters, page: 2, pageSize: 10 },
  })
  await view.search(3)
  expect(router.push).toHaveBeenLastCalledWith({
    path: '/volunteer/activities',
    query: { ...view.filters, page: '3' },
  })
  view.reset()
  expect(router.push).toHaveBeenLastCalledWith({ path: '/volunteer/activities', query: {} })
})

it('后到的旧请求不能覆盖最新条件的结果', async () => {
  let old
  request.get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        old = resolve
      }),
  )
  const view = mount()
  request.get.mockResolvedValueOnce({ data: { items: [{ id: 2 }], total: 1 } })
  route.current.query = { keyword: '新' }
  route.current.fullPath = '/volunteer/activities?keyword=新'
  await vi.waitFor(() => expect(view.result.value?.items?.[0]?.id).toBe(2))
  old({ data: { items: [{ id: 1 }], total: 1 } })
  await Promise.resolve()
  expect(view.result.value.items[0].id).toBe(2)
})

it('详情读取独立路径，404清空旧数据并提示尚未公开', async () => {
  route.current.params = { id: '125' }
  request.get.mockRejectedValueOnce({ response: { status: 404 } })
  const view = mount()
  await vi.waitFor(() => expect(view.busy.value).toBe(false))
  expect(request.get).toHaveBeenCalledWith('/activities/125', { params: undefined })
  expect(view.result.value).toBeNull()
  expect(view.failed.value).toContain('尚未公开')
})
