# Issue #23 接口性能测试与优化记录（成员 B）

状态：活动列表、详情、看板三个接口在 50、100 并发下共六组基线压测与优化后复测均已完成，每组独立判定（P90 ≤ 2000ms 且错误率 < 1%），不跨组平均，六组优化前后均为 PASS。原始 JTL 与失败轮记录由成员 B 本地归档保留；脱敏后的计划、脚本、冻结清单、12 组结果与等价性证据已随本 PR 入库 `docs/evidence/issue23/`（见文末索引）。优化代码已整合到当前 `main` 之上待评审，#23 是否关闭以评审合并后的结项确认为准。

## 瓶颈定位与改法

基线中详情与看板平均为个位数毫秒，瓶颈在活动列表：list-50 平均 368.47ms、P90 388ms；list-100 平均 1081.59ms、P90 1464ms。

在恢复同一数据快照的新 MySQL 8.0.46 实例上执行 `EXPLAIN ANALYZE`：原列表查询先将 10,000 行完整结果（含图文 HTML）放进临时表排序，并逐行执行 10,000 次本人报名状态子查询，之后才按页截取。首次诊断单次 SQL 约 43.6ms → 13.7ms，该数字只是执行计划样本，不是并发压测结果。

改法仅动 `ActivityBrowseStore.rows` 的列表分支（`activityId == null`）：先用窄键派生表按相同筛选与排序（`start_time DESC, id DESC`）分页，只取当前页 20 个活动/生效版本编号，再回表联查图文与本人报名状态，子查询由 10,000 次降至 20 次。详情分支、总数查询、筛选规则、双字段降序、页容量/偏移、公开生效版本、本人状态及权限均不变；不新增缓存、依赖、索引，不改数据库配置。SQL 占位符顺序与参数列表顺序保持一致（志愿者 ID、筛选条件、limit、offset）。

## 等价性与功能验证

- 10 种筛选条件的有序完整返回值逐字段一致（排除动态 `serverTime`）。
- 压测逐组前后 11 张表行数/内容签名均匹配，数据未被改动。
- 优化版本在成员 B 电脑上业务 `clean verify` 62 项全通过，Checkstyle 与既有覆盖率门槛通过。
- 本分支已同步当前 `main`（`379f44d`，含 #66 单 JAR 部署），同步无冲突、生产 SQL 优化未变；整合环境无 JDK，未在本机重跑后端测试（成员 C 已在集成副本独立跑业务 84 项全过、Checkstyle 零违规，见 PR 评审），合并前如需可在有 JDK 21 的环境对 `backend/participation` 再跑一次 `clean verify`。

## 六组前后对照

判定线：P90 ≤ 2000ms 且错误率 < 1%。TPS 以 120 秒测量窗内发起请求数为分子，P90 采用 nearest-rank；超时、非 200 与业务断言失败均计错误。六组错误率与业务断言失败数优化前后均为 0。

| 场景 | 样本数：基线→优化 | 平均ms：基线→优化 | P90ms：基线→优化 | TPS：基线→优化 | 判定 |
| --- | --- | --- | --- | --- | --- |
| list-50 | 10,407 → 17,005 | 368.47 → 145.78 | 388 → 160 | 86.73 → 141.71 | PASS |
| list-100 | 9,324 → 16,880 | 1081.59 → 503.96 | 1464 → 520 | 77.70 → 140.67 | PASS |
| detail-50 | 28,377 → 28,888 | 3.48 → 1.57 | 7 → 3 | 236.48 → 240.73 | PASS |
| detail-100 | 58,535 → 59,122 | 1.84 → 1.23 | 3 → 2 | 487.79 → 492.68 | PASS |
| dashboard-50 | 28,074 → 28,668 | 6.80 → 5.41 | 9 → 7 | 233.95 → 238.90 | PASS |
| dashboard-100 | 56,532 → 57,818 | 7.44 → 5.65 | 10 → 7 | 471.10 → 481.82 | PASS |

列表两组改善最明显（list-100 平均下降约 53%、P90 下降约 64%、TPS 提升约 81%）；详情与看板未改代码，微小波动如实保留，不归因于本次优化。

## 环境与协议（两轮同条件）

