<script setup>
import { ref, onMounted } from 'vue'
import { Refresh, Clock, OfficeBuilding, Calendar } from '@element-plus/icons-vue'
import { demo } from '../stores/user'
import { demoTimeline, fetchTimeline, duration, endDate } from '../api/timeline'

const result = ref(null)
const loading = ref(false)
const failed = ref(false)
async function load(page = 1) {
  if (loading.value) return
  loading.value = true
  failed.value = false
  try {
    const data = demo ? demoTimeline(page) : await fetchTimeline(page)
    if (!Array.isArray(data?.records?.items)) throw new Error('无效的时间轴数据')
    result.value = data
  } catch {
    result.value = null
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(() => load())
</script>

<template>
  <section class="timeline" :aria-busy="loading">
    <div class="heading">
      <div>
        <h1>个人公益时间轴</h1>
        <p>按活动结束时间展示已确认的志愿服务</p>
      </div>
      <button :disabled="loading" @click="load()">
        <Refresh />{{ loading ? '加载中' : '刷新' }}
      </button>
    </div>
    <div v-if="failed" class="notice" role="alert">
      <h2>服务记录加载失败</h2>
      <button @click="load()">重新加载</button>
    </div>
    <template v-else-if="result">
      <div class="summary">
        <div>
          <span><Clock />累计服务时长</span><strong>{{ duration(result.totalMinutes) }}</strong>
        </div>
        <div>
          <span><Calendar />参与次数</span><strong>{{ result.participationCount }} 次</strong>
        </div>
      </div>
      <div v-if="!result.records.total" class="notice">
        <h2>还没有已确认的服务</h2>
        <p>组织确认服务后，活动会出现在这里。</p>
        <RouterLink to="/volunteer/registrations">查看我的报名 →</RouterLink>
      </div>
      <template v-else>
        <h2 class="section-title">
          服务记录 <small>共 {{ result.records.total }} 条</small>
        </h2>
        <ol>
          <li v-for="item in result.records.items" :key="item.activityId">
            <time :datetime="item.endTime">{{ endDate(item.endTime) }}</time>
            <article>
              <div class="line">
                <h3>{{ item.activityTitle }}</h3>
                <b>{{ item.minutes }} 分钟</b>
              </div>
              <span><OfficeBuilding />{{ item.organizationDisplayName }}</span>
              <p>{{ item.content }}</p>
            </article>
          </li>
        </ol>
        <div v-if="result.records.total > result.records.pageSize" class="pager">
          <button
            :disabled="loading || result.records.page <= 1"
            @click="load(result.records.page - 1)"
          >
            上一页
          </button>
          第 {{ result.records.page }} 页
          <button
            :disabled="
              loading || result.records.page * result.records.pageSize >= result.records.total
            "
            @click="load(result.records.page + 1)"
          >
            下一页
          </button>
        </div>
      </template>
    </template>
    <p v-else role="status">正在读取服务记录…</p>
  </section>
</template>

<style scoped>
.timeline {
  max-width: 1050px;
  margin: auto;
}
.heading,
.line,
.summary,
.pager,
button,
span,
.section-title {
  display: flex;
  align-items: center;
  gap: 8px;
}
.heading,
.line {
  justify-content: space-between;
}
h1 {
  font-size: clamp(22px, 3vw, 30px);
  margin-bottom: 6px;
}
.heading p,
span,
small,
time {
  font-size: 14px;
  color: var(--muted);
}
button {
  background: white;
  border: 1px solid #cee1d9;
  border-radius: 10px;
  padding: 10px 16px;
  color: var(--green);
  flex: none;
}
button:hover:enabled {
  background: #e7f6ef;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
svg {
  width: 17px;
  height: 17px;
  flex: none;
}
.summary {
  gap: 6%;
  padding: 34px 5%;
  margin: 24px 0 32px;
  border-radius: 20px;
  background:
    linear-gradient(90deg, #dcf4ea 45%, transparent 78%),
    url('/trail.svg') right 65% / 55% auto no-repeat,
    #dcf4ea;
}
.summary div + div {
  border-left: 1px solid #accebf;
  padding-left: 6%;
}
.summary span {
  color: #356755;
}
strong {
  display: block;
  color: #075c4b;
  font-size: clamp(22px, 3vw, 34px);
  margin-top: 10px;
}
h2 {
  font-size: 20px;
}
small {
  font-weight: 400;
}
ol {
  list-style: none;
  padding: 0;
  margin: 20px 0;
}
li {
  display: grid;
  grid-template-columns: 112px 1fr;
  position: relative;
  padding-left: 28px;
  padding-bottom: 18px;
}
li:before {
  content: '';
  position: absolute;
  left: 0;
  top: 25px;
  width: 10px;
  height: 10px;
  background: #128064;
  border: 3px solid #d4f2e6;
  border-radius: 50%;
}
li:not(:last-child):after {
  content: '';
  position: absolute;
  left: 7px;
  top: 41px;
  bottom: -25px;
  width: 2px;
  background: #cbe6db;
}
time {
  margin-top: 24px;
  font-weight: 600;
}
article,
.notice {
  background: white;
  border: 1px solid #dfebe5;
  border-radius: 16px;
  padding: 20px 24px;
  overflow-wrap: anywhere;
  min-width: 0;
}
article span {
  margin: 10px 0;
}
article p {
  color: #465f59;
}
b {
  background: #e6f6ee;
  color: var(--green);
  font-size: 14px;
  padding: 5px 12px;
  border-radius: 20px;
  white-space: nowrap;
}
.notice {
  text-align: center;
  padding: 44px 16px;
}
.notice p,
.notice button {
  margin: 14px auto;
}
.pager {
  justify-content: center;
  gap: 16px;
}
@media (max-width: 680px) {
  .heading p {
    font-size: 12px;
  }
  button {
    padding: 9px;
  }
  .summary {
    padding: 20px 16px 25vw;
    align-items: flex-start;
    background:
      linear-gradient(#dcf4ea 36%, transparent 72%),
      url('/trail.svg') center 64% / cover;
  }
  .summary span {
    font-size: 12px;
    gap: 4px;
  }
  .summary div + div {
    flex: none;
  }
  li {
    display: block;
    padding-left: 24px;
  }
  li:before {
    top: 2px;
  }
  li:not(:last-child):after {
    top: 18px;
    bottom: -2px;
  }
  time {
    display: block;
    margin: 0 0 8px;
  }
  article {
    padding: 16px;
  }
  .line {
    align-items: flex-start;
  }
  h3 {
    font-size: 17px;
  }
}
</style>
