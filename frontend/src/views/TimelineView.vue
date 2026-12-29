<script setup>
import { ref, onMounted } from 'vue'
import { Refresh } from '@element-plus/icons-vue'
import { demo } from '../stores/user'
import { demoTimeline, fetchTimeline, duration, endDate } from '../api/timeline'

const result = ref(null)
const loading = ref(false)
const failedPage = ref(null)
async function load(page = 1) {
  if (loading.value) return
  loading.value = true
  failedPage.value = null
  try {
    const data = demo ? demoTimeline(page) : await fetchTimeline(page)
    if (!Array.isArray(data?.records?.items)) throw new Error('无效的时间轴数据')
    result.value = data
  } catch {
    result.value = null
    failedPage.value = page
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
        <p class="sub">按活动结束时间展示已确认的志愿服务</p>
      </div>
      <button class="btn light" :disabled="loading" @click="load()">
        <Refresh />{{ loading ? '加载中' : '刷新' }}
      </button>
    </div>
    <div v-if="failedPage" class="notice panel" role="alert">
      <h2>服务记录加载失败</h2>
      <button class="btn" @click="load(failedPage)">重新加载</button>
    </div>
    <template v-else-if="result">
      <div class="summary">
        <div class="panel">
          <span class="sub">累计服务时长</span><strong>{{ duration(result.totalMinutes) }}</strong>
        </div>
        <div class="panel">
          <span class="sub">参与次数</span><strong>{{ result.participationCount }} 次</strong>
        </div>
      </div>
      <div v-if="!result.records.total" class="notice panel">
        <h2>还没有已确认的服务</h2>
        <p>组织确认服务后，活动会出现在这里。</p>
        <RouterLink class="btn" to="/volunteer/registrations">查看我的报名 →</RouterLink>
      </div>
      <template v-else>
        <ol aria-label="服务记录">
          <li class="panel" v-for="item in result.records.items" :key="item.activityId">
            <time :datetime="item.endTime">{{ endDate(item.endTime) }}</time>
            <h2>{{ item.activityTitle }}</h2>
            <p>
              {{ item.organizationDisplayName }} · {{ item.content }} ·
              <span>{{ item.minutes }} 分钟</span>
            </p>
          </li>
        </ol>
        <div v-if="result.records.total > result.records.pageSize" class="pager">
          <button
            class="btn light"
            :disabled="loading || result.records.page <= 1"
            @click="load(result.records.page - 1)"
          >
            上一页
          </button>
          第 {{ result.records.page }} 页
          <button
            class="btn light"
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
.heading,
.pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 22px;
}
.heading p {
  margin-top: 5px;
}
.heading svg {
  width: 16px;
  height: 16px;
}
.summary {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 20px;
}
.summary .panel {
  padding: 20px;
}
strong {
  display: block;
  font-size: 35px;
  line-height: 1.6;
  color: var(--green);
}
ol {
  list-style: none;
  padding: 0;
  margin: 0;
}
li {
  margin-bottom: 20px;
  overflow-wrap: anywhere;
}
li span {
  white-space: nowrap;
}
.notice {
  text-align: center;
}
.notice a {
  width: fit-content;
  margin: auto;
}
.notice p,
.notice button {
  margin: 14px auto;
}
.pager {
  justify-content: center;
}
@media (max-width: 720px) {
  .summary .panel {
    padding: 12px;
  }
  strong {
    font-size: 22px;
  }
  .heading {
    gap: 8px;
  }
  .heading button {
    padding: 7px 12px;
  }
}
</style>
