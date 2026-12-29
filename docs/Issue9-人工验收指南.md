### Issue #9 启动与人工验收指南

**核心意思**：按 #9 的三条标准启动并验证 MySQL、后端与前端；本机人工验证已由本人反馈通过，实际结果汇总在末尾，保留以下步骤供复现

**核对版本**：feature/issue-9-backend，代码提交 628dfb4；[草稿 PR #43](https://github.com/mianerworld/yixing-volunteer/pull/43)，[Issue #9 原始标准](https://github.com/mianerworld/yixing-volunteer/issues/9)。本指南由 Codex 辅助核对当前配置生成，过程记入 [A-012](AI交互记录-成员A.md)

**本机前提**：JDK、Maven、MySQL、前端依赖和 JAR 均已准备；other/ 是本机工具、数据及私有配置，未提交 Git。下面启动命令针对当前这台 Mac，不是另一台机器的通用绝对路径

**2026-12-29 准备阶段检查**：当时 3306 正在监听，8080、8081、5173 空闲；这是 A-012 的历史检查，不代表当前服务状态

**人工验收更新（2026-12-29，A-014）**：本人在修正 Node 路径后确认“前端已经启动成功了，上面对话里列出的验证已经通过”，据此填写下方本机验收结果；结果来源为本人反馈，本轮未额外提供逐项日志或截图，AI 未重新执行这些验收步骤

#### 直接启动前后端

**终端 A：验证数据库、构建并启动后端**

cd 切换到 backend；source 在当前终端载入本机 JDK、Maven、MySQL 路径和应用数据库环境变量，不会自动启动服务，也不影响其他终端

```sh
cd /Users/wzf/Desktop/Hebut/yixing-volunteer/backend
source ../other/dev-env.sh
```

用 mysql 客户端执行下面的只读 SQL：--defaults-file 必须放在首个选项位置，从本地私有文件读取应用账号和连接信息；--execute 执行 SQL 后退出。SQL SELECT 1 AS db_ok 不创建或修改表

```sh
mysql --defaults-file=../other/runtime/mysql/app.cnf --execute="SELECT 1 AS db_ok;"
```

**通过**：显示 db_ok，值为 1。当前数据库已运行，不要重复启动。若提示无法连接且确认为实例尚未启动，执行下面的项目脚本后重试；脚本读取项目配置并后台启动 MySQL，不重新初始化数据库

```sh
../other/mysql-start.sh
```

编译前先停止自己已运行的旧后端，避免运行中的 JAR 被 clean 删除。下列命令中，RUN_MYSQL_TESTS=true 只对这次 Maven 进程生效，额外开启两项真实 MySQL 测试；clean 清理 backend/target，verify 执行静态检查、编译、测试、打包和覆盖率检查，不删除 MySQL 数据

```sh
RUN_MYSQL_TESTS=true mvn clean verify
```

**通过**：本次评审修订后 BUILD SUCCESS，Tests run: 21，Failures: 0、Errors: 0、Skipped: 0，Checkstyle 问题数 0，覆盖率检查及产物存在检查通过，jacoco.exec、XML 和 HTML 均已生成；核验命令见[覆盖率说明](Issue9-覆盖率核验.md)。不要只看到 JAR 生成就判断所有检查通过

java -jar 启动刚生成的可执行后端；保持这个终端运行。该进程使用 source 载入的应用账号，不使用 root

```sh
java -jar target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar
```

**通过**：出现 Started YixingApplication，服务监听 127.0.0.1:8080；没有启动失败堆栈。最终仍须通过下面的 database 接口确认实际读库，不能只看 Started 日志

**终端 B：启动前端**

cd 切换到 frontend；该终端不需要 source 后端环境，也不应给前端配置数据库密码

```sh
cd /Users/wzf/Desktop/Hebut/yixing-volunteer/frontend
```

下面的 name=value 是仅对该次启动生效的环境变量：PATH="/usr/local/bin:$PATH" 在原有命令查找路径前加上 /usr/local/bin，优先使用本机已安装的 Node；双引号保留原有路径内容，$PATH 展开原值，不修改全局配置。VITE_AUTH_MODE=demo 保留演示页面入口，API_TARGET 指定开发代理的真实后端。npm run dev 启动 Vite；第一个 -- 将后面的参数传给 Vite；--host 127.0.0.1 只允许本机访问，--port 5173 固定端口，--strictPort 在端口被占用时直接报错，避免悄悄换端口

```sh
PATH="/usr/local/bin:$PATH" VITE_AUTH_MODE=demo API_TARGET=http://127.0.0.1:8080 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

**本机启动故障及修正（A-013）**：用户实际终端的 ~/.zshrc 第 105 行把 ChatGPT Resources 目录置于 PATH 首位，选中了 ChatGPT 内置 Node 24.24.0；该二进制缺少 disable-library-validation entitlement，加载 Rollup 本机模块时被 macOS 以 Team ID 不匹配拒绝。AI 使用同一模块复现该错误，改用 /usr/local/bin/node 24.22.2 后加载成功；以上命令启动 Vite 7.3.8 并读取首页 HTTP 200，通过后已停止验证进程。未重新安装依赖、修改签名或全局 shell 配置；这次检查不是浏览器人工验收或后端联调。签名规则依据 [Apple 官方说明](https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.security.cs.disable-library-validation)

**通过**：浏览器打开 http://127.0.0.1:5173 能显示前端页面。当前真实登录属于 #11，演示账号能进入页面不等于后端登录已实现；本轮不要以真实账号登录是否成功判断 #9

**终端 C：用于验收命令**

cd 回项目根目录；后续 curl 命令都在此终端执行。curl -i 同时显示 HTTP 状态、响应头和正文，不因 400/503 自动隐藏错误正文

```sh
cd /Users/wzf/Desktop/Hebut/yixing-volunteer
```

#### 按三条验收标准操作

**标准一：按说明可在空环境编译、运行测试并启动，能完成一次数据库读取**

当前构建已具备依赖缓存。若要验证不依赖旧缓存，从终端 C 执行下面的干净仓库复现，而不是删除现有工具或数据库

source 载入工具；mktemp -d 在指定目录下创建新的空目录，manual_issue9_repo 保存其路径，$PWD 为当前项目根路径。MAVEN_ARGS='' 暂时取消默认离线参数，RUN_MYSQL_TESTS=false 明确不启用专项 MySQL 测试；--settings 使用本机已配置的在线仓库设置；-Dmaven.repo.local 把依赖放入刚创建的空目录；-f 选择 backend/pom.xml；clean verify 重新构建并运行默认测试。首次会联网下载依赖，耗时比使用缓存更长

```sh
source other/dev-env.sh
manual_issue9_repo="$(mktemp -d "$PWD/other/runtime/maven/manual-empty.XXXXXX")"
MAVEN_ARGS='' RUN_MYSQL_TESTS=false mvn --settings other/runtime/maven/settings-online.xml "-Dmaven.repo.local=$manual_issue9_repo" -f backend/pom.xml clean verify
```

这组命令应在首次启动 JAR 前执行，或先 Ctrl+C 停止后端再执行，完成后重新启动。使用新 Maven 仓库仅验证无旧依赖缓存的构建，不等于已经在另一台空机器安装并运行；严格的换机复现仍须另一位组员按 backend/README 安装工具、创建空库并配置账号，不能把本机结果代填为换机成功

**通过**：本次评审修订后的默认测试为 19 项通过、2 项 MySQL 专项测试按设计跳过，最终 BUILD SUCCESS，生成 backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar；若执行的是前面的 RUN_MYSQL_TESTS=true 命令，则为全部 21 项通过，不能把两种测试方式的结果混填；先后新增 SQL 错误分类和本地配置示例回归，原先 19/17、20/18 项的记录保留为各次修订历史

实际读库时，在终端 C 用 curl 发起以下 GET 请求；health 只检查进程，database 才经过 Controller → Service → MyBatis Mapper → JDBC → MySQL

```sh
curl -i http://127.0.0.1:8080/api/system/health
curl -i http://127.0.0.1:8080/api/system/database
```

| 检查项 | 通过条件 |
| --- | --- |
| health | HTTP 200、code=OK、data.status=UP |
| database | HTTP 200、code=OK、data.databaseReachable=true、data.probe=1 |
| 响应结构 | 有 code、message、data、requestId；正文 requestId 与响应头 X-Request-Id 一致 |
| 未通过 | health 成功但 database 为 503，说明服务在运行但实际数据库读取未通过 |

**标准二：前端可调用示例接口，异常响应含明确错误信息且不泄露堆栈**

先在浏览器打开 http://127.0.0.1:5173 的前端页面，等待加载完成，再打开 Chrome 开发者工具的 Console 和 Network。不要在单独显示 JSON 的 API 页面执行下面的客户端操作

在 Console 中每行单独执行：动态 import 加载本项目 system.js；三个方法使用应用已配置的公共 Axios 客户端，实际请求到 5173，再由 Vite /api 代理转发到 8080。它们不设置或模拟数据库返回值

```js
const issue9Api = await import('/src/api/system.js')
await issue9Api.readHealth()
await issue9Api.readDatabaseStatus()
await issue9Api.echoMessage('人工验收')
```

| 操作 | 通过条件 |
| --- | --- |
| readHealth | Console 返回含 status: 'UP' 的对象；Network 中 /api/system/health 为 200 |
| readDatabaseStatus | 返回 databaseReachable: true、probe: 1；Network 为 200 |
| echoMessage | 返回 message: '人工验收'，中文不乱码；Network 请求携带对应 message 参数 |
| 代理链路 | Network 的请求来源为 127.0.0.1:5173；终端 A 后端仍在运行；不是演示账号页面自己生成的数据 |

同一个 Console 中执行以下调用，它故意发送空参数。Promise 被拒绝以及 Console 的 400 提示是此负例的预期，不要求它成功返回

```js
await issue9Api.echoMessage('')
```

**通过**：页面出现“请求参数不符合要求”；Network 中 HTTP 400、code=BAD_REQUEST、data=null、requestId 非空；Response 没有堆栈、SQL、密码或真实存储路径

可用终端 C 的以下命令直接查看同一异常契约；这里缺失 message 参数，预期仍是 400 BAD_REQUEST

```sh
curl -i http://127.0.0.1:8080/api/system/echo
```

**推荐追加数据库负例**：保持后端和前端运行，只停止本项目的 MySQL，再请求 database。停止脚本通过项目私有管理员配置正常关闭该实例，不删数据；测试后立即重新启动

```sh
other/mysql-stop.sh
curl -i http://127.0.0.1:8080/api/system/database
curl -i http://127.0.0.1:8080/api/system/health
other/mysql-start.sh
curl -i http://127.0.0.1:8080/api/system/database
```

**通过**：停库后 database 为 HTTP 503、DATABASE_UNAVAILABLE、“数据库暂时不可用”、data=null，响应不含 SQL 或堆栈；health 仍 200；重启后 database 恢复 200。连接池判定故障需要短暂等待，恢复后首次仍为 503 时再请求一次。不要通过停止后端代替停库，否则得到的是代理连接失败，不能验证后端的 503 契约

**标准三：配置可通过环境变量或本地文件覆盖，仓库无真实密码**

先在终端 A Ctrl+C 停止 8080 后端，保留 MySQL。仍在 backend/ 中运行以下命令：SERVER_PORT=8081 只对本次 Java 进程生效，用它覆盖配置中的默认 8080，不修改源码或配置文件

```sh
SERVER_PORT=8081 java -jar target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar
```

**通过**：http://127.0.0.1:8081/api/system/database 返回 200、probe=1；8080 不再监听该后端。此时前端还指向 8080，不用前端是否成功作为该项的判断，完成后 Ctrl+C 停止 8081

**本地文件覆盖验证**：本机已有 other/runtime/issue9-configcheck/application-local.yml，包含本地应用账号和 server.port=8081，不能把其真实内容复制到报告。终端 C 在项目根目录载入工具，然后用 env -u 从子进程中移除 DB_*；--spring.config.additional-location 是 Spring Boot 命令行配置，file: 表示读取本地文件，相对路径从当前项目根目录解析。这样实际连接由文件提供，不能再依赖残留的 DB_PASSWORD 环境变量

```sh
source other/dev-env.sh
env -u DB_HOST -u DB_PORT -u DB_NAME -u DB_USERNAME -u DB_PASSWORD -u DB_URL java -jar backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar --spring.config.additional-location=file:other/runtime/issue9-configcheck/application-local.yml
```

**通过**：服务监听 8081，http://127.0.0.1:8081/api/system/database 返回 200、probe=1；Ctrl+C 后结束该进程。其他机器应参考 backend/application-local.example.yml 在本机创建私有配置，不复制作者的账号和密码

恢复日常状态时，终端 A 按最开始的不带 SERVER_PORT 的 java -jar 命令启动 8080，前端代理即可继续使用，不需要重新编译

最后检查 Git：git ls-files 只列已跟踪文件，下面的 other/ 查询应没有输出；git check-ignore -v --no-index 显示规则来源及匹配路径，git -c core.excludesFile=/dev/null 禁用个人全局忽略文件，不读取或显示密码；仓库根 .gitignore 必须包含 /other/runtime/

```sh
git ls-files -- other/runtime/
git -c core.excludesFile=/dev/null check-ignore -v --no-index -- other/runtime/mysql/app.env other/runtime/mysql/root.cnf other/runtime/mysql/app.cnf other/runtime/issue9-configcheck/application-local.yml
```

**通过**：第一条无输出，第二条显示四个路径均命中仓库根 .gitignore 的 /other/runtime/ 规则。再在编辑器检查 backend/src/main/resources/application.yml 与 backend/application-local.example.yml：password 应引用 DB_PASSWORD，而非真实口令；检查 PR diff，不包含 other/、真实凭据或数据库数据目录。仅证明文件被忽略不能代替源码检查；不依赖个人忽略设置的新副本检查与空库启动见[新副本指南](Issue9-新副本空库启动.md)

#### 人工结果与理解核验

**验收日期**：2026-12-29，反馈针对评审修订前版本（真实 MySQL 19 项、默认 17 项通过加 2 项跳过）；本轮增加测试后的 AI 结果另见[验证记录](Issue9-验证记录.md)，不追记为本人已复测；以下各项依据本人“列出的验证已经通过”的反馈，按本指南的通过条件整理；未收到独立的人工日志、截图附件，不将 AI 既有验证记录作为新增人工证据。后续如补充附件，应先遮盖数据库密码

| 项目 | 实际结果 | 结论 |
| --- | --- | --- |
| 干净依赖仓库构建、默认测试 | 本人反馈通过：新依赖仓库构建成功，默认 17 项测试通过、2 项真实 MySQL 专项测试跳过，生成可执行 JAR；仅记录本机无旧缓存复现，未确认另一台空机器部署 | 本机通过 |
| 真实 MySQL 测试及 JAR 启动读库 | 本人反馈通过：启用 MySQL 时 19 项测试全部通过，Checkstyle 与覆盖率检查通过；JAR 正常启动，health 返回 200/UP，database 返回 200、databaseReachable=true、probe=1，requestId 与响应头一致 | 通过 |
| 前端启动与 Node 故障修复 | 本人明确确认前端启动成功；此前 ChatGPT 内置 Node 加载 Rollup 签名失败，启动命令优先使用 /usr/local/bin 后恢复；首页可访问 | 通过，故障已修复 |
| 浏览器实际前端 API 调用与中文参数 | 本人反馈通过：实际前端客户端经 5173 代理调用 health/database 成功，中文 echo 正确返回；按真实接口响应验收，未将演示登录算作后端认证 | 通过 |
| 400 参数异常 | 本人反馈通过：空值或缺少 message 时返回 400 BAD_REQUEST，页面提示“请求参数不符合要求”，data=null 且有 requestId，响应不泄露堆栈、SQL 或密码 | 通过 |
| 503 数据库异常及恢复 | 本人反馈通过：停库后 database 返回 503 DATABASE_UNAVAILABLE 和“数据库暂时不可用”，health 仍为 200；恢复 MySQL 后 database 恢复 200，错误响应无堆栈或 SQL | 通过 |
| 环境变量端口覆盖与文件连接覆盖 | 本人反馈通过：SERVER_PORT 覆盖为 8081 后可实际读库；清除 DB_* 并使用本地私有配置文件后，在 8081 仍可读库 | 通过 |
| Git 忽略及源码无真实密码 | 本人反馈通过：Git 未跟踪 other/，当时列出的私有配置命中本机忽略规则；应用及示例配置引用 DB_PASSWORD，源码与 PR diff 未包含真实密码或数据库目录；组长随后指出仓库未携带 runtime 规则，本轮补齐仓库规则并在新副本复查，不能将此前本机结果等同换机安全 | 本机反馈通过，仓库规则已补修 |

**本次结论**：本机启动、构建测试、实际读库、前端接口、异常处理与配置覆盖均已由本人反馈通过；另一台空机器部署未确认，组员评审及 PR 收尾不由本表代替

**本人需要能解释**：source 只影响当前终端；health 为什么不能证明数据库可用；前端 5173 的请求如何到达 8080；请求身份为什么不能信任客户端 X-User-Id；H2 测试和真实 MySQL 的区别；application-local.yml 和 DB_PASSWORD 如何避免进入 Git；本轮 AI 完成哪些代码、本人验证及修改哪些内容

**退出**：前端和后端各自终端 Ctrl+C 正常停止；若本轮也不再使用数据库，在项目根目录运行 other/mysql-stop.sh 正常关闭。不要重新执行数据目录初始化，也不需要删除数据库或工具

**官方语法依据**：[Maven 3.9.16 参数](https://maven.apache.org/ref/3.9.16/maven-embedder/cli.html)、[Spring Boot 配置来源及覆盖](https://docs.spring.io/spring-boot/3.5/reference/features/external-config.html)、[Vite 环境变量](https://vite.dev/guide/env-and-mode.html)。实际端口、脚本及模式以本轮读取的项目文件为准
