<script setup>
import { useRoute } from 'vue-router'
import { homePath } from '../navigation'
const route = useRoute()
</script>
<template>
  <section class="module">
    <span class="tile"><component :is="route.meta.icon" /></span>
    <h1>{{ route.meta.title }}</h1>
    <p>{{ route.meta.hint }}</p>
    <p>功能开发中 · 任务 #{{ route.meta.issue }}</p>
    <RouterLink v-if="route.meta.guest" to="/login">返回登录</RouterLink>
    <RouterLink v-else-if="route.meta.parent" :to="homePath(route.meta.role)"
      >返回{{ route.meta.role === 'admin' ? '活动审核' : '活动管理' }}</RouterLink
    >
    <RouterLink v-else-if="route.meta.history" :to="route.path + '/history'">审核历史</RouterLink>
  </section>
</template>
