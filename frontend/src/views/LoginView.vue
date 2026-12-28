<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElButton, ElInput, ElMessage } from 'element-plus'
import { ArrowRight, Check } from '@element-plus/icons-vue'
import BrandLogo from '../components/BrandLogo.vue'
import { roles, homePath } from '../navigation'
import { demo, useUserStore } from '../stores/user'
const route = useRoute()
const router = useRouter()
const user = useUserStore()
const selected = ref('volunteer')
const username = ref('')
const password = ref('')
const busy = ref(false)
async function enter() {
  if (busy.value) return
  busy.value = true
  try {
    if (demo) user.selectDemo(selected.value)
    else await user.login({ username: username.value.trim(), password: password.value })
    const role = user.profile.role
    const next = route.query.redirect
    const allowed =
      typeof next === 'string' &&
      next.startsWith('/' + role + '/') &&
      router.resolve(next).meta.role === role
    await router.replace(allowed ? next : homePath(role))
  } catch (error) {
    if (!error.isAxiosError) ElMessage.error(error.message)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <main class="login">
    <section class="scene">
      <BrandLogo />
      <div class="intro">
        <h1>让每一份善意<br />都有<span>足迹</span>。</h1>
        <p>发现身边的公益活动，记录每一次志愿服务。</p>
      </div>
    </section>
    <section class="access">
      <form @submit.prevent="enter">
        <div class="badge" v-if="demo">演示模式</div>
        <h2>{{ demo ? '选择体验身份' : '登录益行' }}</h2>
        <p>{{ demo ? '使用演示账号，查看不同角色的工作空间。' : '使用你的平台账号登录。' }}</p>
        <div v-if="demo" class="options">
          <label v-for="(item, key) in roles" :key="key" :class="{ chosen: selected === key }">
            <input type="radio" name="role" :value="key" v-model="selected" />
            <span class="tile"><component :is="item.icon" /></span>
            <span
              ><b>{{ item.name }}</b
              ><small>{{ item.hint }}</small></span
            >
            <span class="radio"><Check v-if="selected === key" /></span>
          </label>
        </div>
        <div v-else class="credentials">
          <label
            >账号<ElInput
              v-model="username"
              size="large"
              required
              autocomplete="username"
              placeholder="请输入账号"
          /></label>
          <label
            >密码<ElInput
              v-model="password"
              size="large"
              required
              autocomplete="current-password"
              type="password"
              show-password
              placeholder="请输入密码"
          /></label>
        </div>
        <ElButton type="primary" class="enter" native-type="submit" :loading="busy"
          >{{ demo ? '进入' + roles[selected].name + '端' : '登录' }}<ArrowRight
        /></ElButton>
        <small v-if="demo" class="hint">仅在当前标签页保留演示身份</small>
      </form>
    </section>
  </main>
</template>
