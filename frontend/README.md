# 益行前端

Vue 3、Vite、JavaScript、Vue Router、Pinia、Element Plus、Axios。已安装 ECharts，统计模块按需引入。当前包含登录入口、三种角色的工作空间和公共导航。标有“功能开发中”的页面仅用于验证路由，业务实现由对应 Issue 负责。

## 启动与验证

推荐使用 Node.js 24 和 npm 11。从仓库根目录执行以下命令。Windows PowerShell 若禁用 npm.ps1，请改用 npm.cmd。

```sh
cd frontend
npm ci
npm run dev
```

打开终端显示的本地地址。默认使用虚构的演示账号，无需密码和后端。选中身份后进入，右上角退出可切换身份。

| 入口 | 演示账号 | 页面路径前缀 | 可见功能 |
| --- | --- | --- | --- |
| 志愿者 | 林小满 | `#/volunteer/` | 活动大厅、我的报名、公益足迹、公益之星 |
| 公益组织 | 青禾公益社 | `#/organization/` | 活动管理、报名名单、服务确认、数据看板 |
| 管理员 | 平台管理员 | `#/admin/` | 实名认证、用户管理、数据看板 |

- 退出后直接访问 `/#/volunteer/timeline`，应先显示登录页。选志愿者进入原页面，刷新后应仍在该页。
- 志愿者访问 `/#/admin/users` 应显示 403。不存在的地址如 `/#/missing` 显示 404。菜单与路由守卫只控制页面，后端必须独立鉴权。
- 提交前运行 `npm run lint`、`npm test`、`npm run build`。构建产物在 `dist/`，用 `npm run preview` 本地预览。采用哈希路由，静态文件部署在站点根目录。

## 与后端联调（待成员 A 确认）

复制 `.env.example` 为 `.env.local`，将 `VITE_AUTH_MODE` 改为 `api`，按后端地址设置 `API_TARGET` 并重启开发服务器。开发代理转发 `/api` 并保留此前缀。生产联调需先以 api 模式重新构建，再将 dist 内容随 Spring Boot 同源部署。未设置时构建仍为演示模式。前端环境变量不得包含私钥或账号密码。

| 接口 | 请求 | 约定的成功响应 |
| --- | --- | --- |
| POST /api/auth/login | JSON 对象，含 username、password | `{"token":"<短期访问令牌>"}` |
| GET /api/auth/me | Authorization 请求头使用 Bearer 令牌 | `{"name":"显示名","role":"volunteer"}`，role 也可取 organization、admin |

- 演示模式仅存角色。接口模式在 sessionStorage 暂存访问令牌，刷新后重新获取本人资料。退出时清除本地会话，服务端停用、令牌失效和权限范围由后端负责。
- 请求统一通过 `src/utils/request.js` 发出，传入相对接口路径如 `/activities`。成功返回响应体。4xx 响应可用 `{"message":"活动已满"}` 给出可公开的提示。当前令牌返回 401 时清理会话并跳转登录，403 表示无权操作，409 表示冲突。网络失败、超时和 5xx 显示统一提示。调用者仍需处理失败状态。
- 接口最终路径由 #10、#11 对齐。真实后端接入后需复验正确与错误密码、过期会话、停用账号及跨组织访问。

## 接入组员页面

在 `src/views/` 按模块添加页面，在 `src/api/` 添加相应请求。在 `src/navigation.js` 对应角色的已有菜单项增加 `component: () => import('./views/volunteer/ActivityList.vue')` 即可替换占位页（先创建该文件）。导航、路由和首页快捷入口共用该配置。复用组件放在 `src/components/`，页面布局由 `src/layouts/PortalLayout.vue` 统一处理。

## AI 交互记录

#3 使用 OpenAI Codex（GPT-6）辅助搭建 Vue 工程、编写样式、路由和请求封装，并生成测试与联调说明。自动化检查覆盖安装、构建、角色导航及本地模拟接口。成员人工核验和本人修改待评审后据实补充。
