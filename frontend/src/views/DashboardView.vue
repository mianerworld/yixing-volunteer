<script setup>
import { onMounted, reactive, ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import DashboardChart from '../components/DashboardChart.vue'
import { demo } from '../stores/user'
import {
  dashboardParams,
  demoDashboard,
  emptyFilters,
  fetchDashboard,
  fillTrendMonths,
  hours,
} from '../api/dashboard'

const admin = useRoute().meta.role === 'admin'
const filters = reactive(emptyFilters())
let applied = emptyFilters()
const data = shallowRef(null)
const busy = ref(false)
const error = ref('')
let latest = 0

async function load(page = 1) {
  const request = ++latest
  const params = dashboardParams(applied, admin, page)
  busy.value = true
  error.value = ''
  try {
    const result = demo ? demoDashboard(params, admin) : await fetchDashboard(params)
    if (request === latest) {
      data.value = { ...result, monthlyTrend: fillTrendMonths(result.monthlyTrend, params) }
    }
  } catch (failure) {
    if (request === latest) {
      data.value = null
      error.value = failure.response?.data?.message || '暂时无法获取统计，请重试。'
    }
  } finally {
    if (request === latest) busy.value = false
  }
}

function search() {
  if (filters.startDate && filters.endDate && filters.startDate > filters.endDate) {
    error.value = '结束日期不能早于开始日期。'
    return
  }
  applied = { ...filters }
  load()
}

function reset() {
  Object.assign(filters, emptyFilters())
  search()
}

onMounted(() => load())
</script>

<template>
  <section class="dashboard">
    <header>
      <h1>{{ admin ? '平台公益看板' : '本组织公益看板' }}</h1>
      <p v-if="demo">演示数据。青协编号为 21，读书社编号为 22。</p>
    </header>
    <form class="panel filters" @submit.prevent="search">
      <label>结束日期起<input v-model="filters.startDate" type="date" /></label>
      <label>结束日期止<input v-model="filters.endDate" type="date" /></label>
      <label
        >类别<input v-model="filters.category" maxlength="50" placeholder="例如：公益阅读"
      /></label>
      <label
        >活动编号<input v-model="filters.activityId" inputmode="numeric" pattern="[1-9][0-9]*"
      /></label>
      <label v-if="admin">
        组织编号<input v-model="filters.organizationId" inputmode="numeric" pattern="[1-9][0-9]*" />
      </label>
      <button type="submit" :disabled="busy">查询</button>
      <button type="button" :disabled="busy" @click="reset">重置</button>
    </form>
    <p v-if="busy" role="status">正在读取统计…</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="data && !busy">
      <div class="metrics">
        <div class="panel">
          服务人时<strong>{{ hours(data.totalMinutes) }}</strong>
        </div>
        <div class="panel">
          服务人数<strong>{{ data.volunteerCount }}</strong>
        </div>
        <div class="panel">
          服务人次<strong>{{ data.participationCount }}</strong>
        </div>
        <div class="panel">
          活动数<strong>{{ data.activityCount }}</strong>
        </div>
      </div>
      <div class="charts">
        <section class="panel">
          <h2>月度趋势</h2>
          <DashboardChart
            v-if="data.monthlyTrend.length"
            kind="line"
            label="月度服务人时"
            :rows="data.monthlyTrend"
          />
          <p v-else>暂无月度统计。</p>
        </section>
        <section class="panel">
          <h2>按类别统计</h2>
          <DashboardChart
            v-if="data.categories.length"
            kind="bar"
            label="各类别服务人时"
            :rows="data.categories"
          />
          <p v-else>暂无类别统计。</p>
        </section>
      </div>
      <section class="panel">
        <h2>活动明细</h2>
        <table v-if="data.details.items.length">
          <thead>
            <tr>
              <th scope="col">活动编号</th>
              <th scope="col">服务分钟</th>
              <th scope="col">服务人时</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in data.details.items" :key="item.activityId">
              <td>{{ item.activityId }}</td>
              <td>{{ item.totalMinutes }}</td>
              <td>{{ hours(item.totalMinutes) }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else>没有符合条件的活动服务记录。</p>
        <div v-if="data.details.total > data.details.pageSize" class="filters">
          <button
            type="button"
            :disabled="data.details.page <= 1"
            @click="load(data.details.page - 1)"
          >
            上一页
          </button>
          <span>第 {{ data.details.page }} 页，共 {{ data.details.total }} 场</span>
          <button
            type="button"
            :disabled="data.details.page * data.details.pageSize >= data.details.total"
            @click="load(data.details.page + 1)"
          >
            下一页
          </button>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.dashboard {
  display: grid;
  gap: 16px;
  max-width: 1200px;
  margin: auto;
  color: #18382d;
}
.panel {
  background: white;
  border: 1px solid #dbe8e1;
  border-radius: 12px;
  padding: 16px;
  min-width: 0;
}
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
}
label {
  display: grid;
  gap: 5px;
}
input,
button {
  font: inherit;
  border: 1px solid #aec8bc;
  border-radius: 6px;
  padding: 6px 10px;
  max-width: 100%;
}
button {
  background: #eef7f1;
  cursor: pointer;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
.metrics,
.charts {
  display: grid;
  gap: 12px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.metrics strong {
  display: block;
  font-size: 28px;
  margin-top: 6px;
}
table {
  width: 100%;
  border-collapse: collapse;
}
th,
td {
  text-align: left;
  padding: 8px;
  border-bottom: 1px solid #dbe8e1;
}
@media (min-width: 800px) {
  .metrics {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
@media (max-width: 640px) {
  .charts {
    grid-template-columns: 1fr;
  }
}
</style>
