<script setup>
import { ref, watch } from 'vue'
import { demo } from '../stores/user'
import { fetchRanking, demoRanking, monthOf } from '../api/ranking'

const current = monthOf(new Date())
const month = ref(current)
const monthly = ref(true)
const rows = ref([])
const loading = ref(false)
const failed = ref(false)
function changeMonth({ target }) {
  if (target.value && target.validity.valid) month.value = target.value
  else target.value = month.value
}
let latest = 0
async function load() {
  const id = ++latest
  const period = monthly.value ? month.value : undefined
  rows.value = []
  failed.value = false
  loading.value = true
  try {
    const result = demo ? demoRanking(period, current) : await fetchRanking(period)
    if (id === latest) rows.value = result
  } catch {
    if (id === latest) failed.value = true
  } finally {
    if (id === latest) loading.value = false
  }
}
watch([monthly, month], load, { immediate: true })
</script>

<template>
  <section class="ranking">
    <h1>公益之星</h1>
    <p>按已确认的服务时长排名，同等时长按参与次数排序</p>
    <div class="board">
      <div class="controls">
        <div role="group" aria-label="榜单范围">
          <button :aria-pressed="monthly" @click="monthly = true">月榜</button>
          <button :aria-pressed="!monthly" @click="monthly = false">总榜</button>
        </div>
        <input
          v-if="monthly"
          type="month"
          aria-label="榜单月份"
          :value="month"
          :max="current"
          @change="changeMonth"
        />
      </div>
      <div aria-live="polite" :aria-busy="loading">
        <p v-if="loading" class="state">正在加载榜单…</p>
        <div v-else-if="failed" class="state">
          榜单加载失败 <button @click="load">重新加载</button>
        </div>
        <p v-else-if="!rows.length" class="state">
          {{ monthly ? month + ' 月榜' : '总榜' }}暂无已确认的服务记录
        </p>
        <table v-else :aria-label="monthly ? month + ' 月榜' : '公益总榜'">
          <thead>
            <tr>
              <th>排名</th>
              <th>志愿者</th>
              <th>服务时长</th>
              <th>参与次数</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, i) in rows" :key="i">
              <td>{{ row.rank }}</td>
              <td>{{ row.displayName }}</td>
              <td>{{ row.totalMinutes }} 分钟</td>
              <td>{{ row.participationCount }} 次</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ranking {
  color: #183831;
  line-height: 1.65;
}
h1 {
  font-size: 29px;
  letter-spacing: -0.6px;
}
p {
  margin-top: 5px;
  color: #647871;
  font-size: 14px;
}
.board {
  margin-top: 22px;
  border: 1px solid #e0e6de;
  background: #fff;
  border-radius: 17px;
  box-shadow: 0 3px 6px #183f2f03;
  padding: 26px;
}
.controls,
.controls div {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.controls {
  justify-content: space-between;
  margin-bottom: 18px;
}
button {
  background: none;
  border: 0;
  padding: 8px 17px;
  border-radius: 30px;
  font-weight: 500;
  color: #52675e;
  font-size: 15px;
}
button[aria-pressed='true'],
button:hover,
.state button {
  background: #dcefe3;
  color: #0c5d44;
  font-weight: 700;
}
input {
  border: 1px solid #d7dfda;
  border-radius: 9px;
  padding: 8px 12px;
  color: inherit;
  font-size: 14px;
  max-width: 100%;
}
table {
  width: 100%;
  text-align: left;
  border-collapse: collapse;
  font-size: 14px;
}
td,
th {
  padding: 17px 15px;
  border-bottom: 1px solid #e7ece6;
  overflow-wrap: anywhere;
}
th {
  background: #f3f6f2;
  color: #52665e;
  font-weight: 500;
  white-space: nowrap;
}
tr:last-child td {
  border: 0;
}
.state {
  text-align: center;
  padding: 44px 0;
  color: #647871;
}
@media (max-width: 720px) {
  h1 {
    font-size: 24px;
  }
  .board {
    padding: 14px 10px;
  }
  td,
  th {
    padding: 14px 4px;
  }
  table {
    font-size: 13px;
  }
  button {
    padding: 7px 10px;
  }
  input {
    padding: 6px;
    width: 140px;
  }
}
</style>
