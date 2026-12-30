### 成员 A 的 PR #48 修订 AI 辅助记录

本文件承接 [成员 A 主记录 A-021/A-022](AI交互记录-成员A.md)，单独记录认证评审修订；本地尚未发布的 A-023/A-024 为其他 PR 的评审，不随本次认证修改提交

#### A-025 认证评审意见修改与复验

| 记录项 | 实际内容 |
| --- | --- |
| 日期与成员 | 2026-12-30，成员 A，wuzifa |
| 阶段或 Issue | #11 编码与测试，PR #48；C 的评审 6541948884 及 D 的复审 6547119154 |
| 工具及版本 | OpenAI Codex，GPT-6，精确快照和客户端版本未提供；GitHub、Context7、网页、Git、Python、Maven；Corretto 21.0.12.1、Maven 3.9.16、MySQL 8.4.13、Node 24.22.2、Vitest 3.2.7；浏览器发布使用 chrome:control-chrome 26.1218.102019 时另记实际结果 |
| 本人授权与来源 | 本人要求读取 #48 评论并按意见修改；AI 读取最新 PR、两条修改请求、三条行内意见、当前源码、README 与实验指导书；远端和本地起点均为 8457e30，main 为 f153f39 |
| AI 生成及修改 | 认证测试强制替换为随机 H2 内存数据源，写入前检查实际数据源类型和连接 URL；新增外部配置回归；注册页从路由元数据确定角色，增加四项标准/尾斜杠路径标题与提交回归；修订新副本 JWT 配置、空库与建表边界和测试数量 |
| 官方依据 | 核对 Spring Boot 3.5.16 AutoConfigureTestDatabase 的 ANY 策略及内存数据库规则，不将 test profile 当作强制隔离保证；未修改生产密码或 JWT 算法 |
| AI 自动检查 | 默认 clean verify 29 项，27 通过加 2 跳过；新 MySQL 空库开启专项后 29 全通过；Checkstyle 0、JaCoCo 整体门槛和报告存在检查通过；前端 ESLint、39 项及 API 构建通过 |
| 外部库保护实测 | 新增 JUnit 回归将数据源属性指向专用外部 H2 库，调用真实认证测试初始化、重复注册及状态版本修改，预置账号与 ACTIVE 状态保留且总计 1 行；另外通过 SPRING_DATASOURCE_* 指定一次性 H2 文件库执行原 7 项，前后仍为相同 1 行；不对既有开发账号表执行此复现 |
| 指南与空库复验 | 随机 MySQL 8.4.13 空库、临时 CRUD 账号、随机 JWT 密钥运行完整构建及 JAR；数据库诊断 HTTP 200、probe=1、databaseReachable=true，检查前后 0 张业务表；建表和真实注册仍按 #11 初版证据与前置条件说明，不将空库探测当作注册验收 |
| 失败与修订 | 新前端用例最初把服务端编译的组件交给客户端自定义渲染器，四项失败；改为服务端渲染标题加实际 submit；首次标题断言忽略 scoped 属性导致匹配失败，改为提取 h1 文本后四项及全部 39 项通过；属于新增测试写法纠正，未隐瞒失败或认定产品新缺陷 |
| 人工验证方法及状态 | 本轮均为 AI 运行自动检查与 HTTP/SQL 复验，学生本人尚需理解修改并按说明核验；C/D 对修订提交的复核待完成，不代填人工验收、批准、合并或 #11 关闭 |
| 证据、保留与清理 | other/runtime/issue11/revision48/ 中构建、外部文件库、前端三项日志及 evidence.json；临时文件库、MySQL 库/账号/JAR 进程清理，既有服务保留；用户 .gitignore 工作区与索引逐字节保持，A-023/A-024 本地记录不变；不提交密钥、依赖或构建产物 |
| 发布状态 | 本条先记录实际修改与检查，提交推送和原讨论回复将在远端回读后补记；未将计划写成已完成 |

原行内讨论：[测试数据源隔离](https://github.com/mianerworld/yixing-volunteer/pull/48#discussion_r5083448759)、[尾斜杠角色](https://github.com/mianerworld/yixing-volunteer/pull/48#discussion_r5083448765)、[新副本指南](https://github.com/mianerworld/yixing-volunteer/pull/48#discussion_r5083448768)

官方依据：[AutoConfigureTestDatabase](https://docs.spring.io/spring-boot/3.5/api/java/org/springframework/boot/test/autoconfigure/jdbc/AutoConfigureTestDatabase.html)

**A-025 实际发布结果**

- 修订提交为 97981d9cfa46a77740a68c104e2390fb6b9c0058，9 个文件，已推送到 origin/feature/issue-11-auth；原 .gitignore 与尚未发布的 A-023/A-024 不在提交中
- GitHub 插件回复原评论返回 403 Resource not accessible by integration，未成功；改用本人已登录 Chrome 的正常讨论表单，未读取凭据或改变权限，REST 回读确认三条回复均由 wuzifa 发表，分别为 5092939517→5083448759、5092942659→5083448765、5092944782→5083448768，均附修订号与实际结果
- PR 正文已改为当前 29 项后端、39 项前端及本轮限制，回读与准备文本一致；Chrome 正常 Re-request review，REST 确认 requested_reviewers 同时包含 mianerworld 和 OrangeTrees-Code
- PR 保持 open、未合并；原讨论留给评审人确认，不将重新邀请视为批准；#11 未关闭。本发布补记单独提交推送，不改变源码或测试结论
