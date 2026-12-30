import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.API_TARGET || 'http://localhost:8080'
  const authTarget = env.AUTH_TARGET || apiTarget
  // Canonical A config: API_TARGET=auth + PARTICIPATION_TARGET=business.
  // Preserve B's existing local config: AUTH_TARGET=auth + API_TARGET=business.
  const businessTarget = env.PARTICIPATION_TARGET || (env.AUTH_TARGET ? apiTarget : '')
  return {
    plugins: [vue()],
    server: {
      proxy: {
        ...(businessTarget
          ? {
              '^/api/(participation|activities|registrations)(/|\\?|$)|^/api/users/me/registrations(/|\\?|$)|^/api/organization/activities(/|\\?|$)|^/api/admin/activity-review-applications(/|\\?|$)|^/api/files/activity-images(/|\\?|$)':
                {
                  target: businessTarget,
                  changeOrigin: true,
                },
            }
          : {}),
        '/api': { target: authTarget, changeOrigin: true },
      },
    },
  }
})
