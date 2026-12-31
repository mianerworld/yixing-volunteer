# #24 活动边界补测记录（成员B）

日期：2026-12-31。**自动化补测通过，非作者人工试用未完成，#24继续开放。** 本次不推送GitHub、不创建PR、不合并代码。

## 结论与版本

- 最终轮21个场景全部通过，验收脚本记录781次HTTP请求、56项不变性核对；包含注册、正式登录、真实实名提交/审批和活动操作，并非781个独立用例。服务就绪轮询和重启读取不并入该计数。
- 业务工程clean verify：84项通过、0失败/错误/跳过；包含7项微秒到期边界及首次驳回回归。鉴权工程59项：57通过、2项原条件测试跳过，0失败/错误。Checkstyle与现有覆盖率门槛通过。
- 活动包直属LINE计数400/667=59.97%，≥50%。不累计类级计数、HTTP或其他轮次执行数据。前端无改动，本次未重跑ESLint/Vitest/构建，沿用各自历史记录，不声称新结果。
- 基线main为32aac396fa36c6de886e569ad4c574191a1c4de0；独立分支test/issue24-boundaries。**实测代码包含从PR #68复用的一行首次驳回修复及测试，不是未经修改的main。** 新脚本和源码摘要、实际执行的两个JAR摘要见[最终HTTP证据](evidence/issue24-boundaries/final-http.json)。
- [结构化汇总](evidence/issue24-boundaries/summary.json)、[原始JaCoCo XML](evidence/issue24-boundaries/jacoco.xml)、[完整HTML报告ZIP](evidence/issue24-boundaries/jacoco-report.zip)。

## 独立环境与保护边界

工作树D:\Codex\yixing-issue24-boundaries；原主项目分支未切换。每轮在D:\Codex\yixing-issue24-runs新目录初始化独立MySQL 8.0.46实例，回环端口23624，鉴权24423，业务24424；JDK21.0.9，JVM UTC、数据库会话+08:00。每轮随机yi24_<hex>_test库、独立CRUD应用账号和随机私密配置。只用新库的管理员角色初始化SQL；志愿者和组织的实名均经真实接口，未手工签JWT或把实名状态SQL置为通过。

边界到达仅调整本轮指定活动/版本/申请的时间字段，不修改系统时间，不直接用SQL写EXPIRED状态。到期状态由业务事务提交。精确等号、前后1微秒由JUnit模拟Store时钟验证；HTTP证明锁后跨界，不声称恰好命中同一微秒。

五轮结束均已核对测试库/账号不存在、三个端口关闭；[最终清理](evidence/issue24-boundaries/final-cleanup.json)、[库账号清理核验](evidence/issue24-boundaries/final-database-cleanup.json)。原数据目录、配置及内部日志保存在本机运行目录，不放入公开证据。不得公开private-config.json、数据库文件、凭证、JWT或未脱敏日志。

未运行JMeter，未改任何yixing-issue23-*文件。Muse报告、结果表、原冻结清单和两个模板的五个文件SHA256前后完全一致，见[保护文件摘要](evidence/issue24-boundaries/muse-files-unchanged.json)。这不是对性能原始JTL的再次验收。

## #24用例与实际结果

| 清单 | 本轮实际验证 | 判定与证据 |
| --- | --- | --- |
| B24-01 | 同一图文草稿保存、送审、驳回、原因回显、修改重提、批准；各阶段检查列表、详情及图片公开性；其他组织/主办方/志愿者不能审批 | PASS；final-http cases及checks中B24-01、B24-LEGACY-01 |
| B24-02 | 原容量50、30人申请降35，增至40后审批409、仍待审可驳回；逐条比较全部40条报名的全部7个字段 | PASS；invariants保存40条行值，冲突与驳回后均一致 |
| B24-03A | 恰好35人，第36人报名事务先提交，再审批 | PASS；人数36、余14、审批409，原35条保留 |
| B24-03B | 恰好35人，先批准容量35并确认提交，再放行第36人 | PASS；人数35、余0、报名409 FULL，无新增行/计数 |
| B24-04 | 审批真实阻塞于活动行锁，期间将首次截止移至数据库当前时刻，放行后拒绝，EXPIRED落库、历史可查、移出待审且不公开 | PASS；精确等号/±1微秒另由JUnit验证 |
| B24-05 | 原公开版结束边界、较晚候选结束；锁后跨界拒绝，不用候选延长绕过失效，原生效版/报名保持，历史及待审正确 | PASS；精确时刻另由JUnit验证 |
| B24-06 | 对APPROVED/REJECTED/EXPIRED重复两种决定；错误候选/基线；批准和驳回真实同时等待 | PASS；并发只有一次200、另一次409，最后状态等于实际成功决定，不假定先排队先提交 |
| B24-07 | 截止后、开始前修改标题/地点/富文本介绍并审批；列表与详情换为新版，报名仍CLOSED且拒绝新增，原3条报名完整不变 | PASS |
| B24-08 | 自动multipart真实上传、历史总结保存/回读/公开图片；业务服务停止并重启，同库同图片目录，内容与图片SHA256相同 | 自动部分PASS，非作者人工文件选择和完整页面试用NOT_RUN；见[重启验证](evidence/issue24-boundaries/restart-verification.json) |

