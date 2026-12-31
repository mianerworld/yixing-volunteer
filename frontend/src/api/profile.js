import request from '../utils/request'

export const profile = async () => (await request.get('/users/me/profile')).data
export const updateProfile = async (body) => (await request.patch('/users/me', body)).data
