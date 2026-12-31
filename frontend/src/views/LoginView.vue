<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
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
const showPassword = ref(false)
const busy = ref(false)
async function enter() {
  if (busy.value) return
  showPassword.value = false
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
  <header class="site-header">
    <div class="wrap header-row"><BrandLogo /><span class="sub">志愿服务平台</span></div>
  </header>
  <main class="wrap">
    <section class="entry">
      <div class="welcome">
        <img src="/welcome.png" alt="" />
        <div class="eyebrow">益行志愿服务</div>
        <h1>让每一次善意都有足迹</h1>
        <p>发现身边的公益活动，记录你的志愿时光。</p>
      </div>
      <form @submit.prevent="enter" :autocomplete="demo ? 'off' : 'on'">
        <div>
          <h2>欢迎回来</h2>
          <p class="sub">登录益行，继续你的公益之旅</p>
        </div>
        <label
          >账号<input
            required
            v-model="username"
            placeholder="请输入账号"
            :autocomplete="demo ? 'off' : 'username'"
            autocapitalize="none"
        /></label>
        <div class="password-group">
          <label for="login-password">密码</label>
          <div class="password-field">
            <input
              id="login-password"
              :type="showPassword ? 'text' : 'password'"
              required
              v-model="password"
              placeholder="请输入密码"
              :autocomplete="demo ? 'off' : 'current-password'"
              :spellcheck="false"
              autocapitalize="none"
            />
            <button
              class="password-toggle"
              type="button"
              :aria-label="showPassword ? '隐藏密码' : '显示密码'"
              :aria-pressed="showPassword"
              aria-controls="login-password"
              @click="showPassword = !showPassword"
            >
              {{ showPassword ? '隐藏' : '显示' }}
            </button>
          </div>
        </div>
        <button class="btn enter" type="submit" :disabled="busy">
          {{ busy ? '登录中…' : '登录' }}
        </button>
        <div class="signup">
          还没有账号？ <RouterLink to="/register/volunteer">志愿者注册</RouterLink
          ><RouterLink to="/register/organization">公益组织注册</RouterLink>
        </div>
        <div v-if="demo" class="examples">
          <small>演示模式 · 点击填入演示账号</small>
          <div class="samples">
            <button
              type="button"
              class="btn light"
              v-for="(item, key) in roles"
              :key="key"
              :class="{ chosen: username === key + '_demo' }"
              @click="fillDemo(key)"
            >
              {{ item.name }}
            </button>
          </div>
        </div>
      </form>
    </section>
  </main>
</template>
<style scoped>
.eyebrow {
  font-weight: bold;
  font-size: 14px;
  letter-spacing: 2px;
  color: #206f53;
  display: flex;
  align-items: center;
  gap: 10px;
}
.eyebrow:before {
  content: '';
  display: block;
  width: 26px;
  height: 3px;
  background: #ec8748;
}
.entry {
  display: grid;
  grid-template-columns: 1.18fr 1fr;
  max-width: 1060px;
  margin: clamp(14px, 6vh, 80px) auto;
  border-radius: 24px;
  overflow: hidden;
  background: white;
  border: 1px solid #dae5dc;
  box-shadow: 0 14px 45px #1a513909;
}
.welcome {
  background: #dceedd;
  position: relative;
  overflow: hidden;
  padding: 56px 44px;
  color: #124d3e;
  isolation: isolate;
}
.welcome img {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 215%;
  height: 52%;
  z-index: -1;
}
.welcome h1 {
  margin: 20px 0 12px;
  font-size: clamp(28px, 3vw, 40px);
}
.entry form {
  padding: 46px 48px;
  min-width: 0;
}
.entry input {
  width: 100%;
}
.entry .btn {
  padding: 12px;
}
.password-group {
  display: grid;
  gap: 7px;
}
.password-field {
  display: flex;
  border: 1px solid #d7dfda;
  border-radius: 9px;
  overflow: hidden;
}
.password-field:focus-within {
  outline: 2px solid var(--green);
  outline-offset: 1px;
}
.password-field input {
  flex: 1;
  border: 0;
  border-radius: 0;
  outline: none;
}
.password-toggle {
  flex: none;
  min-width: 58px;
  border: 0;
  border-left: 1px solid #d7dfda;
  background: #f3f8f5;
  color: #206f53;
  font: inherit;
  cursor: pointer;
}
.password-toggle:focus-visible {
  outline: 2px solid var(--green);
  outline-offset: -3px;
}
.samples {
  display: flex;
  gap: 9px;
  margin-top: 10px;
}
.samples .btn {
  padding: 7px 12px;
  font-size: 14px;
  flex: 1;
}
.samples .chosen {
  background: #e5f3e8;
  border-color: #247458;
}

@media (max-width: 860px) {
  .entry {
    grid-template-columns: 1fr;
    max-width: 520px;
    margin: 0 auto;
  }
  .welcome {
    padding: 25px;
    min-height: 150px;
  }
  .welcome h1 {
    font-size: 24px;
    margin: 8px 0;
  }
  .welcome img {
    height: 85%;
    width: 145%;
    right: -20%;
  }
  .welcome p {
    display: none;
  }
  .entry form {
    padding: 26px;
  }
  .samples .btn {
    padding: 8px 5px;
  }
}
form {
  display: grid;
  gap: 18px;
}
label {
  display: grid;
  gap: 7px;
  font-size: 14px;
  font-weight: 600;
}
input {
  padding: 10px 13px;
  border: 1px solid #d7dfda;
  border-radius: 9px;
  min-width: 0;
  font-weight: 400;
  outline-color: var(--green);
}
.signup {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.signup a {
  font-weight: 600;
}
.examples {
  border-top: 1px solid #e7ece6;
  padding-top: 14px;
}
@media (max-width: 380px) {
  .entry form {
    padding: 18px;
  }
  .signup {
    font-size: 13px;
    gap: 6px;
  }
  .samples {
    gap: 4px;
  }
  .samples .btn {
    font-size: 13px;
    padding-inline: 3px;
  }
}
</style>
