### Issue #9 后端基础工程验证记录

**结果**：本机已完成基础工程实现、构建、测试、真实 MySQL 读取及前端代理联通；待本人理解核验及组员评审，不代填验收，不关闭 #9

本人复现时使用[人工验收指南](Issue9-人工验收指南.md)，其中的预期与填写模板不代表人工验收已完成

**日期与环境**：2026-12-29，macOS 14.8.8 arm64；Corretto JDK 21.0.12.1、Maven 3.9.16；MySQL 安装包 8.4.13.1，程序输出 8.4.13；Node 24.22.2、npm 11.19.1

**实现范围**：backend 基础工程、统一响应和异常、请求编号、服务端身份读取入口、诊断接口；前端新增 system.js 和两项契约测试。注册、登录、JWT、实名、用户管理及 C 的业务表不属于本轮实现

#### 实际检查与结果

| 验收点 | 实际执行 | 结果与边界 |
| --- | --- | --- |
| 原始工具包校验 | 对本人补下载的 9,278,065 字节 Maven gzip 计算 SHA-512，再比较原包中的 96 个普通文件与已安装文件 | SHA-512 与官方下载校验文件一致，96 个文件一致；关闭 A-010 中的校验缺口 |
| 初次构建 | 从此前未准备 Java 依赖的项目本地仓库下载依赖，clean verify | 编译、测试、打包、Checkstyle、JaCoCo 成功；不能等同另一位组员换机复现 |
| 真实 MySQL 集成 | RUN_MYSQL_TESTS=true，离线 clean verify | 19 项测试，0 失败、0 错误、0 跳过；包含 Mapper 读取和实际会话时区两项 MySQL 测试 |
| 无数据库环境变量构建 | 清除 DB_* 和 RUN_MYSQL_TESTS，离线 clean verify | 17 项通过、2 项 MySQL 专项测试按设计跳过；内存 H2 测试不需要数据库凭据 |
| 静态检查 | Checkstyle 检查生产及测试源码 | 问题数 0 |
| 覆盖率 | JaCoCo XML 根节点计数 | 行覆盖 117/121，96.69%；分支 24/24，100%；是当前基础工程结果，不代表四个未来业务模块分别达标 |
| 可执行 JAR | 检查 BOOT-INF/lib 及配置文件清单，并启动 JAR | 不含 H2、JUnit、Mockito 等测试依赖，不含 application-local 私有配置 |
| 环境变量覆盖 | 由本机环境脚本提供 DB_*，JAR 在 8080 启动 | API 通过 MyBatis-Plus、JDBC 和应用账号实际读取 MySQL |
| 本地文件覆盖 | 清除 DB_*，在独立工作目录提供 application-local.yml，指定 8081 | 数据库接口 200、probe=1，确认连接和端口由文件覆盖；该文件包含本机凭据，只保存在忽略目录 |
| 异常与身份 | MVC 与实际 HTTP 检查 | 400/401/403/404/405/409/415/500/503 使用统一结构，异常不暴露 SQL、堆栈和凭据；403 等测试中的认证身份仅在测试上下文注入 |
| 前端质量 | ESLint、Vitest、Vite 构建 | lint 成功、14 项测试通过（原 12 项及新增 2 项）、构建成功；未修改 lockfile |
| 前端真实联通 | 实际 system.js 与公共 Axios 客户端 → Vite 5173 /api 代理 → 打包 JAR 8080 → MySQL | health、database、中文 echo 均成功，空参数 400 经公共错误提示处理；使用 Vite 模块加载执行实际客户端，未宣称完成浏览器手工界面验收 |
| 数据库故障恢复 | 正常关闭本项目 MySQL 实例，调用诊断，再启动该实例重试 | 数据库诊断返回脱敏 503，进程健康仍 200，恢复后数据库接口重新 200 |

**实际 HTTP 快照**

| 请求及条件 | 状态 | 业务结果 |
| --- | --- | --- |
| GET /api/system/health | 200 | OK，status=UP |
| GET /api/system/database | 200 | OK，databaseReachable=true、probe=1 |
| GET /api/system/echo?message=hello | 200 | OK，message=hello |
| GET /api/system/echo?message= | 400 | BAD_REQUEST，data=null |
| 匿名 GET /api/users/me | 401 | UNAUTHORIZED；此业务接口仍属于 #11，未实现登录 |
| GET /api/system/missing | 404 | NOT_FOUND |
| 数据库停机时 GET /api/system/database | 503 | DATABASE_UNAVAILABLE，data=null |
| 数据库停机时 GET /api/system/health | 200 | 进程仍存活，不能用进程健康代替数据库就绪 |
| 数据库恢复后 GET /api/system/database | 200 | 再次读到 probe=1 |

每次响应正文的 requestId 与 X-Request-Id 头一致；表中成功结果来自实际运行，不是预期样例

**实际发现与修订**

- Maven Central 两个官方入口均发生 TLS 握手失败，系统及环境未配置代理；阿里云 HTTPS 公共镜像目标文件返回 200。仅在作者 other/runtime/maven 的在线与离线 settings 中配置 mirrorOf=central，不改团队 POM，不关闭 TLS 校验
- 初版 JDBC 使用 Asia/Shanghai 且强制写入会话时区，真实 MySQL 返回 1298 Unknown or incorrect time zone；H2 未发现该问题。按 Connector/J 官方说明改为 connectionTimeZone=%2B08:00，强制会话 +08:00，不依赖未导入的命名时区表；应用 JSON 时区仍为 Asia/Shanghai，新增真实 MySQL 测试覆盖

#### 复现方式与证据

普通开发机先安装 Java 21、Maven、MySQL，创建空库与应用账号，凭据通过环境或忽略的本地文件提供；[backend 使用说明](../backend/README.md)列出配置和接口

在 backend/ 执行以下命令，构建并运行默认测试；首次执行会按 Maven 配置下载依赖

```sh
mvn clean verify
```

提供实际数据库配置后，使用以下命令额外运行两项真实 MySQL 测试；RUN_MYSQL_TESTS 只对该命令生效

```sh
RUN_MYSQL_TESTS=true mvn clean verify
```

以下命令从 frontend/ 执行，依次根据 lockfile 安装依赖、静态检查、运行测试及构建；npm ci 不改 lockfile

```sh
npm ci
npm run lint
npm test
npm run build
```

本机采用 other/dev-env.sh 提供工具和本地账号，默认离线构建；首次联网下载经本人本轮明确授权后，由 AI 使用 other/runtime/maven/settings-online.xml 完成。常规成员机器可使用自己的 Maven 仓库和默认设置，不依赖作者的绝对路径

**本地生成证据**：backend/target/surefire-reports/、backend/target/checkstyle-result.xml、backend/target/site/jacoco/index.html；other/runtime/ 下保存构建、HTTP、前端联通证据和诊断日志，均不提交二进制产物或私有配置。后一次无凭据测试会更新 target 报告为 17 通过、2 跳过；此前 19 项全部通过的汇总和日志保留在 other/runtime/issue9-build-evidence.json、other/runtime/maven/issue9-verify.log

**人工与协作边界**：待成员 A 理解并核验，固定主审为 D；不得将本记录代替组员评审、换机部署、#10 正式冻结或 #15 四模块覆盖率验收。本次 AI 工具、任务、实际验证、修订和责任记录见 [A-011](AI交互记录-成员A.md)

**验证结束状态**：验证用 JAR 和 Vite 服务已停止，原有本机 MySQL 开发实例保留运行；对 89 个 Git 可见文件检查未包含实际生成的 root/应用密码，other/ 及原有 .gitignore 改动均不纳入本次提交
