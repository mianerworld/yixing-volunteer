# #18 验收对照与边界验证（成员 B）

结项资料整理入口：[#18 结项验收记录（用户修订稿）](Issue18-结项验收记录-成员B.md)。保留用户历史声明并注明来源；AI/原稿证据复核与实际页面操作分表，未能追溯的执行记录待补；下文保留各轮验证及成员 B 的历史完成确认。本文档提交不执行 Issue 关闭，#18 继续开放。

核对日期：2026-12-31。依据 [Issue #18 当前正文](https://github.com/mianerworld/yixing-volunteer/issues/18) 的七项验收标准逐项核对。基线为最新 `main` 的 `3de4b977e543aa50e5bedec823bc51c97d05d44d`（#64 已合入）；独立分支 `test/issue-18-main-acceptance` 在该基线上增加边界测试及一处首次驳回修复。HTTP 结果不是“未经修改的 main 全部通过”。Issue 继续开放；成员 B 于 2026-12-31 确认人工页面试用和组员验收已完成（执行人明细未在此记录），自动化结果与人工结论分开列示。

## 本轮结论与证据

- 业务后端 `clean verify`：68 项，全部通过，Checkstyle 0 违规、现有覆盖率门槛通过；其中新增 5 项时间边界测试及 1 项首次驳回回归。活动包 JaCoCo 行覆盖率 400/668 = 59.88%，仅为单元测试覆盖率，不是全部分支或业务验收率。
- A 后端 `clean verify`（本轮 #68 复审）：59 项，57 通过、2 项可选 MySQL 测试跳过；Checkstyle、JaCoCo、打包和现有门槛通过。跳过项未记作通过。
- 独立真实 MySQL + 正式账号 HTTP：12 组场景，555 次请求，36 项持久化/人数等不变量检查通过。请求数包含正式注册、登录、实名认证准备以及预期的 400/403/404/409，不应把这些业务拒绝算成异常失败率。
- 本轮没有启动前端或操作浏览器，没有重新执行前端测试，自动化轮次本身未开展人工验收（人工页面试用与组员验收已由成员 B 于 2026-12-31 确认完成）、未做 JMeter 压测、MySQL 8.4 或单 JAR 部署验证。既有浏览器记录保留为其当时版本的历史证据。
- 脱敏证据：[最终 HTTP 原始结果](evidence/issue18-main-acceptance/http.json)、[构建及新增用例汇总](evidence/issue18-main-acceptance/build-summary.json)、[JaCoCo CSV](evidence/issue18-main-acceptance/jacoco.csv)、[数据库/用户清理核对](evidence/issue18-main-acceptance/database-cleanup.json)、[服务清理核对](evidence/issue18-main-acceptance/cleanup.json)。HTTP 结果含实际执行 JAR、相关源码和脚本 SHA-256，区分基线提交与本地修复。

## #68 复验溯源补充 · 2026-12-31

针对 mianerworld 对 `bbc43f2` 的最新复审，已独立重算执行脚本与 Git 文件的摘要，确认差异仅为同一 UTF-8 无 BOM 文件的混合换行。实际执行工作树中，第 **109–115 行**（一基行号）使用 LF，其余 152 行使用 CRLF，共 159 行；Git blob 使用 LF。因此只尝试全 LF 或全 CRLF 都不能得到归档的执行字节摘要。

| 对象 | SHA-256 |
| --- | --- |
| 提交 bbc43f2 中脚本的 Git blob（LF） | `ac08059a0e0c3ce038bc1285d8811010e89baf5416945509cecc3f7d400c3e28` |
| 按上述规则重建的执行字节（混合换行） | `9f4b30bf09618a2f43193525cac638c6e5f9a5af72ff0628b6376e82eef20502` |
| 原 http.json 中的执行摘要 | `9f4b30bf09618a2f43193525cac638c6e5f9a5af72ff0628b6376e82eef20502` |
| 将重建字节中的 CRLF 归一为 LF | `ac08059a0e0c3ce038bc1285d8811010e89baf5416945509cecc3f7d400c3e28` |

[独立校验脚本](../backend/participation/tests/verify_issue18_evidence_hash.mjs) 直接读取固定提交 `bbc43f2d8aba5f1248be7e768dcbc2b499bf0641` 的 Git blob，核对 UTF-8 字节往返及无 BOM、按一基行号重建换行、比较原报告完整摘要，再将 CRLF 归一为 LF 并逐字节比较源码。校验不依赖检出机器的 core.autocrlf 设置或工作区换行。结果见 [哈希复核 JSON](evidence/issue18-main-acceptance/source-hash-verification.json)，`result=PASS`、`normalizedContentEqual=true`。

在仓库根目录执行（Node 和 Git 在 PATH 中，需包含上述历史提交）：

```powershell
node --check backend/participation/tests/verify_issue18_evidence_hash.mjs
node backend/participation/tests/verify_issue18_evidence_hash.mjs
```

本轮只补充可复核的溯源脚本和说明，原业务代码、实际验收脚本及 http.json 均未修改，没有把旧执行摘要替换为提交文件摘要。字节转换已证实源码内容一致，因此未重跑 MySQL HTTP，12 组/555 次结果继续注明为上一轮实际执行证据，也未新增浏览器或人工验收结论。Codex 辅助独立核验并记录转换方式；#18 保持开放，本轮仅请求 mianerworld 复审。

## #68 评审修订 · 2026-12-31

针对 mianerworld 的两条原讨论及 OrangeTrees-Code 对相同问题的复核，基于 PR 提交 `5c9f97bc1b8f6f0295dee43bcea6123e1446ac51` 做局部修订，不更改活动业务实现：

- I18-08 在任何到期时间 SQL 调整前，断言首次送审响应 `expiresAt` 等于初始报名截止，并从新申请关联其候选版本回读原始 `expires_at` 与 `registration_deadline`，按北京时间和六位微秒与输入值比较。随后才运行原到期夹具；409、EXPIRED 落库、首次仍不公开、重复审批和历史检查均保留。归档不变量记录响应与落库原值及校验顺序。
- 整套复现最低要求更正为 JDK 21，说明账号后端的版本要求；示例使用本机实际 JBR/OpenJDK 21.0.9 路径并增加 `java -version` 核对。
- 本轮两后端重新执行 clean verify：业务 68 项通过，账号 57 项通过/2 项条件跳过；Checkstyle 0、覆盖率门槛通过。HTTP 及清理结果见当前归档，本轮不新增浏览器或人工验收结论。人工完成确认沿用 PR 已有记录，执行人明细、实际执行版本及逐项结果仍需组员补齐，#18 保持开放。

## 七项验收对照

下表“通过”仅指本轮自动化范围；人工列按成员 B 2026-12-31 的确认填写为已完成，不能因代码合入或 AI 验证直接勾选 Issue，#18 保持开放待组员评审本 PR 后再定。

| Issue 原验收项 | 实际验证与对应脚本场景 | 自动化结果 | 人工验收 |
| --- | --- | --- | --- |
| 1. 已认证组织保存草稿并主动送审；首次通过前不公开；管理员审批；有原因驳回后可重提 | I18-01：真实组织注册及实名通过后建稿；未实名组织 403、公开详情 404、普通志愿者审批 403、空驳回原因 400；首次带原因驳回 200 后复制、修改、重提、批准并公开 | 通过；发现首次驳回 500 后已修复，见下节 | 已完成（成员 B 2026-12-31 确认） |
| 2. 非法时段、截止、名额禁止保存 | I18-02：新建与草稿保存分别拒绝结束早于开始、截止晚于开始及非正名额；3 人已报时容量改 2 返回 409；比较十张相关表的持久化快照 | 通过；拒绝后内容不变 | 已完成（成员 B 2026-12-31 确认） |
| 3. 归属、唯一待审、复审隔离、通过只换版本、保留报名；已有报名不能改起止 | I18-03：其他组织 403，第二份草稿/重复送审/冻结候选保存 409；待审与驳回仍读原版，通过换指针且活动 ID、3 条报名和人数不变；I18-04/05 及 I18-12 补时间保护与微秒精度 | 通过 | 已完成（成员 B 2026-12-31 确认） |
| 4. 独立初态：3 人已报，09:00–11:00，仅开始改 09:30 | I18-04：新建并发布独立活动、真实 3 人报名，复制草稿后只提交 startTime；409 且明确“已有报名，不能修改活动开始或结束时间”；回读仍 09:00–11:00、3 人 | 通过；十表快照及原报名行哈希一致 | 已完成（成员 B 2026-12-31 确认） |
| 5. 另起相同初态：仅结束改 11:30 | I18-05：另一场新活动按相同流程准备，唯一变更为 endTime；409 同样提示，回读仍 09:00–11:00、3 人 | 通过；独立于开始时间用例，十表快照及原报名行哈希一致 | 已完成（成员 B 2026-12-31 确认） |
| 6. 报名与审批同活动行锁；50/30 申请 35，40 人时 409、最新 40/余 10，仍待审可驳回 | I18-06 精确业务夹具；I18-07 分别覆盖先审批、先报名、一次同时竞争；核对 registered_count、报名行数、去重人数、生效容量及原 30 条报名行 | 通过；具体结果见并发表 | 已完成（成员 B 2026-12-31 确认） |
| 7. 北京时间、首次截止/原版结束/候选结束失效、历史保留、重复/旧版本/失效审批 409 | I18-08/09/10/11；首次送审先断言响应 expiresAt、回读原始 expires_at 和候选报名截止均等于初始截止，再调整到期夹具；复审 expiresAt 对应原版结束；真实 HTTP 导致 EXPIRED 落库，后续 409 仍保留失效历史及原指针；ActivityExpiryBoundaryTest 单独覆盖等号与微秒前后 | 通过；网络用例验证到期后，精确等号由单元测试验证 | 已完成（成员 B 2026-12-31 确认） |

### 本轮发现并修复：首次申请驳回返回 500

首次发布尚无生效版本，`event.effectiveVersionId()` 为 null。`decide` 的条件表达式另一分支为 primitive `long`，Java 会将 null 自动拆箱，导致 NPE，且事务回滚，合法驳回无法完成。

本轮先用真实 HTTP 发现 500，再新增 `rejectingFirstApplicationReturnsNoEffectiveVersion`：修复前单独运行确实因 `Long.longValue()` 抛空指针失败。随后仅将通过分支显式装箱为 `Long.valueOf(candidate.id())`，保留驳回结果的 null；未改变角色、审核和发布规则。完整业务构建以及新库 I18-01 的“驳回→修改→重提→批准”均通过。记录 [最初失败的脱敏 HTTP 结果](evidence/issue18-main-acceptance/initial-http-failure.json) 和构建汇总中的 red/green 结果，不隐藏首次失败。

### 名额及并发实际结果

每个顺序均使用新活动：原名额 50、已有 30 条报名、候选名额 35、待新增 20 个不同账号。四列人数按“缓存已报/报名行/去重人数/生效容量”排列。

| 场景 | 审批状态 | 新增成功 | 四列人数 | 原报名 |
| --- | --- | --- | --- | --- |
| 先审批，再并发报名 | 200 | 5 | 35/35/35/35 | 原 30 条未改 |
| 先并发报名，再审批 | 409 CAPACITY_CONFLICT，仍待审 | 20 | 50/50/50/50 | 原 30 条未改 |
| 同时竞争（本次调度结果） | 409 CAPACITY_CONFLICT，仍待审 | 20 | 50/50/50/50 | 原 30 条未改 |
| 审批前已由 30 增至 40 | 409，返回已报 40、原版余 10；之后可驳回 | 已增加 10 | 40/40/40/50 | 保留 |

同时竞争只证明本次运行；两种确定先后顺序另行覆盖。最多 20 个报名请求与 1 个审批同时进行，是功能一致性验证，不是 #23 的 50/100 并发性能结果，也没有得出吞吐量达标结论。

## 环境、夹具与证据边界

- MySQL Community **8.0.46**，独立进程、独立全新 datadir，端口 23618；正式账号服务 24219、业务服务 24218，全部只绑定 127.0.0.1。两 JAR 使用同一新库及共享随机密钥，未启用 `participation-demo`，未手签 JWT。
- JVM 强制 UTC，SQL 会话北京时间 +08:00，时间比较使用 `SELECT NOW(6)`，响应回读 +08:00，验证服务端时间语义不依赖 JVM 默认北京时区。MySQL 8.4 未测。
- 管理员由真实注册账号经一次隔离初始化 SQL 赋角色，再用真实登录接口取得令牌；两组织与 50 位志愿者通过 A 的真实实名提交/审批接口取得认证，未用 SQL 伪造实名状态或档案。未实名组织作为拒绝用例。
- 到期夹具只调整本次随机测试库内指定活动、版本和申请的时间字段；候选仍较晚结束等场景据此到达边界。**从未用 SQL 将申请状态改为 EXPIRED**，失效通过真实接口的业务事务提交。精确等号用真实 ActivityExpiry + mocked Store 的 JUnit 断言，HTTP 只能证明到达或超过数据库边界，不声称网络请求恰好命中同一微秒。
- 失败持久化检查比较十表内容哈希，不输出账号、证明文件内容、密码哈希或令牌。活动/版本 ID 为纯测试数据；公开 JSON 仅保留方法、路径、状态和不变量。哈希检查不是数据库全量备份，也不是锁实现的形式化证明。
- 每轮都创建随机命名测试库及 CRUD 用户；结束前删除该库与用户并查询确认不存在，关闭本轮启动的进程并核对三端口关闭。保留 D 盘运行日志、失败结果及 datadir 供追溯，未递归删除旧目录、未连接或修改原项目库。

## 本机复现

在仓库根目录 PowerShell 执行；需要 JDK 21、Maven、Node（支持内置 fetch/FormData）、MySQL 8.0+ Windows 二进制。没有新增依赖；Maven 首次取包需按本机网络配置。账号后端 `backend/pom.xml` 的 `java.version` 为 21，因此整套流程最低使用 JDK 21。本机示例路径中的 `jbr` 实测为 JBR/OpenJDK 21.0.9；`MySQL bin` 与工具路径按实际安装替换。

```powershell
$env:JAVA_HOME='D:\IDEA\IntelliJ IDEA Community Edition 2025.2.4\jbr' # 本机 JDK 21.0.9
& "$env:JAVA_HOME\bin\java.exe" -version
$mvn='D:\IDEA\IntelliJ IDEA Community Edition 2025.2.4\plugins\maven\lib\maven3\bin\mvn.cmd'
& $mvn -B -ntp '-Dmaven.repo.local=D:\Codex\frontend-tools\maven-cache' -f backend/pom.xml clean verify
& $mvn -B -ntp '-Dmaven.repo.local=D:\Codex\frontend-tools\maven-cache' -f backend/participation/pom.xml clean verify
& 'D:\Codex\frontend-tools\node\node.exe' backend/participation/tests/run_issue18_acceptance.mjs `
  'D:\Codex\yixing-issue18-acceptance-fresh-run' $env:JAVA_HOME `
  'C:\Program Files\MySQL\MySQL Server 8.0\bin'
```

每次换用全新的 D 盘运行目录；有 data 或 private-config.json 时脚本拒绝复用。脚本拒绝端口占用及检测到正在运行的 JMeter，生成随机凭证并只保存在私有运行目录，不复制/提交 private-config.json、数据库文件、证明文件或服务日志。脚本退出 0 且 acceptance.json 为 PASS、cleanup.json 无错误，才算该轮完成；失败轮应保留并调查，不能覆盖成通过。中断机器或强制结束启动脚本可能无法执行 finally，需按其 run-owner.json/pids.json 核对并恢复本轮资源。

脚本入口：[独立环境与清理](../backend/participation/tests/run_issue18_acceptance.mjs)、[数据库准备/清理](../backend/participation/tests/issue18_acceptance_environment.mjs)、[HTTP 验收](../backend/participation/tests/issue18_acceptance_test.mjs)。JUnit 入口：[等号边界](../backend/participation/src/test/java/cn/yixing/participation/activity/ActivityExpiryBoundaryTest.java) 与 [首次驳回回归](../backend/participation/src/test/java/cn/yixing/participation/activity/ActivityServiceTest.java)。

## 人工完成情况（保持 #18 开放）

| 待办 | 实际操作及留证要求 | 状态 | 执行人/日期 |
| --- | --- | --- | --- |
| 正式账号三角色试用 | 组员从登录、实名完成后的组织建稿开始，首次送审/带原因驳回/修改重提/管理员批准；检查未通过前不公开 | 已完成 | 成员 B 于 2026-12-31 确认，执行人明细未记录 |
| 修改复审与已有报名 | 页面看见原版、候选版、最新人数和原因；待审/驳回保持原版，通过后页面刷新与“我的报名”均保留 ID/报名 | 已完成 | 成员 B 于 2026-12-31 确认，执行人明细未记录 |
| 七项验收逐项确认 | 分别试非法输入、跨组织、重复送审、3 人仅改开始、独立 3 人仅改结束；对照本表并记录实际提示；人数和到期场景可由上述自动化夹具辅助，仍需理解和确认结果 | 已完成 | 成员 B 于 2026-12-31 确认，执行人明细未记录 |
| AI 产物人工理解与核验 | 成员 B 能说明空指针原因、同活动行锁、过期独立事务与原版保留规则，组员记录发现的问题；不能用 AI 测试替代 | 已完成 | 成员 B 于 2026-12-31 确认，执行人明细未记录 |

## 开发与 AI 使用记录

工具为 Codex：重新核对 #18 与 main，整理验收边界、编写 5 项到期单测和独立 HTTP/环境脚本，定位首次驳回空拆箱并作一行修复，归档脱敏证据及本表。没有引入依赖或更换技术方案，复用现有 Spring 事务、JDBC、JUnit/Mockito、正式账号接口和 C 的报名实现。

工具实际执行：两后端 clean verify；修复前单项回归出现 NPE；修复后业务 clean verify 与全新 MySQL 完整验收通过；最终可复现脚本再次执行以记录源码/JAR 哈希及清理结果。编写首轮新增测试曾因末尾换行触发 Checkstyle，补全后重跑通过；启动脚本初版把被信号终止误判为未停止，已修正判定并以端口/库用户查询复核。人工页面试用与组员验收已由成员 B 于 2026-12-31 确认完成；本记录不代填执行人明细或组员签字。
