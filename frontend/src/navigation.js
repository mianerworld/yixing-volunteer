import {
  Calendar,
  Medal,
  Location,
  User,
  DataAnalysis,
  EditPen,
  Checked,
  OfficeBuilding,
  Tickets,
} from '@element-plus/icons-vue'

export const roles = {
  volunteer: { name: '志愿者', account: '林小满' },
  organization: {
    name: '公益组织',
    account: '青禾公益服务中心',
  },
  admin: { name: '管理员', account: '平台管理员' },
}
export const pages = {
  volunteer: [
    {
      path: 'activities',
      title: '活动大厅',
      icon: Calendar,
      hint: '寻找适合自己的公益活动',
      issue: 20,
      component: () => import('./views/ParticipationView.vue'),
    },
    {
      path: 'registrations',
      title: '我的报名',
      icon: Checked,
      hint: '查看报名和出勤状态',
      issue: 28,
      component: () => import('./views/ParticipationView.vue'),
    },
    {
      path: 'timeline',
      component: () => import('./views/TimelineView.vue'),
      title: '公益足迹',
      icon: Location,
      hint: '回顾已确认的服务经历',
      issue: 4,
    },
    {
      path: 'stars',
      title: '公益之星',
      icon: Medal,
      hint: '查看月度榜与总榜',
      issue: 5,
      component: () => import('./views/RankingView.vue'),
    },
    { path: 'profile', title: '个人中心', icon: User, hint: '维护个人资料与实名认证', issue: 14 },
  ],
  organization: [
    {
      path: 'activities',
      title: '活动管理',
      history: true,
      icon: EditPen,
      hint: '创建、编辑和发布公益活动',
      issue: 18,
    },
    {
      path: 'registrations',
      title: '报名名单',
      icon: User,
      hint: '查看本组织的报名人员',
      issue: 29,
      component: () => import('./views/ParticipationView.vue'),
    },
    {
      path: 'service',
      title: '服务确认',
      icon: Checked,
      hint: '确认出勤、服务内容与时长',
      issue: 30,
      component: () => import('./views/ParticipationView.vue'),
    },
    {
      path: 'dashboard',
      title: '数据看板',
      icon: DataAnalysis,
      hint: '了解本组织的服务成果',
      issue: 6,
    },
    {
      path: 'profile',
      title: '组织中心',
      icon: OfficeBuilding,
      hint: '维护组织资料与认证材料',
      issue: 14,
    },
  ],
  admin: [
    {
      path: 'reviews',
      title: '活动审核',
      history: true,
      icon: Tickets,
      hint: '审核首次发布和活动修改',
      issue: 18,
    },
    {
      path: 'verification',
      title: '实名认证审核',
      icon: Checked,
      hint: '审核志愿者和公益组织资料',
      issue: 12,
    },
    { path: 'users', title: '用户管理', icon: User, hint: '管理用户状态和角色权限', issue: 13 },
    {
      path: 'dashboard',
      title: '平台看板',
      icon: DataAnalysis,
      hint: '查看各组织的公益贡献',
      issue: 6,
    },
  ],
}
export const homePath = (role) => '/' + role + '/' + pages[role][0].path
