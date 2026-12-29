<script setup>
import { demo } from './stores/user'
</script>
<template>
  <RouterView />
  <footer v-if="demo"><div class="wrap">益行 · 演示模式 ｜ 仅展示虚构数据</div></footer>
</template>
<style scoped>
footer {
  border-top: 1px solid var(--line);
  padding: 19px 0 32px;
  font-size: 13px;
  color: var(--muted);
}
</style>
