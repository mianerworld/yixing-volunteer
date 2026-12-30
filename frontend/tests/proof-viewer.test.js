import { createRenderer, reactive, ssrContextKey } from 'vue'
import { Blob } from 'node:buffer'
import { URL } from 'node:url'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProofViewer from '../src/components/ProofViewer.vue'
import { readProof } from '../src/api/verification'
vi.mock('../src/api/verification', () => ({ readProof: vi.fn() }))
const apps = []
function mount() {
  const props = reactive({ proofId: 1 })
  let view
  const renderer = createRenderer({
    createComment: () => ({}),
    insert() {},
    remove() {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  const app = renderer.createApp({
    setup(_, context) {
      view = ProofViewer.setup(props, context)
      return () => null
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  apps.push(app)
  return { props, view, app }
}
beforeEach(() => {
  vi.resetAllMocks()
  readProof.mockResolvedValue(new Blob(['fixture'], { type: 'image/png' }))
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:proof')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})
afterEach(() => {
  apps.splice(0).forEach((app) => app.unmount())
  vi.restoreAllMocks()
})
it('不自动公开证明，主动鉴权读取，换账号及卸载时撤销URL', async () => {
  const { props, view } = mount()
  expect(readProof).not.toHaveBeenCalled()
  await view.load()
  expect(readProof).toHaveBeenCalledWith(1)
  expect(view.url.value).toBe('blob:proof')
  props.proofId = 2
  await vi.waitFor(() => expect(view.url.value).toBe(''))
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:proof')
  await view.load()
})
it('切换资料后晚到的旧响应不能生成Blob URL', async () => {
  let resolve
  readProof.mockImplementationOnce(
    () =>
      new Promise((finish) => {
        resolve = finish
      }),
  )
  const { props, view } = mount()
  const loading = view.load()
  props.proofId = 2
  await Promise.resolve()
  resolve(new Blob(['old']))
  await loading
  expect(URL.createObjectURL).not.toHaveBeenCalled()
  expect(view.url.value).toBe('')
})
it('读取失败有提示并保留权限边界，重复点击不产生并发读取', async () => {
  const { view } = mount()
  readProof.mockRejectedValueOnce(new Error('forbidden'))
  const first = view.load()
  await view.load()
  await first
  expect(readProof).toHaveBeenCalledTimes(1)
  expect(view.error.value).toContain('证明无法读取')
  expect(URL.createObjectURL).not.toHaveBeenCalled()
})