- 基线源码 `3de4b977e543aa50e5bedec823bc51c97d05d44d`；优化源码 `f6b9e3394e15f6e2218df3afadc1438fa8bc2b77`，自基线仅增加上述列表 SQL 优化，未混入后来 `main` 的功能改动，因此性能结论只对应这两个精确版本。
- 同一主机（i9-14900HX，24 核/32 线程，约 32GiB 内存）、Java 21.0.9、MySQL 8.0.46、JMeter 5.6.3；鉴权与业务服务各 512MiB 堆、G1GC，Hikari 连接池 5/10，JMeter 1GiB；连接目标与端口不变。
- 合成数据：10,000 个已发布活动、50,000 条报名、25,000 条服务记录、1,051 个账号；两轮恢复同一快照（SHA256 `4b6ff190…d1434e`），协议一致（历史协议 SHA256 `0eaa66ef…c0239`，该旧摘要同时嵌入工具哈希；测量参数摘要与工具摘要的拆分见下兼容流程），七个 JMX/Groovy/统计及启动工具文件字节与基线相同，每组以同一志愿者/组织账号新登录。
- 每组协议：30s 爬坡、60s 预热、120s 测量、15s 尾部、200ms 思考时间、连接/响应超时 3000/10000ms、相同执行顺序、组间冷却不低于 30s。完整 JTL 含预热，指标只按冻结测量窗计算；优化轮 JTL 已由 finalize 逐样本重算并与归档汇总逐字段核对；基线值在 finalize 中沿用归档汇总（基线汇总本身在基线轮已对原始文件核对），传入 `--baseline-results` 时 finalize 逐组重算基线 raw JTL 并断言一致，输出以 `rawBaselineMetricsRecomputed`/`baselineSource` 如实标注，清单哈希核对不代替逐样本重算。
- 优化轮为保留基线日志、JAR 与数据库目录，使用新的物理 MySQL 数据目录与日志/临时目录，同数据库身份、快照、配置与端口；鉴权 JAR 为原件，业务 JAR 另存，部署参数除业务 JAR 路径外完全相同。基线原始证据文件逐组与最终 SHA256 未变。

## 限制

- 两轮均为同机闭环压测、固定账号热点，不是独立压测机或生产用户分布，性能幅度受同机负载、JIT/缓存/温度影响，不外推生产容量。
- 基线只有资源前后快照，无 CPU/连接池等待时间序列、慢查询执行计划时序与 GC 暂停分布，未采集项不作瓶颈臆测；瓶颈结论来自执行计划与对照复测。
- 优化后结果不等于整套系统或人工验收结论。

## 失败记录（保留未删）

- 基线轮两次启动失败后才进入有效六组：09:37 编排脚本因守护进程继承管道句柄卡在启动 MySQL；10:03 因 PowerShell 执行策略拦截 JMeter 启动脚本。两次失败证据与有效轮分开归档，未覆盖。
- 优化轮有一次正式压力请求前的协议预检失败：PowerShell 日期序列化将 `.000Z` 缩为 `Z`，协议摘要不一致被守卫拒绝，该轮数据匹配且服务已停止；随后以 JSON 原文本复制恢复完全相同协议重跑，旧失败目录保留。

## 证据位置与复现

原始证据由成员 B 本地归档（脱敏后方可公开，不含口令、令牌与数据库数据目录）：

