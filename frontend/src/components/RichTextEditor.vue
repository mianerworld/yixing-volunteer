<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { EditorContent, useEditor, VueNodeViewRenderer } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import ActivityImageNode from './ActivityImageNode.vue'
import request from '../utils/request'

const props = defineProps({
  modelValue: { type: String, default: '' },
  purpose: { type: String, default: 'DESCRIPTION' },
  disabled: Boolean,
  readonly: Boolean,
})
const emit = defineEmits(['update:modelValue', 'uploading'])
const uploading = ref(false)
const message = ref('')
const picker = ref(null)
const editor = useEditor({
  extensions: [
    StarterKit.configure({
      heading: false,
      blockquote: false,
      codeBlock: false,
      code: false,
      italic: false,
      strike: false,
      horizontalRule: false,
      link: false,
      underline: false,
    }),
    Image.extend({
      addNodeView() {
        return VueNodeViewRenderer(ActivityImageNode)
      },
    }),
  ],
  content: props.modelValue,
  editable: !(props.disabled || props.readonly),
  editorProps: {
    attributes: { 'aria-label': '富文本内容', role: 'textbox', 'aria-multiline': 'true' },
  },
  onUpdate: ({ editor }) => emit('update:modelValue', editor.getHTML()),
})
watch(
  () => props.modelValue,
  (html) => {
    if (editor.value && html !== editor.value.getHTML())
      editor.value.commands.setContent(html || '', { emitUpdate: false })
  },
)
watch(
  () => props.disabled || props.readonly,
  (disabled) => editor.value?.setEditable(!disabled),
)
onBeforeUnmount(() => editor.value?.destroy())

async function upload(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || props.disabled || props.readonly || uploading.value) return
  message.value = ''
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    message.value = '请选择不超过 5 MiB 的 JPEG 或 PNG 图片。'
    return
  }
  uploading.value = true
  emit('uploading', true)
  try {
    const body = new FormData()
    body.append('file', file)
    body.append('purpose', props.purpose)
    const response = await request.post('/files/activity-images', body)
    editor.value?.chain().focus().setImage({ src: response.data.readPath, alt: '活动图片' }).run()
  } catch (error) {
    message.value = error.response?.data?.message || '图片上传失败，请重试。'
  } finally {
    uploading.value = false
    emit('uploading', false)
  }
}
</script>

<template>
  <div class="rich-editor">
    <div v-if="!readonly" class="tools" role="toolbar" aria-label="文字格式">
      <button
        type="button"
        :disabled="disabled"
        :aria-pressed="editor?.isActive('bold')"
        @click="editor.chain().focus().toggleBold().run()"
      >
        加粗
      </button>
      <button
        type="button"
        :disabled="disabled"
        :aria-pressed="editor?.isActive('bulletList')"
        @click="editor.chain().focus().toggleBulletList().run()"
      >
        无序列表
      </button>
      <button
        type="button"
        :disabled="disabled"
        :aria-pressed="editor?.isActive('orderedList')"
        @click="editor.chain().focus().toggleOrderedList().run()"
      >
        有序列表
      </button>
      <button type="button" :disabled="disabled || uploading" @click="picker.click()">
        {{ uploading ? '上传中…' : '插入图片' }}
      </button>
      <input ref="picker" type="file" accept="image/jpeg,image/png" hidden @change="upload" />
    </div>
    <EditorContent :editor="editor" />
    <p v-if="!readonly" class="hint">
      支持段落、加粗、列表和图片；图片仅支持 JPEG、PNG，单张最多 5 MiB。
    </p>
    <p v-if="message" role="alert">{{ message }}</p>
  </div>
</template>

<style scoped>
.rich-editor {
  border: 1px solid #bcd4cd;
  border-radius: 8px;
  overflow: hidden;
}
.tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px;
  background: #f3f8f5;
}
button {
  border: 1px solid #abcac0;
  border-radius: 5px;
  padding: 6px 10px;
  background: white;
  cursor: pointer;
}
button[aria-pressed='true'] {
  background: #d2ebdf;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
:deep(.tiptap) {
  min-height: 150px;
  padding: 12px;
  outline: none;
  overflow-wrap: anywhere;
}
:deep(.tiptap img) {
  max-width: 100%;
  height: auto;
}
.hint {
  font-size: 12px;
  color: #5f756b;
  padding: 0 12px;
}
</style>
