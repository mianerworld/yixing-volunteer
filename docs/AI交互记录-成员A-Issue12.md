### A-037 Issue #12 实名认证开发及验证

**成员与日期**：成员A，wuzifa，2026-12-30；用户授权同步main、创建功能分支并完成#12本地开发，未要求本轮提交或推送

| 记录项 | 实际内容 |
| --- | --- |
| 工具与版本 | OpenAI Codex（GPT-6，精确快照及客户端版本未提供）、GitHub、Git、Python3、chrome:control-chrome26.1218.102019；Corretto21.0.12.1、Maven3.9.16、MySQL8.4.13、Node24.22.2、Vitest3.2.7；正式工程Spring Boot3.5.16/MyBatis-Plus3.5.19，报名工程Spring Boot3.5.7/MyBatis-Plus3.5.12，未新增第三方依赖或下载工具 |
| 输入与核对 | 实时读取#12及评论、最新main=d553291；核对指导书AI要求、接口约定、数据库01、认证/安全/报名代码及前端占位页；确认注册与实名分离，主应用与报名服务仍独立，#18发布接口尚未合入main |
| 分支与保留 | 先保存.gitignore索引/工作区及原AI记录到忽略目录；第一次git switch main被未提交AI文档拦截，后续快进误发生于#11；随即校验最新main及祖先关系，用带旧值校验的update-ref将#11恢复35f96ba、本地main设d553291，#12起点与main一致；原文件内容完整保留，未清理用户改动 |
| AI生成内容 | 新增实名Store/Service/Controller、私有Proof服务及控制器；本人和管理员Vue页面、API、Blob证明预览、路由接入；账号实名revision列、已有库04迁移；报名正式JWT适配及可选Vite分流；回归测试、真实HTTP脚本、启动/验收说明及脱敏JSON证据 |
| 关键实现 | 锁当前账号检查ACTIVE/角色/令牌版本，提交本人角色字段及本人PROOF、PENDING禁覆盖，revision递增；管理员旧修订/重复决定409、退回原因必填；证明实际JPEG/PNG与MIME匹配、大小/像素限制、重新编码、UUID排他创建及POSIX0600；元数据失败回滚清文件，仅本人/管理员读，no-store/nosniff/attachment；页面使用鉴权Blob，换资料/卸载释放且拒绝晚到旧响应 |
| 首轮失败与修正 | 初版7处、后续2处Java行长超120，按规范换行且未放宽规则；H2不支持初版LAST_INSERT_ID调用，3项证明相关用例500，改为JDBC生成键后通过；测试JSON改读UTF-8响应字节；前端测试File未显式导入导致lint失败，修正为node:buffer导入；正式JWT测试泛型assertEquals重载歧义，改为明确Long；日志保留在other/runtime/issue12，未把失败写成成功 |
| 后端最终自动检查 | 正式工程clean verify38项，36通过、原MySQL专项2项默认跳过，新增实名/文件/配置9项通过；Checkstyle0、整体50%及报告存在检查通过；行469/505=92.87%、分支188/240=78.33%，实名包223/247=90.28%；报名工程10项全通过（含2项正式令牌适配），Checkstyle0及原service门槛通过 |
| 前端最终自动检查 | 49项全部通过、ESLint0、API构建通过；新增资料提交及失败保留、管理员修订冲突、待审禁提交、证明主动鉴权读取、换资料/卸载和晚到响应检查；原注册/登录/路由/报名相关回归保留 |
| 真实MySQL及HTTP | 原main业务组合及最终迁移加固轮各54项HTTP检查通过；最终轮先准备旧schema与02已有虚构数据，再迁移并确认原账号身份/状态不变、revision补0；随机库先用旧schema模拟已有库，再执行04和02；真实注册登录取得正式JWT，两类提交→退回→查看原因→重提→批准→修改重审通过；未经实名报名403、通过后201、重提后403且原报名不变；非法/超限、匿名/他账号拒绝、SQL拒绝元数据插入时文件/记录无残留、停用403/恢复旧会话401；6请求并发1个201和5个409、revision只加1 |
| 发布端隔离组合 | 导出已评审#46 db87116到忽略目录，叠加同一正式JWT适配且保留其公开查询规则；22项后端测试、Checkstyle和既有门槛通过；57项真实HTTP通过，组织未实名发布403、批准后建草稿201、修改实名重审后403；未引入B分支代码到当前产品分支，不将组合结果记为main已整合 |
| 浏览器实际操作 | 使用Chrome技能及本轮虚构账号正常登录；管理员列表读组织、Blob证明加载naturalWidth=24、退回；组织看到原因、改名称重提、PENDING字段禁用；管理员刷新看到新内容并批准，组织刷新APPROVED且可进入报名名单；志愿者实名页仅姓名学号且PENDING禁用；全部实际操作由AI执行，非学生人工验收 |
| 隔离与清理 | HTTP脚本只创建随机yi12_库/CRUD账号及私有目录，不修改用户原业务库；各轮库/账号/Java/Vite进程和临时browser-fixture.json清理，浏览器测试账号退出；虚构图片和脱敏日志留忽略目录；不读取用户浏览器凭据，不修改扩展权限 |
| 验证边界 | 浏览器文件选择首次上传未执行，复用真实HTTP上传的虚构证明；未在Windows运行或进行JMeter；本期保存最新资料/原因，无独立实名历史表；双JAR开发衔接不是单JAR部署，#46合并时需合并身份配置并复验；完整人工验收和四人评审未代填，#12不关闭 |
| 学生修改、理解与责任 | 以上为AI辅助生成、检查及修正，学生本轮尚未声明自行修改或完成理解确认；学生需核对设计、迁移、并发修订号、私有文件和正式身份衔接，并对提交负责，不得将AI验证写成人工通过 |

