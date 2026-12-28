import { defineStore } from 'pinia'
import { ref } from 'vue'
import { roles } from '../navigation'
import * as auth from '../api/auth'

export const demo = (import.meta.env.VITE_AUTH_MODE ?? 'demo') === 'demo'
const key = demo ? 'yixing.demoRole' : 'yixing.token'
export const useUserStore = defineStore('user', () => {
  const profile = ref(null)
  const token = ref(demo ? '' : sessionStorage.getItem(key) || '')
  function logout() {
    sessionStorage.removeItem(key)
    profile.value = null
    token.value = ''
  }
  function selectDemo(role) {
    if (!demo || !Object.hasOwn(roles, role)) return
    profile.value = { name: roles[role].account, role }
    sessionStorage.setItem(key, role)
  }
  async function restore() {
    if (profile.value) return
    if (demo) {
      selectDemo(sessionStorage.getItem(key))
      return
    }
    if (!token.value) return
    try {
      const user = await auth.currentUser()
      if (!user?.name || !Object.hasOwn(roles, user.role))
        throw new Error('无法识别账号角色，请联系管理员')
      profile.value = user
    } catch (error) {
      logout()
      throw error
    }
  }
  async function login(credentials) {
    const data = await auth.login(credentials)
    if (!data?.token || typeof data.token !== 'string') throw new Error('登录响应缺少有效凭据')
    token.value = data.token
    sessionStorage.setItem(key, token.value)
    await restore()
  }
  return { profile, token, selectDemo, login, logout, restore }
})
