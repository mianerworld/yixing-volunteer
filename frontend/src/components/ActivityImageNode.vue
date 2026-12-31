<script setup>
import { NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { onBeforeUnmount, ref, watch } from 'vue'
import request from '../utils/request'

const props = defineProps(nodeViewProps)
const source = ref('')
const failed = ref(false)
let generation = 0
watch(
  () => props.node.attrs.src,
  async (src) => {
    const current = ++generation
    if (source.value) URL.revokeObjectURL(source.value)
    source.value = ''
    failed.value = false
    if (!/^\/api\/files\/activity-images\/[1-9]\d*$/.test(src || '')) {
      failed.value = true
      return
    }
    try {
      const blob = await request.get(src.slice(4), { responseType: 'blob' })
      if (generation === current) source.value = URL.createObjectURL(blob)
    } catch {
      if (generation === current) failed.value = true
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  generation++
  if (source.value) URL.revokeObjectURL(source.value)
})
</script>

<template>
  <NodeViewWrapper class="activity-editor-image">
    <img v-if="source" :src="source" :alt="node.attrs.alt || '活动图片'" />
    <span v-else>{{ failed ? '图片暂时无法加载，请检查权限或刷新。' : '图片加载中…' }}</span>
  </NodeViewWrapper>
</template>

<style scoped>
img {
  max-width: 100%;
  height: auto;
}
</style>