**证据与复核入口**：[实现及启动/验收说明](Issue12-实名认证实现与验证.md)、[脱敏结果](evidence/issue12-verification-a.json)、[可复现HTTP脚本](../backend/tests/verification_http_test.py)

本机详细证据在 `other/runtime/issue12/`：backend-final.log、participation-verify.log、frontend-test/lint/build.log；http-20261230-105241及browser-20261230-105404的54项结果；browser-evidence.json；activity-integration-verify.log及publishing-20261230-105836的57项组合结果；未提交密钥、账号口令、令牌或真实核验材料

最终原main业务复验：`other/runtime/issue12/final-http-20261230-110325/evidence.json`，54项通过；隔离JAR复制到临时目录再运行并在结束后删除，避免构建清理影响运行过程


#### A-038 Issue #12 提交、推送与 PR 发布

**授权与工具**：2026-12-30，用户明确授权提交当前功能分支、推送并创建 Issue #12 PR；OpenAI Codex（GPT-6，精确快照及客户端版本未提供）、Git、Python3、GitHub；浏览器仅在插件写入受限时使用已登录 Chrome 正常页面

- 发布前重新 fetch origin，确认 main 仍为 d553291，当前分支 feature/issue-12-verification；查询同名 head 暂无已打开 PR
- 对照既有 SHA-256 清单，26 个实现、配置、测试及脱敏证据文件保持已验证版本；本轮发布不冒充新增全量测试
- 发布包含 #12 实现、迁移、文档、脱敏结果和本独立 AI 记录；原 .gitignore 暂存及工作区内容、主 AI 日志中的其他 PR 评审记录均不纳入提交
- PR 关联 #12 并明确人工验收、文件选择上传、Windows 验证待完成；发布功能的 57 项结果来自 #46 隔离组合，不能视为 main 已完成整合；未代填四人批准或关闭 Issue
- 实际提交 9430184，共 30 个文件；git push -u origin feature/issue-12-verification 成功并建立同名远端跟踪，原 .gitignore 索引和工作区逐字节核对保持一致
- GitHub 插件创建及更新 PR 均返回 403 Resource not accessible by integration；使用本人已登录 Chrome 正常页面创建 [PR #56](https://github.com/mianerworld/yixing-volunteer/pull/56)，正文最初相对文档链接被 GitHub 解析到 pull/docs，检查后改为明确的仓库分支链接；未读取浏览器凭据或修改权限
- REST 回读确认 PR #56 的目标 main、来源 feature/issue-12-verification、open、draft=false、实现提交 9430184；正文统一 CRLF/LF 换行后与准备内容一致，组长 mianerworld、成员 C OrangeTrees-Code、成员 B jiaxinwei39-a11y 均已被 CODEOWNERS 自动邀请，邀请不代表批准
- 本补记单独作为文档提交推送，不修改已验证业务代码；未合并 PR、关闭 #12 或把 AI 验证记为学生人工验收，学生仍需理解代码并承担提交责任


#### A-039 PR #56 成员 B 与组长意见修订

**授权与工具**：2026-12-30，用户要求查看PR #56组员评审并按建议修改；OpenAI Codex（GPT-6，精确快照及客户端版本未提供）、GitHub、Git、Python3、Node24.22.2、Vitest3.2.7、既有Vite/ESLint/Prettier；未新增依赖

| 记录项 | 实际内容 |
| --- | --- |
| 输入与范围 | PR head=8b92e23，目标main=d553291；读取全部评审、行内评论和普通评论；成员B评审6554807558、组长6554823878均CHANGES_REQUESTED，当前无C评审；用户原.gitignore和其他PR的主AI日志保留 |
| B问题与修正 | 评论5093869800指出查询串导致本人报名误走认证端；修改代理正则边界为斜杠、问号或结束，覆盖同类activities/registrations/participation根路径查询，保留实名和相似前缀路径归属 |
| 组长问题与修正 | 评论5093879352指出筛选失败后旧PENDING资料仍可审批；列表请求开始清空旧结果、详情和原因，记录本次请求页码以便失败重试；请求/失败不显示无结果成功提示，审批函数要求当前详情PENDING |
| 先复现后修正 | 新增真实Vite代理测试与3类组件失败/重试测试，旧实现4项失败、6项原有测试通过；代理实际返回auth而非participation，状态/角色/页码切换仍保留旧详情；失败日志保留，未将失败写为成功 |
| 实际验证 | 最终前端53项通过，ESLint0，API生产构建通过；真实Vite配置和两个本机临时HTTP标记服务验证11个URL，涵盖无参数、分页、状态、活动根查询、实名与相似路径，以及查询串完整转发；组件验证请求中清空、失败后无审批请求、同条件/页码重试成功 |
| 辅助检查失败与修正 | 首次lint发现新增测试fetch未声明，改为globalThis.fetch，未关闭或放宽规则；随后重新执行完整53项和lint通过；最终日志review-frontend-test-final.log、review-frontend-lint-final.log，构建日志review-frontend-build.log |
| 边界与交接 | 本轮只改前端、测试和文档，未重新执行Maven/MySQL/业务Chrome，不把代理标记HTTP当真实业务联调；B提出组合分支身份/代理命名冲突作为后续整合交接，保留公开GET和活动相关路由；不代填成员C、组长或B复核通过，不关闭#12或合并PR |
| AI与人工责任 | 修改、测试和文档由AI完成，学生理解及人工验收尚需本人确认；原有未提交内容不纳入本次修订，学生对最终提交负责 |

意见链接及修订内容见[实现说明](Issue12-实名认证实现与验证.md#pr-56-评审修订)；本机失败与成功日志保留在other/runtime/issue12/
