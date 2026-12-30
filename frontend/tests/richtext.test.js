import { createRenderer, ssrContextKey } from 'vue'
import { File } from 'node:buffer'
import { afterEach, expect, it, vi } from 'vitest'
import request from '../src/utils/request'
import RichTextEditor from '../src/components/RichTextEditor.vue'

const commands = vi.hoisted(() => ({ insert: vi.fn(), setContent: vi.fn(), options: vi.fn() }))
vi.mock('@tiptap/vue-3', async () => {
  const { ref } = await import('vue')
  return {
    nodeViewProps: {},
    NodeViewWrapper: {},
    EditorContent: {},
    VueNodeViewRenderer: vi.fn(),
    useEditor: (options) => {
      commands.options(options)
      return ref({
        commands: { setContent: commands.setContent },
        getHTML: () => '',
        destroy: vi.fn(),
        chain: () => ({ focus: () => ({ setImage: commands.insert }) }),
      })
    },
  }
})
vi.mock('../src/utils/request', () => ({ default: { post: vi.fn() } }))

const mounted = []
afterEach(() => mounted.splice(0).forEach((app) => app.unmount()))
function subject(purpose = 'DESCRIPTION', readonly = false) {
  const events = []
  let setup
  const renderer = createRenderer({
    createComment: () => ({}),
    insert: () => {},
    remove: () => {},
    parentNode: () => null,
    nextSibling: () => null,
  })
  const app = renderer.createApp({
    setup() {
      setup = RichTextEditor.setup(
        { modelValue: '', disabled: false, purpose, readonly },
        {
          emit: (...event) => events.push(event),
          expose: () => {},
        },
      )
      return () => null
    },
  })
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount({})
  mounted.push(app)
  return { ...setup, events }
}

it('通过 multipart 上传，使用服务端规范路径插入图片，并结束上传状态', async () => {
  const run = vi.fn()
  commands.insert.mockReturnValue({ run })
  request.post.mockResolvedValue({
    data: { fileId: 27, readPath: '/api/files/activity-images/27' },
  })
  const editor = subject('SUMMARY')
  const file = new File(['png'], '同名.png', { type: 'image/png' })
  const target = { files: [file], value: 'selected' }
  await editor.upload({ target })
  const [path, form] = request.post.mock.calls.at(-1)
  expect(path).toBe('/files/activity-images')
  expect(form.get('purpose')).toBe('SUMMARY')
  expect(form.get('file').name).toBe('同名.png')
  expect(commands.insert).toHaveBeenCalledWith({
    src: '/api/files/activity-images/27',
    alt: '活动图片',
  })
  expect(run).toHaveBeenCalledOnce()
  expect(editor.events).toEqual([
    ['uploading', true],
    ['uploading', false],
  ])
  expect(target.value).toBe('')
})

it('失败时保留正文、不插入坏图片，并允许再次上传', async () => {
  commands.insert.mockClear()
  request.post.mockRejectedValue({ response: { data: { message: '图片无法解码' } } })
  const editor = subject()
  await editor.upload({
    target: { files: [new File(['bad'], 'bad.png', { type: 'image/png' })], value: '' },
  })
  expect(commands.insert).not.toHaveBeenCalled()
  expect(editor.message.value).toBe('图片无法解码')
  expect(editor.uploading.value).toBe(false)
  expect(editor.events.at(-1)).toEqual(['uploading', false])
})

it('前端拒绝 SVG 和超限图片，后端仍执行独立检查', async () => {
  request.post.mockClear()
  const editor = subject()
  for (const file of [
    new File(['svg'], 'x.svg', { type: 'image/svg+xml' }),
    new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'x.png', { type: 'image/png' }),
  ]) {
    await editor.upload({ target: { files: [file], value: '' } })
  }
  expect(request.post).not.toHaveBeenCalled()
  expect(editor.message.value).toContain('5 MiB')
})

it('只读审核预览不可编辑，也不能调用上传', async () => {
  request.post.mockClear()
  const view = subject('DESCRIPTION', true)
  expect(commands.options.mock.calls.at(-1)[0].editable).toBe(false)
  await view.upload({
    target: { files: [new File(['png'], 'x.png', { type: 'image/png' })], value: '' },
  })
  expect(request.post).not.toHaveBeenCalled()
  expect(view.events).toEqual([])
})
