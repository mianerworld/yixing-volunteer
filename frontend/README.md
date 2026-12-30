# 益行前端

Vue 3、Vite、JavaScript、Vue Router、Pinia、Element Plus、Axios。已安装 ECharts，统计模块按需引入。当前包含登录入口、两类注册入口、三种角色的首页路由和公共导航。标有“功能开发中”的页面仅用于验证路由，业务实现由对应 Issue 负责。

## 公益之星（#5）

志愿者登录后打开「公益之星」或 `/#/volunteer/stars`。默认显示北京时间本月榜。演示数据本月有三位志愿者同为 180 分钟，参与两次者第 1，另两人并列第 2，90 分钟者第 4。切到总榜，方** 的上月 120 分钟与本月 90 分钟合计为 210 分钟。更早月份可查看空状态。

API 模式按 #38 请求 `GET /api/rankings?period=MONTH&month=YYYY-MM` 或 `GET /api/rankings?period=ALL`。后端按活动结束时间归月，仅汇总已确认服务，按分钟、次数降序计算竞赛排名。公开榜单项只允许返回 rank、脱敏的 displayName、totalMinutes、participationCount。前端只展示这些字段，真实响应需在 #7 联调时检查。

## 启动与验证

推荐使用 Node.js 24 和 npm 11。从仓库根目录执行以下命令。Windows PowerShell 若禁用 npm.ps1，请改用 npm.cmd。

```sh
cd frontend
npm ci
npm run dev
```

打开终端显示的本地地址。#11 起默认连接真实后端，先按 [认证启动说明](../docs/Issue11-认证实现与验证.md)准备数据库与 JWT 密钥；若只看演示，请显式设置 VITE_AUTH_MODE=demo 并重启 Vite，以下演示账号仅适用于该模式

| 入口 | 演示账号 | 页面路径前缀 | 可见功能 |
| --- | --- | --- | --- |
| 志愿者 | 林小满 | `#/volunteer/` | 活动大厅、我的报名、公益足迹、公益之星、个人中心 |
| 公益组织 | 青禾公益服务中心 | `#/organization/` | 活动管理、报名名单、服务确认、数据看板、组织中心 |
| 管理员 | 平台管理员 | `#/admin/` | 活动审核、实名认证审核、用户管理、平台看板 |

- 登录默认进入各角色首个菜单，旧的 `/home` 地址重定向到相应首页。未通过认证的组织进入组织中心。组织与管理员从活动管理、活动审核页进入审核历史。
- 登录页提供 `#/register/volunteer` 和 `#/register/organization` 两个真实注册表单；注册成功回登录页，初始实名状态为 UNSUBMITTED，两个中心的认证仍由 #12 接入；演示模式不提交真实注册
- 退出后直接访问 `/#/volunteer/timeline`，应先显示登录页。选志愿者进入原页面，刷新后应仍在该页。
- 志愿者访问 `/#/admin/users` 应显示 403。不存在的地址如 `/#/missing` 显示 404。菜单与路由守卫只控制页面，后端必须独立鉴权。
- 提交前运行 `npm run lint`、`npm test`、`npm run build`。构建产物在 `dist/`，用 `npm run preview` 本地预览。采用哈希路由，静态文件部署在站点根目录。

## 与后端联调（待成员 A 确认）

复制 `.env.example` 为 `.env.local`，保持 `VITE_AUTH_MODE=api`，按后端地址设置 `API_TARGET` 并重启开发服务器。开发代理转发 `/api` 并保留此前缀。生产联调需先以 api 模式重新构建，再将 dist 内容随 Spring Boot 同源部署。未设置时也默认 api 模式，已有 .env.local 的显式设置仍优先。前端环境变量不得包含私钥或账号密码。

| 接口 | 请求 | 约定的成功响应 |
| --- | --- | --- |
| POST /api/auth/login | JSON 对象，含 username、password | `{"code":"OK","data":{"accessToken":"<令牌>","tokenType":"Bearer","expiresIn":3600,"user":{"role":"VOLUNTEER","status":"ACTIVE","displayName":"志愿者甲","verificationStatus":"APPROVED"}}}` |
| GET /api/users/me | Authorization 请求头使用 Bearer 令牌 | `{"code":"OK","data":{"role":"VOLUNTEER","status":"ACTIVE","displayName":"志愿者甲","verificationStatus":"APPROVED"}}`，role 也可取 ORGANIZATION、ADMIN |