- 基线：`D:\Codex\yixing-issue23-prep\results\` 各组目录（raw/measurement JTL、timing、summary），编排与填充版报告在 `D:\Codex\yixing-issue23-prep\claude-run\2026-12-31T02-04-36-471Z\`。
- 优化：`D:\Codex\yixing-issue23-optimization\`（对照报告 `REPORT.md`、12 行完整对照 `results-comparison.csv`、逐组差值 `comparison-summary.json`、执行计划与等价性分析 `analysis\`、各组原始结果 `engine\results\`、编排状态 `campaigns\2026-12-31T03-47-48-669Z\`）。

复现要点：在独立目录恢复同一快照，核对源码/JAR/环境冻结清单后启动实验服务，再运行编排脚本；脚本只允许冻结目标，拒绝数据/工具/协议漂移，每组使用新目录。上述 `D:` 路径只是成员 B 本地归档位置说明，脚本本身不依赖它们：所有路径均可由命令行参数、环境变量或相对证据目录的默认值给出，口令/账号/实验目录只读未入库的本地私有配置（见下「干净副本复现命令」）。

## 仓库内可复核证据索引（脱敏）

以下文件随本 PR 入库于 `docs/evidence/issue23/`，均已做密钥扫描（口令/令牌/JWT/Bearer 模式无命中；令牌在脚本中仅经环境变量或本地私有配置注入，未入库）：

| 文件 | 用途 |
| --- | --- |
| `plans/issue23.jmx`、`plans/assert-response.groovy`、`plans/mark-window.groovy` | JMeter 计划与业务断言/测量窗标记脚本（两轮字节相同） |
| `scripts/perf.mjs`、`scripts/lib.mjs`、`scripts/Launch-JMeter.ps1` | 单组启动/聚合入口：校验冻结清单与协议摘要后拉起 JMeter，令牌经环境变量 `YIXING_PERF_VOLUNTEER_TOKEN`/`YIXING_PERF_ORGANIZATION_TOKEN` 注入 |
| `scripts/run-campaign.mjs`、`scripts/finalize.mjs`、`scripts/regression-refreeze.mjs` | 优化轮六组编排、对照报告生成（从原始 JTL 重算指标）与重新冻结→汇总回归；默认 dry-run/`--check`，路径走参数或相对默认值，登录口令读本地私有配置，未入库 |
| `scripts/lab/lib.mjs` | 脱敏后的本地实验 helper：`sql`/`signatures`/`verifySignatures`；导入不读私有文件，调用时才读未入库的 `campaign.local.json`（或 `YIXING_PERF_LOCAL_CONFIG`），无硬编码路径/库名/账号 |
| `templates/scenarios.csv`、`templates/results.csv` | 六组场景矩阵与 12 行结果模板（`perf.mjs check` 相对证据目录定位校验） |
| `sql/inventory-readonly.sql` | 隔离库只读盘点 SQL（版本/行数/已发布活动数），不写共享或演示库 |
| `config/campaign.template.json`、`config/results.properties` | 协议参数模板（30/60/120/15s、200ms 思考、超时）与 JTL 字段配置；实际 campaign 配置含本地路径与账号 ID，未入库，冻结值见下两份清单 |
| `config/campaign.local.template.json`、`.gitignore` | 本地私有配置模板（全 `REPLACE_ME` 占位）：复制为 `config/campaign.local.json` 后只在本机填真实值，该文件与 `campaigns/`、`*.local.json` 均被忽略、切勿提交 |
| `freeze-baseline.json`、`freeze-optimized.json` | 两轮完整冻结清单：源码 commit、数据快照 SHA256、协议 SHA256、工具哈希、环境与数据规模（历史记录保留当时本地 JAR/Java 绝对路径，仅作溯源，脚本不依赖这些路径；不含口令/令牌） |
| `BASELINE.md` | 基线环境与启动说明 |
| `results/results-comparison.csv` | 12 组测量窗机器可读结果（基线 6 + 优化 6：样本、平均、P90、TPS、错误率、断言失败、判定、证据目录） |
| `results/comparison-summary.json` | 逐组差值与重算核对结论（优化轮逐样本重算；基线沿用归档汇总并如实标注，见下兼容流程；150 个原始证据文件哈希未变；evidencePath 为历史归档位置记录，接收方按 --archive-root 映射） |
| `tool-compatibility.json` | 历史冻结与入库脚本的兼容清单：逐文件历史/当前 SHA256、差异原因（脱敏/参数化改写）、historical-verify 与 refreeze 两条可复验路径 |
| `results/comparability.json` | 两轮可比性核对（工具/JVM/连接池/DB 设置一致，仅业务 JAR 不同；PID 与本地路径已脱敏） |
| `results/original-results-manifest.json` | 基线原始证据 150 个文件的路径与 SHA256 清单，可据此核对索取到的原始文件未被改动 |
| `equivalence/query-parity.mjs`、`equivalence/query-parity.json`、`equivalence/sql-equivalence.json` | 10 组等价性可运行脚本（用例输入在脚本 `cases` 数组）与结果（每组行数与有序全字段 SHA256） |

### 干净副本复现命令（无需数据库/账号/原始 JTL）

在仓库根目录、仅需 Node.js 即可完成自检、聚合核对与等价性/编排的启动确认（后两者默认 dry-run，不连数据库、不发请求）：

```bash
# 1) 自检：场景矩阵/结果模板/全部入口与依赖/本地配置模板占位校验
node docs/evidence/issue23/scripts/perf.mjs check
#    期望：{"status":"PREPARATION_ONLY","refreezeRegression":"REFREEZE_REGRESSION_PASS","selfCheck":"PASS","cases":6,"resultRows":12,...}
#    自检内含回归：合成重新冻结→新结果→finalize 成功汇总，且测量参数不一致被拒绝；
#    也可单独运行 node docs/evidence/issue23/scripts/regression-refreeze.mjs

