import axios from 'axios'

const request = axios.create({ baseURL: '/api', timeout: 10000 })
export function errorText(error) {
  const status = error.response?.status
  if (error.code === 'ECONNABORTED') return '请求超时，请稍后重试'
  if (!status) return '网络连接失败，请检查网络或后端服务'
  if (status >= 500) return '服务暂时不可用，请稍后重试'
  const message = error.response.data?.message
  if (typeof message === 'string' && message.trim()) return message
  return (
    {
      401: '身份验证失败，请重新登录',
      403: '没有权限访问该内容',
      404: '请求的资源不存在',
      409: '数据已变更，请刷新后重试',
    }[status] || '请求失败，请稍后重试'
  )
}
export function configureHttp({ token, expire, notify }) {
  request.interceptors.request.use((config) => {
    const value = token()
    if (value) config.headers.Authorization = 'Bearer ' + value
    return config
  })
  request.interceptors.response.use(
    (response) => response.data,
    (error) => {
      if (
        error.response?.status === 401 &&
        token() &&
        error.config.headers.Authorization === 'Bearer ' + token()
      )
        expire()
      notify(errorText(error))
      return Promise.reject(error)
    },
  )
}
export default request
