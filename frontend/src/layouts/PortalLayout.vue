<script setup>
import { useRouter } from 'vue-router'
import { computed } from 'vue'
import BrandLogo from '../components/BrandLogo.vue'
import { homePath, pages, roles } from '../navigation'
import { useUserStore } from '../stores/user'
const user = useUserStore()
const router = useRouter()
const role = user.profile.role
const name = computed(() => user.profile?.name || '')
function exit() {
  user.logout()
  router.replace('/login')
}
</script>
<template>
  <header class="site-header">
    <div class="wrap header-row">
      <RouterLink :to="homePath(role)" aria-label="益行首页"><BrandLogo /></RouterLink>
      <nav aria-label="主导航">
        <RouterLink
          v-for="page in pages[role]"
          :key="page.path"
          :to="'/' + role + '/' + page.path"
          :class="{ 'router-link-active': $route.meta.parent === page.path }"
          >{{ page.title }}</RouterLink
        >
      </nav>
      <span class="tag">{{ roles[role].name }}</span>
      <button class="logout" @click="exit">退出登录</button>
      <span class="avatar" :title="name">{{ name[0] }}</span>
    </div>
  </header>
  <main class="wrap"><RouterView /></main>
</template>
<style scoped>
nav {
  display: flex;
  align-items: center;
  gap: 22px;
  margin-left: 20px;
  white-space: nowrap;
}
nav a {
  height: 78px;
  display: flex;
  align-items: center;
  position: relative;
  color: #50655f;
  font-weight: 500;
}
nav .router-link-active {
  color: var(--green);
  font-weight: bold;
}
nav .router-link-active:after {
  position: absolute;
  content: '';
  height: 3px;
  bottom: 0;
  left: 12%;
  right: 12%;
  background: #158465;
  border-radius: 4px;
}
.tag {
  margin-left: auto;
  white-space: nowrap;
  padding: 4px 11px;
  border-radius: 30px;
  font-size: 13px;
  background: #e3f3e8;
  color: #126148;
  font-weight: 600;
}
.logout {
  font-weight: 600;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
}
.avatar {
  display: grid;
  place-items: center;
  font-weight: 600;
  width: 37px;
  height: 37px;
  background: #ffe0ac;
  color: #864222;
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow: 0 0 0 1px #e8e8db;
}
@media (max-width: 1040px) {
  .header-row {
    height: auto;
    flex-wrap: wrap;
    padding-top: 14px;
    gap: 8px;
  }
  nav {
    order: 5;
    width: 100%;
    margin: 0;
    overflow: auto;
  }
  nav a {
    height: 48px;
  }
}
@media (max-width: 720px) {
  .avatar {
    width: 30px;
    height: 30px;
  }
  nav {
    gap: clamp(7px, 3vw, 20px);
    font-size: clamp(12px, 3.6vw, 15px);
    justify-content: space-between;
  }
}
</style>
