import { createSSRApp } from 'vue'
import { renderToString } from '@vue/server-renderer'
import { expect, it, vi } from 'vitest'
import ActivityReviewView from '../src/views/ActivityReviewView.vue'

vi.mock('../src/stores/user', () => ({ demo: false }))
vi.mock('vue-router', () => ({ useRoute: () => ({ meta: {} }) }))

it.each([false, true])(
  '审核页始终展示候选介绍，HTML 作为文本转义（revision=%s）',
  async (revision) => {
    const candidate =
      '<p>候选正文</p><script>alert(1)</script><a href="https://example.org">外链</a>'
    const app = createSSRApp({
      ...ActivityReviewView,
      setup(props, context) {
        const view = ActivityReviewView.setup(props, context)
        view.selected.value = {
          applicationId: 1,
          status: 'PENDING',
          diff: {},
          candidateVersion: { id: 22, title: '候选', descriptionHtml: candidate },
          baseVersion: revision
            ? { id: 21, title: '原版', descriptionHtml: '<p>原版正文</p>' }
            : null,
        }
        view.items.value = [view.selected.value]
        return view
      },
    })
    const html = await renderToString(app)
    expect(html).toContain('候选活动介绍（源文本）')
    expect(html).toContain('候选介绍预览（只读）')
    expect(html).not.toContain('插入图片')
    expect(html).toContain('候选正文')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<a href="https://example.org"')
    expect(html.includes('原版正文')).toBe(revision)
  },
)
