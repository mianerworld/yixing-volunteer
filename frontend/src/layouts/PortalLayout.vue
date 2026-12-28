<script setup>
import { useRouter } from 'vue-router'
import { SwitchButton } from '@element-plus/icons-vue'
import BrandLogo from '../components/BrandLogo.vue'
import { home, pages, roles } from '../navigation'
import { demo, useUserStore } from '../stores/user'
const user = useUserStore()
const router = useRouter()
const { role, name } = user.profile
function exit() {
  user.logout()
  router.replace('/login')
}
</script>
<template>
  <div class="workspace" :class="{ portal: role === 'volunteer' }">
    <header>
      <BrandLogo />
      <div class="identity">
        <span v-if="demo" class="badge">演示模式</span><span class="avatar">{{ name[0] }}</span
        ><b>{{ name }}</b> <button @click="exit"><SwitchButton />退出</button>
      </div>
    </header>
    <nav aria-label="主导航">
      <p v-if="role !== 'volunteer'">{{ roles[role].name }}工作台</p>
      <RouterLink
        v-for="page in [home, ...pages[role]]"
        :key="page.path"
        :to="'/' + role + '/' + page.path"
      >
        <component :is="page.icon" />{{ page.title }}
      </RouterLink>
    </nav>
    <main><RouterView /></main>
  </div>
</template>
