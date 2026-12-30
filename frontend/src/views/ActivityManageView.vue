<script setup>
import { computed, defineAsyncComponent, onMounted, reactive, ref } from 'vue'
import { demo } from '../stores/user'
import * as api from '../api/activity'
const RichTextEditor = defineAsyncComponent(() => import('../components/RichTextEditor.vue'))

const activities = ref([])
const selectedId = ref(null)
const createdId = ref(null)
const detail = ref(null)
const history = ref([])
const busy = ref(false)
const notice = ref('')
const descriptionUploading = ref(false)
const summaryUploading = ref(false)
const uploading = computed(() => descriptionUploading.value || summaryUploading.value)
const summaryHtml = ref('')
const empty = () => ({
  title: '',
  category: '',
  location: '',
  startTime: '',
  endTime: '',
  registrationDeadline: '',
  capacity: 1,
  descriptionHtml: '',
})
const form = reactive(empty())
const draft = computed(() => detail.value?.draftVersion)
const effective = computed(() => detail.value?.effectiveVersion)
const pending = computed(() => detail.value?.applicationStatus === 'PENDING')

const localTime = (value) => value?.slice(0, 16) || ''
const apiTime = (value, original) => {
  if (original && value === localTime(original)) return original
  return value ? `${value.length === 16 ? `${value}:00` : value}+08:00` : null
}

function fill(version) {
  Object.assign(form, empty())
  if (!version) return
  for (const field of ['title', 'category', 'location', 'capacity', 'descriptionHtml'])
    form[field] = version[field]
  for (const field of ['startTime', 'endTime', 'registrationDeadline'])
    form[field] = localTime(version[field])
}

function body() {
  if (
    !form.title.trim() ||
    !form.category.trim() ||
    !form.location.trim() ||
    !form.startTime ||
    !form.endTime ||
    !form.registrationDeadline ||
    !Number.isInteger(Number(form.capacity)) ||
    Number(form.capacity) < 1
  ) {
    notice.value = '请补齐标题、类别、地点、三个时间和正整数名额。'
    return null
  }
  const original = draft.value || effective.value
  return {
    title: form.title,
    category: form.category,
    location: form.location,
    startTime: apiTime(form.startTime, original?.startTime),
    endTime: apiTime(form.endTime, original?.endTime),
    registrationDeadline: apiTime(form.registrationDeadline, original?.registrationDeadline),
    capacity: Number(form.capacity),
    descriptionHtml: form.descriptionHtml,
  }
}

async function refresh(id = createdId.value ?? selectedId.value, { keepSummary = false } = {}) {
  const nextActivities = (await api.myActivities({ pageSize: 100 })).items
  const nextId =
    createdId.value ?? (id && nextActivities.some((item) => item.id === id) ? id : null)
  const nextDetail = nextId ? await api.myActivity(nextId) : null
  const nextHistory = nextId ? (await api.activityHistory(nextId)).items : []
  activities.value = nextActivities
  if (!keepSummary || selectedId.value !== nextId) summaryHtml.value = nextDetail?.summaryHtml || ''
  selectedId.value = nextId
  detail.value = nextDetail
  history.value = nextHistory
  fill(nextDetail?.draftVersion || nextDetail?.effectiveVersion)
  createdId.value = null
}

async function select(id) {
  if (createdId.value) return refresh(createdId.value)
  notice.value = ''
  if (!id) {
    selectedId.value = null
    detail.value = null
    history.value = []
    summaryHtml.value = ''
    fill(null)
    return
  }
  await refresh(Number(id))
}

async function changeSelection(event) {
  const control = event.target
  await run(() => select(control.value))
  control.value = selectedId.value ?? ''
}

async function run(action) {
  if (busy.value || uploading.value) return
  busy.value = true
  notice.value = ''
  try {
    await action()
  } catch (error) {
    notice.value = error.response?.data?.message || '操作未完成，请刷新后重试。'
    if (error.response?.status === 409 && selectedId.value) {
      try {
        await refresh(selectedId.value, { keepSummary: true })
      } catch {
        notice.value += ' 刷新失败，当前保留原活动表单，请重试。'
      }
    }
  } finally {
    busy.value = false
  }
}

