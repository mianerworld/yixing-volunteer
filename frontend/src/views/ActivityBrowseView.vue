<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { demo } from '../stores/user'
import request from '../utils/request'
import RegisterButton from '../components/RegisterButton.vue'

const route = useRoute(),
  router = useRouter()
const labels = {
  OPEN: '可报名',
  FULL: '已满员',
  CLOSED: '已截止',
  ONGOING: '进行中',
  ENDED: '已结束',
}
const filters = reactive({ keyword: '', category: '', startDate: '', endDate: '' })
const appliedFilters = () =>
  Object.fromEntries(Object.keys(filters).map((key) => [key, String(route.query[key] || '')]))
const result = ref(null),
  failed = ref(''),
  busy = ref(false)
const detail = computed(() => !!route.params.id)
const page = computed(() => Number(route.query.page || 1))
const date = (value) => value?.slice(0, 16).replace('T', ' ')
let sequence = 0
async function load() {
  const current = ++sequence
  busy.value = true
  failed.value = ''
  result.value = null
  try {
    const path = detail.value ? `/activities/${route.params.id}` : '/activities'
    const params = detail.value
      ? undefined
      : { ...appliedFilters(), page: page.value, pageSize: 10 }
    const data = (await request.get(path, { params })).data
    if (current === sequence) result.value = data
  } catch (error) {
    if (current === sequence)
      failed.value =
        error.response?.status === 404 ? '活动不存在或尚未公开。' : '读取失败，请重试。'
  } finally {
    if (current === sequence) busy.value = false
  }
}
function navigate(values, next = 1) {
  const query = Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim()))
  if (next > 1) query.page = String(next)
  const target = { path: '/volunteer/activities', query }
  if (router.resolve(target).fullPath === route.fullPath) return load()
  return router.push(target)
}
function search() {
  return navigate(filters)
}
function changePage(next) {
  return navigate(appliedFilters(), next)
}
function reset() {
  Object.assign(filters, { keyword: '', category: '', startDate: '', endDate: '' })
  search()
}
watch(
  () => route.fullPath,
  () => {
    if (route.query.activity) {
      const { activity, ...query } = route.query
      router.replace({ path: `/volunteer/activities/${activity}`, query })
      return
    }
    Object.assign(filters, appliedFilters())
    if (!demo) load()
  },
  { immediate: true },
)
</script>

<template>
  <section class="browse">
    <h1>{{ detail ? '活动详情' : '活动大厅' }}</h1>
    <p v-if="demo" class="card">当前为导航演示模式，请使用 API 模式登录后查询真实活动。</p>
    <template v-else>
      <RouterLink v-if="detail" :to="{ path: '/volunteer/activities', query: route.query }"
        >← 返回活动列表</RouterLink
      >
      <form v-else class="filters card" @submit.prevent="search()">
        <label
          >关键词<input
            v-model="filters.keyword"
            maxlength="100"
            placeholder="标题、地点或主办组织"
        /></label>
        <label>类别<input v-model="filters.category" maxlength="50" /></label>
        <label>开始日期<input v-model="filters.startDate" type="date" /></label>
        <label>结束日期<input v-model="filters.endDate" type="date" /></label>
        <button :disabled="busy">搜索</button>
        <button type="button" :disabled="busy" @click="reset">重置</button>
      </form>
      <button type="button" :disabled="busy" @click="load">刷新</button>
      <p v-if="busy">正在读取…</p>
      <p v-else-if="failed" role="alert">{{ failed }}</p>
      <template v-else-if="result">
        <template v-if="detail">
          <article class="card">
            <h2>{{ result.title }}</h2>
            <p>
              {{ labels[result.availability] }} · {{ result.organizationDisplayName }} ·
              {{ result.category }}
            </p>
            <p>
              {{ date(result.startTime) }} 至 {{ date(result.endTime) }} · {{ result.location }}
            </p>
            <p>报名截止 {{ date(result.registrationDeadline) }}（北京时间）</p>
            <p>
              剩余 {{ result.remainingCapacity }} / {{ result.capacity }} 个名额 · 已报
              {{ result.registeredCount }} 人
            </p>
            <h3>活动介绍</h3>
            <div class="description" v-html="result.descriptionHtml" />
            <RegisterButton :activity="result" stay @refresh="load" />
            <h3>活动总结</h3>
            <p v-if="result.summaryHtml">
              已发布总结<span v-if="result.summaryUpdatedAt">
                · 最近更新 {{ date(result.summaryUpdatedAt) }}（北京时间）</span
              >
            </p>
            <div v-if="result.summaryHtml" class="description" v-html="result.summaryHtml" />
            <p v-else>主办方尚未发布活动总结。</p>
          </article>
        </template>
        <template v-else>
          <p>共 {{ result.total }} 场活动</p>
          <p v-if="!result.items.length" class="card">没有符合条件的已发布活动。</p>
          <article v-for="item in result.items" :key="item.id" class="card">
            <h2>
              <RouterLink :to="{ path: `/volunteer/activities/${item.id}`, query: route.query }">{{
                item.title
              }}</RouterLink>
            </h2>
            <p>
              {{ item.organizationDisplayName }} · {{ item.category }} ·
              {{ labels[item.availability] }}
            </p>
            <p>{{ date(item.startTime) }} 至 {{ date(item.endTime) }} · {{ item.location }}</p>
            <p>
              报名截止 {{ date(item.registrationDeadline) }} · 剩余 {{ item.remainingCapacity }} /
              {{ item.capacity }}
            </p>
            <RegisterButton :activity="item" stay @refresh="load" />
          </article>
          <div class="filters" v-if="result.total > 10 || page > 1">
            <button :disabled="page <= 1" @click="changePage(page - 1)">上一页</button>
            <span>{{ page }} / {{ Math.max(1, Math.ceil(result.total / 10)) }}</span>
            <button :disabled="page * 10 >= result.total" @click="changePage(page + 1)">
              下一页
            </button>
          </div>
        </template>
      </template>
    </template>
  </section>
</template>

<style scoped>
.browse {
  max-width: 1000px;
  margin: auto;
  display: grid;
  gap: 16px;
}
.card {
  padding: 20px;
  background: white;
  border: 1px solid #deebe6;
  border-radius: 14px;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: end;
}
label {
  display: grid;
  gap: 5px;
}
input,
button {
  padding: 8px;
  border: 1px solid #bcd4cd;
  border-radius: 7px;
  font: inherit;
}
pre {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: inherit;
}
:deep(img) {
  max-width: 100%;
  height: auto;
}
</style>
