<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElButton, ElInput, ElMessage } from 'element-plus'
import { ArrowRight } from '@element-plus/icons-vue'
import BrandLogo from '../components/BrandLogo.vue'
import { roles, homePath } from '../navigation'
import { demo, useUserStore } from '../stores/user'
const route = useRoute()
const router = useRouter()
const user = useUserStore()
function fillDemo(role) {
  username.value = role + '_demo'
  password.value = 'demo'
}
const username = ref('')
const password = ref('')
const busy = ref(false)
async function enter() {
  if (busy.value) return
  busy.value = true
  try {
    if (demo) {
      const role = Object.keys(roles).find((key) => username.value.trim() === key + '_demo')
      if (!role || password.value !== 'demo') throw new Error('请点击下方演示账号填入登录信息')
      user.selectDemo(role)
    } else await user.login({ username: username.value.trim(), password: password.value })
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
        <h2>欢迎回来</h2>
        <p>登录益行，继续你的公益之旅。</p>
        <div class="credentials">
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
          >登录<ArrowRight
        /></ElButton>
        <p class="signup">
          还没有账号？ <RouterLink to="/register/volunteer">志愿者注册</RouterLink> ·
          <RouterLink to="/register/organization">公益组织注册</RouterLink>
        </p>
        <div v-if="demo" class="samples">
          <small>点击填入演示账号，再点登录。请勿填写真实密码。</small>
          <div>
            <button type="button" v-for="(item, key) in roles" :key="key" @click="fillDemo(key)">
              {{ item.name }}
            </button>
          </div>
        </div>
      </form>
    </section>
  </main>
</template>
