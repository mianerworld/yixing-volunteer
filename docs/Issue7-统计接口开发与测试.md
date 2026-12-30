# Issue #7 数据统计接口开发与测试

## 实现范围

在 `backend/participation` 增加三个查询接口，与既有服务确认使用同一数据库。只读取 `status=CONFIRMED` 且存在 `service_record` 的记录，按活动当前生效版本的结束日期归月，先汇总分钟，再由前端换算小时。

| 接口 | 数据范围与结果 |
| --- | --- |
| `GET /api/users/me/timeline` | 当前志愿者，按活动结束时间倒序，包含累计分钟、次数和分页记录。每页默认 20 条，时间轴页面显式请求 10 条 |
| `GET /api/rankings?period=ALL` 或 `period=MONTH&month=YYYY-MM` | 公开榜单，分钟降序、次数次序，双相同并列；只返回脱敏显示名，最多 100 人 |
| `GET /api/statistics/dashboard` | 管理员看全站，组织只看本组织；支持 `startDate,endDate,category,activityId,organizationId,page,pageSize`，返回分钟、人数、人次、活动数、月趋势、类别和活动明细 |

身份与组织过滤在服务端完成，数据库查询也按当前志愿者或组织缩小范围。公开榜单不返回姓名原文、学号、联系方式或证明材料。分页参数每页最多 100 项。

## 验证记录

在 Windows 11、Temurin JDK 21.0.13.1、Maven 3.9.16 上执行 `mvn -B -f backend/participation/pom.xml clean verify`。原中文路径下 JaCoCo 未生成数据文件。随后将工作区和 Maven 缓存临时映射为英文盘符，重新运行同一命令，13 项后端测试、Checkstyle 和构建均通过。JaCoCo 统计包行覆盖 101/117，即 86.3%。临时盘符已移除。

JUnit/Mockito 覆盖本人时间轴及分页、跨月榜单、同分并列、组织看板范围、人数/人次/场次区分、空筛选和跨组织拒绝。既有服务确认测试覆盖重复确认及缺席不产生有效记录。

成员 C 评审后修订了三处问题。MySQL `DATETIME` 使用 `getObject(..., LocalDateTime.class)` 读取，避免经 JVM 默认时区转换；组织按活动编号筛选时先校验活动归属；单个 Unicode 字符（包括表情）显示名统一返回 `***`。补充了 UTC、跨组织活动与单字脱敏的回归用例。

成员 B 的意见已在 `2e9ce3b` 修复。未通过实名的组织返回 403，非正数活动或组织筛选 ID 返回 400。14 项后端测试通过，统计包行覆盖 105/121，即 86.8%。

### MySQL 8.4 月末 HTTP 联调

在 Windows 11 使用便携 MySQL Community Server，`SELECT VERSION()` 返回 `8.4.13`。新建仅监听回环地址的临时空库，依次执行 `database/01_schema.sql` 和 `database/02_demo.sql`。将活动 101 的生效版结束时间设为北京时间 `2026-02-28 23:59:59`（120、90 分钟），活动 102 设为 `2026-03-01 00:00:00`，把报名 501 改为已确认并写入 60 分钟。使用同一份数据与 `2e9ce3b` 构建的同一个 JAR，先后以 `-Duser.timezone=UTC` 和 `-Duser.timezone=Asia/Shanghai` 启动，沿用数据库连接的北京时间设置。以演示志愿者请求时间轴，以匿名身份请求月榜，以两个演示组织分别请求看板。

| HTTP 检查 | UTC | Asia/Shanghai |
| --- | --- | --- |
| 志愿者时间轴 | 先 3 月 1 日 00:00，再 2 月 28 日 23:59:59，均返回 `+08:00`，合计 180 分钟 | 相同 |
| 2 月与 3 月匿名榜单 | 2 月为 120、90 分钟，3 月为 60 分钟 | 相同 |
| 组织看板 | 青协 2 月 28 日 210 分钟；读书社 2 月 28 日 0 分钟、3 月 1 日 60 分钟，月趋势归入 2026-03 | 相同 |

两种时区的 HTTP 断言均通过。联调只使用虚构数据，后端与独立 MySQL 进程已停止。

## 协作与限制

成员 C 核对服务记录筛选、确认状态及活动结束月份。成员 B 核对看板的筛选与图表字段。统计接口位于独立 `backend/participation` 工程。公开列表和详情由 #20、#21 负责。

