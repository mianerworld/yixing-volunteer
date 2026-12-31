### Issue #16 单 JAR 部署说明书

**核心意思**：交付包内一个 `yixing.jar` 同时提供真实API前端、账号、活动、报名和统计；MySQL及上传目录外置，运行不需要Vite、Node、Maven或作者的other目录

**当前范围**：PR #66 已同步 main `f82917e`，包含 #64 活动图片与总结、#65 最终质量配置及最新报名/边界测试修订；本版产包强制执行统一四模块质量门槛，并为同一源码组合重新生成交付包；实际结果与摘要见部署验证记录；Windows 完整产包、另一成员换机、HTTPS、备份恢复及学生人工核验仍须独立执行，#16 保持开放

#### 环境与交付内容

| 项目 | 要求及用途 |
| --- | --- |
| 运行机器 | Java 21、MySQL 8.4、Python 3.10+；初始化使用MySQL命令行客户端；浏览器访问系统 |
| 构建机器 | 额外需要Maven 3.9、Node符合frontend/package.json要求、npm及lockfile依赖；首次联网解析Maven依赖 |
| 应用端口 | 默认127.0.0.1:8080；MySQL默认3306；换机按实际修改，启动日志核对端口 |
| 应用版本 | `release.json`记录基线提交、源码摘要、api模式、全部交付文件SHA-256；开发包明确标记存在未提交源码，不冒充main发布版 |
| yixing.jar | Spring Boot 3.5.16，Java21；原工程源码在交付工程中共同编译，MyBatis-Plus3.5.19；没有原工程的application.properties混入 |
| manage.py | 校验交付文件、生成私有配置、空库初始化、前台启动；只用Python标准库 |
| database/ | 01完整建表、02虚构数据、03核查；04/05仅供旧库升级参考，空库禁止重复执行 |
| config/、data/、logs/ | 部署者运行时创建；不在ZIP中；配置、私有证明、图片及日志不得回传到Git或交付包 |

运行机器不复制作者的数据库文件、Maven缓存、node_modules或私有配置；Windows尚需另一成员实测，不能将路径写法当作验证通过

#### 构建交付包

在仓库根目录执行，命令中示例输出目录必须不存在

```sh
cd frontend
npm ci
cd ..
python3 -B deployment/build.py --output other/runtime/issue16/release-new
```

`cd`切换工作目录；`npm ci`按锁文件安装前端依赖，不改锁文件；`python3`运行Python，`-B`避免产生字节码缓存；`--output`指定新的输出目录，已存在时拒绝覆盖

构建入口执行四个阶段：部署Python回归、#65质量Python回归、统一四模块质量检查、交付工程`clean verify`；统一质量入口内部重新执行账号/业务`clean verify`、前端测试、ESLint及强制`VITE_AUTH_MODE=api`构建，按JaCoCo的PACKAGE LINE计数核对A/B/C/D四模块均至少50%，同时验证覆盖率数据与报告实际存在；任一失败即停止，不生成通过包；阶段日志在build-logs目录，原始质量报告及JSON在core-quality目录，build-result.json同步保存四模块/测试/静态检查摘要

`mvn -B -f 路径 clean verify`中，`-B`为非交互，`-f`选择工程POM，`clean`清理旧产物，`verify`执行编译测试、Checkstyle、JaCoCo及报告存在检查；新增适配器覆盖率门槛独立检查，不代替#15四核心模块结果

Windows在同样的仓库根目录使用`python -B deployment/build.py --output other/runtime/issue16/release-new`，`python`为本机Python入口，其他参数含义相同；构建脚本通过PATH解析`mvn.cmd`和`npm.cmd`的绝对路径，POSIX解析`mvn`和`npm`，参数仍分别传递；无需关闭系统安全设置或授予符号链接权限，只有符号链接专项在确实不支持或无权限时明确显示跳过，其余测试继续执行

成功生成`yixing.zip`、解包目录`yixing/`和`build-result.json`；只把ZIP发给换机组员，构建日志保留在本机供排错；构建入口只按白名单收录文件；源码摘要包含 frontend/index.html、frontend/public 的全部文件、源码、测试和构建配置，包含backend/tests质量与安全回归脚本，构建产物不参与摘要

#### 准备数据库与私有配置

将ZIP解压到长期保存的目录，以下命令在解包后的`yixing/`目录执行；目录路径含空格时加引号

```sh
python3 -B manage.py verify
python3 -B manage.py configure
```

