### 成员 A 的 AI 交互记录

记录实际发生的 AI 辅助工作，供各阶段报告的《AI 使用说明》引用

**责任成员**：成员 A，GitHub 账号 `wuzifa`，姓名与学号待本人填写

**填写约定**：AI 执行的来源核对、检查和测试单独记录；人工验证、本人修改和团队评审由实际参与者确认，未完成时保留“待确认”

#### A-001 项目分工与开发计划梳理

| 记录项 | 实际内容 |
| --- | --- |
| 日期与成员 | 2026-12-28，UTC+08:00；成员 A，`wuzifa` |
| 阶段或 Issue | 项目准备与任务梳理；关联 #9–#16，本次未实现或验收这些任务 |
| 工具及版本 | OpenAI Codex，本会话基于 GPT-6，精确模型快照及客户端版本未提供；GitHub 插件，插件版本未提供；本地终端与图片查看工具 |
| 使用任务 | 阅读分工图片，确定对应 GitHub 仓库，读取全组 Issue、远端 README 与项目计划图，分析成员 A 的职责、验收要求与协作依赖 |
| 生成内容摘要 | 形成小组分工概览、成员 A 的八项任务及建议执行顺序；建立本 AI 交互记录 |
| AI 执行的验证与结果 | 查看 `other/11.pic`；通过本地 Git 远端地址定位仓库；核对 #1–#32 的正文、负责人、阶段及验收标准，确认 #9–#16 均分配给 `wuzifa`；比对远端最新 README，识别本地 README 尚未包含的新约定 |
| 人工验证方法及结果 | 已核对 |
| 本人修改或未采纳原因 | 未进行修改 |
| 实际修改范围 | 新增本记录文件；未修改业务代码、GitHub Issue、PR 或仓库设置，未执行提交与推送 |
| 验证边界 | 本次仅核对计划与任务说明；未运行系统、单元测试、性能测试、安全测试或换机部署，未形成团队评审结论 |

**来源**

