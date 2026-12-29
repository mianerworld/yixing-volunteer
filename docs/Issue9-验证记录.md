### Issue #9 后端基础工程验证记录

**结果**：本机已完成基础工程实现、构建、测试、真实 MySQL 读取及前端代理联通；原版人工结果由本人反馈通过，见 A-014；PR #43 评审修订后又完成一次独立源码副本和临时空库验证，见末尾。修订版待本人理解核验及组员复核，不关闭 #9

本人复现时使用[人工验收指南](Issue9-人工验收指南.md)，其中明确区分本人反馈、AI 实测及修订前后测试数量；新成员使用[新副本空库启动指南](Issue9-新副本空库启动.md)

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

#### PR #43 预审修订及独立副本复测

**日期与来源**：2026-12-29；组长 mianerworld 对 ad052b9 的三条行内意见，评审状态为 COMMENTED，未正式批准。下表记录 AI 实际修订及测试，不覆盖上面的原版历史结果，也不将本轮自动验证记为本人重新人工验收

| 评审意见 | 修订 | 实际验证 |
| --- | --- | --- |
| [凭据忽略规则随仓库生效](https://github.com/mianerworld/yixing-volunteer/pull/43#discussion_r5081241715) | 根 .gitignore 新增 /other/runtime/；指南增加 app.cnf 检查及规则来源验证，纠正此前本机已有未提交 other/ 规则带来的误判 | 在新建 Git 仓库、禁用个人全局忽略文件后，四个路径都命中仓库规则；git ls-files -- other/runtime/ 为空 |
| [独立空库与启动路径](https://github.com/mianerworld/yixing-volunteer/pull/43#discussion_r5081241721) | 新增建空库、创建应用账号、交互注入密码、构建及 Vite 代理的完整说明；核对最新 main 的 C 服务，明确 DB_USER/DB_USERNAME、库名与端口映射 | 独立源码副本加随机新空库、新应用账号，业务表数 0；实际 Vite 15174 → JAR 18081 → MySQL，HTTP 200、probe=1、requestId 一致 |
| [数据访问异常分类](https://github.com/mianerworld/yixing-volunteer/pull/43#discussion_r5081241727) | 503 仅接收 DataAccessResourceFailureException 及其子类、TransientDataAccessResourceException；SQL 等其他未识别错误交由脱敏 500；业务冲突 409 不变 | 新增 BadSqlGrammarException 的 MockMvc 回归，验证 500、INTERNAL_ERROR、data=null、请求编号一致，响应无 SQL/异常原文；两类资源异常均验证 503，原有 409 测试通过 |

**干净副本的实际范围**：以 HEAD 的 git archive 导出 Git 已提交源码，叠加明确列出的本轮代码与文档修改，创建全新 Git 仓库；不复制原工作区 other/、node_modules、target 或私有 application-local.yml。复用本机已安装的 Java/Maven/MySQL/Node 及依赖缓存，Maven 使用本机离线 settings；不是第二台机器或完全空工具环境。数据库管理员仅为本次创建随机命名的临时空库与新账号，应用通过显式 DB_* 连接，不载入作者的应用环境脚本

**实测汇总**

| 检查 | 实际结果 |
| --- | --- |
| 无 DB_* 的默认 clean verify | 20 项中 18 项通过、2 项 MySQL 测试跳过，0 失败、0 错误，BUILD SUCCESS |
| 临时空库的 MySQL clean verify | 20 项全部通过，0 失败、0 错误、0 跳过，BUILD SUCCESS |
| Checkstyle / JaCoCo | 问题数 0；行 117/121=96.69%，分支 24/24=100% |
| 新副本前端 | npm ci、ESLint、14 项 Vitest、Vite 生产构建全部通过，lockfile 未修改 |
| 真实代理读库 | http://127.0.0.1:15174/api/system/database，HTTP 200，code=OK、databaseReachable=true、probe=1；对应 JAR 18081，正文与响应头 requestId 均为 8f0b9137-77c4-4d94-a8ff-f959404754be |
| Git 检查 | 四个路径由仓库 .gitignore:13 的 /other/runtime/ 匹配，runtime 已跟踪文件数 0；独立副本暂存差异空白检查通过 |
| 结束状态 | 本次临时 JAR、Vite、数据库及账号均清理；本人正在运行的前后端与原有 MySQL 未停止 |

**规则命中证据**：使用 git -c core.excludesFile=/dev/null check-ignore -v --no-index，得到以下路径与规则；不公开任何凭据内容

| 路径 | 规则来源 | 规则 |
| --- | --- | --- |
| other/runtime/mysql/app.env | .gitignore:13 | /other/runtime/ |
| other/runtime/mysql/root.cnf | .gitignore:13 | /other/runtime/ |
| other/runtime/mysql/app.cnf | .gitignore:13 | /other/runtime/ |
| other/runtime/issue9-configcheck/application-local.yml | .gitignore:13 | /other/runtime/ |

**本轮发现并修正**：首次扩展测试时，循环内重复使用 when 配置已会抛异常的 mock，第二次配置触发第一次异常，造成 1 项测试错误；改为一次配置连续两次异常后重新从新副本完整执行，以上为修正后的通过结果，失败记录未删除

**本地证据**：other/runtime/issue9-pr43-review/run-20261229-110142/evidence.json，及同目录 default-verify.log、mysql-verify.log、frontend-lint.log、frontend-test.log、frontend-build.log、backend.log、vite.log；源码副本的 backend/target 下有 Surefire、Checkstyle 和 JaCoCo 报告。首次失败记录在 run-20261229-110115/default-verify.log，均为已忽略的本地过程资料，不提交私有配置、运行产物或测试进程信息中的凭据

**复核边界**：修订已落实不代表评审人已确认解决，不自行解决行内讨论或宣称正式批准；保持 #9 及草稿 PR 状态，待本人理解和组员复核。本轮 AI 使用见 A-015

#### PR #43 后续配置与覆盖率修订

**日期及范围**：2026-12-29；处理成员 C 的[本地示例覆盖问题](https://github.com/mianerworld/yixing-volunteer/pull/43#discussion_r5082631517)及组长的[Windows 覆盖率补充](https://github.com/mianerworld/yixing-volunteer/pull/43#pullrequestreview-6541065236)。组长对 e44d619 的批准与原三条讨论解决是历史事实，本轮新修订仍不代填评审人确认

**实际修改**：本地配置示例保留 DB_URL、DB_HOST、DB_PORT、DB_NAME、DB_USERNAME 占位符；新增 LocalConfigurationTest，以实际复制的示例和 Spring 配置加载验证环境变量切库及完整 URL 覆盖；Surefire 显式延迟读取专用 JaCoCo 参数，保留附加 argLine；verify 末尾增加 Enforcer 3.6.2 文件存在检查。新增[覆盖率核验说明](Issue9-覆盖率核验.md)，说明旧私有文件处理、标准运行条件及 Windows 尚未复测的边界

| 检查 | 实际结果 |
| --- | --- |
| 默认构建 | 21 项测试，19 项通过、2 项 MySQL 专项跳过，0 失败、0 错误；Checkstyle、JaCoCo 门槛及产物检查通过 |
| 真实 MySQL 构建 | 21 项全部通过，0 失败、0 错误、0 跳过；应用账号只连接本次临时空库，业务表数 0 |
| 中文与空格路径 | macOS 独立源码副本位于 other/runtime/issue9-pr43-final/run-20261229-145219/中文 路径/source，完成 clean verify；未在 Windows 执行 |
| 覆盖率门槛 | 日志实际出现 All coverage checks have been met. 与 RequireFilesExist passed；行 117/121=96.69%，分支 24/24=100% |
| 覆盖率文件 | jacoco.exec 435,976 字节，jacoco.xml 34,167 字节，index.html 5,781 字节，均本轮生成；未借用原 target 文件 |
| 缺少代理负例 | 在另一独立副本执行 -Djacoco.skip=true clean verify，测试运行后因缺少覆盖率产物返回 BUILD FAILURE，明确提示 Coverage data and reports are required；该失败是预期验证，不是正常构建失败 |
| 复制本地示例后实际读库 | 将新版示例复制为新副本 backend/application-local.yml，从 backend/ 启动 JAR 并用 DB_* 指定随机新库和账号；通过 MySQL 会话信息确认 JAR 的实际库/用户与指定目标一致；另以 SELECT DATABASE(), CURRENT_USER() 核对临时连接，一致 |
| 真实前端代理 | Vite 15174 → JAR 18081 → MySQL，database 返回 HTTP 200、databaseReachable=true、probe=1；正文 requestId 与 X-Request-Id 一致 |
| 前端检查 | 独立副本 npm ci、lint、14 项测试及生产构建均通过，lockfile 未修改 |
| 清理及边界 | 本轮临时 JAR、Vite、库、账号及复制的本地文件均清理，用户原服务未停止；复用已安装工具和缓存，新增插件依赖经已有联网授权下载 |

**Windows 结论**：组长报告的缺少执行数据尚未在 Windows 重现，不能确认中文路径就是根因；本轮确保标准 clean verify 缺少执行数据/报告时不会继续成功，并提供 ASCII 路径对照与 PowerShell 文件/XML 核验方法。仍需在组长的 Windows 环境按新版命令复测，不写成 Windows 已通过

**本地证据**：other/runtime/issue9-pr43-final/run-20261229-145219/evidence.json，以及同目录 default-verify.log、mysql-verify.log、negative-no-agent.log、frontend-lint.log、frontend-test.log、frontend-build.log、backend.log、vite.log；不提交实际凭据、依赖、target 或临时数据库目录。本轮 AI 工作见 A-018，由本人手动合并 PR，AI 不代为合并
