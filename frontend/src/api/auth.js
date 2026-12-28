import request from '../utils/request'
export const login = (credentials) => request.post('/auth/login', credentials)
export const currentUser = () => request.get('/auth/me')
