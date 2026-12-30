<script setup>
import { defineAsyncComponent, onMounted, ref } from 'vue'
import { demo } from '../stores/user'
import { useRoute } from 'vue-router'
import * as api from '../api/activity'
const RichTextEditor = defineAsyncComponent(() => import('../components/RichTextEditor.vue'))

const route = useRoute()
const status = ref(route.meta.historyPage ? '' : 'PENDING')
const page = ref(1)
const total = ref(0)
const items = ref([])
const selected = ref(null)
const reason = ref('')
const busy = ref(false)
const notice = ref('')

async function refresh() {
  const result = await api.reviewApplications({
    status: status.value || undefined,
    page: page.value,
  })
  items.value = result.items
  total.value = result.total
  selected.value = selected.value
    ? items.value.find((item) => item.applicationId === selected.value.applicationId) || null
    : null
}

async function run(action) {
  if (busy.value) return
  busy.value = true
  notice.value = ''
  try {
    await action()
  } catch (error) {
    const latest = error.response?.data?.data
    notice.value = error.response?.data?.message || '操作未完成，请刷新。'
    if (latest?.registeredCount != null) notice.value += ` 最新已报 ${latest.registeredCount} 人。`
    if (error.response?.status === 409) await refresh()
  } finally {
    busy.value = false
  }
}

function changePage(next) {
  page.value = next
  run(refresh)
}

function choose(item) {
  selected.value = item
  reason.value = ''
}

function decide(decision) {
  if (!selected.value || (decision === 'REJECTED' && !reason.value.trim())) {
    notice.value = '驳回时必须填写原因。'
    return
  }
  if (!window.confirm(decision === 'APPROVED' ? '确认通过并发布候选版本？' : '确认驳回申请？'))
    return
  run(async () => {
    await api.decideApplication(selected.value.applicationId, {
      candidateVersionId: selected.value.candidateVersion.id,
      baseVersionId: selected.value.baseVersion?.id ?? null,
      decision,
      reason: decision === 'REJECTED' ? reason.value.trim() : null,
    })
    selected.value = null
    await refresh()
    notice.value = decision === 'APPROVED' ? '已通过，公开版已更新。' : '已驳回，原公开版保持不变。'
  })
}

onMounted(() => {
  if (!demo) run(refresh)
})
</script>

<template>
  <section class="reviews">
    <h1>活动审核</h1>
    <p v-if="demo" class="panel">
      当前为导航演示模式。使用 API 模式登录管理员账号后可审核真实申请。
    </p>
    <template v-else>
      <div class="toolbar">
        <label
          >状态
          <select v-model="status" @change="changePage(1)">
            <option value="PENDING">待审核</option>
            <option value="">全部历史</option>
            <option value="APPROVED">已通过</option>
            <option value="REJECTED">已驳回</option>
            <option value="EXPIRED">已失效</option>
          </select>
        </label>
        <button :disabled="busy" @click="run(refresh)">刷新</button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="!items.length" class="panel">暂无此状态的申请。</p>
      <div v-else class="grid">
        <div class="panel">
          <button
            v-for="item in items"
            :key="item.applicationId"
            class="item"
            type="button"
            @click="choose(item)"
          >
            #{{ item.applicationId }} · {{ item.candidateVersion.title }} · {{ item.status }}
          </button>
        </div>
        <div v-if="selected" class="panel">
          <h2>申请 #{{ selected.applicationId }}</h2>
          <p>状态 {{ selected.status }} · 已报 {{ selected.registeredCount }} 人</p>
          <p>失效时刻 {{ selected.expiresAt }}</p>
          <p>公开基线：{{ selected.baseVersion?.title || '首次发布，尚无公开版' }}</p>
          <p>
            候选版本：{{ selected.candidateVersion.title }} · 名额
            {{ selected.candidateVersion.capacity }}
          </p>
          <p>
            时间：{{ selected.candidateVersion.startTime }} 至
            {{ selected.candidateVersion.endTime }}
          </p>
          <p>地点：{{ selected.candidateVersion.location }}</p>
          <h3>候选介绍预览（只读）</h3>
          <RichTextEditor
            :key="`${selected.applicationId}-candidate-${selected.candidateVersion.id}`"
            :model-value="selected.candidateVersion.descriptionHtml"
            readonly
          />
          <h3>候选活动介绍（源文本）</h3>
          <pre class="description">{{ selected.candidateVersion.descriptionHtml }}</pre>
          <template v-if="selected.baseVersion">
            <h3>原公开版预览（只读）</h3>
            <RichTextEditor
              :key="`${selected.applicationId}-base-${selected.baseVersion.id}`"
              :model-value="selected.baseVersion.descriptionHtml"
              readonly
            />
            <h3>原公开版介绍（源文本）</h3>
            <pre class="description">{{ selected.baseVersion.descriptionHtml }}</pre>
          </template>
          <h3>修改差异</h3>
          <p v-if="!Object.keys(selected.diff).length">首次发布或无字段差异</p>
          <p v-for="(change, field) in selected.diff" :key="field">
            {{ field }}：{{ change.before }} → {{ change.after }}
          </p>
          <template v-if="selected.status === 'PENDING'">
            <label>驳回原因<textarea v-model="reason" maxlength="500" /></label>
            <div class="toolbar">
              <button :disabled="busy" @click="decide('APPROVED')">通过并发布</button>
              <button :disabled="busy" @click="decide('REJECTED')">驳回</button>
            </div>
          </template>
          <p v-else-if="selected.reason">原因：{{ selected.reason }}</p>
        </div>
      </div>
      <div class="toolbar" v-if="total > 20">
        <button :disabled="page === 1 || busy" @click="changePage(page - 1)">上一页</button>
        <span>{{ page }} / {{ Math.ceil(total / 20) }}</span>
        <button :disabled="page * 20 >= total || busy" @click="changePage(page + 1)">下一页</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.description {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: inherit;
}
.reviews {
  max-width: 1000px;
  margin: auto;
  display: grid;
  gap: 16px;
}
.panel {
  background: white;
  border: 1px solid #deebe6;
  border-radius: 14px;
  padding: 20px;
}
.grid {
  display: grid;
  grid-template-columns: minmax(230px, 1fr) minmax(0, 2fr);
  gap: 16px;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.item {
  display: block;
  width: 100%;
  text-align: left;
  margin-bottom: 8px;
}
select,
textarea {
  border: 1px solid #bcd4cd;
  border-radius: 7px;
  padding: 8px;
  font: inherit;
}
textarea {
  display: block;
  width: 100%;
  min-height: 75px;
}
button {
  border: 1px solid #abcac0;
  border-radius: 7px;
  padding: 8px 14px;
  background: white;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: wait;
}
@media (max-width: 720px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
