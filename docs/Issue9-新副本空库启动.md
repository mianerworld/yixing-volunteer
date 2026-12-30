### Issue #9 新副本与空库启动

**核心意思**：新成员自行安装工具，从源码副本创建空库与应用账号，运行测试，再经 Vite 访问真实数据库诊断接口；不需要作者的 other/、环境脚本、密码或数据库目录

**前提**：Git、Java 21、Maven 3.9.16、运行中的 MySQL 8.4（启用 TLS）、Node 满足 frontend/package.json 的 engines、npm。以下 Shell 示例适用于 Bash/zsh，从本机已安装工具所在 PATH 执行；数据库管理员具有建库、建账号和授权权限

**源码副本**：git clone 下载包含 #9 基础工程和 #11 认证修订的 PR #48 分支到新的 yixing-volunteer-issue9 目录，--branch 选择分支；cd 进入新副本。该目录名应尚不存在，不复制原工作区的 other/ 或私有配置

```sh
git clone --branch feature/issue-11-auth https://github.com/mianerworld/yixing-volunteer.git yixing-volunteer-issue9
cd yixing-volunteer-issue9
```

合并 #48 后新成员应将 --branch 的值改为 main；若要复现 #9 原始验收，使用 #43 的历史提交及其对应文档，不能将旧版测试数量当作本分支结果

#### 建空库、测试及启动

**管理员一次性准备**：MYSQL_HISTFILE=/dev/null 仅对该进程禁用 MySQL 客户端历史记录；mysql --user=root --password 使用本机管理员账号连接，--password 不附值时交互输入管理员密码。此例使用本机默认 socket；管理员名及连接方式按新成员自己的 MySQL 安装配置，不使用作者的 root.cnf

```sh
MYSQL_HISTFILE=/dev/null mysql --user=root --password
```

在 MySQL 提示符中执行以下 SQL，先将占位字符串 REPLACE_WITH_YOUR_LOCAL_RANDOM_PASSWORD 换成自己生成的本地强密码，后续启动使用同一密码。示例要求库和账号尚不存在；若已存在应另取名称或经管理员核对后复用，不覆盖现有库和账号

CREATE DATABASE 创建空库，CHARACTER SET/COLLATE 设置字符集及排序规则；CREATE USER 创建仅用于 127.0.0.1 TCP 连接的应用账号，IDENTIFIED BY 设置其密码；GRANT 只授予该库的读写权限，不授予建表、系统表或管理权限。数据库名中的下划线在 GRANT 的库级模式中用反斜杠转义，以免匹配其他库；反引号界定数据库标识符。EXIT 退出客户端，不关闭 MySQL 服务；这组 SQL 不导入业务表，也不需要 FLUSH PRIVILEGES

```sql
CREATE DATABASE yixing_volunteer CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'yixing_app'@'127.0.0.1' IDENTIFIED BY 'REPLACE_WITH_YOUR_LOCAL_RANDOM_PASSWORD';
GRANT SELECT, INSERT, UPDATE, DELETE ON `yixing\_volunteer`.* TO 'yixing_app'@'127.0.0.1';
EXIT;
```

**终端 A，仍在新副本根目录**：export 向当前终端后续子进程提供配置；unset DB_URL 清除完整 URL 覆盖，保证下面的主机、端口、库名生效。printf 输出提示和换行；IFS= read -r -s DB_PASSWORD 从当前终端读取密码、不回显、不解释反斜杠、不裁剪首尾空白；export DB_PASSWORD 将读到的值提供给 Java。不要将真实密码直接写进命令、仓库或截图

```sh
export DB_HOST=127.0.0.1
export DB_PORT=3306
export DB_NAME=yixing_volunteer
export DB_USERNAME=yixing_app
unset DB_URL
printf 'Application database password: '
IFS= read -r -s DB_PASSWORD
printf '\n'
export DB_PASSWORD
```

先用应用账号验证连接：--protocol=TCP 避免误走 socket；--host/--port/--user 取上面的配置，双引号保留变量值；--password 交互输入同一应用密码；--ssl-mode=REQUIRED 要求加密；位置参数选择库；--execute 读取实际库名、命中的授权账号及 probe=1 后退出。DATABASE() 返回当前库，CURRENT_USER() 返回 MySQL 实际用于授权的账号。新建示例应分别为 yixing_volunteer、yixing_app@127.0.0.1 和 1；这些信息仅在本地核对，不加入公开诊断 API

```sh
mysql --protocol=TCP --host="$DB_HOST" --port="$DB_PORT" --user="$DB_USERNAME" --password --ssl-mode=REQUIRED "$DB_NAME" --execute="SELECT DATABASE() AS db_name, CURRENT_USER() AS db_account, 1 AS probe;"
```

