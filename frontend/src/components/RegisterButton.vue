<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElButton, ElMessage } from 'element-plus'
import { useUserStore } from '../stores/user'
import { register } from '../api/participation'

const props = defineProps({ activity: { type: Object, required: true }, stay: Boolean })
const emit = defineEmits(['refresh'])
const user = useUserStore()
const router = useRouter()
const busy = ref(false)
async function submit() {
  if (busy.value || !window.confirm('确认报名「' + props.activity.title + '」？')) return
  busy.value = true
  try {
    await register(props.activity.id)
    ElMessage.success('报名成功')
    if (props.stay) emit('refresh')
    else await router.push('/volunteer/registrations')
  } catch {
    emit('refresh')
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <RouterLink v-if="activity.myRegistrationStatus" to="/volunteer/registrations"
    >查看报名记录 →</RouterLink
  >
  <RouterLink v-else-if="user.profile?.verificationStatus !== 'APPROVED'" to="/volunteer/profile"
    >先完成实名认证 →</RouterLink
  >
  <ElButton
    v-else
    type="primary"
    :loading="busy"
    :disabled="activity.availability !== 'OPEN'"
    @click="submit"
  >
    {{ activity.availability === 'OPEN' ? '报名参加' : '不可报名' }}
  </ElButton>
</template>
