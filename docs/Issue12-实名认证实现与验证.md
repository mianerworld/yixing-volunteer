### Issue #12 实名认证实现与验证

**状态**：从最新 main `d553291` 创建 `feature/issue-12-verification`，已发布 [PR #56](https://github.com/mianerworld/yixing-volunteer/pull/56)，本轮修正成员 B 与组长两项前端意见，#12 保持开放，学生本人理解与组员复核仍待完成

**实现范围**：两类账号的提交、待审锁定、退回原因、修改重提、批准及已批准资料变更后重新待审；组织证明私有上传/读取；本人及管理员页面；正式登录令牌与既有报名服务的衔接

关联 [接口约定](接口约定.md)、[AI 记录 A-037](AI交互记录-成员A-Issue12.md)、[实际验证结果](evidence/issue12-verification-a.json)

#### 规则与接口

- 注册仍只创建账号，UNSUBMITTED 不自动生成角色资料
- 志愿者提交姓名、学号，均为去除首尾空白后1～100字符；组织提交组织名1～200、负责人1～100字符，以及本人上传的 PROOF 编号；拒绝控制字符、角色字段混用及额外 JSON 字段
- 姓名/学号和组织字段在服务端按当前数据库角色选择，不接受请求指定本人账号或角色
- 提交先锁本人账号，检查 ACTIVE、角色、令牌版本、非 PENDING 及当前 revision；写资料并原子进入 PENDING、清空原因、递增修订号
- 管理员必须读取最新资料后携带 revision 审核，只能审核 ACTIVE 且 PENDING 的账号；退回原因1～500字符；旧修订、重复决定返回409，不将新提交误当旧资料批准
- 通过后资料变更重新进入 PENDING，报名等受限业务逐请求检查数据库状态；不会清除已有报名或服务记录
- 本期保存最新实名资料和退回原因，未增加独立的实名审核历史表；审批流水与资料历史如需扩展，须另行与 C 确认，不能将活动审核历史当实名历史

下表路径均以 `/api` 开头，JSON 使用既有 code/message/data/requestId 响应，文件成功直接返回内容

| 方法与路径 | 权限与行为 |
| --- | --- |
| GET `/users/me/verification` | 本人非管理员，返回角色资料、verificationStatus、rejectionReason、revision |
| POST `/users/me/verification` | 本人提交；志愿者传 revision/realName/studentNumber，组织传 revision/organizationName/leaderName/proofId；201返回最新资料 |
| GET `/admin/verifications` | 管理员分页；status默认PENDING，role可选VOLUNTEER/ORGANIZATION，page默认1、pageSize默认20最大100；列表不含证明或实名字段 |
| GET `/admin/users/{id}/verification` | 管理员读取该账号实名资料及修订号 |
| PATCH `/admin/users/{id}/verification` | 管理员传 revision、decision=APPROVED/REJECTED、reason，返回最新资料 |
| POST `/files/proofs` | ACTIVE组织上传multipart字段file，201仅返回proofId，无原名、路径或公开URL |
| GET `/files/proofs/{id}` | 本人或管理员；只允许PROOF，未引用证明也不会匿名公开 |

证明只支持真实可解码、MIME一致的 JPEG/PNG，不接受 PDF、SVG、HTML、伪装图片、活动图片或他组织证明；像素上限1600万，重新编码去除原始附加内容；应用上限须显式配置为1～5242880字节，且multipart单文件硬上限5MiB

UUID随机命名、先排他创建、防原名路径穿越与覆盖；元数据写入失败时事务回调清理文件；POSIX平台文件权限为0600，Windows依赖部署者提供私有目录ACL；证明目录与公开静态文件及活动图片目录分离，不得加入静态映射

读取设置 no-store、nosniff、attachment和服务端生成文件名；页面通过携带Bearer的客户端取得Blob，切换资料或卸载时释放URL，晚到响应不能回填旧证明；不将私有证明地址直接用作匿名图片地址

#### 数据库升级与本机启动

空库仅执行更新后的 [01_schema.sql](../database/01_schema.sql)，其中已包含 `verification_revision BIGINT NOT NULL DEFAULT 0`

已有库先备份并检查列，再由维护者执行一次 [04_verification_revision.sql](../database/04_verification_revision.sql)，不要重新导入01/02，不要在空库建表后再重复执行04；本轮未对用户原业务库执行迁移

使用维护者的本机私有配置，先设置 MYSQL_ADMIN_CONFIG 为该配置的绝对路径、DB_NAME 为待升级数据库名，再运行检查

```sh
mysql --defaults-file="$MYSQL_ADMIN_CONFIG" --database="$DB_NAME" -e "SHOW COLUMNS FROM user_account LIKE 'verification_revision'"
```

`mysql` 使用指定连接配置读取目标库元数据；`--defaults-file` 必须放在首个选项，`--database` 选择目标库，`-e` 执行后面的只读SQL；没有返回该列时，经备份确认后才执行迁移

```sh
mysql --defaults-file="$MYSQL_ADMIN_CONFIG" --database="$DB_NAME" < database/04_verification_revision.sql
```

此命令用输入重定向执行一次ALTER，账号需要相应DDL权限；日常应用账号只需CRUD，不应为运行服务授予DDL权限

在现有 #11 的 Java21/Maven/MySQL、DB_* 及 JWT_SECRET_BASE64 环境基础上，增加证明配置并启动正式工程

```sh
export PROOF_STORAGE_DIR="$PWD/other/runtime/issue12/dev-proofs"
export PROOF_MAX_BYTES=5242880
mvn -B -f backend/pom.xml clean verify
java -jar backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar
```

`export` 将配置传给子进程；PROOF_STORAGE_DIR须为绝对、私有、持久目录，示例仅用于本机开发；PROOF_MAX_BYTES为允许的最大字节数，示例5MiB，缺目录/缺上限/相对目录或超出支持范围时上传503；Maven的`-B`关闭交互、`-f`选择POM，clean清除旧构建产物，verify执行测试、静态检查和报告门槛；`java -jar`启动构建出的后端

**本轮不重新生成或覆盖已有JWT密钥**，沿用[#11密钥配置](Issue11-认证实现与验证.md)，服务重启后仍需使用同一持久证明目录与数据库；应用不会自动建表

只验证实名功能时，前端指向正式后端即可

```sh
cd frontend
VITE_AUTH_MODE=api API_TARGET=http://127.0.0.1:8080 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

`cd`进入前端目录；VITE_AUTH_MODE选择真实API，API_TARGET指定认证/实名服务；npm启动Vite，`--`后参数传给Vite，`--host`仅监听本机，`--port`指定端口，`--strictPort`防占用时静默换端口

角色入口为 `/#/volunteer/profile`、`/#/organization/profile` 和 `/#/admin/verification`；个人/组织中心本轮仅完成实名区域，普通资料编辑仍属 #14

**正式报名联调**：既有报名服务保持独立JAR，本轮以同一份 JWT_SECRET_BASE64 验证正式令牌的HS256、issuer=yixing、audience=yixing-web、iat/exp/nbf及ver，再适配内部tokenVersion；设置该变量即启用正式适配，不能混用participation-demo登录；原JWT_SECRET演示模式仅用于原隔离演示流程

报名服务使用同一数据库，沿用自己的DB_USER变量，正式工程使用DB_USERNAME；两者密码和数据库需一致，服务端口例如8081

```sh
mvn -B -f backend/participation/pom.xml clean verify
SERVER_PORT=8081 java -jar backend/participation/target/participation-0.1.0.jar
```

第一行构建并验证报名工程，第二行只为该进程指定8081，启动其JAR；两个后端需在不同终端运行

联调前端时增加可选的 PARTICIPATION_TARGET

```sh
VITE_AUTH_MODE=api API_TARGET=http://127.0.0.1:8080 PARTICIPATION_TARGET=http://127.0.0.1:8081 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

该命令在frontend目录执行；PARTICIPATION_TARGET将participation、activities、registrations及users/me/registrations路由到报名服务，auth、users/me、实名及证明仍走正式工程；不设置时全部仍走API_TARGET；这是开发代理衔接，未将两个工程打成单JAR，最终部署整合继续由后续工作完成

**发布端边界**：本次起点main尚无#18创建活动API；本轮另在忽略目录将#46 `db87116`与同一身份适配组合验证，但未把该分支代码引入当前产品源码；合并#46时需保留其公开查询规则并合并身份配置，再复验正式组织发布，不能用占位页或额外伪接口代替

#### 实际验证与人工验收

| 项目 | 本轮实际结果 |
| --- | --- |
| 正式工程默认clean verify | 38项，36通过、2项原MySQL专项按默认条件跳过；新增9项实名/文件/配置测试通过，Checkstyle0、覆盖率及报告存在门槛通过 |
| 正式工程覆盖率 | 见JSON中的实际分子分母；最终版本行469/505=92.87%、分支188/240=78.33%，实名包行223/247=90.28%；不把HTTP执行数据混入JaCoCo |
| 报名工程 | 10项全部通过，其中新增2项正式令牌适配测试，Checkstyle0、原service覆盖率门槛通过 |
| 前端 | 初版49项；本次评审修订后53项全部通过，ESLint0、API生产构建通过；新增真实Vite代理11个URL与状态/角色/页码切换失败及重试回归 |
| 真实MySQL8.4.13 | 旧版01建表和02虚构数据→04迁移，原账号身份/状态保持、修订号补0；随机库/CRUD账号、UTC JVM双JAR，54项HTTP检查通过；两类完整状态流转、拒绝请求原数据保持、证明隔离、MIME与超限、SQL失败磁盘回滚、停用403/恢复旧会话401；6请求并发1个201、5个409且修订只加1 |
| 发布端隔离组合 | #46 db87116加当前身份适配，22项后端测试通过；57项真实HTTP检查通过，组织发布在未实名403→通过201→重提403；是组合验证，不代表#46已合入main |
| Chrome实际页面 | 虚构管理员鉴权证明加载24px、退回组织；组织查看原因、修改重提且待审禁用；管理员看到新资料并批准，组织刷新显示已通过并可进入报名名单；志愿者页面仅姓名学号且待审禁用；证明复用HTTP上传，不冒充浏览器选文件上传 |
| 清理与边界 | 各轮随机库/账号/JAR/Vite及临时私有凭证已清理，原服务和原数据保留；未在Windows运行、未进行JMeter或学生人工验收 |

HTTP可复现脚本为 [verification_http_test.py](../backend/tests/verification_http_test.py)，仅创建并清理以yi12_开头的随机库/账号，不初始化用户原库；使用本机MySQL管理配置创建隔离资源，测试服务仅给CRUD账号；脚本不打印口令和令牌

先构建上述两份JAR，设置 ISSUE12_EVIDENCE_DIR 为尚不存在的结果目录、ISSUE12_MYSQL 为mysql可执行文件绝对路径、ISSUE12_MYSQL_CONFIG 为本机管理配置绝对路径，并提供JAVA_HOME，再运行

```sh
python3 backend/tests/verification_http_test.py
```

Python脚本会建立随机隔离库、运行真实注册/登录/审核和报名HTTP验证，结束后清理自己创建的库/账号和进程，保留脱敏结果及虚构图片；不额外下载依赖，构建及已有工具链需先准备

**学生本人及组员仍需手动核验**：

- 用虚构资料注册两类账号；志愿者填写姓名学号，组织通过文件选择器上传JPEG/PNG后提交；确认PENDING不可覆盖
- 管理员分别退回并填写原因；本人查看原因、修改重提；管理员读取最新修订后批准；刷新本人页面显示APPROVED
- 两种普通账号直接调用管理接口应403且原数据不变；证明匿名401、其他普通账号403、本人/管理员可读，响应及公开页面无证明路径和核验资料
- 前端选文件超限/格式提示和首次上传需实际操作补测；服务器重启后再验证证明读取；本轮没有将HTTP/组件测试或原#19重启结果当作这两项人工通过
- 在正式身份组合下复核报名及#46合并后的发布；解释修订号、事务回滚、只读证明与公开活动图片的差别；完成组员评审后再判断#12是否可关闭


#### PR #56 评审修订

- [成员 B：代理查询字符串边界](https://github.com/mianerworld/yixing-volunteer/pull/56#discussion_r5093869800)：代理正则将 `?` 纳入路径结束边界；带分页/状态的本人报名、活动根路径查询进入报名服务，实名和相似前缀路径仍进入认证服务
- [组长：筛选失败保留旧审批资料](https://github.com/mianerworld/yixing-volunteer/pull/56#discussion_r5093879352)：请求开始即清空旧列表、详情和退回原因；失败保持空结果与提示，刷新重试沿用本次请求页码；审批函数额外要求当前详情为 PENDING
- 新增测试先在旧实现复现4项失败，修正后完整53项通过；真实Vite代理使用两个仅本机临时标记服务，11个HTTP请求验证服务归属与完整查询字符串，不代替真实数据库/业务接口联调或学生浏览器人工验收
- 本轮未修改后端或迁移，未重新运行Maven、MySQL及业务浏览器专项；此前结果保留为前轮实测
- 后续与 B 组合分支整合仍需统一JWT版本字段与代理配置命名，保留活动公开GET、活动图片、组织活动及管理员活动审核路由；本PR不提前引入尚未合入main的B代码，等待组员复核