默认构建不依赖真实库：mvn -f 选择 backend/pom.xml；clean 清理该工程 target，不改数据库；verify 执行 Checkstyle、编译、测试、打包、JaCoCo 检查及覆盖率产物存在检查。首次需联网，使用自己的 Maven settings 或默认 Central，不复制作者的绝对路径。RUN_MYSQL_TESTS=false 仅对该次命令生效，当前 #11 修订分支默认结果为 27 项通过、2 项跳过，共 29 项；认证测试强制替换为独立 H2 内存库，写入前检查实际连接，不使用此处配置的 MySQL 账号表

```sh
RUN_MYSQL_TESTS=false mvn -f backend/pom.xml clean verify
```

**先配置 JWT 密钥**：从 #11 起，开启 MySQL 专项测试和启动 JAR 都必须提供 JWT_SECRET_BASE64；test profile 的已知测试密钥不会提供给 mysql profile 或运行中的 JAR。下面从新副本根目录生成独立的 32 字节随机密钥，Base64 编码后写入 Git 忽略目录；umask 077 限制新文件只允许本人访问，子 Shell 结束后不改变终端原 umask，已有密钥文件不覆盖，不输出密钥；source 将文件中的 export 加载到当前终端，后续 Maven/Java 子进程继承。不要复制作者密钥；详细规则见 [#11 安全配置与启动](Issue11-认证实现与验证.md#启动与复现)

```sh
(
  umask 077
  mkdir -p other/runtime/issue11
  if [ ! -e other/runtime/issue11/jwt.env ]; then
    printf 'export JWT_SECRET_BASE64=%s\n' "$(openssl rand -base64 32)" > other/runtime/issue11/jwt.env
  fi
)
source other/runtime/issue11/jwt.env
```

mkdir -p 创建缺失目录；if 的 -e 检查文件是否存在，! 取反；openssl rand -base64 32 生成并编码 32 字节随机数，$(...) 将输出作为 printf 的参数，%s 插入字符串、\n 换行，> 写入新文件；私有文件仅本机使用，不进入 Git。新终端需要重新 source，普通离线构建使用 test 配置而不要求此运行密钥

开启真实 MySQL 专项测试时，使用当前终端配置连接空库和刚加载的 JWT 密钥；应为 29 项通过、无失败、无跳过，其中包括 SQL 错误返回 500 和复制本地示例后环境变量仍生效的回归测试；覆盖率检查方法见[核验说明](Issue9-覆盖率核验.md)

```sh
RUN_MYSQL_TESTS=true mvn -f backend/pom.xml clean verify
```

**空库与业务表边界**：上述 MySQL 专项及 /api/system/database 仅做连接、SELECT 1 和会话配置检查，空库即可通过；注册、登录和 /api/users/me 使用 user_account，必须先由维护者在尚无业务表的目标库执行 [database/01_schema.sql](../database/01_schema.sql)，应用账号保持 CRUD 权限，不授予建表权限。已有业务库先核对结构，禁止重复导入建表或演示数据；表未准备不能将诊断通过写为认证通过

SERVER_PORT=8081 仅覆盖本次进程的后端端口，避免与 C 的默认 8080 冲突；java -jar 启动本次构建的 JAR，保持终端运行。这里从仓库根目录运行，不要求任何 application-local.yml 文件

```sh
SERVER_PORT=8081 java -jar backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar
```

#### 前端代理、凭据规则与并行边界

**终端 B**：进入该新副本的 frontend/，不载入终端 A 的数据库环境。npm ci 按 lockfile 安装依赖，不改 lockfile；VITE_AUTH_MODE=demo 保留本轮演示页面入口，API_TARGET 明确将 /api 指向 #9 的 8081。npm run dev 启动 Vite，-- 后参数传给 Vite；--host 只允许本机访问，--port 选 15174，--strictPort 防止占用时自动换端口

```sh
cd yixing-volunteer-issue9/frontend
npm ci
VITE_AUTH_MODE=demo API_TARGET=http://127.0.0.1:8081 npm run dev -- --host 127.0.0.1 --port 15174 --strictPort
```

以上 cd 假定终端 B 位于 clone 时的父目录；若在新副本根目录则只执行 cd frontend。本机若 command -v node 显示 ChatGPT Resources，应先使用已安装的通用 Node；当前作者 Mac 的启动前缀为 PATH="/usr/local/bin:$PATH"，仅对该次命令有效，其他机器按自己的工具位置配置，不修改应用签名

**终端 C**：curl -i 发送 HTTP 请求并显示状态、响应头与正文；访问 Vite 的 15174，而非直接访问 JAR，验证真实代理链路

