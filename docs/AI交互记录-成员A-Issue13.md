### A-042 Issue #13 管理员用户管理开发与验证

**成员、日期与授权**：成员A，wuzifa，2026-12-30；用户要求同步最新main，从main创建功能分支并核对需求/代码、完成本地开发，未要求本轮提交或推送

| 记录项 | 实际内容 |
| --- | --- |
| 工具与版本 | OpenAI Codex（GPT-6，精确快照及客户端版本未提供）、GitHub、Git、Python3、Web及chrome:control-chrome26.1218.102019；Corretto21.0.12.1、Maven3.9.16、MySQL8.4.13、Node24.22.2、Vitest3.2.7，复用现有Spring Boot3.5.16、报名工程3.5.7；未新增第三方依赖或工具下载 |
| 输入与核对 | 实时读取#13及评论（无新增评论）和main；核对README、指导书AI要求、需求规格说明书、接口约定及原JWT/实名/报名代码；#56合并提交及当前main为1c48383，#12的C专项继续保留待办，不把它记为已完成 |
| 分支和原改动 | 备份.gitignore索引/工作区、两份AI日志到other/runtime/issue13；第一次switch main被未提交#12 AI日志拦截，未改变分支；仅stash两份AI日志，同步main、创建feature/issue-13-user-management、apply恢复后逐字节比对，确认成功才drop本次stash；未改写旧分支或丢弃用户内容 |
| AI生成内容 | 新增用户管理Store/Service/Controller及严格显示名反序列化、管理员Vue页面/API/路由、8项后端集成回归和6项前端组件回归、随机MySQL双服务HTTP复验脚本、角色归档表及05迁移、权限矩阵/启动验收说明和脱敏结果 |
| 权限与实现 | 只管理VOLUNTEER/ORGANIZATION，不能授予或修改ADMIN；固定6个安全账号字段、字面搜索及稳定分页；锁当前管理员和目标账号重新鉴权；expectedStatus/expectedRole防旧状态覆盖；停用递增会话版本、恢复保留实名及已递增版本、显示名不撤销会话 |
| 角色与数据保护 | 已有活动、报名、服务等关联拒绝互转；无关联时将原角色实名资料/审核状态/原因归档，再清空当前资料、切角色/UNSUBMITTED并递增令牌和实名修订号；原文件及归属保留；归档/删除/更新事务原子，失败回滚；归档无HTTP读取/导出，不等同完整实名审批流水；新表及保留策略待C复核 |
| 官方依据 | 查询MySQL8.4锁定读及隔离级别官方说明；核对C账号FOR SHARE与变更FOR UPDATE互斥，变更采用READ_COMMITTED锁后检查最新业务；未放宽数据库外键或授予应用DDL权限；链接见实现说明 |
| 首轮失败与修正 | Checkstyle发现2处测试行长121/122，换行后通过；严格类型回归发现数字displayName=123被Jackson转成字符串且返回200，新增局部StrictTextDeserializer后返回400，未修改全局检查规则；前端首次59项通过、lint/build通过 |
| MySQL脚本失败与修正 | 第一轮把未实名志愿者活动浏览错误预期403，实际200；核对控制器后改为允许浏览、报名与组织名单拒绝；第二轮测试触发器因mysql客户端分隔符写法创建失败，补DELIMITER后重跑；两次失败日志及清理结果保留，未归为业务成功或隐去失败 |
| 最终后端检查 | clean verify46项，44通过、原MySQL专项2项默认跳过；新增用户管理8项通过，Checkstyle0、整体50%及报告存在检查通过；整体行589/627、分支264/322，users包行119/121、分支76/82；报名工程10项全通过、Checkstyle0和原service门槛通过，未修改报名产品代码 |
| 最终前端检查 | 59项全通过、ESLint0、API生产构建通过；新增6项覆盖筛选/分页、仅显示名提交、状态冲突清除旧对象、角色变更确认、失败重试和重复点击；原#12筛选及真实代理回归保留 |
| 真实MySQL与HTTP | 新版01/02/03空库实测11表82列并清理；模拟已有#12 schema/数据执行05且原账号不变；最终90项真实HTTP通过，正式注册/登录JWT、两类越权前后全表快照一致、列表安全字段/分页/字面查询、管理API停用恢复双JAR403→401→新登录200且实名保留、证明拒绝与恢复读取、角色归档/旧令牌拒绝/重新实名报名、关联业务拒绝、MySQL更新失败后归档/资料/账号全部回滚；6并发停用1个200+5个409且版本只加1 |
| Chrome实际操作 | 首次连接未就绪，按技能只读发现浏览器后重新连接；另一随机库重新运行HTTP及额外浏览器账号注册共91项，再用正常页面完成管理员查询、改显示名、停用、恢复、确认角色互转、有业务关联拒绝及清除详情；用户新角色登录进入空白未提交组织实名页；上述由AI操作，非学生人工验收 |
| 隔离与清理 | 仅创建随机yi13_库/账号、仅CRUD的运行账号和临时私有证明目录；结束清理各轮Java/Vite进程、临时库/账号、复制JAR及browser-fixture.json，测试账号退出，浏览器内临时口令变量清空；原业务库和既有服务保留，不读取浏览器凭据或改扩展权限 |
| 验证边界 | 本轮未对用户原库执行05，未在Windows运行、未做JMeter、未整合B活动发布组合或最终单JAR部署；归档只记录角色互转前资料，无完整实名流水；四人评审、C迁移/保留策略复核、学生本人理解与验收仍待完成，不关闭#13 |
| 学生修改、理解和责任 | 本轮代码、测试、文档及检查由AI辅助生成和修正；学生尚未声明自行修改或完成理解确认，需理解权限范围、旧会话撤销、事务/锁、私有归档、迁移和失败测试，并承担最终提交责任；不将AI结果记为人工通过 |

