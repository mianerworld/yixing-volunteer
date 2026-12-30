### Issue #13 用户管理实现与验证

**状态**：从最新 main `1c483832143d0845279c9bf16345c23be296593e` 创建 `feature/issue-13-user-management`，本地实现与 AI 验证完成；已提交推送并创建[PR #60](https://github.com/mianerworld/yixing-volunteer/pull/60)，发布结果见AI记录A-043；人工验收和组员评审待完成，#13保持开放

关联 [接口约定](接口约定.md)、[AI记录A-042](AI交互记录-成员A-Issue13.md)、[脱敏证据](evidence/issue13-user-management-a.json)

#### 功能、权限和一致性

管理员页面入口 `/#/admin/users`，支持用户名或显示名的字面检索、角色/账号状态筛选、分页、显示名编辑、停用、恢复及两类普通角色互转；API模式访问真实后端，demo模式只显示说明

| 操作 | 管理员 | 志愿者/组织 | 服务端条件 |
| --- | --- | --- | --- |
| 查询用户列表 | 允许 | 403 | 仅列出两类普通账号，不返回管理员 |
| 修改显示名 | 允许 | 403 | 仅本人以外的普通账号；1～50字符、裁剪首尾空白、拒绝控制字符及非字符串JSON |
| 停用/恢复 | 允许 | 403 | 目标非ADMIN，携带读取时的expectedStatus，旧状态不匹配409 |
| 角色互转 | 允许 | 403 | 仅VOLUNTEER/ORGANIZATION，携带expectedRole；存在活动、报名、处理/确认服务、审核或活动图片引用关联时409 |
| 授予ADMIN、修改现有ADMIN | 拒绝 | 拒绝 | ADMIN仅由初始化维护流程提供；本接口不支持管理员自改、自停用或管理其他管理员 |
| 修改密码、登录名、联系方式、实名结果或资料 | 不属于本接口 | 拒绝 | 未知JSON字段400；普通资料编辑继续由#14负责，实名走#12接口 |
| 读取证明/归档快照 | 证明沿用#12本人/管理员限制 | 仅本人证明 | 角色归档不提供HTTP列表、详情、导出或公开地址，受控维护者按需要查库 |

列表固定只返回 `id,username,displayName,role,status,verificationStatus`，不含联系方式、密码、学号、证明、令牌版本或归档资料；未登录401、停用403、无效/旧版本会话401

每次服务调用重新核对当前账号ACTIVE、角色和令牌版本；写事务锁管理员和目标账号。停用仅在ACTIVE→DISABLED时递增token_version，重复停用不重复递增；恢复只改ACTIVE，保留实名状态、原因、修订号和角色资料，不重新激活旧令牌；仅显示名变更不撤销会话

角色变更先校验业务关联，再归档当前角色实名资料/审核状态/原因和操作管理员，随后清空两类当前资料、切新角色、清空当前退回原因并设UNSUBMITTED，verification_revision和token_version各递增1；账号状态保持不变。归档、删除、更新同事务，失败全部回滚；同角色请求不重置资料或撤销会话

已有证明文件及元数据保留，快照仅存proofId，不存路径、原文件名或文件内容；证明归属仍是原账号，仍需逐请求鉴权，角色变化不会令证明公开。归档只记录角色互转时的前一版资料，不等同完整实名审批流水

报名/服务写事务使用账号共享锁，角色变更使用账号排他锁；变更事务采用READ_COMMITTED，在取得账号锁后检查最新已提交业务关联；数据库外键继续限制删除，不通过删除报名、服务或活动来实现角色变更。锁行为依据 [MySQL锁定读](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html) 和 [隔离级别](https://dev.mysql.com/doc/refman/8.4/en/innodb-transaction-isolation-levels.html)

页面请求列表前清空旧名单和编辑对象，失败只显示提示，可按原请求页重试；操作中禁止重复提交和切换账号；状态/角色冲突409后清空旧对象，成功后重新读取列表。若写入成功但刷新失败，明确同时提示“操作成功”和“列表读取失败”，不误报写入失败

#### 接口和数据库迁移

以下均以 `/api` 开头，使用现有code/message/data/requestId响应

| 方法与路径 | 请求 | 成功data |
| --- | --- | --- |
| GET `/admin/users` | 可选role、status、keyword；page默认1、pageSize默认20最大100；keyword最长100 | items、page、pageSize、total，按id稳定升序 |
| PATCH `/admin/users/{id}` | displayName和/或status；修改status时必须带expectedStatus | 最新安全账号字段，与列表单项一致 |
| PUT `/admin/users/{id}/role` | role、expectedRole，均只接受两类普通角色 | 最新安全账号字段；成功变更后UNSUBMITTED |

示例停用请求为 `{"status":"DISABLED","expectedStatus":"ACTIVE"}`，恢复为 `{"status":"ACTIVE","expectedStatus":"DISABLED"}`；互转为 `{"role":"ORGANIZATION","expectedRole":"VOLUNTEER"}`。expected字段来自列表原值，不来自令牌或操作者自选身份

新增 [05_user_role_change.sql](../database/05_user_role_change.sql)，为角色变更记录9列、2个账号外键、普通角色且前后不同CHECK约束及按账号/编号查询索引；previous_profile_json保存私有资料快照，维护者应按实名材料同级保护

**空库**：新版 [01_schema.sql](../database/01_schema.sql) 已包含11表82列，仅执行01，演示库按需执行02/03，不再执行04/05

**已有库**：先备份；确认#12的verification_revision列已按04升级，再检查归档表；仅表不存在时执行一次05，禁止重导01/02覆盖业务库。本轮只在随机测试库验证，没有迁移用户原业务库

在仓库根目录，设置MYSQL_ADMIN_CONFIG为维护者私有客户端配置绝对路径、DB_NAME为待升级库名，再执行

```sh
mysql --defaults-file="$MYSQL_ADMIN_CONFIG" --database="$DB_NAME" -e "SHOW TABLES LIKE 'user_role_change'"
```

`mysql`连接指定库，`--defaults-file`必须位于首个选项并读取私有连接配置，`--database`选库，`-e`执行只读检查。表不存在且备份确认完成后，由维护者执行

```sh
mysql --defaults-file="$MYSQL_ADMIN_CONFIG" --database="$DB_NAME" < database/05_user_role_change.sql
```

`<`把迁移SQL送给客户端执行建表，需要维护者DDL权限；日常应用账号保持SELECT/INSERT/UPDATE/DELETE，不能因新增功能授予日常账号DDL或数据库管理权限

#### 启动和复现

沿用 [#11环境与密钥](Issue11-认证实现与验证.md) 及 [#12证明配置与双服务启动](Issue12-实名认证实现与验证.md)，本次没有新增依赖、登录接口或新密钥要求；管理员账号仍由维护者预置，不提供注册ADMIN或无保护演示登录

从仓库根目录构建并启动主服务

```sh
mvn -B -f backend/pom.xml clean verify
java -jar backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar
```

`mvn`使用`-B`非交互模式、`-f`选择主POM；clean清理构建，verify执行测试、Checkstyle、覆盖率与报告检查并打包；`java -jar`运行生成的后端，数据库和JWT等环境变量须已准备

另一个终端启动前端

```sh
cd frontend
VITE_AUTH_MODE=api API_TARGET=http://127.0.0.1:8080 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

`cd`进入前端；VITE_AUTH_MODE启用正式API，API_TARGET指向主服务；npm启动Vite，`--`后传Vite参数，host只监听本机、port指定5173、strictPort在占用时退出。用户管理路径全部走主服务；要测试报名撤销时，按#12额外启动报名JAR、设置同库同JWT和PARTICIPATION_TARGET

真实MySQL复现脚本为 [user_management_http_test.py](../backend/tests/user_management_http_test.py)，预先构建主工程和报名工程JAR，设置以下变量后在仓库根目录运行

```sh
ISSUE13_EVIDENCE_DIR="$PWD/other/runtime/issue13/recheck" ISSUE13_MYSQL="$MYSQL_HOME/bin/mysql" ISSUE13_MYSQL_CONFIG="$PWD/other/runtime/mysql/root.cnf" python3 backend/tests/user_management_http_test.py
```

上述环境变量只传给本次Python进程：EVIDENCE_DIR须尚不存在，用于日志；MYSQL指定客户端绝对路径；MYSQL_CONFIG指定本机维护配置，脚本需要JAVA_HOME和既有MySQL。脚本创建随机yi13_库、CRUD账号、随机JWT及两服务，先模拟已有#12库并执行05，使用正式注册/登录及管理API验证，结束只清理自己创建的资源；不打印口令、令牌或私有配置

#### 实际结果和人工待办

| 项目 | AI实际结果 |
| --- | --- |
| 正式后端 | 46项：44通过、2项原MySQL专项默认跳过；新增8项管理集成回归；Checkstyle0、整体50%门槛及报告存在检查通过 |
| 覆盖率 | 整体行589/627=93.94%，分支264/322=81.99%；users包行119/121=98.35%、分支76/82=92.68%；HTTP未计入JaCoCo |
| 报名工程 | 初版10项通过；发布前合入main的#57后12项全通过、Checkstyle0、原service门槛通过，本Issue未另行修改其业务实现 |
| 前端 | 初版59项；PR #60本次修订后64项全部通过，新增5项查询快照回归；ESLint0，API生产构建通过 |
| MySQL空库 | 实际执行新版01/02/03，11表82列；独立随机库清理 |
| MySQL迁移与业务HTTP | 90项通过；05迁移保留原账号，越权拒绝前后全表快照一致，安全字段、字面检索、分页、注入式输入；通过管理API停用/恢复两类账号、双JAR旧会话403→401，新登录200及实名保留；归档原资料与证明、重新实名与报名；关联业务拒绝；数据库写失败全部回滚；6并发停用1个200、5个409、会话版本只加1 |
| Chrome页面 | 独立测试库再次执行上述HTTP及浏览器账号注册共91项；管理员查询、保存显示名、停用、恢复、确认角色变更、关联业务409清除详情、新角色登录进入尚未提交且字段为空的组织实名页；测试账号已退出 |
| 清理与边界 | 临时库/账号/Java/Vite和浏览器私有fixture均清理，原服务与数据保留；未测Windows、JMeter或B活动发布组合，不冒充学生人工验收或组员批准 |

**学生和组员复核**：

- 用虚构两类账号和维护者提供的管理员登录，按页面完成查询、显示名编辑、停用、恢复；确认ADMIN不在列表、无ADMIN选项，接口同样拒绝普通账号越权
- 保留登录态后停用，调用主服务/报名服务及证明读取应403；恢复后旧令牌401，重新登录按角色授权且实名结果保留
- 无业务账号互转后旧令牌401、新角色UNSUBMITTED且无旧角色资料，重新提交实名；旧审核资料在受控角色归档中可追溯
- 已有活动、报名或服务账号尝试互转应409，核对原业务记录未删除；旧expectedStatus/expectedRole同样409
- C重点复核05迁移、私有快照保护、归档保留策略和业务关联/锁顺序；B/D核对页面与权限范围；四人评审完成前不宣称设计已共同批准

AI工具、失败与修正、人工尚未完成范围及责任记录见A-042；本轮实现没有替代#12等待C补审的待办


发布前整合：已合入最新main `905ceb0`（#57），重新验证主后端、报名后端及90项真实HTTP全部通过；前端与Chrome保留前轮相同页面代码的实测，发布过程见AI记录A-043


#### PR #60 查询条件与分页修订

[成员 B 评论8214275356](https://github.com/mianerworld/yixing-volunteer/pull/60#issuecomment-8214275356)指出输入未提交关键词后翻页，以及写后回读，会使用新关键词和旧页码

现将输入中的filters与已提交条件submitted分开：点击查询、按回车或切换角色/状态筛选时固化当前条件并回到第1页；翻页、刷新、失败重试和三种管理操作后的回读沿用该快照，未提交关键词不改变当前结果归属。查询失败保持空名单与空编辑对象，重试保留该次提交条件；之后再输入的关键词须重新提交才生效

新增回归先在旧实现复现4项失败、原6项通过，修正后用户管理11项及完整前端64项全部通过，ESLint0、API构建通过；本轮为Vue生命周期挂载和模拟API的组件回归，未新增MySQL、Maven、真实浏览器或学生人工验收，历史结果不改写为本轮实测

读取时组长和C已批准4a02644，B提出的本项待本次修订后复核，不代填新提交通过，#13保持开放；详细AI过程见A-044
