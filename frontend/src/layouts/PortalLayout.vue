<script setup>
import { useRouter } from 'vue-router'
import { SwitchButton } from '@element-plus/icons-vue'
import BrandLogo from '../components/BrandLogo.vue'
import { homePath, pages, roles } from '../navigation'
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
  <div class="workspace">
    <header>
      <RouterLink :to="homePath(role)" aria-label="益行首页"><BrandLogo /></RouterLink>
      <nav aria-label="主导航">
        <RouterLink
          v-for="page in pages[role]"
          :key="page.path"
          :class="{ 'router-link-active': $route.meta.parent === page.path }"
          :to="'/' + role + '/' + page.path"
        >
          <component :is="page.icon" />{{ page.title }}
        </RouterLink>
      </nav>

      <div class="identity">
        <span class="badge">{{ roles[role].name }}{{ demo ? ' · 演示' : '' }}</span
        ><span class="avatar">{{ name[0] }}</span
        ><b>{{ name }}</b> <button @click="exit"><SwitchButton />退出</button>
      </div>
    </header>
    <main><RouterView /></main>
  </div>
</template>