**复核入口**：[实现、权限矩阵、启动及人工验收](Issue13-用户管理实现与验证.md)、[脱敏结果](evidence/issue13-user-management-a.json)、[可复现HTTP脚本](../backend/tests/user_management_http_test.py)、[05迁移](../database/05_user_role_change.sql)

本机日志位于`other/runtime/issue13/`：backend-first/second/final.log、participation-verify.log、frontend-test-first.log、frontend-lint.log、frontend-build.log；失败HTTP在http-20261230及http-final-20261230，成功HTTP在http-third-20261230，页面验证在browser-20261230及browser-evidence.json；新空库证据fresh-schema.json。公开JSON不含密码、令牌、真实身份资料或私有连接配置


#### A-043 Issue #13 提交、推送与 PR 发布

- 2026-12-30，用户明确授权提交、推送并创建PR；OpenAI Codex（GPT-6，精确快照及客户端版本未提供）、Git、Python3、GitHub；插件写入受限时使用已登录Chrome正常页面
- 发布前重新fetch并核对main与当前功能分支，确认同名head暂无已打开PR；19个本轮文件与已验证SHA-256清单一致，本轮仅更新发布状态和AI说明，没有修改已验证业务代码或冒充新增全量测试
- 仅提交#13的代码、测试、迁移、实现说明及独立AI记录和脱敏证据；用户原.gitignore索引/工作区、主AI日志及#12 AI日志中的未提交补记保留本地，不混入当前PR
- PR关联#13且保留Issue打开，正文列出真实测试、05迁移、私有归档限制和C/组员复核范围，未代填人工验收或批准；提交推送及PR创建实际结果将在执行后补记，学生需理解并承担最终提交责任

