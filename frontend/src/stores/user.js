import { defineStore } from 'pinia'
import { ref } from 'vue'
import { roles } from '../navigation'
import * as auth from '../api/auth'

export const demo = (import.meta.env.VITE_AUTH_MODE ?? 'demo') === 'demo'
const key = demo ? 'yixing.demoRole' : 'yixing.token'
function normalizeProfile(user) {
  const role = user?.role?.toLowerCase()
  if (!Object.hasOwn(roles, role) || !user.displayName || user.status !== 'ACTIVE')
    throw new Error('账号不可用或角色无法识别')
  return { ...user, role, name: user.displayName }
}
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
    profile.value = { name: roles[role].account, role, verificationStatus: 'APPROVED' }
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
      profile.value = normalizeProfile(await auth.currentUser())
    } catch (error) {
      logout()
      throw error
    }
  }
  async function login(credentials) {
    const data = await auth.login(credentials)
    if (typeof data?.accessToken !== 'string' || !data.accessToken.trim())
      throw new Error('登录响应缺少有效凭据')
    const current = normalizeProfile(data.user)
    token.value = data.accessToken
    sessionStorage.setItem(key, token.value)
    profile.value = current
  }
  return { profile, token, selectDemo, login, logout, restore }
})
