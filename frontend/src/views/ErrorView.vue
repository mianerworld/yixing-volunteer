<script setup>
defineProps({ code: { type: Number, required: true } })
</script>
<template>
  <main class="error">
    <section class="module">
      <strong>{{ code }}</strong>
      <h1>{{ code === 403 ? '当前身份无权访问' : '页面不存在' }}</h1>
      <RouterLink to="/">返回首页</RouterLink>
    </section>
  </main>
</template>