# 2) 聚合核对：仓库内 results 的 6 组对照与 12 行 CSV 逐项重算差值，并做指标/判定自洽、
#    summary/freeze 绑定、测量参数等价、兼容清单锚定与等价性记录核对
node docs/evidence/issue23/scripts/finalize.mjs --check
#    期望：{"status":"AGGREGATION_CHECK_PASS",...,"csvRows":12,"rawJtlInRepo":false,...}
#    逐样本指标重算需归档的 raw JTL + timing.json，拿到后用：
#    node docs/evidence/issue23/scripts/finalize.mjs --campaign <campaign目录> --out-dir <新目录>

# 3) 等价性启动确认：列出 10 组用例与所需本地材料（不连库）
node docs/evidence/issue23/equivalence/query-parity.mjs
#    期望：{"status":"DRY_RUN","databaseRequests":0,"localConfigFound":false,"requires":[...]}

# 4) 六组编排预检（默认 historical-verify）：实际计算当前/历史工具哈希并报告
#    匹配结论；拿到归档副本后加 --archive-root <归档副本目录> 逐文件核对
#    150 项清单（present/hashMatch/missing/mismatch 计数），不起服务、不发压
node docs/evidence/issue23/scripts/run-campaign.mjs
#    期望：{"status":"DRY_RUN",...,"precheck":{"mode":"historical-verify",
#    "toolCompatibility":{...,"mismatched":["scripts/lib.mjs","scripts/perf.mjs"]},"manifest":{...}}}
#    历史冻结清单保持原哈希；入库 perf.mjs/lib.mjs 因脱敏/参数化与摘要拆分改写
#    与历史哈希不同属预期，当前脚本不再对历史清单断言。重新执行须先重新冻结当前工具：
#    node docs/evidence/issue23/scripts/run-campaign.mjs --mode refreeze --refreeze-out <新冻结.json>
#    再以 --mode refreeze --execute --freeze <新冻结.json> --archive-root <归档副本目录> 正式运行；
#    用历史冻结文件 --execute 会被明确拒绝并给出上述流程。
#    归档路径映射：清单内 D:\Codex\yixing-issue23-prep\... 剥离至
#    yixing-issue23-prep/ 后映射到 --archive-root（该目录应含 claude-run/ 与 results/）。
```

摘要拆分与两条对照路径：历史 `protocolSha256`（`0eaa66ef…`）把测量参数与工具文件哈希混在一起，历史冻结/汇总原值保留不改。重新冻结写出的新冻结改用测量专用摘要 `protocolSha256`（`protocolVersion: measurement-v1`，只含场景/目标、时序、预期夹具、数据规模、目标地址/隔离库/固定账号与归一化运行环境（含连接池与负载机），不含工具哈希），工具身份单独记 `toolSha256`/`toolHashes`，旧值记 `historicalProtocolSha256`。对照校验不再要求两轮旧摘要字符串相等，而是先逐侧把每份 summary 与其对应 freeze 绑定核对（`dataSha256`、基线/执行 commit、`protocolSha256`/`measurementProtocolSha256`/`historicalProtocolSha256`/`toolSha256` 中 summary 实际携带的字段必须与 freeze 一致，历史记录确实没有的字段如实列为缺失不臆造，freeze 自身摘要也从其配置与 `toolHashes` 重算核对），绑定失败即拒绝——两份 summary 彼此一致、两份 freeze 配置等价也不能绕过；summary 的核心身份字段（phase/数据/基线与执行 commit/协议摘要）缺失或为 null 同样拒绝（只有历史记录确实没有的测量/历史/工具摘要可缺），指标与判定还须自洽（TPS/错误率由样本重算、P90/错误判定线、scenarioValid 与 verdict 必须由原始字段推出、测量窗长与账号须为冻结值、样本数不少于并发线程数），篡改 mean/P90/错误数而保留摘要也不能误报 PASS；两份 freeze 缺一不可，只凭两份 summary 摘要字符串相等不接受对照，freeze 的 config/toolHashes 结构不完整（空配置、工具文件增删）同样拒绝，兼容清单的当前哈希锚定仓库实际文件、历史哈希锚定入库历史冻结，篡改清单登记任意哈希对会被拒绝；再从两份冻结配置逐项比对测量参数、要求两份 freeze 的数据快照与基线 commit 一致、影响指标的工具文件（JMeter 计划/Groovy/`results.properties`）未变、其余每个差异工具文件的优化前/后 SHA-256 必须与 `tool-compatibility.json` 登记的历史/当前哈希对精确匹配（只按文件名声明不够，未登记的哈希组合即使重算 `toolSha256` 也拒绝），输出同时保留两份真实摘要与逐侧绑定核对字段；测量参数不一致仍拒绝。`finalize.mjs` 与编排预检共用同一校验入口，逐侧核对同样生效。两条可走通路径：① 同一套当前工具重跑基线与优化两轮（两份冻结均为 measurement-v1、工具哈希一致）；② 新工具优化轮对照历史基线（先重新冻结，再以 `--freeze <新冻结.json>` 运行编排/finalize，按上述参数等价校验）。回归脚本以合成数据覆盖路径②全程、参数不一致负例、summary 摘要/数据与 freeze 错配负例（`compareSummaries` 与 `finalize` 均拒绝）与未登记工具哈希组合负例，并纳入 `perf.mjs check`。

路径①完整步骤（同一当前工具/协议生成兼容基线与优化轮，历史冻结与历史指标不动、新结果写新目录）：

```powershell
# 0) 前置：隔离 lab 恢复同一数据快照、本地私有配置填好（见下），两轮共用同一配置与账号
# 1) 用当前工具分别重新冻结两轮（只写新文件，仓库内历史 freeze-*.json 不改）
node docs/evidence/issue23/scripts/run-campaign.mjs --mode refreeze --freeze docs/evidence/issue23/freeze-baseline.json --refreeze-out <新目录>/freeze-baseline-current.json
node docs/evidence/issue23/scripts/run-campaign.mjs --mode refreeze --freeze docs/evidence/issue23/freeze-optimized.json --refreeze-out <新目录>/freeze-optimized-current.json
#    两份新冻结 protocolVersion 均为 measurement-v1、toolHashes 一致、measurementProtocolSha256 一致。
#    注意：仓库内历史冻结含脱敏本地路径且基线 executionEnabled=false，重新冻结只更新工具/摘要，
#    不能直接执行；执行前须在本地副本中把 repoPath/JAR/快照/JMeter 路径换成本机真实路径
#    （这些路径不进测量摘要），核对 commit/数据/环境无误后把 executionEnabled 明确改为 true，
#    否则 perf run 与编排 --execute 都会以 EXECUTION_DISABLED 拒绝。
# 2) 部署基线 commit 的 JAR 并启动隔离服务，逐组生成基线轮（每组新目录、summary.json 自动生成；
#    令牌经环境变量注入，不入库；六组依次 list-50/list-100/detail-50/detail-100/dashboard-50/dashboard-100）
$env:YIXING_PERF_VOLUNTEER_TOKEN='<志愿者令牌>'; $env:YIXING_PERF_ORGANIZATION_TOKEN='<组织令牌>'
node docs/evidence/issue23/scripts/perf.mjs run --case list-50 --freeze <新目录>/freeze-baseline-current.json --execute --data-restored --deployment-confirmed
#    ……其余五组同理换 --case，组间等冷却；基线 summary 的 protocolSha256 即 measurement-v1 摘要
# 3) 换优化 commit 的 JAR（其余环境不变），跑优化轮编排；--execute 在任何 SQL 核对/服务登录/
#    JMeter 请求之前先做基线可比性预检：测量参数逐项等价、数据/commit 一致、影响指标工具
#    文件未变、六组所选基线 summary 的数据/commit/测量摘要/账号/角色逐一核对，不可比立即停
node docs/evidence/issue23/scripts/run-campaign.mjs --mode refreeze --execute --freeze <新目录>/freeze-optimized-current.json --baseline-freeze <新目录>/freeze-baseline-current.json --baseline-results <基线轮 results 目录> --archive-root <归档副本目录>
# 4) 汇总对照（两份当前冻结传入，输出保留两轮真实摘要）
node docs/evidence/issue23/scripts/finalize.mjs --campaign <优化轮 campaign 目录> --baseline-freeze <新目录>/freeze-baseline-current.json --freeze <新目录>/freeze-optimized-current.json --baseline-results <基线轮 results 目录> --out-dir <新汇总目录>
```

路径②同理只跑优化轮、基线沿用历史归档；两种路径下相同协议的比较要求都不放宽——旧摘要不同只允许经测量参数逐项等价+数据/commit 一致+影响指标工具文件未变+其余差异已声明等价来证明，参数不一致在预检阶段即拒绝，不会跑完一组才发现不可比。dry-run（不带 `--execute`）的 `precheck` 同样报告 `measurementProtocolEqual` 与六组 `baselineSummaries` 核对结果，参数不等时结论明确标 BLOCKER。

真实复测（等价性 `--execute`、六组编排 `--execute`）仍需本地私有材料，缺一不可：① 按冻结清单在独立目录恢复的同一数据快照与隔离 MySQL；② 未入库的本地私有配置——复制 `config/campaign.local.template.json` 为 `config/campaign.local.json`（已被 `.gitignore` 忽略）并填 `MYSQL_EXE`/`DB_*`/`AUTH_BASE_URL`/压测账号与口令/`LAB_DIR`/`DATASET_FREEZE_FILE`，或把私有配置放仓库外并设 `YIXING_PERF_LOCAL_CONFIG`；占位未替换时脚本明确报错拒绝运行；③ 快照冻结时记录的 `dataset-freeze.json`（`tableSignatures`，供逐组签名核对）；④ 冻结的鉴权/业务 JAR、JMeter 与已启动的实验服务；⑤ 基线各组原始结果目录（`--baseline-results` 指定）与原始证据文件（供哈希保护核对）。路径参数：`run-campaign.mjs` 支持 `--root/--engine/--freeze/--baseline-freeze/--baseline-results/--manifest/--out/--local-config/--mode/--archive-root/--refreeze-out`，`finalize.mjs` 支持 `--root/--campaign/--baseline-metrics/--baseline-results/--baseline-freeze/--freeze/--archive-root/--manifest/--out-dir`（`--baseline-results` 指向归档基线组目录时逐组重算基线 raw JTL+timing 并断言与汇总一致，否则输出标注基线沿用归档汇总），`query-parity.mjs` 支持 `--local-config/--output/--signatures-output/--volunteer-id/--detail-id`；默认值均相对证据目录。

### 原始测量证据获取方式

大型原始 JTL（每组 raw/measurement，单文件约 1.7–10.7 MB）不入库，由成员 B 本地归档：基线在 `D:\Codex\yixing-issue23-prep\results\` 六个组目录，优化在 `D:\Codex\yixing-issue23-optimization\engine\results\` 六个组目录（目录名见 `results-comparison.csv` 的 `evidenceDir` 列）。组员复核时向成员 B 索取对应组目录压缩包（团队共享渠道传递），收到后用 `original-results-manifest.json`（基线）与 `comparison-summary.json` 记录的哈希核对完整性；数据快照 SQL、账号口令与令牌属私有材料，不随证据共享，复现时用各自隔离环境与新账号按冻结清单重建。

### 等价性 10 组明细与缺口

`query-parity.mjs` 在同一快照上对原/新 SQL 逐组断言有序完整返回值字节一致（`serverTime` 以固定值替代），覆盖：第一页（已登录，offset 0）、第二页（offset 20）、后续页匿名（limit 100、offset 500）、越界页（offset 10000，0 行）、关键词/地点筛选、无匹配字面 `%`、日期+类别多条件组合（offset 20）、历史区间匿名、单行页（limit 1、offset 1）、未知志愿者空 `mine`。每组输入（where/user/limit/offset）见脚本，结果行数与全字段哈希见 `query-parity.json`，10 组均 PASS、差异为零。

如实说明缺口：现有 10 组未单独构造"同开始时间多行、靠 ID 打破平局"的定向用例——排序键 `start_time DESC, id DESC` 在原/新 SQL 中保持一致且大页（100 行）与多页用例已覆盖有序性，但平局场景没有独立断言记录；类别单独筛选、关键词+类别组合、仅开始/仅结束时间也未单独成组（日期+类别组合已覆盖多条件 AND 的参数顺序）。派生表回表联查的等价性依赖 `activity.id`/`activity_version.id` 主键与 `organization_profile.user_id` 主键的唯一性（联查不增行）；若组织资料出现重复 user_id，原/新分页截取点会不同，当前 schema 以主键排除该情形。等价性在 SQL 层验证，未做 HTTP 层逐字段对照。

## AI 使用说明

基线六组压测由 Muse（Fock）按成员 B 指令编排执行并整理报告；瓶颈定位、优化实现与优化后六组复测由 OpenAI Codex 执行；对照报告生成后由 Fock 核对数字与原始状态一致，并把优化整合到当前 `main` 准备评审。AI 未代填成员 B 的个人理解、人工验收或组员评审结论。