- 发布期间发现main推进到905ceb0（合入#57），先提交实现f30cc3a，再合入main产生56a92c6；首次合并被原.gitignore暂存内容拦截，随后仅stash原三份文件，合并后apply --index恢复并逐字节确认再删除本次stash，无代码冲突
- 暂存差异检查发现HTTP脚本末尾多余空行，删除后通过；脚本增加source_commit元数据以区分原开发基线与实际联调源码，没有修改管理业务实现
- 最新main组合重新clean verify：主后端46项（44通过、2默认跳过），报名后端随#57增加为12项且全部通过，Checkstyle及覆盖率门槛通过；发布前90项真实HTTP检查再次通过，临时资源清理；前端59项及Chrome结果沿用前轮相同页面实现，未冒称本轮重跑
- 发布前联调日志：other/runtime/issue13/publish-backend.log、publish-participation.log、publish-http-run.log及publish-http-20261230/evidence.json

- 实际git push -u成功，远端同名分支建立跟踪；GitHub插件创建PR返回403 Resource not accessible by integration，改用已登录Chrome正常创建表单，不读取凭据或修改权限
- 已创建[PR #60：管理员用户管理与权限控制](https://github.com/mianerworld/yixing-volunteer/pull/60)；REST回读确认open、draft=false、目标main、来源feature/issue-13-user-management，创建时head=eb54a6d，正文与准备内容一致；mianerworld、OrangeTrees-Code、jiaxinwei39-a11y均在requested_reviewers，邀请不代表批准
- 实现提交f30cc3a、main整合56a92c6及验证补记eb54a6d均已推送；本次再单独提交PR链接和发布结果文档，不修改已验证业务代码，不合并PR或关闭#13；原三份未提交文件保持，人工理解与验收仍待本人完成


#### A-044 PR #60 查询快照及分页意见修订

- 2026-12-30，用户要求查看PR #60组员评审并按建议修改；OpenAI Codex（GPT-6，精确快照及客户端版本未提供）、GitHub、Git、Python3、Node24.22.2、Vitest3.2.7及既有Prettier/ESLint/Vite；未新增依赖
- 实时读取PR、全部评审/行内/普通评论，head=4a02644、base=905ceb0；组长及C已批准该快照，B普通评论8214275356指出输入未提交关键词后翻页及写后回读混用条件；本轮未将旧快照批准记为新修订批准
- 新增4项行为回归，使用真实Vue组件setup及挂载生命周期、模拟按查询分页的API：原30条列表第2页应有10条，未提交新关键词仅匹配2条时原实现得到总数2且空列表；显示名保存、状态切换及角色变更后的回读同样混入关键词。旧实现4项失败、原6项通过，日志review-query-before.log保留
- AI修改UserManagementView.vue：filters保留输入，submitted固定已提交快照；search固化当前条件并归第1页，初始化/查询表单提交/角色和状态筛选变化调用search；load用于分页/刷新/失败重试/写后回读，仅使用快照，不读取未提交字段。原冲突清除、防重复点击及写成功但刷新失败提示保留
- 更新原有测试入口并新增查询失败后重试、后续输入不覆盖快照的回归；最终用户管理11项、完整前端64项全通过，ESLint0、API生产构建通过，格式化与差异空白检查通过；日志review-query-test.log、review-query-lint.log、review-query-build.log保留在other/runtime/issue13/
- 本轮仅前端及说明/脱敏证据变化，未重新运行后端Maven、MySQL双JAR或Chrome；组件模拟API不等于真实业务HTTP或学生人工测试，既有后端及浏览器结果维持历史范围
- 原.gitignore索引与工作区、主AI日志和#12 AI补记保留，不纳入修订；修订将提交推送PR #60供B及组员复核，不合并、关闭#13或代填人工理解，学生须理解并承担最终提交责任

意见：[成员B查询条件与页码反馈](https://github.com/mianerworld/yixing-volunteer/pull/60#issuecomment-8214275356)；实现说明见[PR60修订](Issue13-用户管理实现与验证.md#pr-60-查询条件与分页修订)
