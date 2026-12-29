### Issue #9 环境与依赖准备

**当前阶段**：工具配置完成，补下载的 Maven 原始 gzip 已通过 SHA-512 及安装文件比对；本人本轮改为授权 AI 联网下载，项目依赖和基础工程已准备并通过本机验证，详见[验证记录](Issue9-验证记录.md)；A-009、A-010 中的未完成描述为当时快照

**检查时间**：2026-12-29，UTC+08:00；关联 [Issue #9](https://github.com/mianerworld/yixing-volunteer/issues/9)，AI 操作记录见 [A-009](AI交互记录-成员A.md)

**本机实际环境**

| 项目 | 读取结果 | 本轮处理 |
| --- | --- | --- |
| 平台 | macOS 14.8.8，arm64，Apple Silicon | 使用 ARM64 的 MySQL 包 |
| Java | Amazon Corretto 21.0.12.1，java 与 javac 均可运行 | 沿用，无需下载另一份 JDK |
| Maven | PATH 与常见 Homebrew 目录未找到，本机无 ~/.m2/repository | 下载 Maven 工具；项目依赖另行准备 |
| MySQL | PATH、/usr/local/mysql* 和常见 Homebrew 目录未找到；无 mysqld 进程，127.0.0.1:3306 未接受连接 | 准备本地独立测试实例，不假设已有数据库可用 |

**原下载清单**

| 文件名 | 官方链接 | 用途 |
| --- | --- | --- |
| apache-maven-3.9.16-bin.tar.gz | [下载 Maven 二进制包](https://dlcdn.apache.org/maven/maven-3/3.9.16/binaries/apache-maven-3.9.16-bin.tar.gz) | Java 项目的依赖解析、编译、测试与打包工具 |
| apache-maven-3.9.16-bin.tar.gz.sha512 | [下载 Maven 校验文件](https://downloads.apache.org/maven/maven-3/3.9.16/binaries/apache-maven-3.9.16-bin.tar.gz.sha512) | 下载后核对压缩包完整性 |
| mysql-8.4.13.1-macos15-arm64.tar.gz | [下载 MySQL ARM64 压缩包](https://dev.mysql.com/get/Downloads/MySQL-8.4/mysql-8.4.13.1-macos15-arm64.tar.gz) | 约 157.7 MB，包含本地 MySQL 服务端及客户端 |

原要求为将文件直接放到项目 other/，不下载源码包、x86_64 包或 MySQL Test Suite；本轮实际收到的文件及校验情况见下文

MySQL 官网在 macOS 下载列表中明确注明“Packages for Sequoia (15) are compatible with Sonoma (14)”，因此上述文件名虽然带 macos15，仍适用于本机 macOS 14；此结论来自本轮 Chrome 中实际显示的官方列表，而非根据文件名猜测

MySQL 下载页面给出的该压缩包 MD5 为 `caf8e9207d6a99585448690cd3802599`，后续用于核对下载内容；[备用下载页](https://dev.mysql.com/downloads/file/?id=562194)中的“No thanks, just start my download”可直接下载，无需注册账号

**工具与项目依赖的区别**

Maven 工具压缩包不包含 Spring Boot、MyBatis-Plus、MySQL JDBC 驱动、JUnit、JaCoCo、Checkstyle 及其传递依赖；现已由 [pom.xml](../backend/pom.xml) 固定版本及依赖关系。此前按本人要求不自动下载，本轮本人明确回复“你自行联网下载”后改为由 AI 下载，依赖位于 other/runtime/maven/repository；没有向本人索要逐个 JAR

**后续由 AI 执行的本地工作**

工具校验、后端基础实现及本机检查已完成；待本人核验并交组员评审。账号注册和登录业务属于 #11，本轮未混入 #9；数据库业务表与 C 的 #25、#26 对齐，不冒充已经完成接口冻结或四人复核

**实际文件检查**

| 收到文件 | 检查结果 |
| --- | --- |
| apache-maven-3.9.16-bin.tar | 10,955,264 字节；确认为未压缩 TAR，含 109 个条目，根目录 apache-maven-3.9.16；安全路径检查和解压后版本自检通过，但不能使用 gzip 包的 SHA-512 判断该 TAR 是否与官方原包完全一致 |
| apache-maven-3.9.16-bin.tar.gz.sha512.txt | 内容为有效的 128 位十六进制 SHA-512 文本，多出的 .txt 后缀不影响读取；对应原始 .tar.gz，不能用于上述已解压 TAR |
| mysql-8.4.13.1-macos15-arm64.tar.gz | 165,361,031 字节，375 个条目；实际 MD5 与官方 caf8e9207d6a99585448690cd3802599 一致；客户端及服务端实际版本输出均为 8.4.13 |

以上表格保留首次收到文件时的状态；本人随后补充 9,278,065 字节的原始 .tar.gz，实际 SHA-512 与校验文本一致，再比对包中 96 个普通文件均与安装目录一致，原始包校验缺口已关闭；TAR、gzip 和校验文件均保留

**本地配置结果**

| 位置 | 实际用途 |
| --- | --- |
| other/tools/apache-maven-3.9.16/ | Maven 二进制工具，mvn --version 成功，使用现有 Corretto JDK 21.0.12.1 |
| other/tools/mysql-8.4.13.1-macos15-arm64/ | MySQL 服务端与客户端，不修改 /usr/local 或系统开机服务 |
| other/dev-env.sh | 当前终端的工具环境与应用数据库环境变量，权限 0600；不修改 ~/.zshrc |
| other/runtime/maven/settings.xml | localRepository 指向 other/runtime/maven/repository，offline=true；MAVEN_ARGS 同时指定此文件及 --offline，避免自动拉取依赖 |
| other/runtime/maven/settings-online.xml | 本人授权联网后生成，使用同一本地仓库并启用下载；本机 Central 握手失败后加入阿里云 HTTPS 镜像，在线/离线配置保持同一镜像 ID，避免离线仓库来源不一致 |
| other/runtime/mysql/my.cnf | 独立数据库配置 |
| other/runtime/mysql/data/ | 数据目录，只初始化一次，本轮未导入 C 的业务表或演示数据 |
| other/runtime/mysql/root.cnf | 本地管理员连接配置，独立随机密码，仅当前用户可读写，0600 |
| other/runtime/mysql/app.cnf | 应用账号连接配置，TCP 与 ssl-mode=REQUIRED，独立随机密码，0600 |
| other/runtime/mysql/app.env | DB_HOST、DB_PORT、DB_NAME、DB_USERNAME、DB_PASSWORD，供本地后端读取，0600 |
| other/mysql-start.sh、other/mysql-stop.sh | 分别后台启动该实例、通过 mysqladmin 正常关闭，权限 0700 |

**实际 MySQL 配置的含义**

- `[mysqld]` 下的选项供服务端读取；basedir 为工具目录，datadir 为数据目录；socket、pid-file、log-error 分别指定本地连接文件、进程号和日志位置
- bind-address=127.0.0.1、port=3306 仅监听本机 TCP；mysqlx=0 关闭额外 X 接口，skip-name-resolve 不对客户端地址做 DNS 解析，skip-log-bin 不为该本地测试实例记录复制用二进制日志
- character-set-server=utf8mb4、collation-server=utf8mb4_0900_ai_ci 设置默认字符集与排序规则；default-time-zone=+08:00 使服务端使用北京时间偏移，不依赖尚未导入的命名时区表
- secure-file-priv 指向独立 files/ 目录；local-infile=0 关闭客户端本地文件导入；innodb-buffer-pool-size=128M、innodb-redo-log-capacity=64M 限定本地测试实例的缓存与重做日志配置
- `[client]` 下的选项供 MySQL 客户端读取；root 使用本地 socket，应用账号使用 127.0.0.1 的 TCP；凭据只保存在 other/ 的私有文件，不通过命令行密码参数传递
- 环境脚本中的 JAVA_HOME、MAVEN_HOME、MYSQL_HOME 指向对应工具目录，PATH 在当前终端优先查找这些工具；MAVEN_ARGS 为 Maven 启动参数，包含离线模式与本地 settings.xml，DB_* 仅为后续应用配置输入

**本机使用命令**

在项目根目录执行以下 source 命令；source 在当前终端载入工具路径和应用连接变量，不会自动启动数据库，也不会影响其他终端

```sh
source other/dev-env.sh
```

以下命令确认 Maven 与所用 Java 版本，不编译工程或下载项目依赖

```sh
mvn --version
```

以下命令以应用账号连接该项目数据库；--defaults-file 必须作为 MySQL 的首个选项，连接信息从本地私有文件读取

```sh
mysql --defaults-file=other/runtime/mysql/app.cnf
```

当前数据库正在运行。需要停止时执行以下脚本，它通过 mysqladmin 请求正常关闭，不删除数据

```sh
other/mysql-stop.sh
```

仅在实例停止后执行以下脚本，以项目配置后台启动，不重新初始化数据库

```sh
other/mysql-start.sh
```

**本轮真实验证**

- Maven 3.9.16 使用 JDK 21.0.12.1 可运行；Maven 配置的 offline=true 已检查，未运行会自动下载依赖的命令
- 初始化后应用账号通过加密 TCP 连接，SELECT 1 返回 1；实际数据库 yixing_volunteer、账号 yixing_app@127.0.0.1、端口 3306、时区 +08:00、字符集 utf8mb4、排序规则 utf8mb4_0900_ai_ci
- 实际正常停止并重新启动一次，数据库和账号仍可用；应用账号权限恰为 SELECT、INSERT、UPDATE、DELETE，读取 mysql.user 和建表均返回 1142，确认未授予系统管理或 DDL 权限
- root.cnf、app.cnf、app.env 权限均为 0600；git check-ignore 确认工具、数据和凭据属于现有 other/ 忽略范围，未改动用户原有 .gitignore
- 首次连接遇到 1045：AI 生成的临时密码配置值缺少正确引用和转义，按官方 option-file 语法修正后通过；未重新初始化数据目录，密码未输出到公开记录
- 这些是工具和数据库环境验证，不是 Spring Boot/MyBatis-Plus/JDBC 联调，不代表 #9、#15 已验收通过

**官方来源**

- [Apache Maven 下载页](https://maven.apache.org/download.cgi)：3.9.16 为页面列出的仍维护的 3.9 系列稳定版本，本项目选用该版本
- [MySQL 8.4 LTS 下载页](https://dev.mysql.com/downloads/mysql/8.4.html)：切换至 macOS 后核对 ARM64 文件与 macOS 14 兼容说明
- [Spring Boot 3.5 系统要求](https://docs.spring.io/spring-boot/3.5/system-requirements.html)：用于核对现有 Java 21 与 Maven 的兼容范围，不表示本轮已经写入最终 Spring Boot 版本
- [MyBatis-Plus 安装说明](https://baomidou.com/getting-started/install/)：后续按实际 Spring Boot 主版本选择对应 starter，不重复引入独立 MyBatis starter
- [Maven 安装](https://maven.apache.org/install.html)及[启动参数配置](https://maven.apache.org/configure.html)：解压工具、配置 PATH，Maven 3.9 起支持 MAVEN_ARGS
- [MySQL 数据目录初始化](https://dev.mysql.com/doc/refman/8.4/en/data-directory-initialization.html)及[选项文件语法](https://dev.mysql.com/doc/refman/8.4/en/option-files.html)：独立初始化、随机临时密码、配置分组及密码引用转义
