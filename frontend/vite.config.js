import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const apiTarget = env.API_TARGET || 'http://localhost:8080'
  const authTarget = env.AUTH_TARGET || apiTarget
  return {
    plugins: [vue()],
    server: {
      proxy: {
        '/api/auth': { target: authTarget, changeOrigin: true },
        '^/api/users/me(?:\\?.*)?$': { target: authTarget, changeOrigin: true },
        '/api': { target: apiTarget, changeOrigin: true },
      },
    },
  }
})
