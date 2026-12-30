<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElButton, ElMessage } from 'element-plus'
import { demo } from '../stores/user'
import RegisterButton from '../components/RegisterButton.vue'
import * as api from '../api/participation'

const route = useRoute()
const hall = computed(() => route.meta.issue === 20)
const mine = computed(() => route.meta.issue === 28)
const service = computed(() => route.meta.issue === 30)
const states = {
  UPCOMING: '待参加',
  ONGOING: '进行中',
  PENDING: '待确认',
  CONFIRMED: '已确认',
  ABSENT: '缺席',
}
const availability = {
  OPEN: '可报名',
  FULL: '已满员',
  CLOSED: '已截止',
  ONGOING: '进行中',
  ENDED: '已结束',
}
const events = ref([])
// undefined 表示首次加载可默认选场，null 表示原场次已不可选。
const activity = ref()
const missingActivity = computed(() => !hall.value && !mine.value && activity.value === null)
const keyword = ref('')
const appliedKeyword = ref('') // 搜索后生效
const status = ref('')
const pageSize = 10
const page = ref(1)
const total = ref(0)
const rows = ref([])
const busy = ref(false)
const failed = ref(false)
const saving = ref(false)
const selected = ref(null)
const detail = ref(null)
const attendance = ref('PRESENT')
const minutes = ref(null)
const content = ref('')
const shown = computed(() =>
  hall.value ? events.value.filter((e) => !activity.value || e.id === activity.value) : rows.value,
)
const date = (value) => value.slice(0, 16).replace('T', ' ')
let sequence = 0

function search() {
  appliedKeyword.value = keyword.value.trim()
  return load()
}

function refresh() {
  return load(page.value, true)
}

async function openDetail(row) {
  // A second click, a different row or a list refresh invalidates this request.
  detail.value = { id: row.id, loading: true }
  const current = detail.value
  try {
    const data = await api.registrationDetail(row.id)
    if (current !== detail.value) return
    if (status.value && data.status !== status.value) {
      ElMessage.info('报名状态已变化，已刷新当前筛选结果')
      return refresh()
    }
    rows.value = rows.value.map((item) => (item.id === row.id ? data : item))
    current.loading = false
  } catch {
    if (current === detail.value) {
      current.loading = false
      current.failed = true
    }
  }
}

async function load(next = 1, refreshEvents = false) {
  const current = ++sequence
  busy.value = true
  failed.value = false
  selected.value = null
  detail.value = null
  rows.value = []
  page.value = next
  try {
    if (!mine.value && (refreshEvents || hall.value)) {
      const data = await api.activities()
      if (current !== sequence) return
      events.value = data.sort(
        (a, b) => Number(b.availability === 'OPEN') - Number(a.availability === 'OPEN'),
      )
      if (hall.value) {
        activity.value = data.find((e) => e.id === Number(route.query.activity))?.id
      } else if (activity.value === undefined) {
        activity.value =
          data.find((e) => !service.value || e.availability === 'ENDED')?.id ?? data[0]?.id
      } else if (!data.some((e) => e.id === activity.value)) {
        activity.value = null
      }
    }
    if (hall.value || (!mine.value && !activity.value)) return
    const data = await api.registrations(mine.value ? null : activity.value, {
      page: next,
      pageSize,
      status: status.value || undefined,
      keyword: appliedKeyword.value || undefined,
    })
    if (current !== sequence) return
    const lastPage = Math.max(1, Math.ceil(data.total / pageSize))
    if (next > lastPage) return load(lastPage)
    rows.value = data.items
    total.value = data.total
  } catch {
    if (current === sequence) failed.value = true
  } finally {
    if (current === sequence) busy.value = false
  }
}
watch(
  () => route.fullPath,
  () => {
    appliedKeyword.value = keyword.value = status.value = ''
    activity.value = route.query.activity == null ? undefined : Number(route.query.activity)
    events.value = []
    total.value = 0
    if (!demo && [20, 28, 29, 30].includes(route.meta.issue)) load(1, true)
  },
  { immediate: true },
)

