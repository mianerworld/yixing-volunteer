<script setup>
import { onMounted, reactive, ref } from 'vue'
import { demo } from '../stores/user'
import * as api from '../api/users'

const filters = reactive({ keyword: '', role: '', status: '' })
const submitted = ref({ keyword: undefined, role: undefined, status: undefined })
const result = ref({ items: [], total: 0 })
const page = ref(1)
const selected = ref(null)
const form = reactive({ displayName: '', role: '' })
const confirmRole = ref(false)
const busy = ref(false)
const notice = ref('')

async function search() {
  if (demo || busy.value) return
  submitted.value = {
    keyword: filters.keyword.trim() || undefined,
    role: filters.role || undefined,
    status: filters.status || undefined,
  }
  await load(1)
}

async function load(next = 1) {
  if (demo || busy.value) return
  busy.value = true
  notice.value = ''
  selected.value = null
  confirmRole.value = false
  result.value = { items: [], total: 0 }
  page.value = next
  try {
    result.value = await api.users({
      ...submitted.value,
      page: next,
      pageSize: 20,
    })
  } catch {
    notice.value = '用户列表读取失败，请重试'
  } finally {
    busy.value = false
  }
}

function choose(item) {
  if (busy.value) return
  selected.value = { ...item }
  form.displayName = item.displayName
  form.role = item.role
  confirmRole.value = false
  notice.value = ''
}

async function update(action, body, message) {
  if (busy.value || !selected.value) return
  const id = selected.value.id
  busy.value = true
  notice.value = ''
  try {
    await action(id, body)
  } catch (error) {
    if (error.response?.status === 409) {
      selected.value = null
      result.value = { items: [], total: 0 }
    }
    notice.value = error.response?.data?.message || '操作失败，请刷新后核对'
    busy.value = false
    return
  }
  busy.value = false
  await load(page.value)
  notice.value = notice.value ? `${message}；${notice.value}` : message
}

async function saveName() {
  const name = form.displayName.trim()
  if (!name || name.length > 50) {
    notice.value = '显示名须为1～50个字符'
    return
  }
  await update(api.editUser, { displayName: name }, '显示名已保存')
}

async function toggleStatus() {
  if (!selected.value) return
  const expectedStatus = selected.value.status
  const status = expectedStatus === 'ACTIVE' ? 'DISABLED' : 'ACTIVE'
  await update(
    api.editUser,
    { status, expectedStatus },
    status === 'DISABLED' ? '账号已停用，原会话已撤销' : '账号已恢复，用户需重新登录，实名状态保留',
  )
}

async function changeRole() {
  if (!selected.value || !confirmRole.value || form.role === selected.value.role) return
  await update(
    api.changeRole,
    { role: form.role, expectedRole: selected.value.role },
    '角色已变更，用户需重新登录并提交新角色实名资料',
  )
}

onMounted(() => search())
</script>

<template>
  <section class="user-management">
    <h1>用户管理</h1>
    <p v-if="demo">当前为演示模式，请使用 API 模式管理员账号管理用户</p>
    <template v-else>
      <form class="filters" @submit.prevent="search">
        <label
          >用户名或显示名<input v-model="filters.keyword" maxlength="100" :disabled="busy"
        /></label>
        <label
          >角色<select v-model="filters.role" :disabled="busy" @change="search">
            <option value="">全部</option>
            <option value="VOLUNTEER">志愿者</option>
            <option value="ORGANIZATION">公益组织</option>
          </select></label
        >
        <label
          >账号状态<select v-model="filters.status" :disabled="busy" @change="search">
            <option value="">全部</option>
            <option value="ACTIVE">正常</option>
            <option value="DISABLED">已停用</option>
          </select></label
        >
        <button :disabled="busy">查询</button>
        <button type="button" :disabled="busy" @click="load(page)">刷新</button>
      </form>
      <p>关键词输入后点击查询应用，翻页和刷新沿用上次提交的条件</p>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p>共 {{ result.total }} 个普通账号</p>
      <p v-if="!busy && !notice && !result.items.length">没有符合条件的账号</p>
      <div class="workspace">
        <div class="accounts">
          <button
            v-for="item in result.items"
            :key="item.id"
            :disabled="busy"
            @click="choose(item)"
          >
            #{{ item.id }} {{ item.username }} · {{ item.displayName }} ·
            {{ item.role === 'VOLUNTEER' ? '志愿者' : '公益组织' }} ·
            {{ item.status === 'ACTIVE' ? '正常' : '已停用' }}
          </button>
        </div>
        <article v-if="selected">
          <h2>账号 #{{ selected.id }}：{{ selected.username }}</h2>
          <p>实名状态：{{ selected.verificationStatus }}</p>
          <form @submit.prevent="saveName">
            <label
              >显示名<input v-model="form.displayName" maxlength="50" :disabled="busy"
            /></label>
            <button :disabled="busy">保存显示名</button>
          </form>
          <p>停用撤销原会话；恢复保留实名状态，用户须重新登录</p>
          <button :disabled="busy" @click="toggleStatus">
            {{ selected.status === 'ACTIVE' ? '停用账号' : '恢复账号' }}
          </button>
          <form @submit.prevent="changeRole">
            <label
              >角色<select v-model="form.role" :disabled="busy" @change="confirmRole = false">
                <option value="VOLUNTEER">志愿者</option>
                <option value="ORGANIZATION">公益组织</option>
              </select></label
            >
            <p>仅无活动、报名和服务关联的账号可互转，旧资料归档，新角色须重新实名，原会话失效</p>
            <label
              ><input
                v-model="confirmRole"
                type="checkbox"
                :disabled="busy"
              />已确认角色变更影响</label
            >
            <button :disabled="busy || !confirmRole || form.role === selected.role">
              变更角色
            </button>
          </form>
        </article>
      </div>
      <button :disabled="busy || page <= 1" @click="load(page - 1)">上一页</button>
      <button :disabled="busy || page * 20 >= result.total" @click="load(page + 1)">下一页</button>
    </template>
  </section>
</template>

<style scoped>
.user-management {
  background: white;
  padding: 24px;
  border-radius: 16px;
}
.filters {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  align-items: end;
}
.workspace {
  display: grid;
  grid-template-columns: minmax(180px, 1fr) minmax(0, 2fr);
  gap: 24px;
  margin: 20px 0;
}
.accounts {
  display: grid;
  align-content: start;
  gap: 8px;
}
label {
  display: block;
  margin: 8px 0;
}
button {
  margin: 4px;
  padding: 8px 12px;
}
@media (max-width: 700px) {
  .workspace {
    grid-template-columns: 1fr;
  }
}
</style>
