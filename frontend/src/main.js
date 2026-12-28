import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { ElMessage } from 'element-plus'
import 'element-plus/theme-chalk/base.css'
import 'element-plus/theme-chalk/el-message.css'
import 'element-plus/theme-chalk/el-button.css'
import 'element-plus/theme-chalk/el-input.css'
import './style.css'
import App from './App.vue'
import router from './router'
import { useUserStore } from './stores/user'
import { configureHttp } from './utils/request'

const app = createApp(App)
app.use(createPinia())
const user = useUserStore()
configureHttp({
  token: () => user.token,
  notify: (message) => ElMessage.error(message),
  expire: () => {
    user.logout()
    const route = router.currentRoute.value
    if (route.name && route.name !== 'login')
      router.replace({ name: 'login', query: { redirect: route.fullPath } })
  },
})
app.use(router).mount('#app')