- 本地分工图：`other/11.pic`，以本人明确指定的 #9–#16 为职责范围
- [全组任务](https://github.com/mianerworld/yixing-volunteer/issues)
- [远端 main 分支 README](https://github.com/mianerworld/yixing-volunteer/blob/main/README.md)
- [项目计划图](https://github.com/mianerworld/yixing-volunteer/blob/main/docs/项目计划图.md)
- 课程指导书《软件系统开发实践》项目实践指导书（2026版）：按前一轮已读取的要求组织 AI 使用说明字段，本次未重复读取

**全组计划概览**

| 成员 | Issue 范围 | 主要职责 |
| --- | --- | --- |
| 组长 D | #1–#8 | 计划与需求、前端基础、时间轴、榜单、统计接口及看板、报告与答辩 |
| 成员 A，本人 | #9–#16 | 后端基础、架构及 ADR、注册登录、实名审核、用户及权限管理、个人中心、安全与质量、部署 |
| 成员 B | #17–#24 | 原型、活动管理及配套页面、富文本与图片、性能测试、活动测试与操作说明 |
| 成员 C | #25–#32 | 数据库、报名及配套页面、服务确认、并发一致性测试、测试报告汇总 |

五阶段按需求 8、设计 8、开发 10、测试 4、交付 2 学时安排，合计 32 学时；第 8、16、26、30、32 学时末分别完成需求确认、接口冻结、功能验收、复测与交付

**成员 A 的任务边界**

| Issue | 核心交付与验收要点 |
| --- | --- |
| [#9 后端基础](https://github.com/mianerworld/yixing-volunteer/issues/9) | Spring Boot、MyBatis-Plus、MySQL；统一响应、异常和身份读取；空环境可编译、测试、启动并读取数据库，配置不含真实凭据 |
| [#10 架构与 ADR](https://github.com/mianerworld/yixing-volunteer/issues/10) | 架构图、部署图、设计类图、接口约定及至少两份 ADR；与组长共同记录取舍，四人真实评审 |
| [#11 注册登录](https://github.com/mianerworld/yixing-volunteer/issues/11) | 注册登录页及接口、安全密码哈希、JWT、当前用户与前端退出；禁止自行注册管理员，缺失或无效令牌返回 401 |
| [#12 实名认证](https://github.com/mianerworld/yixing-volunteer/issues/12) | 两类账号的资料提交、退回、重提与通过，以及管理员审核页面；未通过不能报名或发布，证明文件受权限保护 |
| [#13 用户与权限](https://github.com/mianerworld/yixing-volunteer/issues/13) | 管理员用户管理、角色权限矩阵、停用与恢复；禁止自行提权，停用后已有登录态不可继续操作 |
| [#14 个人中心](https://github.com/mianerworld/yixing-volunteer/issues/14) | 本人资料维护及校验；普通资料与实名资料分离，实名字段变更触发重审，禁止修改他人资料、角色和审核结论 |
| [#15 安全与质量](https://github.com/mianerworld/yixing-volunteer/issues/15) | 开发初期配置 JaCoCo、Checkstyle，补齐账号测试，汇总 ESLint；执行越权与敏感信息检查，逐个核对四个核心模块行覆盖率至少 50% |
| [#16 部署](https://github.com/mianerworld/yixing-volunteer/issues/16) | 前端产物、JAR、SQL、配置与上传目录说明；另一名组员实际换机部署，验证三角色、业务流程及重启后数据和图片持久化 |

**建议执行顺序与协作依赖**

1> 先做 #10，与 C 的 #25、#26 统一用户表、资料表、状态枚举及接口，与组长 #3 和 B 的 #17 统一页面与登录约定

2> 做 #9，优先提供可合并的后端基础；同步接入 #15 要求的质量工具，供其他成员开发业务模块

3> 做 #11，再推进 #12、#13、#14 的页面与接口；向报名、活动及统计模块提供统一的当前身份、账号状态和实名状态检查方式

4> 完成 #15 的实际安全测试与质量汇总，材料交 C 的 #32；组织不能确认其他组织活动这一用例需结合 C 的 #30 验证

5> 完成 #16，与 B 的 #19 确定公开图片目录，与 #12 确定私有证明目录，并安排另一名组员实际换机验收；交付材料汇入组长 #8

**已读取的共同约定**

- 开发时前后端分别启动，前端通过相对路径 `/api` 访问，由 Vite 代理到后端
- 交付时前端资源放入 Spring Boot 静态资源目录并统一打包为 JAR，MySQL 独立运行，上传目录放在 JAR 外部；证明材料和公开图片分开存放
- 后端根据登录身份校验权限与数据范围，不能只依赖前端菜单控制
- 服务时长按整数分钟存储，只统计已确认记录，按活动结束月份归属，汇总后换算小时
- 读取时 #1 已关闭，计划 PR #33 与 README PR #34 已合并；#2 对应 PR #35 尚未合并；#9–#16 均为 open / Todo，该状态仅代表读取时快照

**待本人确认的问题与处理**

- 本次无新增业务问题的用户答复；上述建议顺序、人工验证与本人修改情况均待后续实际确认或填写

#### A-002 同步远端与 Issue #10 架构设计

| 记录项 | 实际内容 |
| --- | --- |
| 日期与成员 | 2026-12-28，成员 A，GitHub `wuzifa` |
| 阶段或 Issue | M2 系统设计，#10 |
| 工具及版本 | OpenAI Codex，本会话基于 GPT-6，精确模型快照与客户端构建号未提供；GitHub 插件版本未提供；本地 Git、文件补丁工具 |
| 用户指令摘要 | 同步远端最新代码，开始完成 #10 系统架构设计和 ADR，按指导书记录 AI 辅助工作 |
| 具体任务与生成内容 | 快进同步 main，创建设计分支；生成逻辑架构图、部署图、设计类图、报名时序图、模块职责、接口权限及输入输出样例、两份 ADR 和四人评审清单 |
| 同步结果 | `git fetch origin` 后，main 从 `c35e99b` 快进到 `0d1834a`，新分支 `docs/issue-10-architecture`；保留原有暂存及未暂存的 `.gitignore` 修改与 A-001 记录 |
| AI 核验方法与结果 | 读取最新本地 README、项目计划图并通过 GitHub 插件重新读取 #10；按三项验收要求交叉核对设计、接口及两份 ADR；链接、格式及图表检查结果见本记录后续补充 |
| 人工验证方法及结果 | 待本人理解并核对文档，待四人实际评审接口与类图，待 A 和组长共同确认 ADR；未填写为已经完成 |
| 本人修改或未采纳原因 | 待本人填写 |
| AI 修订说明 | 沿用 README 的同包 JAR 方向；为统计汇总、数据范围、文件保护、停用旧登录态和事务增加可验证规则；将尚未共同确认的字段、阈值与策略明确标为草案 |
| 责任与限制 | 成员 A 负责理解和验证；未实现接口，未执行业务、并发或安全测试；未伪造评审、共同决策或部署结果，未关闭 #10 |
| 产出 | [系统架构](系统架构设计.md)、[接口约定](接口约定.md)、[ADR-001](adr/ADR-001-应用部署方式.md)、[ADR-002](adr/ADR-002-统计计算方式.md)、[评审记录](架构评审记录.md) |

本次所有 JSON 响应和指标均为设计样例或未来验收预期，不是实测报告

**A-002 文档验证补充**

- 6 份设计相关 Markdown 的相对链接、标题层级、JSON 样例和两份 ADR 的必填项检查通过；README 已增加设计入口链接
- 4 张 Mermaid 图使用临时安装的 Mermaid 13.0.0 与 Playwright 调用本机 Chrome 解析、渲染，并查看全部 PNG 预览，未发现裁切或语法错误；类图信息较多，适合放大查看，报告排版时需单独安排页面
- 文档运行时无 npm、Playwright 默认浏览器缺失；改用本机 npm 在系统临时目录安装渲染包，并使用本机 Chrome 完成检查；未修改项目依赖，渲染预览仅保存在临时目录
- README 和全部本次新增文档的行尾空白检查通过，`git diff --check` 无错误；原有 `.gitignore` 差异保持不动
- 当前成果为未提交的本地设计草案，未推送、未发起 PR、未关闭 Issue；四人评审、学生人工核验、共同 ADR 决策和接口冻结仍待实际进行

#### A-003 准备四人评审与发布设计分支

| 记录项 | 实际内容 |
| --- | --- |
| 日期与成员 | 2026-12-28，成员 A，wuzifa |
| 阶段或 Issue | M2 系统设计，#10 |
| 工具及版本 | OpenAI Codex，本会话基于 GPT-6，精确快照和客户端版本未提供；本地 Git、文件补丁与 Python 文档检查 |
| 用户指令摘要 | 在 docs 列明四人评审内容及方式，将当前分支提交并推送到远端同名分支供组员评审 |
| 生成内容摘要 | 新增四人架构评审说明，列出分工、待决事项、反馈模板、场景走查和通过条件；在现有评审记录中添加入口 |
| AI 验证方法 | 核对 #10 三项验收与现有材料，检查相对链接、标题及空白格式；提交时明确列出本次文件，排除用户原有 .gitignore 修改 |
| 发布方式与追溯 | 发布到 origin 的 docs/issue-10-architecture 同名分支；提交与远端结果以该分支实际 Git 历史为准；A-002 的未提交状态描述的是当时快照 |
| 人工验证与修改 | 待本人填写；用户在 A-001 中已填写的核对及修改结果保持原样，本次未改写为 AI 验证 |
| 责任与边界 | 本次准备并发布评审材料，不代替四人评审，不记录虚构反馈或 ADR 采纳结论，不合并 main 或关闭 #10 |

新增材料：[四人架构评审说明](四人架构评审说明.md)

#### A-004 读取 PR #38 的组员评审意见

| 记录项 | 实际内容 |
| --- | --- |
| 日期与成员 | 2026-12-28，成员 A，wuzifa |
| 阶段或 Issue | M2 系统设计，#10，PR #38 |
| 工具及版本 | OpenAI Codex，本会话基于 GPT-6，精确模型快照及客户端版本未提供；GitHub 插件版本未提供；本地终端及文件补丁工具 |
| 用户任务 | 查看 PR #38 的组员评审意见 |
| AI 执行内容 | 读取 PR 状态、review submissions、行内评论、普通讨论及行内线程解决状态；按主题归纳待修改项 |
| 来源核验结果 | PR open、未合并，head 为 d229a67；B、D、C 各一份 COMMENTED 评审，均要求修改后复核，无 APPROVED；8 条行内线程均未解决，普通讨论为空，以上为读取时快照 |
| 生成内容摘要 | 活动审核及生效版本、认证契约统一、证明文件权限、主办方详情字段、图片发布权限、锁后截止判定、缺席记录、样例编号和停用恢复会话策略的修改清单 |
| 人工验证与本人修改 | 待本人核验；本轮不修改设计，不代替评审人复核，不宣称已经运行接口测试 |
| 范围与限制 | 本轮只读取评审并追加本地 AI 记录；未独立核对评审所引用的 #35、#37 最新代码及需求变更，相关判断按评审原文归属；未回复 PR、解决线程、提交、推送或合并 |

**原始评审**：[成员 B](https://github.com/mianerworld/yixing-volunteer/pull/38#pullrequestreview-6526641492)、[组长 D](https://github.com/mianerworld/yixing-volunteer/pull/38#pullrequestreview-6527162017)、[成员 C](https://github.com/mianerworld/yixing-volunteer/pull/38#pullrequestreview-6527181392)

**待处理意见**

- B、D、C：组织直接发布应与最新需求统一为首次送审及修改复审，补审批接口、生效版本和待审申请、失效时刻、审批与报名互斥及容量冲突 409
- B、D：登录响应、当前用户路径、显示名和角色格式与 #37 不一致；D 建议沿用本设计契约，由前端适配，尚待修订复核
- D、C：证明上传仅返回 proofId，明确有效组织首次认证前可上传；补本人及管理员读取、未登录 401、跨组织读取或冒用提交 403，失败后归属及认证状态不变；D 另要求恢复停用账号后旧会话不能重新生效
- B：主办方详情补 capacity、registeredCount、status 及版本标识；草稿及驳回版本图片不可直接公开，保存图文时核对图片归属
- C：报名和审核共用活动行锁，取得锁后读取当前时间、生效版本及人数；增加等待锁后已截止时返回 409 的场景
- C：ABSENT 只更新报名状态，绝不插入 ServiceRecord，返回 serviceRecordId 为 null，再提交出勤返回 409
- C：报名样例中的 activityId 与看板新增 60 分钟所属活动不一致，应统一编号

以上均为评审意见归纳，并非已经实施的修订；B、D、C 支持两份 ADR 方向不等于 PR 已批准或四人共同确认已完成

#### A-005 按首轮评审修订并发布 PR #38

| 记录项 | 实际内容 |
| --- | --- |
| 日期与成员 | 2026-12-28，成员 A，wuzifa |
| 阶段或 Issue | M2 系统设计，#10，PR #38 |
| 工具及版本 | OpenAI Codex，GPT-6，精确快照和客户端版本未提供；GitHub 插件版本未提供；Git、Python/python-docx、Mermaid 13.0.0、Playwright 与本机 Chrome |
| 用户指令摘要 | 先核对最新需求及代码，按评审修订架构、接口、ADR，检查后提交推送并逐项回复供组员复核 |
| 实际核对来源 | 已合并 PR #35 的 main@5508bf9 需求 Word 全文及表格；最新 #10/#18；PR #38 三份评审和八条行内意见；PR #37 339a98f 的 auth.js、request.js、user.js、router/index.js 与 frontend/README.md |
| AI 生成与修改 | 活动版本和申请类、送审与审批 I10、共用行锁和过期持久化；I09 归属与脱敏样例；主办详情、图片引用权限、缺席和联调编号；会话版本、哈希路由及 api 构建；同步两份 ADR、评审说明及意见修订表 |
| 验证方法及结果 | 7 份 Markdown 的相对链接、标题、空白与 ADR 必填项检查通过；20 个 JSON 样例解析通过，报名501→活动102、确认701及270分钟统计一致；证明上传只含 proofId，缺席返回 null；源码静态核对确认 #37 已采用既定登录契约；4 张 Mermaid 解析、渲染并查看预览，未发现裁切或语法错误 |
| 本轮修订原因 | 原稿直接发布、证明元信息返回、图片上传即公开、缺席措辞及样例编号不满足最新需求或评审；前端已修正旧契约差异，因此保持既定契约并补完整样例；新增 tokenVersion 避免停用恢复后旧会话复活 |
| 人工验证与本人修改 | 待本人核验，保留原评审人真实意见，修订后仍待 B、D、C 复核，未代填批准或解决线程 |
| 发布与沟通 | 本轮通过 Git 提交到 docs/issue-10-architecture 并推送，实际提交号及逐项回复以 PR #38 历史为准；按用户授权回复八条行内意见并补总体说明，不合并 PR 或关闭 Issue |
| 限制 | 只修订设计文档，未实现后端或运行真实接口、数据库事务、安全、压力和部署测试；JSON 为预期样例，静态代码契约核对不等同联调通过 |

**来源与操作补充**

- [已合并需求](https://github.com/mianerworld/yixing-volunteer/blob/5508bf92361166ba95390f414a993197056188d5/docs/需求规格说明书.docx)、[#37 认证实现](https://github.com/mianerworld/yixing-volunteer/blob/339a98f0a4ff6cb68c23e19873e7fd868104527f/frontend/src/stores/user.js)
- GitHub 插件用于读取需求变更说明、最新 Issue、评审和前端源码；插件不返回 Word 二进制正文，改用 Git 对象提取并核对正文表格，下载备用读取也成功
- 原 git fetch 与一次超时重试先后更新相同远端引用，重试报告引用变化；随后读取实际引用确认 main=5508bf9、前端=339a98f、PR 分支=d229a67，未覆盖工作区改动
- 本轮只提交设计与 AI 记录，原有 .gitignore 的暂存及未暂存内容保持原样；渲染包和预览沿用系统临时目录，不加入项目依赖

**A-005 实际发布结果与阻塞补充（当时快照，后续见 A-006）**

- 设计修订已提交为 `17bb8568cb0b9822f9d6a470a16f366128c2dbc1` 并推送，GitHub 插件重新读取 PR #38 确认 head 一致，PR 仍 open、未合并
- 对八条行内意见分别尝试回复，均收到 GitHub 403 `Resource not accessible by integration`；普通讨论区的逐项汇总也返回相同 403，没有评论成功发布，不能把拟发送内容记为已回复
- 本机无 GitHub CLI；按 chrome 技能通过受支持浏览器检查现有会话，内置浏览器未登录，外部 Chrome 不可用，未读取凭据或扩大权限
- 已准备[逐项回复草稿](PR38评审回复草稿.md)，等待本人在内置浏览器登录 GitHub，或恢复连接器的正常评论权限后继续发送；不自动解决线程，不伪造组员复核结果

#### A-006 本机 Chrome 发布评审回复

| 记录项 | 实际内容 |
| --- | --- |
| 日期与成员 | 2026-12-28，成员 A，wuzifa |
| 阶段或 Issue | M2 设计修订与评审协作，#10，PR #38 |
| 工具及版本 | OpenAI Codex，GPT-6，精确快照和客户端版本未提供；chrome 技能、浏览器扩展控制、本机 Chrome；GitHub 插件只读核对，插件版本未提供 |
| 用户授权与实际过程 | 用户先要求提交推送并逐项回复，之后明确已在本机 Chrome 登录；连接该现有会话，通过 PR 正常回复控件逐项发送；未读取凭据、未修改连接器或仓库权限 |
| 生成内容 | 8 条行内修订回复及 1 条总体说明，附设计提交 17bb856、具体文档位置、检查结果和未实测范围；同时说明 f002c6a 为准备草稿及当时阻塞记录 |
| AI 验证 | 通过 GitHub 插件重新读取评论，确认 8 条回复的作者均为 wuzifa、in_reply_to_id 分别匹配八个原意见；普通讨论区确认总体评论已存在；线程解决状态仍全部为 false |
| 人工核验与本人修改 | 用户完成账号登录；设计内容的本人核验及组员复核仍待真实反馈，AI 未代填通过或批准 |
| 结果与边界 | 回复已实际发送，权限阻塞已通过用户正常登录的浏览器会话完成后续操作；未合并 PR、未关闭 Issue、未解决线程，未新增业务实测结论 |

**实际发送记录**

| 原始意见 | 发布结果 | 状态 |
| --- | --- | --- |
| [原意见 5070913186](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5070913186) | [已发送回复 5071629776](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071629776) | 待原评审人复核 |
| [原意见 5070913190](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5070913190) | [已发送回复 5071633831](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071633831) | 待原评审人复核 |
| [原意见 5070913195](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5070913195) | [已发送回复 5071634465](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071634465) | 待原评审人复核 |
| [原意见 5070913199](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5070913199) | [已发送回复 5071634925](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071634925) | 待原评审人复核 |
| [原意见 5071324130](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071324130) | [已发送回复 5071635517](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071635517) | 待原评审人复核 |
| [原意见 5071339794](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071339794) | [已发送回复 5071635921](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071635921) | 待原评审人复核 |
| [原意见 5071339795](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071339795) | [已发送回复 5071636479](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071636479) | 待原评审人复核 |
| [原意见 5071339803](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071339803) | [已发送回复 5071636842](https://github.com/mianerworld/yixing-volunteer/pull/38#discussion_r5071636842) | 待原评审人复核 |

总体说明：[PR #38 评论 8143659917](https://github.com/mianerworld/yixing-volunteer/pull/38#issuecomment-8143659917)
