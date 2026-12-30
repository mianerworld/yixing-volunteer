import { createRouter, createWebHashHistory } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useUserStore } from '../stores/user'
import { roles, pages, homePath } from '../navigation'
import LoginView from '../views/LoginView.vue'
import RegisterView from '../views/RegisterView.vue'
import PortalLayout from '../layouts/PortalLayout.vue'
import { Tickets } from '@element-plus/icons-vue'
import ModuleView from '../views/ModuleView.vue'
import ErrorView from '../views/ErrorView.vue'

const routes = [
  { path: '/', redirect: '/login' },
  { path: '/login', name: 'login', component: LoginView, meta: { title: '登录' } },
  ...['volunteer', 'organization'].map((role) => ({
    path: '/register/' + role,
    component: RegisterView,
    meta: {
      title: roles[role].name + '注册',
      issue: 11,
      hint: '注册账号后，登录并提交认证资料',
      guest: true,
      registrationRole: role.toUpperCase(),
    },
  })),
  ...Object.keys(roles).map((role) => ({
    path: '/' + role,
    component: PortalLayout,
    meta: { role },
    redirect: homePath(role),
    children: [
      { path: 'home', redirect: homePath(role) },
      ...(role === 'volunteer'
        ? [
            {
              path: 'activities/:id',
              component: () => import('../views/ActivityBrowseView.vue'),
              meta: { title: '活动详情', issue: 21, role },
            },
          ]
        : []),
      ...pages[role].map((page) => ({
        path: page.path,
        component: page.component || ModuleView,
        meta: page,
      })),
      ...pages[role]
        .filter((page) => page.history)
        .map((page) => ({
          path: page.path + '/history',
          component: page.component || ModuleView,
          meta: {
            title: '审核历史',
            icon: Tickets,
            issue: 18,
            hint: '查看活动审核结果与原因',
            parent: page.path,
            role,
            historyPage: true,
          },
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
  if ((to.name === 'login' || to.meta.guest) && role) return homePath(role)
  if (!to.meta.role) return
  if (!role) return { name: 'login', query: { redirect: to.fullPath } }
  if (role !== to.meta.role) return { name: 'forbidden' }
  if (
    role === 'organization' &&
    user.profile.verificationStatus !== 'APPROVED' &&
    to.path !== '/organization/profile'
  )
    return '/organization/profile'
})
router.afterEach((to) => {
  document.title = to.meta.title + ' · 益行'
})
export default router