35人两种顺序用显式锁阻塞观察+首个HTTP事务完成后放行第二请求控制。先排队不等于先提交。另保留B24-LEGACY-07同时竞争，校验两种合法结果及计数一致性；没有穷举所有调度，也不是性能测试。56项invariants含拒绝写入前后10张相关表摘要及逐条报名核对；不宣称整个数据库所有表均做了同一比较。

## 发现、修正与失败轮

| 轮次 | 实际问题 | 处理与保留 |
| --- | --- | --- |
| 01-main-reproduction | main首次有原因驳回返回500；条件表达式将不存在的公开版Long拆箱，产生NullPointerException | 独立分支复用PR #68的Long.valueOf(candidate.id())一行修复及回归；[原失败](evidence/issue24-boundaries/main-failure-http.json)保留，未更改main或#23基线 |
| 构建失败 | 新增测试文件无末尾换行，Checkstyle拒绝 | 补末尾换行后clean verify通过；本机build-business-checkstyle-failed.log保留 |
| 02-boundaries | 测试错误地把首个行锁等待当作首个审批提交；独立失效事务释放锁后报名可能先完成 | 按实际事务提交顺序控制；[失败记录](evidence/issue24-boundaries/queue-order-test-failure-http.json)保留，不记作产品缺陷 |
| 03-commit-order | 测试只接受EXPIRED错误码；独立事务先提交失效后，外层返回409 ACTIVITY_CONFLICT | 按当前两条合法冲突路径校验，同时坚持EXPIRED落库/历史/待审检查；[失败记录](evidence/issue24-boundaries/error-code-test-failure-http.json)保留 |
| 04-expiry-contract | 总结HTML规范化在段落与图片之间插入换行，测试错误地要求原始输入字节相等 | 明确规范化预期，严格比较保存响应、回读及重启后内容；[失败记录](evidence/issue24-boundaries/canonical-html-test-failure-http.json)保留 |
| 05-canonical-summary | 修正后的完整回归与业务重启检查 | 21/21 PASS，781请求、56不变性检查，清理完成 |

本次唯一业务改动是复用#68已有修复；其余为测试、环境脚本和记录。不要把所有失败轮称为产品缺陷，也不把修复后结果写为main原本通过。

## 可复现入口

使用Windows、完整JDK21及安装好的MySQL8.0客户端/服务端；Maven和现有依赖缓存按本机设置。所有产物放D盘。先确保没有正在执行JMeter，三个专用端口空闲；运行器会再次拒绝活跃JMeter与端口冲突。源码工作树必须包含本次测试与修复。

    $env:JAVA_HOME='D:\IDEA\IntelliJ IDEA Community Edition 2025.2.4\jbr'
    $env:PATH="$env:JAVA_HOME\bin;"+$env:PATH
    $env:TEMP='D:\Codex\yixing-issue24-runs\tmp'; $env:TMP=$env:TEMP
    # 仓库根目录；Maven可用时分别构建两个实际JAR：
    mvn -B -ntp -f backend/pom.xml clean verify
    mvn -B -ntp -f backend/participation/pom.xml clean verify
    # 每次换新的运行目录，不能复用历史证据：
    & 'D:\Codex\frontend-tools\node\node.exe' backend/participation/tests/run_issue24_boundaries.mjs 'D:\Codex\yixing-issue24-runs\next-fresh-run' $env:JAVA_HOME 'C:\Program Files\MySQL\MySQL Server 8.0\bin'

本机实际Maven是IDEA附带maven3，缓存D:\Codex\frontend-tools\maven-cache；实际命令见D:\Codex\yixing-issue24-runs\build.ps1和build-final.ps1。本次没有引入依赖或修改系统环境；复用仓库PR #68、JUnit/Mockito、现有Node标准库和MySQL工具。

## AI与人工验收

OpenAI Codex执行环境建立、测试扩展、故障定位、已知修复复用、构建、HTTP、重启与清理、脱敏证据整理。没有操作浏览器或代填非作者试用；前端ESLint未在本轮执行。成员B本人理解确认、非作者实际选图/完整三角色试用及组员评审须按真实情况填写。#24保持开放。

## 发布前整合复验 · 2026-12-31

用户已授权推送代码和记录、创建PR，#24仍保持开放。上文“不推送/不创建PR”是初轮补测结束时的历史状态。

#68已合入main，本分支同步main 668ccda后，复用的首次驳回修复不再作为本PR新增业务改动。最新main另含#61报名查询handledAt字段，因此重新执行业务clean verify及全套独立HTTP，而不是直接沿用旧组合结果。

