import { createRouter, createWebHashHistory } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useUserStore } from '../stores/user'
import { roles, pages, home, homePath } from '../navigation'
import LoginView from '../views/LoginView.vue'
import PortalLayout from '../layouts/PortalLayout.vue'
import HomeView from '../views/HomeView.vue'
import ModuleView from '../views/ModuleView.vue'
import ErrorView from '../views/ErrorView.vue'

const routes = [
  { path: '/', redirect: '/login' },
  { path: '/login', name: 'login', component: LoginView, meta: { title: '登录' } },
  ...Object.keys(roles).map((role) => ({
    path: '/' + role,
    component: PortalLayout,
    meta: { role },
    redirect: homePath(role),
    children: [
      { path: home.path, component: HomeView, meta: home },
      ...pages[role].map((page) => ({
        path: page.path,
        component: page.component || ModuleView,
        meta: page,
      })),
    ],
  })),
  {
    path: '/403',
    name: 'forbidden',
    component: ErrorView,
    props: { code: 403 },
    meta: { title: '访问受限' },
  },
  {
    path: '/:pathMatch(.*)*',
    component: ErrorView,
    props: { code: 404 },
    meta: { title: '页面不存在' },
  },
]
const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})
router.beforeEach(async (to) => {
  const user = useUserStore()
  try {
    await user.restore()
  } catch (error) {
    if (!error.isAxiosError) ElMessage.error(error.message)
  }
  const role = user.profile?.role
  if (to.name === 'login' && role) return homePath(role)
  if (!to.meta.role) return
  if (!role) return { name: 'login', query: { redirect: to.fullPath } }
  if (role !== to.meta.role) return { name: 'forbidden' }
})
router.afterEach((to) => {
  document.title = to.meta.title + ' · 益行'
})
export default router
