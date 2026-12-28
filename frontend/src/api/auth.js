import request from '../utils/request'
export const login = async (credentials) => (await request.post('/auth/login', credentials)).data
export const currentUser = async () => (await request.get('/users/me')).data
