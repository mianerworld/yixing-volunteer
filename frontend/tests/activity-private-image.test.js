import { createRenderer, reactive, ssrContextKey } from 'vue'
import { Blob } from 'node:buffer'
import { URL } from 'node:url'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import request from '../src/utils/request'
import ActivityImageNode from '../src/components/ActivityImageNode.vue'

vi.mock('@tiptap/vue-3', () => ({ NodeViewWrapper: {}, nodeViewProps: {} }))
vi.mock('../src/utils/request', () => ({ default: { get: vi.fn() } }))
const apps = []
function mount(src) {
  const node = reactive({ attrs: { src } })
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
      view = ActivityImageNode.setup({ node }, context)
      return () => null
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  apps.push(app)
  return { node, view, app }
}
beforeEach(() => {
  vi.clearAllMocks()
  request.get.mockResolvedValue(new Blob(['fixture'], { type: 'image/png' }))
  vi.spyOn(URL, 'createObjectURL').mockReturnValueOnce('blob:first').mockReturnValue('blob:second')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})
afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount())
  vi.restoreAllMocks()
})

it('首次私有候选图复用带鉴权的HTTP客户端，切换和卸载释放URL', async () => {
  const { node, view, app } = mount('/api/files/activity-images/17')
  await vi.waitFor(() => expect(view.source.value).toBe('blob:first'))
  expect(request.get).toHaveBeenCalledWith('/files/activity-images/17', { responseType: 'blob' })
  node.attrs.src = '/api/files/activity-images/18'
  await vi.waitFor(() => expect(view.source.value).toBe('blob:second'))
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:first')
  app.unmount()
  apps.pop()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:second')
})
it('卸载后才返回的旧申请图片不创建遗留URL', async () => {
  let finish
  request.get.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const { app } = mount('/api/files/activity-images/17')
  app.unmount()
  apps.pop()
  finish(new Blob(['late']))
  await Promise.resolve()
  expect(URL.createObjectURL).not.toHaveBeenCalled()
})
it('预览不请求外链或核验附件路径', async () => {
  const { node, view } = mount('https://example.org/proof.png')
  expect(view.failed.value).toBe(true)
  node.attrs.src = '/api/files/proofs/17'
  await Promise.resolve()
  expect(request.get).not.toHaveBeenCalled()
})