```sh
curl -i http://127.0.0.1:15174/api/system/database
```

**通过**：HTTP 200、code=OK、data.databaseReachable=true、data.probe=1，正文 requestId 与响应头 X-Request-Id 一致。浏览器打开 http://127.0.0.1:15174 后，可按[人工验收指南](Issue9-人工验收指南.md)调用实际前端 system.js；演示登录不算真实认证，业务模块路由仍由相应任务实现

**新副本凭据检查**：在新副本根目录执行。git -c core.excludesFile=/dev/null 禁用个人全局忽略文件；check-ignore -v 显示规则文件、行号、规则及命中路径，--no-index 即使路径被跟踪也检查规则。四个路径无需实际存在，不读取凭据；git ls-files 只检查已跟踪文件

```sh
git -c core.excludesFile=/dev/null check-ignore -v --no-index -- other/runtime/mysql/app.env other/runtime/mysql/root.cnf other/runtime/mysql/app.cnf other/runtime/issue9-configcheck/application-local.yml
git ls-files -- other/runtime/
```

**通过**：四个路径都由仓库根 .gitignore 的 /other/runtime/ 命中；第二条无输出。backend/application-local.yml 另由已有 application-local.yml 规则保护；仍须检查源码与 PR diff 无真实密码，不能只查忽略规则

**复用 C 的库与并行运行**：以下是显式配置映射，不导入或改写 C 的业务模块

| 项目 | C 独立服务 | #9 基础工程 |
| --- | --- | --- |
| 库名 | DB_NAME，默认 yixing | DB_NAME，默认 yixing_volunteer；复用时显式设为同一个库 |
| 应用用户名 | DB_USER | DB_USERNAME；复用 C 的账号时设置 DB_USERNAME="$DB_USER" |
| 主机、端口、密码 | DB_HOST、DB_PORT、DB_PASSWORD | 同名变量，使用同一库的实际配置 |
| 后端端口 | 默认 8080，可用 SERVER_PORT 指定 | 单独运行可用 8080；与 C 并行时设为 8081 |
| 前端代理 | API_TARGET 指向 C 的实际端口 | API_TARGET 指向 #9 的实际端口 |

若当前终端已经为 C 设置了 DB_USER、DB_PASSWORD、DB_HOST 和 DB_PORT，以下 export 明确选择 C 的 yixing 库，并把其账号映射到 #9 的变量；unset DB_URL 避免旧 URL 覆盖。若 C 实际库名不是 yixing，必须把示例值改成那个库名

**已有本地文件时先核对**：新版 application-local.example.yml 使用 DB_URL、DB_HOST、DB_PORT、DB_NAME、DB_USERNAME 占位符，不再写死 URL/用户名。若使用旧版复制的 application-local.yml，先将 datasource.url 与 username 更新为新版占位符，或暂时移走旧文件；仅设置 DB_NAME/DB_USERNAME 不能改变旧文件里写死的值。切库后用上面的 SELECT DATABASE(), CURRENT_USER() 核对实际库与授权账号；客户端查询只证明该客户端连接，JAR 的导入配置也必须按上述规则核对，不能只看 SELECT 1 成功就判断联调目标正确

```sh
export DB_NAME=yixing
export DB_USERNAME="$DB_USER"
unset DB_URL
```

启动 #9 仍用上面的 SERVER_PORT=8081 命令；当前 #11 分支必须加载上面的 JWT_SECRET_BASE64；C 独立服务的 JWT_SECRET 不是同一配置，不能直接替代，也不能据此认定两套认证已联调。每个 Vite 实例的 /api 只指向一个 JAR；并行查看两套服务时，用两个前端进程、不同 Vite 端口和各自 API_TARGET，不将两套服务路由自动拼接。同机端口已被占用时选另一个空闲端口，并同步修改 SERVER_PORT、API_TARGET 和验收 URL

**退出与结果边界**：在本次 Vite 和 JAR 终端分别 Ctrl+C，仅停止对应进程；不关闭已有 MySQL、不删除数据库。新副本验证可以复用已安装工具及 Maven/npm 缓存，不等于在另一台完全空机器部署；本轮实测结果另记在[验证记录](Issue9-验证记录.md)，人工反馈仍与 AI 实测分开记录

**官方依据**：[MySQL 创建账号与授权](https://dev.mysql.com/doc/refman/8.4/en/creating-accounts.html)、[数据库级授权模式](https://dev.mysql.com/doc/refman/8.4/en/grant.html)、[Spring Boot 配置覆盖](https://docs.spring.io/spring-boot/3.5/reference/features/external-config.html)
