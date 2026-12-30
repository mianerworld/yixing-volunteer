<script setup>
import { onMounted, reactive, ref } from 'vue'
import { demo, useUserStore } from '../stores/user'
import * as api from '../api/profile'
import { errorText } from '../utils/request'
import VerificationView from './VerificationView.vue'

const user = useUserStore()
const detail = ref(null)
const busy = ref(false)
const notice = ref('')
const form = reactive({ displayName: '', contact: '' })
function hasControl(text) {
  return Array.from(text).some((character) => {
    const code = character.charCodeAt(0)
    return code < 32 || (code >= 127 && code <= 159)
  })
}
function apply(value) {
  detail.value = value
  form.displayName = value.displayName
  form.contact = value.contact ?? ''
  if (user.profile) {
    user.profile.displayName = value.displayName
    user.profile.name = value.displayName
  }
}
async function refresh() {
  if (demo || busy.value) return
  busy.value = true
  notice.value = ''
  detail.value = null
  form.displayName = ''
  form.contact = ''
  try {
    apply(await api.profile())
  } catch (error) {
    notice.value = '普通资料读取失败：' + errorText(error)
  } finally {
    busy.value = false
  }
}
async function save() {
  if (demo || busy.value || !detail.value) return
  const displayName = form.displayName.trim()
  const contact = form.contact.trim()
  if (!displayName || displayName.length > 50 || hasControl(form.displayName)) {
    notice.value = '显示名须为1至50字符，不能包含控制字符'
    return
  }
  if (contact.length > 100 || hasControl(form.contact)) {
    notice.value = '联系方式最多100字符，不能包含控制字符，留空可清除'
    return
  }
  const body = {}
  if (displayName !== detail.value.displayName) body.displayName = displayName
  if (contact !== (detail.value.contact ?? '')) body.contact = contact
  if (!Object.keys(body).length) {
    notice.value = '普通资料未变更'
    return
  }
  busy.value = true
  notice.value = ''
  try {
    apply(await api.updateProfile(body))
    notice.value = '普通资料已保存，不影响实名认证状态'
  } catch (error) {
    notice.value = '保存失败，当前输入已保留：' + errorText(error)
  } finally {
    busy.value = false
  }
}
onMounted(refresh)
</script>
<template>
  <div class="profile-center">
    <section class="ordinary-profile" aria-labelledby="ordinary-title">
      <h1 id="ordinary-title">
        {{ user.profile?.role === 'organization' ? '组织中心' : '个人中心' }}
      </h1>
      <h2>普通资料</h2>
      <p>显示名和联系方式独立保存，联系方式仅本人可读，不会展示在公开列表</p>
      <p v-if="demo">当前为导航演示模式，资料维护需使用 API 模式真实登录</p>
      <template v-else>
        <button type="button" :disabled="busy" @click="refresh">重新读取普通资料</button>
        <p>重新读取会替换尚未保存的普通资料输入</p>
        <p v-if="notice" role="status">{{ notice }}</p>
        <form v-if="detail" @submit.prevent="save">
          <p>登录名：{{ detail.username }}，登录名和角色不能在此修改</p>
          <fieldset :disabled="busy">
            <label
              >显示名<input
                v-model="form.displayName"
                required
                maxlength="50"
                autocomplete="nickname"
            /></label>
            <label>联系方式<input v-model="form.contact" maxlength="100" /></label>
            <p>联系方式最多100字符，留空并保存可清除</p>
            <button type="submit">保存普通资料</button>
          </fieldset>
        </form>
      </template>
    </section>
    <VerificationView />
  </div>
</template>
<style scoped>
.profile-center {
  display: grid;
  gap: 24px;
  max-width: 760px;
}
.ordinary-profile {
  background: white;
  padding: 28px;
  border-radius: 16px;
}
fieldset {
  display: grid;
  gap: 18px;
  border: 0;
  padding: 18px 0;
}
label {
  display: grid;
  gap: 8px;
}
input {
  padding: 10px;
  border: 1px solid #bad0c7;
  border-radius: 6px;
}
button {
  padding: 8px 16px;
  cursor: pointer;
}
</style>