### 正式登录衔接

统计服务可使用与 #11 登录服务相同的 `JWT_SECRET_BASE64`。沿用 [#56 的正式令牌适配器](https://github.com/mianerworld/yixing-volunteer/pull/56)，经签名、签发方、受众和时间校验后，将正式会话版本 `ver` 映射到报名模块的 `tokenVersion`。现有数据库账号状态、角色、会话版本与统计数据范围检查继续生效。未配置正式密钥时，独立演示环境沿用原来的 `JWT_SECRET`。

双服务部署时，将 `/api/users/me/timeline`、`/api/rankings` 和 `/api/statistics/dashboard` 转发给 participation 服务，登录及本人资料继续走正式后端。Spring Security 过滤链的 MockMvc 用例覆盖签名正确的正式令牌、错误签名及错误受众。后端 `clean verify` 共 18 项测试通过，Checkstyle 无违规，统计包行覆盖 113/121（93.4%）。

独立 MySQL 8.4.13 空库按 01、02 脚本初始化，两套本地后端使用同一测试库和临时密钥。使用 #48 的 `35f96ba` 正式登录服务签发虚构志愿者与组织账号的令牌，请求统计服务得到本人时间轴 120 分钟、本组织看板 210 分钟，匿名榜单 2 条。递增志愿者账号的会话版本后，原令牌请求时间轴返回 401。测试进程已停止。此次走查使用直连 HTTP，浏览器和双服务代理仍待集成验证。

## 开发代理回归

双服务联调时，在前端 `.env.local` 中将 `VITE_AUTH_MODE` 设为 `api`，`API_TARGET` 指向认证服务，`PARTICIPATION_TARGET` 指向报名与统计服务。Vite 将 `/api/users/me/timeline`、`/api/rankings` 和 `/api/statistics/dashboard` 转发到报名与统计服务，保留原路径和查询参数。只配置 `API_TARGET` 时，所有 API 请求仍转发到该地址。

同步活动模块后，开发代理也将活动、活动审核与活动图片转发至业务服务；实名与证明文件继续走认证服务。既有 `API_TARGET` 指向业务服务、`AUTH_TARGET` 指向认证服务的配置仍可用。活动公开列表、公开详情和榜单允许匿名 GET，时间轴、看板和活动管理需登录。

使用 Vite 和本机 HTTP 测试服务复现了三条路径误发认证服务的问题。修复后双服务和单服务两种转发测试通过，覆盖有无查询参数、已有报名与实名路径及相似路径。前端共 54 项测试、ESLint 和 API 模式构建通过。本轮验证代理转发，真实账号和 MySQL 页面联调待后续执行。

同步 main `b6a3323` 后，前端 87 项、活动与报名后端 48 项、正式后端 44 项通过（另有 2 项默认跳过），ESLint、Checkstyle、JaCoCo 门槛和 API 构建通过。隔离 MySQL 8.4.13 双服务 HTTP 联调验证了匿名活动列表、详情和榜单，以及需登录的时间轴、看板与活动管理接口。正式登录后，演示志愿者时间轴为 120 分钟，演示组织看板为 210 分钟，匿名榜单有 2 条。未重跑浏览器验收。

## AI 交互记录

使用 OpenAI Codex 辅助解决同步 main 时的安全配置和 Vite 代理冲突，合并活动、报名、统计和实名转发断言，并用 MockMvc 验证匿名访问边界。

使用 OpenAI Codex 辅助同步 main、修正 Vite 代理并运行 HTTP 转发回归、前端测试和构建。

本次正式身份修订由 OpenAI Codex 辅助复用令牌适配器并执行过滤链回归。

分页评审修订由 OpenAI Codex 辅助完成。新增 MockMvc 用例验证省略 `pageSize` 返回 20、显式传 10 返回 10。修复前默认值用例复现了实际返回 10 的问题。修复后 `clean verify` 的 16 项测试和 Checkstyle 全部通过，统计包行覆盖达 112/121（92.6%）。

使用 OpenAI Codex 辅助阅读 #7、接口约定和现有服务记录模型，编写统计接口与 JUnit/Mockito 测试，运行 Maven 与 JaCoCo 检查，核对数据库列名并修正。本轮另由 Codex 准备隔离 MySQL 8.4、构造月末样例、执行两个 JVM 时区下的 HTTP 断言并整理结果。学生本人操作和组员复审另行记录。
