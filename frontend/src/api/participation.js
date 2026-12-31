import request from '../utils/request'

export async function activities() {
  const all = []
  let after = 0
  while (true) {
    const { data } = await request.get('/participation/activities', { params: { after } })
    all.push(...data)
    if (data.length < 100) return all
    after = data.at(-1).id
  }
}

export async function registrations(activityId, params) {
  const path = activityId ? '/activities/' + activityId : '/users/me'
  return (await request.get(path + '/registrations', { params })).data
}

export async function registrationDetail(id) {
  return (await request.get('/users/me/registrations/' + id)).data
}

export const register = (id) => request.post('/activities/' + id + '/registrations')
export const confirm = (id, body) => request.post('/registrations/' + id + '/confirmation', body)

export function confirmationBody(attendance, minutes, content, limit) {
  if (attendance === 'ABSENT') return { attendance }
  if (
    attendance !== 'PRESENT' ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > limit ||
    !content.trim() ||
    content.length > 2000
  )
    return null
  return { attendance, minutes, content: content.trim() }
}
