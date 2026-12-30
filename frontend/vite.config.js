import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [vue()],
    server: {
      proxy: {
        ...(env.PARTICIPATION_TARGET
          ? {
              '^/api/(participation|activities|registrations|users/me/registrations)(/|\\?|$)|^/api/(users/me/timeline|rankings|statistics/dashboard)(\\?|$)':
                {
                  target: env.PARTICIPATION_TARGET,
                  changeOrigin: true,
                },
            }
          : {}),
        '/api': { target: env.API_TARGET || 'http://localhost:8080', changeOrigin: true },
      },
    },
  }
})
