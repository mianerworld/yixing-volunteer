import request from '../utils/request'

export const verification = async () => (await request.get('/users/me/verification')).data
export const submitVerification = async (body) =>
  (await request.post('/users/me/verification', body)).data
export const reviews = async (params) =>
  (await request.get('/admin/verifications', { params })).data
export const review = async (id) => (await request.get(`/admin/users/${id}/verification`)).data
export const decide = async (id, body) =>
  (await request.patch(`/admin/users/${id}/verification`, body)).data
export async function uploadProof(file) {
  const body = new FormData()
  body.append('file', file)
  return (await request.post('/files/proofs', body)).data
}
export const readProof = (id) => request.get(`/files/proofs/${id}`, { responseType: 'blob' })
