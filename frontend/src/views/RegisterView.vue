<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import BrandLogo from '../components/BrandLogo.vue'
import { register } from '../api/auth'
import { demo } from '../stores/user'

const route = useRoute()
const router = useRouter()
const organization = computed(() => route.meta.registrationRole === 'ORGANIZATION')
const username = ref('')
const password = ref('')
const confirmation = ref('')
const busy = ref(false)
const error = ref('')

async function submit() {
  if (busy.value) return
  error.value = ''
  if (password.value !== confirmation.value) {
    error.value = '两次密码不一致'
    return
  }
  busy.value = true
  try {
    await register({
      username: username.value,
      password: password.value,
      role: organization.value ? 'ORGANIZATION' : 'VOLUNTEER',
    })
    password.value = ''
    confirmation.value = ''
    ElMessage.success('注册成功，请登录后提交认证资料')
    await router.replace('/login')
  } catch (failure) {
    if (!failure.isAxiosError) error.value = failure.message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <header class="site-header">
    <div class="wrap header-row"><BrandLogo /><span class="sub">志愿服务平台</span></div>
  </header>
  <main class="wrap">
    <section class="register-card">
      <p class="eyebrow">加入益行</p>
      <h1>{{ organization ? '公益组织注册' : '志愿者注册' }}</h1>
      <p class="sub">先创建账号，登录后再提交实名认证资料</p>
      <p v-if="demo" role="status">当前为演示模式，暂不开放真实注册</p>
      <form v-else @submit.prevent="submit">
        <label
          >账号
          <input
            v-model="username"
            required
            pattern="[A-Za-z0-9_]{3,32}"
            minlength="3"
            maxlength="32"
            autocomplete="username"
            autocapitalize="none"
            placeholder="3–32 位字母、数字或下划线"
          />
        </label>
        <label
          >密码
          <input
            v-model="password"
            type="password"
            required
            minlength="12"
            maxlength="128"
            autocomplete="new-password"
            placeholder="12–128 字符，保留空格"
          />
        </label>
        <label
          >确认密码
          <input
            v-model="confirmation"
            type="password"
            required
            minlength="12"
            maxlength="128"
            autocomplete="new-password"
            placeholder="再次输入密码"
          />
        </label>
        <p v-if="error" role="alert" class="error">{{ error }}</p>
        <button class="btn" type="submit" :disabled="busy">
          {{ busy ? '注册中…' : '创建账号' }}
        </button>
      </form>
      <div class="links">
        <RouterLink :to="organization ? '/register/volunteer' : '/register/organization'">
          {{ organization ? '切换为志愿者注册' : '切换为公益组织注册' }}
        </RouterLink>
        <RouterLink to="/login">返回登录</RouterLink>
      </div>
    </section>
  </main>
</template>

<style scoped>
.register-card {
  max-width: 520px;
  margin: 36px auto;
  padding: 32px;
  border: 1px solid #dae5dc;
  border-radius: 20px;
  background: white;
}
.eyebrow {
  color: var(--green);
  font-weight: 600;
}
form,
label {
  display: grid;
  gap: 10px;
}
form {
  margin: 26px 0;
  gap: 20px;
}
input {
  width: 100%;
  padding: 12px;
  border: 1px solid #d7dfda;
  border-radius: 9px;
}
.links {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  margin-top: 24px;
}
.error {
  color: #a52b24;
}
@media (max-width: 480px) {
  .register-card {
    padding: 22px;
    margin-top: 16px;
  }
}
</style>
