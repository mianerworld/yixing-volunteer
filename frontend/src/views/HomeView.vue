<script setup>
import { Right } from '@element-plus/icons-vue'
import { pages, roles } from '../navigation'
import { useUserStore } from '../stores/user'
const { role, name } = useUserStore().profile
</script>
<template>
  <section class="hero">
    <div class="overline">
      {{ roles[role].name }} · {{ role === 'volunteer' ? '个人主页' : '工作台' }}
    </div>
    <h1>你好，{{ name }}</h1>
    <p>{{ roles[role].hint }}</p>
  </section>
  <h2 class="section-title">常用服务</h2>
  <div class="services">
    <RouterLink v-for="page in pages[role]" :key="page.path" :to="'/' + role + '/' + page.path">
      <span class="tile"><component :is="page.icon" /></span><Right />
      <h3>{{ page.title }}</h3>
      <p>{{ page.hint }}</p>
    </RouterLink>
  </div>
</template>