function save() {
  if (createdId.value) return run(() => refresh(createdId.value))
  const input = body()
  if (!input) return
  run(async () => {
    if (!selectedId.value) {
      const created = await api.createActivity(input)
      createdId.value = created.id
      try {
        await refresh(created.id)
      } catch {
        notice.value = '草稿已创建，详情加载失败。请点击刷新重试，不会重复创建。'
        return
      }
    } else if (draft.value) {
      await api.saveDraft(selectedId.value, {
        ...input,
        versionId: draft.value.id,
        draftRevision: draft.value.draftRevision,
        baseVersionId: draft.value.baseVersionId,
      })
      await refresh(selectedId.value, { keepSummary: true })
    }
    notice.value = '草稿已保存。'
  })
}

function copy(sourceVersionId = effective.value?.id) {
  run(async () => {
    const prior = history.value.find((item) => ['REJECTED', 'EXPIRED'].includes(item.status))
    await api.copyDraft(selectedId.value, {
      sourceVersionId: sourceVersionId ?? prior?.candidateVersion?.id,
      baseVersionId: effective.value?.id ?? null,
    })
    await refresh(selectedId.value, { keepSummary: true })
    notice.value = '已建立可编辑草稿。'
  })
}

function submit() {
  const input = body()
  if (!input) return
  if (!draft.value || !window.confirm('确定提交管理员审核？提交后不能继续编辑本版本。')) return
  run(async () => {
    const saved = await api.saveDraft(selectedId.value, {
      ...input,
      versionId: draft.value.id,
      draftRevision: draft.value.draftRevision,
      baseVersionId: draft.value.baseVersionId,
    })
    await api.submitDraft(selectedId.value, {
      candidateVersionId: draft.value.id,
      baseVersionId: draft.value.baseVersionId,
      draftRevision: saved.draftRevision,
    })
    await refresh(selectedId.value, { keepSummary: true })
    notice.value = '已提交审核；通过前继续展示原公开版本。'
  })
}

async function publishSummary() {
  if (busy.value || uploading.value || !selectedId.value || !detail.value?.summaryAllowed) return
  const id = selectedId.value
  const published = !!detail.value.summaryHtml
  busy.value = true
  notice.value = ''
  try {
    const saved = await api.saveSummary(id, { contentHtml: summaryHtml.value })
    summaryHtml.value = saved.contentHtml
    detail.value = {
      ...detail.value,
      summaryHtml: saved.contentHtml,
      summaryUpdatedAt: saved.updatedAt,
    }
    activities.value = activities.value.map((item) =>
      item.id === id
        ? { ...item, summaryHtml: saved.contentHtml, summaryUpdatedAt: saved.updatedAt }
        : item,
    )
    notice.value = published ? '总结修改已保存并公开。' : '活动总结已发布。'
  } catch (error) {
    notice.value = error.response?.data?.message || '总结未能确认保存，请保留正文并重试。'
  } finally {
    busy.value = false
  }
}

onMounted(() => {
  if (!demo) run(() => refresh())
})
</script>

