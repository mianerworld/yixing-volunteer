### 益行后端基础工程

**用途**：#9 提供基础工程；#11 已在本分支实现两类账号注册、统一登录、JWT 与当前用户接口，启动和验收见 [Issue #11 说明](../docs/Issue11-认证实现与验证.md)

**环境**：Java 21、Maven 3.9.16、MySQL 8.4；Spring Boot 3.5.16、MyBatis-Plus 3.5.19；版本与依赖以 [pom.xml](pom.xml) 为准

**当前状态**：代码与验收结果以[本轮验证记录](../docs/Issue9-验证记录.md)为准；不能将环境 SQL 测试、H2 测试和真实 MySQL 联调混为一项

本机前后端启动、逐条人工操作和通过条件见 [Issue #9 人工验收指南](../docs/Issue9-人工验收指南.md)，人工结果由实际操作者填写

#### 构建与启动

以下命令从 backend/ 执行；Maven 解析 pom.xml 下载父 POM、传递依赖和构建插件。普通机器不需要项目作者的 other/ 目录；下载源使用本人 Maven 配置或默认 Central

verify 依次执行静态检查、编译、JUnit/Mockito/H2 测试、JAR 打包和 JaCoCo 报告及行覆盖率检查；测试使用内存数据库，不需要真实 MySQL 密码

```sh
mvn clean verify
```

启动真实后端前先创建空库和应用账号，再明确设置 DB_NAME、DB_USERNAME、DB_PASSWORD；完整步骤见[新副本空库启动指南](../docs/Issue9-新副本空库启动.md)。#9 的 Mapper 以 SELECT 1 验证数据库读取，不创建或修改业务表；C 的 database/01_schema.sql 从建表开始，不负责创建库或账号，不能用它替代建空库步骤

运行打包后的 JAR 会启动 8080 端口的后端；在 backend/ 工作目录中会自动读取可选的 application-local.yml，也可以通过环境变量覆盖；#11 开始必须额外配置 JWT_SECRET_BASE64，注册登录还需由维护者在目标库执行 database/01_schema.sql，已有业务库禁止重复执行建表或演示脚本

```sh
java -jar target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar
```

| 配置项 | 默认值及含义 |
| --- | --- |
| SERVER_ADDRESS | 127.0.0.1，本机监听；部署时明确指定监听地址 |
| SERVER_PORT | 8080，后端端口 |
| DB_HOST / DB_PORT | 127.0.0.1 / 3306 |
| DB_NAME | yixing_volunteer，使用的数据库 |
| DB_USERNAME | yixing_app，应用账号 |
| DB_PASSWORD | 必须由环境或本地配置提供，无默认密码 |
| JWT_SECRET_BASE64 | 必须提供至少 32 字节随机密钥的 Base64，无内置生产密钥；见 #11 说明中的本机生成方法 |
| JWT_TTL_SECONDS | 默认 3600 秒，允许 60–86400 秒 |
| DB_URL | 可覆盖完整 JDBC URL；默认 connectionTimeZone=%2B08:00 表示 +08:00，并强制同步 JDBC 会话时区，不依赖 MySQL 时区表；应用层使用 Asia/Shanghai；默认 sslMode=REQUIRED，MySQL 需支持 TLS |

可将 [application-local.example.yml](application-local.example.yml) 复制为 backend/application-local.yml；示例的 URL、用户名和密码保留与主配置相同的环境变量占位符，复制后仍可通过 DB_* 切库。若已有旧版私有文件，其固定 URL/用户名不会自动更新：先将对应项改为新版占位符，或暂时移走旧文件后再按环境变量启动；不要覆盖、提交或公开自己的凭据。代码中不使用 root，更换机器时由部署环境提供凭据，不复制作者的本地数据库目录

**当前作者机器的用法**：从仓库根目录执行 source other/dev-env.sh，可载入工具路径和本地应用账号变量；该脚本仅作用于当前终端。详情见[环境记录](../docs/Issue9-环境准备.md)

#### 接口与协作

以下接口仅用于开发期间基础联通，不包含业务数据；服务默认仅本机监听，公开部署前应评审数据库诊断接口的暴露范围

| 方法与路径 | 作用 | 成功 data / 失败 |
| --- | --- | --- |
| GET /api/system/health | 进程就绪，不查询数据库 | status=UP、service |
| GET /api/system/database | Controller → Service → MyBatis-Plus 管理的 Mapper → 数据库 | databaseReachable=true、probe=1；连接失败 503 DATABASE_UNAVAILABLE |
| GET /api/system/echo?message=公益服务 | 验证前端调用、编码和参数校验 | 原 message；缺失、空白或超过 64 字符为 400 BAD_REQUEST |

响应统一为 code、message、data、requestId，HTTP 状态与错误类型一致；响应头 X-Request-Id 与正文 requestId 相同，编号由服务器生成，不能使用客户端编号伪造日志关联；错误不返回异常原文、SQL、堆栈或凭据

业务层可抛出 BusinessException(ApiError.CONFLICT) 等固定业务错误；参数错误、数据库失败、404/405/415、安全层 401/403 和未预期 500 使用同一结构。新增业务提示应扩展受控错误类型，不能把 exception.getMessage() 直接返回

数据库连接或资源不可用异常（DataAccessResourceFailureException 及其子类、TransientDataAccessResourceException）返回 503 DATABASE_UNAVAILABLE；SQL 语法等其他未识别的数据访问错误走脱敏 500 INTERNAL_ERROR，已识别业务冲突仍由 BusinessException 返回 409，不将所有 DataAccessException 当作数据库停机

异常分类依据 Spring Framework 6.2 的 [DataAccessResourceFailureException](https://docs.spring.io/spring-framework/docs/6.2.x/javadoc-api/org/springframework/dao/DataAccessResourceFailureException.html) 和 [TransientDataAccessResourceException](https://docs.spring.io/spring-framework/docs/6.2.x/javadoc-api/org/springframework/dao/TransientDataAccessResourceException.html) 定义；本次修订与独立副本实测见[预审修订记录](../docs/Issue9-验证记录.md#pr-43-预审修订及独立副本复测)

CurrentUserProvider 仅从 Spring Security 上下文读取 CurrentUser(userId, role, tokenVersion)；不接受 X-User-Id、X-Role 或客户端字段作为身份。#11 的 JWT 过滤器校验令牌后查询当前账号状态、角色和版本，再建立可信身份；实名和业务归属检查仍由后续业务服务负责，不能只检查角色

诊断路径及 POST /api/auth/register、POST /api/auth/login 公开，其余路径要求认证；GET /api/users/me 已实现，匿名请求返回 401；没有默认 HTTP Basic 或表单登录，不生成 Spring 默认临时密码

前端已有 Vite /api 代理，默认后端地址 http://localhost:8080；若后端端口变化，在 frontend/.env.local 设置 API_TARGET。新增 [system.js](../frontend/src/api/system.js) 使用相同 request 客户端与统一响应，不修改已有三角色页面

成员 C 独立服务默认库名 yixing、账号变量 DB_USER；本工程默认库名 yixing_volunteer、账号变量 DB_USERNAME。复用 C 的库时显式设置 DB_NAME=yixing 和 DB_USERNAME="$DB_USER"，密码与地址使用同一库的配置，不依赖默认值。C 服务占用 8080 时，#9 用 SERVER_PORT=8081，前端用 API_TARGET=http://127.0.0.1:8081；一个代理目标只对应一个独立 JAR，#9 不因此提供 C 的业务路由，也不提前合并业务模块，具体命令见新副本指南

#### 测试与质量边界

- JUnit/Mockito：身份可信来源、角色拒绝、数据库探测的真实调用与异常传播
- Spring MVC：响应、参数校验、401/403、404/405/415、冲突、数据库与未预期异常脱敏，以及 requestId 一致性和线程清理
- H2：真实 Spring 上下文与 MyBatis Mapper 的数据库读取，不将 H2 兼容模式冒充 MySQL
- 设置 RUN_MYSQL_TESTS=true 后额外运行真实 MySQL Mapper 与会话时区测试；需提供 DB_PASSWORD 和 JWT_SECRET_BASE64，普通构建默认跳过这两项
- 实际 MySQL、前端 Vite 代理和故障恢复验证另记在本轮记录中
- Checkstyle 在 validate 阶段检查生产和测试代码；JaCoCo 在 verify 生成 target/site/jacoco/index.html，检查整体及账号五类业务包各自的行覆盖率至少 50%
- Surefire 显式使用 JaCoCo 生成的代理参数；verify 最后还要求 jacoco.exec、jacoco.xml 和 HTML 报告存在，覆盖率步骤缺失时构建必须失败，不能仅以测试通过判断质量检查已执行
- #9 最终修订为默认 19 项通过、2 项跳过；#11 初版默认 26 项通过、2 项跳过；PR #48 修订增加外部数据源隔离回归后默认 27 项通过、2 项跳过，启用真实 MySQL 时 29 项全部通过，实际结果见 #11 说明
- Windows 中文路径缺少执行数据的反馈、实际验证边界和跨平台核验命令见[覆盖率核验说明](../docs/Issue9-覆盖率核验.md)；本轮未在 Windows 上复测，不将本机中文路径通过等同 Windows 问题已复现或解决
- 四个业务核心模块由 [Issue15 统一质量入口](tests/quality_check.py)分别核对；范围、运行命令、真实截图、安全 HTTP 与静态问题记录见[Issue15 验证说明](../docs/Issue15-安全与质量验证.md)，不能用任一 JAR 的整体阈值代替逐模块结果

本次使用 Codex 辅助实现、核对官方文档、运行检查并记录结果，学生理解、人工核验及修改见 [AI 记录 A-011](../docs/AI交互记录-成员A.md)；未完成的团队设计复核仍由 #10 跟踪

### #12 实名认证运行补充

本分支新增实名认证和私有组织证明；已有库须先由维护者检查并执行一次 `database/04_verification_revision.sql`，空库仅执行新版01，不能重复初始化已有库

证明功能要求显式设置 `PROOF_STORAGE_DIR`（绝对私有持久目录）及 `PROOF_MAX_BYTES`（1～5242880字节），缺失时上传503；仅支持JPEG/PNG，不支持PDF，目录不得做静态映射

[完整启动、双服务正式身份联调及实际验证](../docs/Issue12-实名认证实现与验证.md) · [AI使用记录](../docs/AI交互记录-成员A-Issue12.md)

### #13 管理员用户管理

新增管理员查询、显示名编辑、停用/恢复和两类普通角色互转，前端入口为`/#/admin/users`；ADMIN不在管理范围，旧状态修改409，停用及角色变更撤销旧会话，恢复保留实名状态

已有#12库由维护者检查后执行一次`database/05_user_role_change.sql`，空库新版01已包含归档表，不重复执行05；原资料在角色变更事务中归档且不对外提供查询接口，已有业务账号拒绝互转

[启动、迁移、权限矩阵与实际结果](../docs/Issue13-用户管理实现与验证.md) · [AI记录](../docs/AI交互记录-成员A-Issue13.md)
#### Issue #14 本人普通资料

`GET /api/users/me/profile` 为有效志愿者/组织本人读取显示名、联系方式和账号状态；`PATCH /api/users/me` 仅修改显示名和联系方式，不接收目标账号ID、角色或实名字段。既有登录和 `GET /api/users/me` 仍不包含联系方式

复用现有 `user_account.display_name/contact`，本轮没有SQL迁移或新增依赖。实现、字段边界、106项真实HTTP检查及学生人工验收步骤见 [Issue14-个人中心实现与验证](../docs/Issue14-个人中心实现与验证.md)

#### Issue #16 单 JAR 交付入口

原账号工程及`participation/`继续支持各自开发与测试；最终交付由[`deployment/`](../deployment/pom.xml)共同编译，打包真实API前端并统一认证；使用方法、外置数据目录和组员换机要求见[部署说明书](../docs/Issue16-部署说明书.md)，实际结果见[部署验证记录](../docs/Issue16-部署验证记录.md)
