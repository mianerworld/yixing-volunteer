### Issue #16 本机部署验证与换机待办

**当前范围**：PR #66 已同步 main `f82917e`（含 #65、#61 及后续主干修订），本轮已重新产包并完成普通/优化模式整包复验，结果与摘要见下文最新记录；Windows 实机、另一成员换机、HTTPS、备份恢复与学生人工核验仍待执行，#16 不关闭

**历史记录规则**：以下各轮保留当时基线和结果，“当时尚未合并”只描述对应历史时点，不作为当前状态

#### 最新：同步最终质量配置后的整包复验（2026-12-31，main f82917e）

对应 B 复审 [6568972376](https://github.com/mianerworld/yixing-volunteer/pull/66#pullrequestreview-6568972376) 与 C 后续复核，main f82917e 已含 #65（33d5cca）、#61、#67及后续主干边界修订，合并提交65ae3cc；本节结果均为本轮实际执行，不复用旧43次请求记录

| 检查 | 本轮实际结果 |
| --- | --- |
| 产包入口 | 部署Python、质量Python、统一四模块质量、交付verify四阶段均退出0；统一质量内部账号/业务clean verify、前端测试、ESLint及API构建五项均退出0；成功生成新ZIP |
| 账号/业务/前端/交付 | 账号59项：57通过、2原条件跳过；业务84项全过；前端125项全过；交付10项全过；三个Java工程Checkstyle0违规、ESLint0错误0警告，原看板>500kB提示保留 |
| 四模块PACKAGE LINE | A 545/579=94.13%，B 400/667=59.97%，C 108/157=68.79%，D 114/121=94.21%，均≥50%；C包含本分支独立开发本人入口，因此不沿用主干旧153行分母；无重复叠加CLASS计数或HTTP覆盖率 |
| Python回归 | 部署8项、质量9项，共17项全过，含普通/优化解释器64个子进程场景；质量脚本及测试现纳入交付源码摘要 |
| 实际新ZIP正常轮 | 解压至含空格路径，空库初始化、三角色正式密码登录、同JAR页面/JS/CSS/根资源、发布审批报名、历史确认、看板及时间轴、受控图片与证明、重启回读等43次HTTP通过，passed=true/cleaned=true |
| 实际新ZIP优化轮 | PYTHONOPTIMIZE=1独立重跑43次HTTP通过，重启5项均实际执行，公开活动图及私有证明字节不变；看板210→270、时间轴+60/+1，记录保持 |
| 故障负例 | 同包优化模式临时wrapper提供错误的证明预期值，实际重启请求执行后失败，39次HTTP后退出1、passed=false/cleaned=true；未改应用文件或DB，不误报通过 |
| 同名库双实例 | 使用当前JAR的实际JDBC探针，与安装连接核对server_uuid+DATABASE()；两个真实MySQL实例同名库被导入前拒绝，安装端仍0表、运行端6账号摘要不变；临时实例及配置清理 |
| 资源与原文件 | SQL核对yi16/yi16m临时库及账号均0；6份原文件与.gitignore暂存内容逐字节一致；仅本次指定文件提交，不提交other、ZIP或真实凭据 |
| 仍未完成 | 另一成员换机、Windows完整实机产包、对外HTTPS、备份恢复、学生本人理解与手工核验仍待执行；不把本机夹具当作上述验收，不关闭#16 |

**新包与版本**：本机包为 `other/runtime/issue16/pr66-main-sync/release/yixing.zip`，未提交Git；构建时HEAD是65ae3cc，构建入口/说明书修改尚未提交，release.json如实保留该baseCommit和未提交源码标识，以本轮源码摘要对应之后的修订提交，不改写旧包元数据

- 交付源码SHA-256：`1c486698fa3537c8a5bb373c7c22b866f2d4ab252eee01460161ef4300083e53`
- 统一质量源码SHA-256：`3ac18829a5b2c5c9c740c4fd7b4097fd5b790dc0939f854a7a95f4829a67bff4`，范围与交付摘要不同，包含质量测试输入但不含部署包/部署说明，不要求两值相同
- JAR SHA-256：`d7f3def022f2bc8c117a9aea07e641b81b5ad5b77a083c6f655d400e32e26048`
- ZIP SHA-256：`1c0f356caf392295a0f24b1943d2f21ce19522f59495f814850aecc405e2267c`

**本轮脱敏证据**：[构建与质量摘要](evidence/issue16-pr66-main-build-a.json)、[完整质量JSON](evidence/issue16-pr66-main-quality-a.json)、[质量报告](evidence/issue16-pr66-main-quality-report.html)、[普通运行](evidence/issue16-pr66-main-normal-a.json)、[优化运行](evidence/issue16-pr66-main-optimized-a.json)、[故障负例](evidence/issue16-pr66-main-negative-a.json)、[双实例错配](evidence/issue16-pr66-main-database-mismatch-a.json)

**文档一致性**：README、部署说明当前范围、ADR当前实现段和本记录尾部交接动作均明确#64/#65已同步；旧版本结果按历史轮保留；修订4398fb3已推送，[逐项回复](https://github.com/mianerworld/yixing-volunteer/pull/66#issuecomment-8246420620)和PR正文已回读一致；组长D已基于4398fb3批准（6571084712），B/C仍在新组合待复核列表；这是本轮发布时状态快照，不代填后续新提交批准，原讨论未由作者代为解决

#### 历史：PR #66 首轮评审修订复测（2026-12-31，基线3de4b97）

当时同步main `3de4b97`（含#64），合并提交 `b6feb1a`；当时#65仍open，旧轮未验证其最终配置；当前已同步，见本文件最新范围

| 检查 | 实际结果 |
| --- | --- |
| 7项意见 | 修订Windows平台入口、链接测试条件跳过、Vite输入摘要、存储权限无副作用、实例身份比对、优化模式显式验证、3个前端根静态资源白名单 |
| 完整构建 | 7步退出0；账号55项中53通过/2原条件跳过，业务62、交付10、前端118通过；三Java工程Checkstyle0违规，ESLint0错误0警告；原看板>500kB提示保留 |
| Python | 8项通过；4种解释器模式共24个子进程场景（4正常、20故障），失败正确退出，脚本无可优化assert |
| 实际ZIP运行 | 普通与PYTHONOPTIMIZE=1各43次HTTP通过，均空库配置/初始化/三角色正式登录，含匿名首页及实际JS/CSS和mark.svg/welcome.png/trail.svg |
| 业务与重启 | 发布审批报名，历史501确认60分钟，看板210→270、时间轴+60分钟/+1人次；重启后SQL统计不变、活动人数1、看板和时间轴一致，私有证明授权回读字节不变；公开活动图片从草稿匿名401到批准后匿名200，重启后字节不变 |
| 优化模式整包负例 | 临时夹具故意提供错误的证明预期值，真实重启后证明请求仍执行，39次请求后校验失败，退出1且passed=false/cleaned=true，未错误写入通过 |
| 实例错配负例 | 两个真实MySQL8.4实例同名库，安装端空库、运行端6个未设置口令样本；导入前比较server_uuid/DATABASE()拒绝，安装端前后0表，运行端账号摘要不变；使用本轮JAR，清理通过 |
| 历史失败保留 | 第一包普通模式重启38次后URLError，优化模式43通过；修订为等待旧端口关闭后重启并重新完整产包；双实例夹具首次因关闭TLS导致认证失败，恢复TLS REQUIRED后完成真正错配复测，不将首次失败记为通过 |
| 数据与凭据 | 临时库/用户/服务已由测试清理，生成私有配置和上传目录删除；ZIP仅白名单，未包含真实凭据、配置、数据库文件、上传材料或工具缓存 |
| 该轮未执行项（历史） | 当时未同步#65；当前已同步并完成新包本机复验；Windows真实完整产包、另一成员换机、HTTPS、备份恢复和学生本人核验仍待完成 |

**实际版本**：构建时HEAD为b6feb1a且修订源码未提交，release.json如实标记未提交源码；用下列摘要映射本轮修订，不将旧包baseCommit改写为后续提交

- 源码SHA-256：`84a8cda0a16d90df88c0d027cc1fd5b83fb5038a11bf1426099276425a6a8db5`
- JAR SHA-256：`ef116e337355b1de10c302adc42079f387c81bf61ff63510ffc0bf38895e4a8c`
- ZIP SHA-256：`104520094b5b35f7cf88547138c373abea74772d1291d507972428cd7c023e45`
- 本机包：`other/runtime/issue16/pr66-revision/release-v2/yixing.zip`，未提交Git；可交接给另一成员按说明执行换机，但当前未交接/验收

**脱敏证据**：[构建](evidence/issue16-pr66-build-a.json)、[普通运行](evidence/issue16-pr66-normal-a.json)、[优化运行](evidence/issue16-pr66-optimized-a.json)、[优化故障](evidence/issue16-pr66-negative-a.json)、[双实例错配](evidence/issue16-pr66-database-mismatch-a.json)

**评审复核**：已读取C新增旧提交复审6568852692，无新增问题；修订提交4d7bf27已推送，7项原讨论均逐项回复，[复测汇总](https://github.com/mianerworld/yixing-volunteer/pull/66#issuecomment-8240999134)已发布；REST确认D mianerworld、C OrangeTrees-Code、B jiaxinwei39-a11y均已重新请求评审，正文已更新为本轮结果；未代为解决讨论、未代填批准，PR和#16仍open

#### 原始包历史结果


**发布状态**：实现提交`2da045f`已推送至`feature/issue-16-deployment`并创建[PR #66](https://github.com/mianerworld/yixing-volunteer/pull/66)，可评审；已邀请D主审及B/C专项，未代填批准或关闭#16

**最初开发轮历史结论**：从当时main `4cbb3f413bbc057669d82eda147d331c09e13752` 创建`feature/issue-16-deployment`；已实现同源单JAR、正式认证、外置目录、交付白名单、空库初始化及前台启动；初次真实ZIP部署通过36次HTTP请求和一次应用重启；最终修订版本复测结果见后附证据

**最初开发轮的历史限制**：该轮基线没有#64公开活动图片/总结及#65最终质量配置；这些代码现已同步，本轮重新产包复验，不再作为代码未合入的当前待办；另一组员换机、Windows实际运行、HTTPS入口、备份恢复实操及学生人工理解核验仍待实际执行，#16保持开放

#### 验证环境与版本对应

| 项目 | 本机实际值 |
| --- | --- |
| 系统 | macOS 14.8.8 arm64 |
| Java | Amazon Corretto 21.0.12.1 |
| Maven | 3.9.16；新build-helper3.6.1通过本轮联网settings副本解析，原离线settings未改 |
| Node / Python | Node 24.22.2（/usr/local/bin/node）；Python 3.15.0 |
| MySQL | 8.4.13；随机独立yi16库与专用业务账号，仅授SELECT/INSERT/UPDATE/DELETE；初始化另用本机安装账号 |
| 数据 | 01完整空库结构+02虚构账号活动；三角色口令通过初始化私有管道设置，正式密码登录，不是演示令牌 |
| 交付物 | other/runtime/issue16/release-final/yixing.zip；解包运行，网页/静态资源/API由同一进程同一端口提供；版本与文件摘要见release.json |
| 临时路径 | 验证包解压到含空格的runtime with space目录；配置为600，证明/图片目录外置并独立 |
| 数据与密钥 | 实际验证连接使用sslMode=REQUIRED；JWT随机生成，重启保留；未写入公开材料 |

源码指纹包括实际复用源码、测试、构建与管理脚本、POM、前端锁文件/配置、SQL及部署说明书；报告baseCommit是创建分支时的main，不冒充后续提交；开发包会如实标记未提交源码，最终交付时应以合并后的同一源码重新产包

#### 实际检查范围

| 检查 | 初次完整修复后实测 | 结论与边界 |
| --- | --- | --- |
| 账号工程clean verify | 55项：53通过、2项原有条件MySQL测试跳过；Checkstyle、JaCoCo及产物存在门槛通过 | 本轮没有#65新增的4项Mockito，不借用其测试数量 |
| 业务工程clean verify | 48项通过，Checkstyle及既有service/activity覆盖率门槛通过 | 没有降低原门槛，不等于本轮已含#65统计包门槛 |
| 前端 | 99项通过；ESLint零错误/警告；api模式构建成功 | 原有约526kB看板分块提示保留，不声称已做性能优化 |
| 交付整合 | 6项JUnit通过；账号与业务身份兼容、停用/旧版本拒绝、两种Advice、API错误与目录真实路径分离 | 新增安全适配类各50% LINE门槛及JaCoCo产物检查通过；不是将整个交付包覆盖率假报为50% |
| 空库与正式口令 | 实际导入01+02，三角色六个虚构账号设置私有口令；重复initialize-demo拒绝 | 04/05不重复执行，不回写已有业务库 |
| 同包与登录 | 页面、JS/CSS200；管理员、志愿者、两组织正式密码登录并查询本人 | 仅一个JAR，无Vite代理；预置APPROVED来自02样本，不冒充完整实名审批 |
| 发布审批及报名 | 新建活动→提交→管理员批准→匿名可见→志愿者报名；人数0→1 | 未跳过业务接口直接造发布状态 |
| 历史确认与统计 | 归属组织为501确认60分钟；全站210→270分钟；本人时间轴增加60分钟及1人次 | 符合最新需求样例；活动确认与记录更新经真实MySQL执行 |
| 安全与隐私 | 志愿者停用账号403、组织确认另一组织403、匿名证明401、他组织证明403；公开列表/排行榜无联系方式、学号及证明键 | 明确检查范围，不代替#15完整安全审计 |
| 重启持久化 | 同一配置停启；活动人数1，服务记录和统计不变，私有证明返回相同字节摘要，旧有效令牌继续可用 | 证明图片不公开；公开活动图片仍依赖#64 |
| API失败 | 未登录诊断401；未知API真实HTTP返回404 JSON，不返回页面入口 | 保留原404/405统一处理回归测试 |
| 资源清理 | 关闭本轮进程组、删除仅本轮DB及账号、移除生成的私有配置和证明数据 | 原有业务库、服务及未提交文件保持原样 |

36是实际请求数，包含页面/静态资源、登录、查询、正负业务和重启复查，不是36类攻击；启动探活轮询不计入；新增拒绝行为结果以最终证据为准

#### 失败、修订与重测

| 真实失败 | 修订及处理 |
| --- | --- |
| 离线settings阻止新增插件解析 | 生成other/runtime/issue16/maven-online.xml，仅本轮联网；未覆盖原settings |
| 交付Checkstyle误扫业务资源的长配置行 | 只纳入Java，不改变业务配置；两个原工程仍各自检查 |
| 合并后的Mapper扫描漏系统探针 | 主工程包内按@Mapper扫描，业务Mapper并入同一扫描范围 |
| MockMvc没有填servletPath导致业务身份未转换 | 路径读取改用requestURI减contextPath；正式令牌跨模块测试通过 |
| 将原全局Advice限定包后，旧404/405回归失败 | 恢复原全局兜底，业务Advice限定包且优先；原账号55项及整合6项重跑通过 |
| 第一轮初始口令工具无法连接临时MySQL账号 | 新增安全阶段/类型诊断，并显式加载驱动；定位在连接阶段；验证连接从DISABLED改为与默认一致的REQUIRED后成功，不通过放宽公钥获取来绕过 |
| HTTP脚本把证明上传预期写成200 | 按实际ProofController的201 Created修正脚本，随后完整36请求及重启通过 |

全部失败轮次保留在other/runtime/issue16各轮日志及失败JSON中，不把中间成功项汇成“整轮成功”

#### 最终修订版复测证据

**最终构建**：六步全部退出0，账号55项（53通过、2跳过）、业务48项、交付6项、前端99项，三个Java工程Checkstyle零违规，ESLint零错误与警告；汇总见[构建证据JSON](evidence/issue16-build-a.json)

**最终部署**：实际release-final ZIP解压运行，36次HTTP全部符合预期；另验证文件篡改被拒绝、非空库导入被拒绝、已有演示口令重置被拒绝，前后密码摘要不变；重启前后记录、看板、时间轴和私有证明内容一致；清理后yi16临时数据库及用户均为0；见[部署证据JSON](evidence/issue16-deployment-a.json)

| 版本核对 | 最终实际值 |
| --- | --- |
| 源码SHA-256 | `3d327b70881c2480542a5a430bb4051ce2425d1c887189b9b071c14110fa563e` |
| JAR SHA-256 | `76f6015afaa965071f73c2985d859b749d477bec39bfbb9f21ee76138c9e690e` |
| ZIP SHA-256 | `647784a8b3d8ee1b4ffeed9fdf09306b1efc0aedf16ece745ff0c7e4adc3990a` |
| BusinessPrincipalFilter LINE | 27/34，79.41% |
| DeploymentSecurity LINE | 25/30，83.33% |
| StorageDirectories LINE | 17/17，100% |

新增适配类是50%门槛的明确范围；DemoPasswords由真实JAR初始化及拒绝重复设置验证，未声称其JaCoCo覆盖率达50%；四业务模块仍以各自测试及#15最终报告为准，不把HTTP请求折入单元覆盖率

#### 复现与人工交接

本机可执行以下命令，输出目录须全新；其他机器使用自己的工具及私有安装账号配置，不复制作者root.cnf

```sh
python3 -B deployment/tests/deployment_http_test.py --release other/runtime/issue16/pr66-main-sync/release/yixing.zip --output other/runtime/issue16/http-new --mysql /absolute/path/mysql --defaults-file /absolute/private/installer.cnf
```

命令运行隔离HTTP测试；`--release`指定实际ZIP，`--output`是全新证据目录，`--mysql`是客户端，`--defaults-file`是仅部署者本机的私有安装配置；默认MySQL3306，其他端口追加`--db-port`；脚本会创建并在finally删除随机yi16库及账号，不可把它改成已有业务库；`--java`可指定Java路径；它是AI/自动化测试入口，不替代另一成员手动按部署说明执行

**组员下一步**：#64和#65已合并，本分支已同步main，使用本文件最新复测轮的新包，另一成员按[部署说明书](Issue16-部署说明书.md)在另一台机器执行全部表项，尤其公开活动图片的受控读取与重启持久化；记录实际环境、问题、修订提交和复测结果后再判断#16是否关闭

**AI披露与责任**：工具、生成内容、失败修订、自动验证及学生待核验记录见[本轮AI记录](AI交互记录-成员A-Issue16.md)，本记录未代签学生理解或组员评审