- 演示模式仅存角色。接口模式在 sessionStorage 暂存访问令牌，刷新后重新获取本人资料。退出时清除本地会话，服务端停用、令牌失效和权限范围由后端负责。
- 请求统一通过 `src/utils/request.js` 发出，传入相对接口路径如 `/activities`。成功返回响应体，认证接口从中读取 `data`，将大写角色映射为小写路由角色。4xx 响应可用 `{"message":"活动已满"}` 给出可公开的提示。当前令牌返回 401 时清理会话并跳转登录，403 表示无权操作，409 表示冲突。网络失败、超时和 5xx 显示统一提示。调用者仍需处理失败状态。
- 接口最终路径由 #10、#11 对齐。真实后端接入后需复验正确与错误密码、过期会话、停用账号及跨组织访问。

## 界面原型与公共样式

以成员 B 的 [#39 原型](https://github.com/mianerworld/yixing-volunteer/tree/fabc0d460959ea5c35b3997eabf21e637711bb10/docs/界面原型/交互原型) 为视觉依据。登录插画 `public/welcome.png` 由原型的 Canvas 绘制函数导出，`public/mark.svg` 沿用原型的标志路径。路由与状态仍由 Vue Router、Pinia 管理。

业务页使用公共布局提供的 `main.wrap`，无需重复搭建页头。卡片使用 `.panel`，次要文字使用 `.sub`，主按钮与次按钮分别使用 `.btn` 和 `.btn.light`。页面特有样式放入组件的 `<style scoped>`。时间轴在原型基础上保留 #4 的累计统计和分页。

## 接入组员页面

在 `src/views/` 按模块添加页面，在 `src/api/` 添加相应请求。在 `src/navigation.js` 对应角色的已有菜单项增加 `component: () => import('./views/volunteer/ActivityList.vue')` 即可替换占位页（先创建该文件）。导航和路由共用该配置。替换活动管理、活动审核占位页时保留指向当前路径下 `history` 的链接。复用组件放在 `src/components/`，页面布局由 `src/layouts/PortalLayout.vue` 统一处理。

## 个人公益时间轴（#4）

用志愿者演示账号登录，打开「公益足迹」或直接访问 `/#/volunteer/timeline`。虚构数据按北京时间从近到远显示 3 月绘本共读 60 分钟、2 月湿地巡护 120 分钟，共 2 次、3 小时。缺席、未确认报名与他人记录均不计入。

API 模式按 #38 草案请求 `GET /api/users/me/timeline?page=1&pageSize=10`。#7 后端须从登录身份确定志愿者，仅返回本人已确认的服务，先按活动结束时间倒序再分页。响应的 `data` 含全量 `totalMinutes`、`participationCount` 和分页对象 `records`（items、page、pageSize、total）。刷新回到第一页，读取最新统计。无记录时显示零值和报名入口，接口失败可重试。

## AI 交互记录

#5 使用 OpenAI Codex 对照 #39 原型和 #38 接口约定开发月榜、总榜、脱敏及模拟数据，编写 Vitest 用例。前端 15 项测试、ESLint 和构建通过。Chrome 核对 1280、390、320 像素布局及模拟接口的重试、切榜和迟到响应。真实接口与人工验收待补。

#3 使用 OpenAI Codex（GPT-6）辅助搭建 Vue 工程、编写样式、路由和请求封装，并生成测试与联调说明。自动化检查覆盖安装、构建、角色导航及本地模拟接口。成员人工核验和本人修改待评审后据实补充。

对照 #39 和 #38，本轮使用 OpenAI Codex 调整登录表单、顶部导航、角色路由和认证接口，补充 Vitest 测试，使用 Chrome 与模拟响应验证布局、登录及刷新。尚未联调真实后端。

#4 开发阶段使用 OpenAI Codex（GPT-6）对照 #39 原型和 #38 接口草案实现 Vue 时间轴、模拟数据、请求与 Vitest 测试。自动验证通过 ESLint、16 项单元测试及生产构建。Chrome 核对 1280、390、320 像素布局，模拟接口覆盖空记录、刷新新增、分页及失败重试。真实接口的登录身份隔离与服务确认后更新待 #7 联调，人工核验和采纳情况待本人补充。

#4 界面对齐阶段使用 OpenAI Codex 读取成员 B 的 #39 原型，提取原有标志、登录插画和样式，改写为 Vue 组件并用 Chrome 检查桌面及手机布局。未移植原型专用的切换场景、重置和模拟审核逻辑。

#4 评审修订使用 OpenAI Codex 和 Chrome 模拟第 2 页返回 500，复现并修复重试回到第 1 页的问题。复测确认「重新加载」请求第 2 页，主动「刷新」仍返回第 1 页。真实账号隔离和服务确认后刷新待 #7 联调验收。
