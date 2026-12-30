import request from '../utils/request'

export const users = async (params) => (await request.get('/admin/users', { params })).data
export const editUser = async (id, body) => (await request.patch(`/admin/users/${id}`, body)).data
export const changeRole = async (id, body) =>
  (await request.put(`/admin/users/${id}/role`, body)).data
