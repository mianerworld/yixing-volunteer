import request from '../utils/request'

const value = (response) => response.data

export const myActivities = (params) =>
  request.get('/organization/activities', { params }).then(value)
export const myActivity = (id) => request.get(`/organization/activities/${id}`).then(value)
export const createActivity = (body) => request.post('/activities', body).then(value)
export const copyDraft = (id, body) => request.post(`/activities/${id}/drafts`, body).then(value)
export const saveDraft = (id, body) => request.patch(`/activities/${id}`, body).then(value)
export const submitDraft = (id, body) =>
  request.post(`/activities/${id}/review-applications`, body).then(value)
export const activityHistory = (id) =>
  request.get(`/activities/${id}/review-applications`).then(value)
export const reviewApplications = (params) =>
  request.get('/admin/activity-review-applications', { params }).then(value)
export const reviewDetail = (id) =>
  request.get(`/admin/activity-review-applications/${id}`).then(value)
export const decideApplication = (id, body) =>
  request.post(`/admin/activity-review-applications/${id}/decision`, body).then(value)

export const saveSummary = (id, body) => request.put(`/activities/${id}/summary`, body).then(value)