`verify`逐文件核对release.json中的SHA-256；这验证文件一致性，不是签名认证；`configure`交互输入JDBC URL、专用数据库用户名和密码，并生成随机32字节JWT密钥，写入仅属主可读写的`config/runtime.json`，不会打印凭据

部署者先在MySQL创建专用空数据库和专用应用用户；不要以root运行应用，应用账号只需目标库的SELECT/INSERT/UPDATE/DELETE，安装账号另持DDL权限；初始演示只在独立课程演示库执行

供安装者参考的SQL如下，替换占位值后在自己的MySQL会话中执行；真实口令不要放入终端命令参数、截图或共享记录

```sql
CREATE DATABASE yixing_volunteer CHARACTER SET utf8mb4;
CREATE USER 'yixing_app'@'127.0.0.1' IDENTIFIED BY 'REPLACE_LOCALLY';
GRANT SELECT, INSERT, UPDATE, DELETE ON yixing_volunteer.* TO 'yixing_app'@'127.0.0.1';
```

`CREATE DATABASE`建立空库；`CHARACTER SET`设置默认编码；`CREATE USER`中的主机限定为应用实际连接来源，若使用其他部署主机应精确调整；`IDENTIFIED BY`设置本地口令；`GRANT`只授予指定库四类业务读写权限，不授予全局或建表权限

在自己的私有目录准备MySQL安装账号配置文件，例如`/absolute/private/installer.cnf`，权限设为600

```ini
[client]
host=127.0.0.1
port=3306
user=YOUR_INSTALLER_USER
password=REPLACE_LOCALLY
```

`[client]`表示MySQL客户端选项组；host/port为目标MySQL地址，user/password是安装账号；该账号用于本次初始化，不写入应用配置；客户端配置为部署者自己创建，不从作者机器复制

```sh
chmod 600 /absolute/private/installer.cnf
python3 -B manage.py initialize-demo --database yixing_volunteer --defaults-file /absolute/private/installer.cnf
```

`chmod 600`设置仅文件所有者读写；`initialize-demo`先通过安装客户端和应用实际JDBC连接分别只读查询MySQL实例server_uuid及DATABASE()，结果必须完全一致，再检查目标库为空，再导入01与02，并交互设置三角色演示口令；`--database`必须与runtime.json中的JDBC库名一致，`--defaults-file`指定安装者私有配置；脚本将它放在mysql的首个选项位置；mysql不在PATH时追加`--mysql /absolute/path/mysql`，Java不在PATH时追加`--java /absolute/path/java`

**初始化边界**：检查失败不删库、不重置账号；MySQL DDL不是完整事务，导入中途失败应先核对现场，在另一独立空库重试，不向已有业务库重复导入；密码初始化只接受02中六个仍为`!`的虚构账号，失败回滚密码更新，不覆盖已有密码；04/05禁止用于已执行当前01的空库

演示用户名：admin_demo；志愿者vol_a/vol_b/vol_c；组织org_a/org_b；各角色使用安装时自行设置的口令；这些账号的APPROVED实名状态来自虚构SQL样本，不冒充真实材料审核完成

#### 启动、配置、目录与重启

```sh
python3 -B manage.py start
```

`start`校验交付文件及私有配置后调用Java运行JAR，读取包内application.yml和本机runtime.properties；将runtime.json转换为Java properties时转义反斜杠、换行、空格和Unicode；配置不通过命令参数传入口令；前台运行，Ctrl+C停止本次应用，不停止MySQL

