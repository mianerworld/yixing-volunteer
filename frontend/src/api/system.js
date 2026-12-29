import request from '../utils/request'

export const readHealth = async () => (await request.get('/system/health')).data
export const readDatabaseStatus = async () => (await request.get('/system/database')).data
export const echoMessage = async (message) =>
  (await request.get('/system/echo', { params: { message } })).data
