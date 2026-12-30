<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { demo, useUserStore } from '../stores/user'
import * as api from '../api/verification'
import ProofViewer from '../components/ProofViewer.vue'
const user = useUserStore()
const detail = ref(null)
const busy = ref(false)
const uploading = ref(false)
const notice = ref('')
const form = reactive({
  realName: '',
  studentNumber: '',
  organizationName: '',
  leaderName: '',
  proofId: null,
})
const organization = computed(() => user.profile?.role === 'organization')
const pending = computed(() => detail.value?.verificationStatus === 'PENDING')
const labels = {
  UNSUBMITTED: '尚未提交',
  PENDING: '待审核',
  APPROVED: '已通过',
  REJECTED: '已退回',
}
function apply(value) {
  detail.value = value
  for (const key of Object.keys(form)) form[key] = value[key] ?? (key === 'proofId' ? null : '')
  if (user.profile) user.profile.verificationStatus = value.verificationStatus
}
async function refresh() {
  if (demo || busy.value || uploading.value) return
  busy.value = true
  notice.value = ''
  try {
    apply(await api.verification())
  } catch {
    notice.value = '实名认证资料读取失败，请重试'
  } finally {
    busy.value = false
  }
}
async function upload(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file || busy.value || uploading.value || pending.value) return
  if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    notice.value = '请选择不超过 5 MiB 的 JPEG 或 PNG，服务端配置可进一步限制大小'
    return
  }
  uploading.value = true
  notice.value = ''
  try {
    form.proofId = (await api.uploadProof(file)).proofId
  } catch {
    notice.value = '证明上传失败，原材料仍保留，请重试'
  } finally {
    uploading.value = false
  }
}
async function submit() {
  if (demo || busy.value || uploading.value || pending.value || !detail.value) return
  const fields = organization.value
    ? {
        organizationName: form.organizationName.trim(),
        leaderName: form.leaderName.trim(),
        proofId: form.proofId,
      }
    : { realName: form.realName.trim(), studentNumber: form.studentNumber.trim() }
  if (Object.values(fields).some((value) => !value)) {
    notice.value = '请补齐全部实名资料'
    return
  }
  busy.value = true
  notice.value = ''
  try {
    apply(await api.submitVerification({ revision: detail.value.revision, ...fields }))
    notice.value = '已提交审核，审核期间不能修改资料'
  } catch (error) {
    notice.value = error.response?.data?.message || '提交失败，当前输入已保留，请刷新核对状态后重试'
  } finally {
    busy.value = false
  }
}
onMounted(refresh)
</script>
<template>
  <section class="verification">
    <h1>{{ organization ? '公益组织实名认证' : '志愿者实名认证' }}</h1>
    <p>审核通过后才能报名或发布活动，核验资料不会展示在公开页面</p>
    <p v-if="demo">当前为导航演示模式，实名认证需使用 API 模式真实登录</p>
    <template v-else>
      <button type="button" :disabled="busy || uploading" @click="refresh">刷新审核状态</button>
      <p v-if="notice" role="status">{{ notice }}</p>
      <template v-if="detail">
        <p>认证状态：{{ labels[detail.verificationStatus] }}</p>
        <p v-if="detail.rejectionReason" role="alert">退回原因：{{ detail.rejectionReason }}</p>
        <p v-if="detail.verificationStatus === 'APPROVED'">
          重新修改并提交将重新进入待审核，相关业务权限会暂时关闭
        </p>
        <form @submit.prevent="submit">
          <fieldset :disabled="busy || uploading || pending">
            <template v-if="organization">
              <label
                >组织名称<input v-model="form.organizationName" required maxlength="200"
              /></label>
              <label>负责人<input v-model="form.leaderName" required maxlength="100" /></label>
              <label
                >证明材料<input type="file" accept="image/jpeg,image/png" @change="upload"
              /></label>
              <p>仅支持 JPEG/PNG，单张最多 5 MiB，证明通过身份验证后读取</p>
            </template>
            <template v-else>
              <label>姓名<input v-model="form.realName" required maxlength="100" /></label>
              <label>学号<input v-model="form.studentNumber" required maxlength="100" /></label>
            </template>
            <button type="submit">{{ pending ? '等待审核' : '提交实名认证' }}</button>
          </fieldset>
        </form>
        <ProofViewer v-if="organization" :proof-id="form.proofId" />
      </template>
    </template>
  </section>
</template>
<style scoped>
.verification {
  max-width: 760px;
  background: white;
  padding: 28px;
  border-radius: 16px;
}
fieldset {
  display: grid;
  gap: 18px;
  border: 0;
  padding: 18px 0;
}
label {
  display: grid;
  gap: 8px;
}
input {
  padding: 10px;
  border: 1px solid #bad0c7;
  border-radius: 6px;
}
button {
  padding: 8px 16px;
  cursor: pointer;
}
</style>