<template>
  <section class="activity-workspace">
    <h1>活动管理</h1>
    <p v-if="demo" class="panel">当前为导航演示模式。使用 API 模式登录后可保存草稿和送审。</p>
    <template v-else>
      <div class="toolbar">
        <label
          >选择活动
          <select
            :key="selectedId"
            :value="selectedId || ''"
            :disabled="busy || uploading || !!createdId"
            @change="changeSelection"
          >
            <option value="">新建活动</option>
            <option v-for="item in activities" :key="item.id" :value="item.id">
              #{{ item.id }} · {{ item.draftVersion?.title || item.effectiveVersion?.title }}
            </option>
          </select>
        </label>
        <button type="button" :disabled="busy || uploading" @click="run(() => refresh())">
          刷新
        </button>
      </div>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="detail" class="panel">
        {{ detail.status === 'PUBLISHED' ? '已发布' : '尚未发布' }} · 已报
        {{ detail.registeredCount }} 人
        <span v-if="effective">· 公开版 #{{ effective.id }}，名额 {{ effective.capacity }}</span>
        <span v-if="draft">· 草稿 #{{ draft.id }}，修订 {{ draft.draftRevision }}</span>
        <span v-if="pending">· 审核中，公开版继续展示</span>
      </p>
      <p v-if="createdId" class="panel">草稿 #{{ createdId }} 已创建，等待重新加载详情。</p>
      <form v-if="!createdId && (!selectedId || draft)" class="panel fields" @submit.prevent="save">
        <label>标题<input v-model="form.title" required maxlength="100" /></label>
        <label>类别<input v-model="form.category" required maxlength="50" /></label>
        <label>地点<input v-model="form.location" required maxlength="200" /></label>
        <label>开始时间<input v-model="form.startTime" type="datetime-local" required /></label>
        <label>结束时间<input v-model="form.endTime" type="datetime-local" required /></label>
        <label
          >报名截止<input v-model="form.registrationDeadline" type="datetime-local" required
        /></label>
        <label
          >名额<input v-model.number="form.capacity" type="number" min="1" step="1" required
        /></label>
        <div class="wide">
          <p>活动介绍</p>
          <RichTextEditor
            v-model="form.descriptionHtml"
            :disabled="busy"
            @uploading="descriptionUploading = $event"
          />
        </div>
        <div class="actions wide">
          <button :disabled="busy || uploading" type="submit">保存草稿</button>
          <button v-if="draft" :disabled="busy || uploading" type="button" @click="submit">
            提交审核
          </button>
        </div>
      </form>
      <div v-else-if="!createdId && !pending && !detail?.summaryAllowed" class="panel">
        <p>
          当前没有可编辑草稿。普通修改从当前公开版复制；尚未发布时从最近驳回或失效版本重提。也可在审核历史中明确选择旧候选作为来源。
        </p>
        <button :disabled="busy || uploading" type="button" @click="copy()">建立修改草稿</button>
      </div>
      <p v-if="effective && !detail?.summaryAllowed" class="panel">
        活动结束后可发布总结，结束时间：{{
          localTime(effective.endTime).replace('T', ' ')
        }}（北京时间）。
      </p>
      <form v-if="detail?.summaryAllowed" class="panel" @submit.prevent="publishSummary">
        <h2>活动总结</h2>
        <p role="status">
          {{ detail.summaryHtml ? '已发布总结' : '尚未发布总结' }}
          <span v-if="detail.summaryUpdatedAt">
            · 最近更新 {{ localTime(detail.summaryUpdatedAt).replace('T', ' ') }}（北京时间）</span
          >
        </p>
        <p>请记录服务内容与实际成果，不填写身份证号或上传核验资料。发布后会在活动详情公开。</p>
        <RichTextEditor
          v-model="summaryHtml"
          purpose="SUMMARY"
          :disabled="busy"
          @uploading="summaryUploading = $event"
        />
        <button type="submit" :disabled="busy || uploading">
          {{ detail.summaryHtml ? '保存总结修改' : '发布总结' }}
        </button>
      </form>
      <section v-if="history.length" class="panel">
        <h2>审核历史</h2>
        <p v-for="item in history" :key="item.applicationId">
          申请 #{{ item.applicationId }} · {{ item.status }} · 候选版 #{{
            item.candidateVersion.id
          }}
          <span v-if="item.reason"> · {{ item.reason }}</span>
          <button
            v-if="!draft && !pending && ['REJECTED', 'EXPIRED'].includes(item.status)"
            :disabled="busy || uploading"
            type="button"
            @click="copy(item.candidateVersion.id)"
          >
            从此候选版本建立草稿
          </button>
        </p>
      </section>
    </template>
  </section>
</template>

<style scoped>
.activity-workspace {
  max-width: 980px;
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
.toolbar,
.actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.fields label {
  display: grid;
  gap: 5px;
}
.wide {
  grid-column: 1 / -1;
}
input,
select,
textarea {
  width: 100%;
  border: 1px solid #bcd4cd;
  border-radius: 7px;
  padding: 8px;
  font: inherit;
}
textarea {
  min-height: 110px;
}
button {
  border: 1px solid #abcac0;
  border-radius: 7px;
  padding: 8px 14px;
  background: white;
  cursor: pointer;
}
button:disabled {
  cursor: wait;
  opacity: 0.5;
}
@media (max-width: 620px) {
  .fields {
    grid-template-columns: 1fr;
  }
}
</style>