复验源码ff35bfd：84项JUnit通过、Checkstyle0、活动包LINE400/667=59.97%；21个场景/781次HTTP/56项不变性核对通过，重启总结和图片一致；新建库账号及23624/24423/24424端口清理完成。鉴权源码未变，沿用本次已构建的正式鉴权JAR。前端及非作者人工试用没有在本轮执行。

[复验汇总](evidence/issue24-boundaries/post-main-sync/summary.json)、[HTTP及源码/JAR摘要](evidence/issue24-boundaries/post-main-sync/acceptance.json)、[清理](evidence/issue24-boundaries/post-main-sync/cleanup.json)、[重启](evidence/issue24-boundaries/post-main-sync/restart-verification.json)、[JaCoCo XML](evidence/issue24-boundaries/post-main-sync/jacoco.xml)、[完整报告](evidence/issue24-boundaries/post-main-sync/jacoco-report.zip)。此前证据、失败轮及时间范围均原样保留。Muse五个保护文件摘要再次核对未变。

评审分工：成员C OrangeTrees-Code主审，检查35人竞争与提交顺序、完整名单保留、到期独立事务、隔离/清理、原始证据与复现口径。仅本次新增PR请求主审，不重复请求#68已完成的评审。

## 实际发布记录

2026-12-31，本分支代码与脱敏记录已推送，创建[PR #70](https://github.com/mianerworld/yixing-volunteer/pull/70)供评审，目标main。手动邀请成员C OrangeTrees-Code主审；仓库CODEOWNERS自动加入组长D mianerworld文档评审。#24经GitHub回读仍OPEN，未合并PR，未代填人工试用。连接器创建时网络失败，检查无重复PR后使用已登录官方GitHub CLI完成；实际发布内容基于1b02d5c，后续本条仅补记发布状态。

## #70 D增量评审修订 · 2026-12-31

针对mianerworld对53111ae的两项意见，本轮只改表述并补离线溯源，不改生产代码、原HTTP/JaCoCo/重启/清理记录，也不重跑MySQL或浏览器。

### 35人有序提交与30人同时竞争分别成立

- B24-03A/03B：恰好35人起点。先观察首个请求确实阻塞于活动行锁，放行并等待其HTTP事务完成，再发送第二个请求。分别证明“第36人先提交后审批”和“容量35先批准后报名”；**不是35人起点的两个请求同时竞争**。
- B24-LEGACY-07：原容量50、30人起点，包含顺序对照及Promise.all同时发出审批与20个报名请求的竞争；原30条报名保持。该同时竞争结果不能移作35人初态的证据。
- 本轮不新增35人同时竞争用例，也不声明已覆盖。若后续要扩展此声明，需独立初态和真实执行证据。非作者页面试用仍待完成。

### 固定Git文件可重建执行字节

独立校验器[verify_issue24_execution_bytes.mjs](../backend/participation/tests/verify_issue24_execution_bytes.mjs)只调用git show、SHA256和本地JSON，不依赖原执行工作树，也不启动服务。固定执行基线ff35bfd7d3a271dd79d9d52cb5db0bcc649959de，UTF-8无BOM、Git blob全LF；逐行转换表见[execution-byte-layout.json](evidence/issue24-boundaries/execution-byte-layout.json)。行号一基、首尾包含：

| 文件 | LF行号 | 其他行 | 总行数 |
| --- | --- | --- | --- |
| issue24_boundaries_test.mjs | 35–51、169–268 | CRLF | 276 |
| run_issue24_boundaries.mjs | 2、45–52 | CRLF | 61 |

| 文件 | Git blob SHA256（当前与执行基线相同） | 按规则重建并匹配原acceptance.json的执行SHA256 |
| --- | --- | --- |
| HTTP脚本 | f826118003e9d028dbdac9e888e7c0afa7ea07ab7d0b62f7148c054bd922a006 | 7a97b639485c5e415b1b7ad2bcdde8aff6c874ce9600c9d243aea5ce925bdac8 |
| 启动器 | bf1ca326c465d6b4a4fdce972f70018139fe73da7149f1f905e8fb04dcbe5889 | d95a5b1d23d0a3800682c4653e52f68c4c3b51366691569b831bcf2224bf4b18 |

[实际重算结果](evidence/issue24-boundaries/execution-byte-verification.json)为PASS：混合换行重建摘要与原归档相同，CRLF归一后与固定Git字节完全一致；全LF/全CRLF均不匹配原执行摘要，证明不能只尝试全文件CRLF。[负例记录](evidence/issue24-boundaries/execution-byte-negative-check.json)将首段CRLF错误改成LF，校验器正确非零退出，原始HTTP未修改。

仓库根目录离线复现：

    node backend/participation/tests/verify_issue24_execution_bytes.mjs

本轮由OpenAI Codex辅助整理D意见、记录精确换行范围并执行正反核验；不代填人工试用，仅向D请求本次增量复审，#24保持开放。
