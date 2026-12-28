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
    <RouterLink :to="homePath(route.meta.role)">返回首页</RouterLink>
  </section>
</template>
