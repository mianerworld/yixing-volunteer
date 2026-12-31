<script setup>
import { onMounted, ref } from 'vue'
import { demo } from '../stores/user'
import * as api from '../api/verification'
import ProofViewer from '../components/ProofViewer.vue'
const status = ref('PENDING')
const role = ref('')
const page = ref(1)
const result = ref({ items: [], total: 0 })
const selected = ref(null)
const reason = ref('')
const busy = ref(false)
const notice = ref('')
let generation = 0
async function load(next = 1) {
  if (demo || busy.value) return
  busy.value = true
  notice.value = ''
  generation++
  result.value = { items: [], total: 0 }
  selected.value = null
  reason.value = ''
  page.value = next
  try {
    const data = await api.reviews({
      status: status.value,
      role: role.value || undefined,
      page: next,
      pageSize: 20,
    })
    generation++
    result.value = data
    page.value = next
    selected.value = null
  } catch {
    notice.value = '审核列表读取失败，请重试'
  } finally {
    busy.value = false
  }
}
async function choose(id) {
  if (busy.value) return
  const current = ++generation
  busy.value = true
  notice.value = ''
  selected.value = null
  try {
    const data = await api.review(id)
    if (current === generation) {
      selected.value = data
      reason.value = ''
    }
  } catch {
    notice.value = '资料读取失败，请重试'
  } finally {
    busy.value = false
  }
}
async function decide(decision) {
  if (busy.value || selected.value?.verificationStatus !== 'PENDING') return
  if (decision === 'REJECTED' && !reason.value.trim()) {
    notice.value = '退回必须填写原因'
    return
  }
  const current = selected.value
  busy.value = true
  notice.value = ''
  try {
    selected.value = await api.decide(current.userId, {
      revision: current.revision,
      decision,
      reason: decision === 'REJECTED' ? reason.value.trim() : null,
    })
    notice.value = decision === 'APPROVED' ? '认证已通过' : '已退回，用户可查看原因并修改重提'
    result.value.items = result.value.items.filter((item) => item.userId !== current.userId)
    result.value.total = Math.max(0, result.value.total - 1)
  } catch (error) {
    if (error.response?.status === 409) selected.value = null
    notice.value = error.response?.data?.message || '审核失败，请刷新后核对，勿重复提交'
  } finally {
    busy.value = false
  }
}
onMounted(() => load())
</script>
<template>
  <section class="verification-review">
    <h1>实名认证审核</h1>
    <p v-if="demo">当前为演示模式，请使用 API 模式管理员账号审核</p>
    <template v-else>
      <div class="filters">
        <label
          >状态<select v-model="status" :disabled="busy" @change="load(1)">
            <option value="PENDING">待审核</option>
            <option value="APPROVED">已通过</option>
            <option value="REJECTED">已退回</option>
            <option value="UNSUBMITTED">尚未提交</option>
          </select></label
        >
        <label
          >角色<select v-model="role" :disabled="busy" @change="load(1)">
            <option value="">全部</option>
            <option value="VOLUNTEER">志愿者</option>
            <option value="ORGANIZATION">公益组织</option>
          </select></label
        >
        <button :disabled="busy" @click="load(page)">刷新列表</button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p>共 {{ result.total }} 条资料</p>
      <p v-if="!busy && !notice && !result.items.length">当前没有符合条件的账号</p>
      <div class="workspace">
        <div>
          <button
            v-for="item in result.items"
            :key="item.userId"
            :disabled="busy"
            @click="choose(item.userId)"
          >
            #{{ item.userId }} {{ item.username }} ·
            {{ item.role === 'VOLUNTEER' ? '志愿者' : '公益组织' }}
          </button>
        </div>
        <article v-if="selected">
          <h2>账号 #{{ selected.userId }} 的实名资料</h2>
          <p v-if="selected.role === 'VOLUNTEER'">
            姓名：{{ selected.realName }} · 学号：{{ selected.studentNumber }}
          </p>
          <template v-else
            ><p>组织：{{ selected.organizationName }} · 负责人：{{ selected.leaderName }}</p>
            <ProofViewer :key="selected.userId" :proof-id="selected.proofId"
          /></template>
          <p v-if="selected.rejectionReason">退回原因：{{ selected.rejectionReason }}</p>
          <template v-if="selected.verificationStatus === 'PENDING'">
            <label>退回原因<textarea v-model="reason" :disabled="busy" maxlength="500" /></label>
            <button :disabled="busy" @click="decide('APPROVED')">通过认证</button>
            <button :disabled="busy" @click="decide('REJECTED')">退回修改</button>
          </template>
        </article>
      </div>
      <button :disabled="busy || page <= 1" @click="load(page - 1)">上一页</button>
      <button :disabled="busy || page * 20 >= result.total" @click="load(page + 1)">下一页</button>
    </template>
  </section>
</template>
<style scoped>
.verification-review {
  background: white;
  padding: 24px;
  border-radius: 16px;
}
.filters {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}
.workspace {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) minmax(0, 2fr);
  gap: 24px;
  margin: 20px 0;
}
.workspace > div {
  display: grid;
  align-content: start;
  gap: 10px;
}
textarea {
  display: block;
  width: 100%;
  min-height: 80px;
}
button {
  padding: 8px 12px;
  margin: 4px;
}
@media (max-width: 700px) {
  .workspace {
    grid-template-columns: 1fr;
  }
}
</style>