function edit(row) {
  selected.value = row.id
  attendance.value = 'PRESENT'
  content.value = ''
  minutes.value = null
}
async function save(row) {
  if (saving.value) return
  const body = api.confirmationBody(attendance.value, minutes.value, content.value, row.maxMinutes)
  if (!body) return ElMessage.warning('请填写服务内容和有效整数分钟数')
  if (
    !window.confirm(
      '确认提交「' +
        row.name +
        '」的' +
        (body.attendance === 'ABSENT' ? '缺席记录' : body.minutes + ' 分钟服务') +
        '？提交后不可重复确认。',
    )
  )
    return
  const current = sequence
  saving.value = true
  try {
    await api.confirm(row.id, body)
    ElMessage.success('已保存出勤记录')
    if (sequence === current) await load(page.value)
  } catch (error) {
    if (sequence === current && error.response?.status === 409) await load(page.value)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="participation">
    <div class="heading">
      <div>
        <h1>{{ route.meta.title }}</h1>
        <p>{{ route.meta.hint }} · 北京时间</p>
      </div>
      <ElButton v-if="!demo" :disabled="busy || saving" @click="refresh">刷新</ElButton>
    </div>
    <p class="card" v-if="demo">
      当前为导航演示模式。请使用 API 模式登录后查看真实报名与服务记录。
    </p>
    <template v-else>
      <form v-if="!hall" class="filters" @submit.prevent="search">
        <select v-if="!mine" aria-label="选择活动" v-model="activity" @change="load()">
          <option v-if="missingActivity" :value="null" disabled>请重新选择活动</option>
          <option v-for="e in events" :key="e.id" :value="e.id">
            {{ e.title }} · {{ date(e.startTime) }} · {{ availability[e.availability] }}
          </option>
        </select>
        <input
          v-if="!mine"
          v-model="keyword"
          maxlength="100"
          aria-label="姓名"
          placeholder="按姓名查找"
        />
        <select aria-label="报名状态" v-model="status" @change="load()">
          <option value="">全部状态</option>
          <option v-for="(label, key) in states" :value="key" :key="key">{{ label }}</option>
        </select>
        <ElButton native-type="submit" type="primary">查询</ElButton>
        <small v-if="appliedKeyword && appliedKeyword !== keyword.trim()">
          当前姓名筛选：{{ appliedKeyword }}
        </small>
      </form>
      <RouterLink v-else-if="activity" to="/volunteer/activities">← 全部活动</RouterLink>
      <p v-if="busy">正在读取…</p>
      <p v-else-if="failed">暂时无法读取，请刷新重试。</p>
      <p v-else-if="missingActivity" role="alert">原活动已不可选，请重新选择活动。</p>
      <p class="card" v-else-if="!shown.length">
        {{ hall ? '暂无公开活动' : '暂无符合条件的报名记录' }}
      </p>
      <template v-else>
        <p v-if="!hall">共 {{ total }} 条报名记录</p>
        <article class="card" v-for="r in shown" :key="r.id">
          <div class="heading">
            <h2>{{ r.name || r.title }}</h2>
            <span class="state">{{ hall ? availability[r.availability] : states[r.status] }}</span>
          </div>
          <p v-if="r.name">{{ r.title }}</p>
          <p>{{ date(r.startTime) }} 至 {{ date(r.endTime) }} · {{ r.location }}</p>
          <template v-if="hall">
            <p>
              {{ r.organizationDisplayName }} · {{ r.category }} · 报名截止
              {{ date(r.registrationDeadline) }}
            </p>
            <div class="heading">
              <b>剩余 {{ r.remainingCapacity }} / {{ r.capacity }} 个名额</b
              ><RegisterButton :activity="r" @refresh="load()" />
            </div>
          </template>
          <template v-else>
            <small>报名时间 {{ date(r.registeredAt) }}</small>
            <p v-if="r.status === 'CONFIRMED'" class="summary">
              {{ r.minutes }} 分钟 · {{ r.content }}
            </p>
            <template v-if="mine">
              <div class="filters">
                <ElButton
                  :aria-expanded="detail?.id === r.id"
                  @click="detail?.id === r.id ? (detail = null) : openDetail(r)"
                >
                  {{ detail?.id === r.id ? '收起详情' : '报名详情' }}
                </ElButton>
                <RouterLink
                  :to="{ path: '/volunteer/activities', query: { activity: r.activityId } }"
                >
                  查看活动详情 →
                </RouterLink>
              </div>
              <div v-if="detail?.id === r.id" class="record" aria-live="polite">
                <p v-if="detail.loading">正在读取报名详情…</p>
                <div v-else-if="detail.failed">
                  报名详情读取失败。<ElButton @click="openDetail(r)">重试</ElButton>
                </div>
                <template v-else>
                  <p>报名编号 #{{ r.id }} · 活动编号 #{{ r.activityId }}</p>
                  <p v-if="r.handledAt">出勤处理时间 {{ date(r.handledAt) }}</p>
                  <p v-if="r.status === 'ABSENT'">已记录缺席，不累计服务时长。</p>
                  <p v-else-if="r.status === 'PENDING'">活动已结束，等待主办方确认出勤。</p>
                  <p v-else-if="r.status === 'CONFIRMED'">
                    本次计入服务时长 {{ r.minutes }} 分钟。
                  </p>
                  <p v-else>活动结束后由主办方确认出勤。</p>
                </template>
              </div>
            </template>
            <RouterLink
              v-else-if="!service && r.status === 'PENDING'"
              :to="{ path: '/organization/service', query: { activity: r.activityId } }"
              >前往服务确认 →</RouterLink
            >
            <template v-else-if="service && r.status === 'PENDING'">
              <ElButton v-if="selected !== r.id" :disabled="saving" @click="edit(r)"
                >记录出勤</ElButton
              >
              <form v-else @submit.prevent="save(r)" class="editor">
                <label><input type="radio" v-model="attendance" value="PRESENT" /> 出勤</label>
                <label><input type="radio" v-model="attendance" value="ABSENT" /> 缺席</label>
                <template v-if="attendance === 'PRESENT'">
                  <label
                    >实际分钟数（1–{{ r.maxMinutes }}）
                    <input
                      required
                      type="number"
                      min="1"
                      :max="r.maxMinutes"
                      step="1"
                      v-model.number="minutes"
                    />
                  </label>
                  <textarea
                    required
                    v-model="content"
                    aria-label="服务内容"
                    maxlength="2000"
                    placeholder="请填写实际服务内容"
                  />
                </template>
                <p v-else>仅记录缺席，不累计服务时长。</p>
                <ElButton type="primary" native-type="submit" :loading="saving">提交确认</ElButton>
                <ElButton :disabled="saving" @click="selected = null">取消</ElButton>
              </form>
            </template>
          </template>
        </article>
        <div v-if="!hall && total > pageSize" class="filters">
          <ElButton :disabled="page === 1" @click="load(page - 1)">上一页</ElButton>
          {{ page }} / {{ Math.ceil(total / pageSize) }}
          <ElButton :disabled="page * pageSize >= total" @click="load(page + 1)">下一页</ElButton>
        </div>
      </template>
    </template>
  </section>
</template>
<style scoped>
.participation {
  max-width: 960px;
  margin: auto;
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
}
.heading,
.filters,
.editor {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}
.heading {
  justify-content: space-between;
}
h1 {
  font-size: 26px;
}
h2 {
  font-size: 19px;
}
.card {
  background: white;
  padding: 22px;
  border: 1px solid #deebe6;
  border-radius: 16px;
  display: grid;
  gap: 10px;
  justify-items: start;
  overflow-wrap: anywhere;
}
.card .heading {
  width: 100%;
}
.state {
  background: #e5f5ee;
  color: var(--green);
  font-size: 14px;
  padding: 5px 12px;
  border-radius: 20px;
}
input:not([type='radio']),
select,
textarea {
  background: white;
  max-width: 100%;
  border: 1px solid #bcd4cd;
  color: inherit;
  border-radius: 7px;
  padding: 8px;
  font: inherit;
}
textarea {
  width: 100%;
  min-height: 86px;
}
.summary {
  white-space: pre-wrap;
  color: var(--green);
}
.record,
.editor {
  background: #f5f8f7;
  border-radius: 12px;
  padding: 16px;
  width: 100%;
}
</style>
