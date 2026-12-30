import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.API_TARGET || 'http://localhost:8080'
  // Canonical: API_TARGET=auth, PARTICIPATION_TARGET=business.
  // Retain the existing B/manual-trial pair API_TARGET=business, AUTH_TARGET=auth.
  const authTarget = env.AUTH_TARGET || apiTarget
  const businessTarget = env.PARTICIPATION_TARGET || apiTarget
  return {
    plugins: [vue()],
    server: {
      proxy: {
        '^/api/(?:participation|activities|registrations|organization/activities|admin/activity-review-applications|files/activity-images)(?:/|\\?|$)|^/api/users/me/registrations(?:/|\\?|$)':
          { target: businessTarget, changeOrigin: true },
        '^/api/(?:users/me/timeline|rankings|statistics/dashboard)(?:\\?|$)': {
          target: businessTarget,
          changeOrigin: true,
        },
        '/api': { target: authTarget, changeOrigin: true },
      },
    },
  }
})
