import request from '../utils/request'
export const register = async (input) => (await request.post('/auth/register', input)).data
export const login = async (credentials) => (await request.post('/auth/login', credentials)).data
export const currentUser = async () => (await request.get('/users/me')).data