浏览器访问[本机入口](http://127.0.0.1:8080/)，三角色均使用正式密码登录；哈希路由由浏览器处理，无需服务端把未知API回退为HTML；公开GET活动、排行榜开放，其余接口仍按身份和业务规则授权；数据库诊断接口要求登录，不作为公开健康检查

| runtime.json键 | 含义及修改规则 |
| --- | --- |
| spring.datasource.url | JDBC连接串；默认强制TLS和上海时区；本机测试若明确无TLS可在隔离环境修改sslMode，远程部署保持TLS并按环境配置证书校验 |
| spring.datasource.username / password | 专用业务账号及其口令；JSON字符串中的反斜杠、双引号按JSON语法转义；配置文件不能公开 |
| security.jwt.secret-base64 | configure生成的随机密钥；升级保留原值，主动更换会使旧令牌失效，不使用仓库测试密钥 |
| server.address / port | 默认仅本机监听；远程演示应明确配置监听地址、防火墙和HTTPS反向代理，不将本机HTTP验收描述为已部署HTTPS |
| verification.proofs.directory | 绝对路径私有证明目录；必须与图片目录互不包含，符号链接也按真实路径核对；不配置静态映射 |
| verification.proofs.max-bytes | 单个证明上限，默认5242880字节；PNG/JPEG由原业务代码解码校验，multipart总请求上限6MB |
| yixing.activity-images.directory | 外置活动图片目录，为#64的YIXING_IMAGE_DIR配置对应属性；含#64上传实现；公开仅限已生效版本或已发布总结引用的图片，未发布图片仍受鉴权保护 |

启动时先规范化两条绝对路径并解析已有祖先的真实路径，拒绝相同、嵌套或符号链接别名；两条路径全部检查通过后才创建缺失目录，POSIX仅新建目录设为700，已有目录必须已为700，否则报错并保留原权限；不会自动chmod既有目录或链接目标；Windows由部署者设置应用账号专用ACL并实测；配置0600，运行时上传文件不放到JAR内部；原位置重启保留数据库、JWT及两类文件目录，不能每次重启重新initialize-demo

需要留存日志时可执行下面命令，应用仍在前台；停止后查看日志不得公开真实个人资料

```sh
python3 -B manage.py start > logs/application.log 2>&1
```

`>`把标准输出写入文件，会覆盖同名旧日志，需保留时先改文件名；`2>&1`把标准错误接到相同输出；错误响应只展示请求编号和业务信息，不把SQL或口令写入共享证据

**备份与升级**：先停止应用写入，由数据库维护者导出完整目标库，备份config/runtime.json、data/proofs及data/activity-images，限制备份访问；数据库与目录应为同一停写时点；升级只替换应用交付文件，保留私有配置和数据，先在副本验证迁移，再切换；恢复必须同时恢复数据库、文件目录和相应配置，不能只替换JAR视为恢复完成

#### 验收与组员换机记录

下表供另一名组员在另一台机器实际执行；AI本机结果另见仓库docs/Issue16-部署验证记录.md，不能复制为换机结论；实际问题需记录修订提交和复测版本

| 验收项 | 具体操作与通过标准 | 换机实际结果 |
| --- | --- | --- |
| 环境与包 | 记录OS、Java/MySQL/Python版本、release.json源码摘要，verify通过 | 待另一成员执行 |
| 空库初始化 | 新建独立空库，initialize-demo成功；再次执行必须拒绝而不改变数据 | 待执行 |
| 同源与三角色 | 只启动一个JAR，无Vite；页面及JS/CSS、/mark.svg、/welcome.png、/trail.svg匿名返回200；三角色正式登录成功 | 待执行 |
| 发布与报名 | org_a新建未来活动→提交→admin_demo批准→匿名可见→vol_a报名成功，人数增加1 | 待执行 |
| 历史确认与看板 | org_b确认样本报名501，记录60分钟；管理员看板总分钟增加60，志愿者时间轴对应增加1条 | 待执行 |
| 权限与隐私 | 志愿者审核账号403；组织确认另一组织服务403；匿名私有证明401，公开响应无学号/联系/证明键 | 待执行 |
| 重启与持久化 | 停止再启动同一包及同一配置；活动、报名、服务记录不变；证明仅授权读取；先在组织活动简介上传图片并保存→审批发布→匿名可读；重启后图片字节不变且仍可匿名读取 | 待执行 |
| 交付一致性 | 与验收包版本一致；不分享config/data/logs/安装账号配置；记录问题、修订及重新验证结果 | 待执行 |

**换机信息**：验证组员、日期、机器环境、包摘要、问题、修订PR、复测结果及真实截图由实际执行者填写；当前均未执行，不代填通过

**AI使用说明**：Codex辅助完成工程整合、脚本、测试和文档，实际失败、修订与本机结果记录在仓库docs/AI交互记录-成员A-Issue16.md；成员A仍须理解、人工核验并承担提交责任

**实现参考**：[Spring Boot 3.5 静态资源](https://docs.spring.io/spring-boot/3.5/reference/web/servlet.html)、[Spring Security 6.5 Java配置](https://docs.spring.io/spring-security/reference/6.5/servlet/configuration/java.html)、[Build Helper增加源码目录](https://www.mojohaus.org/build-helper-maven-plugin/usage.html)

**修订参考**：[Python可执行文件解析](https://docs.python.org/3/library/shutil.html#shutil.which)、[Python子进程](https://docs.python.org/3/library/subprocess.html)、[MySQL server_uuid](https://dev.mysql.com/doc/refman/8.4/en/replication-options-replica.html#sysvar_server_uuid)
