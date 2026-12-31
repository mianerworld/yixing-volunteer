<script setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { readProof } from '../api/verification'
const props = defineProps({ proofId: { type: Number, default: null } })
const url = ref('')
const loading = ref(false)
const error = ref('')
let generation = 0
function clear() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
}
watch(
  () => props.proofId,
  () => {
    generation++
    clear()
    error.value = ''
    loading.value = false
  },
)
onBeforeUnmount(() => {
  generation++
  clear()
})
async function load() {
  if (!props.proofId || loading.value) return
  const current = ++generation
  loading.value = true
  error.value = ''
  clear()
  try {
    const blob = await readProof(props.proofId)
    if (generation === current) url.value = URL.createObjectURL(blob)
  } catch {
    if (generation === current) error.value = '证明无法读取，请确认身份、权限或文件是否仍可用'
  } finally {
    if (generation === current) loading.value = false
  }
}
</script>
<template>
  <div v-if="proofId" class="proof-viewer">
    <button type="button" :disabled="loading" @click="load">
      {{ loading ? '正在读取证明…' : '查看证明' }}
    </button>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="url">
      <img :src="url" alt="仅本人和管理员可见的组织证明" />
      <a :href="url" :download="`proof-${proofId}`">下载证明</a>
    </template>
  </div>
</template>
<style scoped>
.proof-viewer {
  display: grid;
  gap: 12px;
}
img {
  max-width: 100%;
  max-height: 480px;
  object-fit: contain;
}
button {
  justify-self: start;
}
</style>
