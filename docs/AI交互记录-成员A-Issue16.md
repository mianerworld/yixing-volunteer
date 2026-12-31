### Issue #16 AI 辅助工作记录

#### A-058 同步基线与部署需求核对

| 项目 | 实际记录 |
| --- | --- |
| 日期与成员 | 2026-12-31，成员A wuzifa |
| 工具与版本 | Codex 桌面助手，当前会话模型 GPT-6；Git、Python、Maven、Java、Node实际版本在验证阶段记录 |
| 用户授权 | 开始#16；同步最新main，从main创建功能分支，核对需求与代码并开发 |
| 基线与分支 | fetch后main为4cbb3f413bbc057669d82eda147d331c09e13752；从该提交创建feature/issue-16-deployment；未合并#65或其他待审PR |
| 原有内容保护 | 备份5份原文件及.gitignore暂存内容；仅临时stash已跟踪4份改动；恢复并逐字节比对成功；仅删除本轮stash，原历史stash保留 |
| 需求核对 | 实时读取#16及评论（0条）、README、ADR-001及指导书；要求空库、三角色、发布报名历史确认与看板、重启持久化、无凭据交付和另一成员换机验收 |
| 代码差距 | 两个独立JAR、重复GET /api/users/me、两套无范围异常处理器；main缺少活动图片上传与总结写入，相关整合在未合并PR#64 |
| 方案 | 独立deployment工程复用业务源码，以正式认证和实时账号校验为入口，适配业务Jwt身份；打包前端api产物，SQL/配置/上传目录外置 |
| 依赖与范围 | #64合并后复验公开活动图片；#65合并后复验最终质量门槛；不擅自合并二者，不代填组员批准或换机结果 |
| 学生验证与责任 | 待成员A理解、核验、记录实际修改并承担提交责任；AI本机检查不等于学生或另一组员人工验收 |

#### A-059 编写交付工程、入口与整合测试

| 项目 | 实际记录 |
| --- | --- |
| AI生成内容 | deployment独立Maven工程复用账号/业务源码；单安全链先执行正式JWT及实时账号检查，再为业务路径提供Jwt身份；排除旧启动类、安全配置、演示登录及重复本人查询入口；分离业务开发用本人查询控制器；业务专用异常处理限定范围并优先执行，全局处理器兜底 |
| 部署入口 | build.py依次执行两个原工程verify、前端lint/test/api构建、交付verify，白名单打包并记录文件哈希与源码摘要；manage.py校验包、交互私有配置、只对空库初始化、通过私有管道设置虚构账号口令、前台启动；证明与图片目录外置并检查真实路径互不包含 |
| 验证生成 | 6项JUnit整合/目录测试；真实ZIP解压、MySQL空库、正式登录、完整业务及重启的HTTP脚本；结果必须执行后记录，不把脚本内容当测试结果 |
| 真实失败与修订 | 首轮本机settings.xml强制离线导致新build-helper未缓存，改用仅本轮联网副本；插件3.6.1已下载；首轮Checkstyle误纳入业务资源，限制为Java；Mapper扫描漏系统探针，扩大带@Mapper接口扫描；MockMvc路径字段为空导致适配未执行，改用请求URI；整合6项随后通过；完整回归又发现限定原全局Advice破坏旧404/405 JSON，恢复全局兜底，业务Advice限定范围并优先，重新完整回归 |
| 证据与边界 | 本机日志在other/runtime/issue16；首次失败均保留；公开记录不包含口令、令牌、私有配置、证明键；未替代换机验证或学生理解责任 |

#### A-060 实际ZIP空库与重启验证、失败闭环

| 项目 | 实际记录 |
| --- | --- |
| 工具与版本核验 | macOS14.8.8 arm64；Corretto21.0.12.1、Maven3.9.16、Node24.22.2、Python3.15.0、MySQL8.4.13；Codex桌面应用版本未从标准安装路径读到，模型标识沿用当前会话GPT-6，不编造应用版本 |
| 最新需求交叉核对 | 读取需求规格说明书.docx与开发计划.docx正文，确认单JAR、外置文件、换机，以及210→270分钟和时间轴样例；读取Spring Boot3.5、Spring Security6.5、Build Helper和Connector/J官方文档 |
| 首次完整修复构建 | 账号55项（53通过、2原条件跳过）、业务48通过、前端99通过、整合6通过，Checkstyle、ESLint和构建通过；原看板分块提示保留；实际ZIP同源运行，不使用Vite |
| 真实HTTP失败与修订 | 初始化入口在新MySQL账号连接阶段失败，安全日志只输出阶段/异常类型；显式加载驱动并保留TLS；验证脚本错误关闭TLS，改为默认REQUIRED后初始化成功；随后证明上传实际201而脚本预期200，按接口修正预期；各轮失败JSON为false并完成清理 |
| 修复后的实测 | 实际解压ZIP到带空格目录，独立空库及CRUD账号、正常manage配置/初始化/启动；36次HTTP通过，真实密码登录三角色，发布审核报名、历史501确认60分钟、看板210→270，重启后时间轴/记录/证明字节一致；这是AI本机自动化，不是组员手工或换机结果 |
| 最终修订 | 新增交付文件篡改拒绝及重复口令初始化拒绝检查，资源只纳入显式application.yml；新源码/说明参与指纹；重新完整产包并复验后在后续记录填写最终摘要 |
| 修改与责任 | 本人理解、手工核验、采纳或修改说明仍由成员A确认；不代填#64/#65审批或换机完成，不关闭#16 |

#### A-061 最终包复验与证据归档

| 项目 | 实际记录 |
| --- | --- |
| 最终构建 | release-final六步退出0；账号53通过/2原条件跳过、业务48通过、交付6通过、前端99通过；Checkstyle三个工程均0违规，ESLint0错误0警告；已有看板大分块提示仍保留 |
| 最终真实运行 | 解压实际ZIP并执行管理入口，36次HTTP全通过；三角色正式密码登录，发布审批报名、501历史确认、看板210→270、时间轴+60及+1人次；应用重启后记录及私有证明字节一致 |
| 额外拒绝验证 | 修改交付README后校验拒绝并恢复原字节；重复initialize-demo在非空库拒绝；直接再次运行初始口令入口拒绝，密码摘要保持不变 |
| 版本证据 | 源码3d327b70881c2480542a5a430bb4051ce2425d1c887189b9b071c14110fa563e；JAR76f6015afaa965071f73c2985d859b749d477bec39bfbb9f21ee76138c9e690e；ZIP647784a8b3d8ee1b4ffeed9fdf09306b1efc0aedf16ece745ff0c7e4adc3990a；源码与包指纹一致，baseCommit如实为4cbb3f4 |
| 质量范围 | 新BusinessPrincipalFilter LINE27/34、DeploymentSecurity25/30、StorageDirectories17/17；不是全交付源码覆盖率；DemoPasswords真实JAR测试不混入JaCoCo或#15四模块统计 |
| 证据归档 | docs/evidence/issue16-build-a.json和issue16-deployment-a.json；文档及接口链接检查通过；git diff --check发现后端README末尾空行并已清除，复查通过；脚本语法通过 |
| 清理与原内容保护 | 本轮服务已停止，生成私有配置和证明已删除；SQL核对yi16数据库及用户残留均0；原5份文件及.gitignore暂存内容逐字节一致；本轮仅本地开发，未提交推送或创建PR |
| 未完成项 | #64公开活动图片/总结、#65最终质量配置同步复验、另一成员换机、Windows/HTTPS/备份恢复实操、学生理解与人工核验；不擅自合并或关闭Issue，不代填通过 |

#### A-062 用户授权提交、推送与创建PR

| 项目 | 实际记录 |
| --- | --- |
| 本轮授权 | 用户明确要求提交并推送当前分支，创建Issue #16的PR |
| 发布前复核 | fetch后origin/main仍为4cbb3f4；没有同分支重复PR；源码指纹与既有最终ZIP、构建和36次HTTP证据一致，原五份文件及.gitignore暂存内容逐字节一致 |
| 提交范围 | 仅#16交付工程、独立业务本人查询入口、异常处理范围、部署说明/验证/AI记录及脱敏证据；不提交other工具、ZIP、私有配置、原有个人记录或.gitignore |
| 验证策略 | 未改业务源码，复用已执行通过的最终包证据；本轮复查指纹、格式与原文件保护，不伪称重新运行全部测试 |
| PR与评审计划 | 目标main；主审D mianerworld，专项B jiaxinwei39-a11y和C OrangeTrees-Code；说明#64/#65及组员换机仍待完成，不添加关闭#16指令；创建及推送实际结果待后续记录 |
| 责任边界 | 用户已授权提交发布；学生理解与人工验证、组员复核和换机结果不由AI代填 |

#### A-063 PR #66 实际发布与评审邀请

| 项目 | 实际记录 |
| --- | --- |
| 实现提交与推送 | 2da045fc0a66ff5d5653e240b1a8ae4983a351b6，24个#16文件；成功推送origin/feature/issue-16-deployment并设置同名跟踪分支 |
| 创建渠道与真实失败 | GitHub插件创建PR返回403 Resource not accessible by integration；按chrome:control-chrome技能复用已登录Chrome标签页创建成功；插件补邀B同样403，改用Chrome Reviewers菜单成功；未修改连接器权限、账号或认证设置 |
| PR状态 | https://github.com/mianerworld/yixing-volunteer/pull/66 ，base main，head feature/issue-16-deployment，open且draft=false，已关联本对话 |
| 实际邀请 | REST核对requested_reviewers为mianerworld（D主审）、OrangeTrees-Code（C专项）、jiaxinwei39-a11y（B专项）；邀请不等于批准，未代填组员复核 |
| 已披露范围 | 正文附源码/文档、真实测试结果及#64/#65依赖；不使用关闭#16关键词；另一成员换机及学生理解责任仍待实际核验 |
| 证据版本 | 验收包仍保留开发当时基线4cbb3f4及真实JAR/ZIP摘要；源码指纹与实现提交一致，不把旧包元数据改成新提交；本次仅更新发布记录，不冒充重新构建 |
| 提交隔离 | 原五份未提交文件及.gitignore暂存状态保持，other/ZIP/私有配置未提交；本条与验证记录、证据发布字段另行提交推送至同一PR |

#### A-068 PR #66 评审核对与修订

| 项目 | 实际记录 |
| --- | --- |
| 日期、工具与授权 | 2026-12-31，OpenAI Codex / 当前会话 GPT-6，应用版本未独立核验；用户授权查看#66评审、修改、检查后提交推送并逐项回复 |
| 需求与评审 | 实时读取#16、#66全部3份CHANGES_REQUESTED及7条行内意见、README和指导书DOCX的AI披露/验证/责任要求；D工具入口/符号链接/摘要，C目录副作用/连接实例/优化模式，B根静态资源 |
| 同步与保护 | 从issue15切换issue16；5份原文件和.gitignore暂存内容备份，指定4份跟踪文件stash，合入main3de4b97生成b6feb1a，恢复--index后逐字节一致，仅删除本轮stash；#64已合并，#65仍open未合并，不擅自合并待审PR |
| AI修改源码 | build.py解析mvn/npm平台入口，摘要新增index.html和public递归资源，加入Python回归及JAR资源存在校验；目录先核验真实路径与两端权限，拒绝原目录非700且不chmod，仅新建目录700；链接专项只在明确权限/不支持时跳过 |
| AI修改安全与初始化 | 精确放行mark.svg/welcome.png/trail.svg，保留API/证明/配置/外置目录鉴权；增加只读JDBC实例探针，SQL导入前与安装连接比较server_uuid和DATABASE()，失败即停；探针不接收初始账号口令 |
| AI修改验证 | 去除部署验收全部可优化assert，重启5项实际请求显式校验并核对完成列表；新增活动图片上传/草稿匿名拒绝/发布公开/重启字节回读；8项Python测试含24个普通/环境优化/-O/-OO子进程场景，以及工具解析、摘要输入、数据库不一致无写入夹具 |
| 官方依据 | 查阅Python subprocess/shutil.which及MySQL实例标识官方文档，链接在部署说明；没有改系统签名、安全策略、浏览器凭据或权限 |
| 学生与换机边界 | 所有本机命令均由AI执行，不代填学生人工理解、另一成员换机、Windows实机、HTTPS或备份恢复验收；学生须理解修改并承担责任 |

#### A-069 真实失败、修订与完整复验

| 项目 | 实际记录 |
| --- | --- |
| 首轮构建 | 七步均退出0，账号53通过/2原条件跳过、业务62、交付10、前端118通过，Checkstyle三个工程0违规、ESLint0警告错误；8项Python测试/24子进程通过；原看板大分块提示保留 |
| 首轮包实测 | 优化模式43次HTTP通过；普通模式38次后重启连接失败，报告passed=false且cleaned=true，未覆盖为通过；定位为管理父进程先退出而旧JVM仍在优雅停止，健康探针误读旧进程；修订为等待旧监听端口关闭后重启 |
| 双实例首次失败 | 夹具使用sslMode=DISABLED导致JDBC认证阶段先失败，未把这次连接失败算作实例错配验证；改夹具为项目默认TLS REQUIRED后重测 |
| 双实例实际复测 | 启动第二独立临时MySQL8.4实例，两个实例建同名库，安装端空库、运行端有6个未设口令样本；实际JDBC与mysql读出不同server_uuid，导入前拒绝；安装库前后均0表，运行端账号摘要不变；第二实例及临时数据/配置已清理；脱敏结果待归档 |
| 后续结果 | 第二轮完整包和普通/优化整包HTTP正在执行，最终摘要及结果据实际完成后追加；本条不提前代填通过 |

#### A-070 最终包、故障负例与证据核对

| 项目 | 实际记录 |
| --- | --- |
| 最终构建 | release-v2全部7步退出0；账号53通过/2原条件跳过、业务62、交付10、前端118；Python8项含24子进程；Checkstyle/ESLint0违规，原看板分块提示保留 |
| 实际整包结果 | 普通模式与PYTHONOPTIMIZE=1各43次HTTP，均passed=true/cleaned=true；真实三角色口令登录、活动发布审批报名、历史501确认60分钟、看板210→270、时间轴+60/+1，重启5项检查全部执行；新增3个根资源匿名200、未发布图匿名401、发布及重启图匿名200且字节一致；证明匿名401、其他组织403及本人重启回读均符合预期 |
| 整包故障负例 | 只在other临时wrapper将重启证明预期值故意改错，真实请求执行后比较失败，39次HTTP后退出1、passed=false/cleaned=true，无应用文件/库数据篡改；不把预期负例失败写成回归通过 |
| 两实例最终复验 | 用最终JAR再次运行真实双MySQL同名库夹具，安装端前后0表、运行端6账号保持未初始化，识别错配拒绝且清理；首次失败记录仍保留 |
| 包版本 | 源码84a8cda0a16d90df88c0d027cc1fd5b83fb5038a11bf1426099276425a6a8db5；JAR ef116e337355b1de10c302adc42079f387c81bf61ff63510ffc0bf38895e4a8c；ZIP 104520094b5b35f7cf88547138c373abea74772d1291d507972428cd7c023e45；构建时HEAD b6feb1a和未提交标识如实保留 |
| 证据与保护 | 5份issue16-pr66-*-a.json按真实结果归档；原包历史证据不覆盖，原五文件/.gitignore暂存逐字节不变；发布前源码摘要与实际包一致 |
| 最新复审与边界 | 刷新到C复审6568852692仍针对ac7d1d8重复原7项，无新问题；本轮修改待推送复核；Windows本机只做命令解析夹具，不冒充Windows完整产包；另一成员换机/HTTPS/恢复/#65最终同步及学生责任仍待完成 |

#### A-071 实际推送、逐项回复与重新复核

| 项目 | 实际记录 |
| --- | --- |
| 实际提交与推送 | 4d7bf278a82edb09d09eaa51e33ad7329984da75，18份本轮文件；推送origin/feature/issue-16-deployment成功，远端PR head一致；原.gitignore暂存及其他记录未提交 |
| 真实通道失败 | GitHub插件行内回复及更新PR正文均403 Resource not accessible by integration，未假报修复；按已授权Chrome及chrome:control-chrome技能复用用户已登录标签页，连接正常；无障碍菜单未显示编辑项时读取DOM菜单后正常点击编辑 |
| 逐项回复 | 5104724278 → https://github.com/mianerworld/yixing-volunteer/pull/66#discussion_r5105063256; 5104724284 → https://github.com/mianerworld/yixing-volunteer/pull/66#discussion_r5105067000; 5104724293 → https://github.com/mianerworld/yixing-volunteer/pull/66#discussion_r5105067434; 5104731129 → https://github.com/mianerworld/yixing-volunteer/pull/66#discussion_r5105067898; 5104731134 → https://github.com/mianerworld/yixing-volunteer/pull/66#discussion_r5105068328; 5104731139 → https://github.com/mianerworld/yixing-volunteer/pull/66#discussion_r5105068663; 5104734547 → https://github.com/mianerworld/yixing-volunteer/pull/66#discussion_r5105069107 |
| 汇总与正文 | https://github.com/mianerworld/yixing-volunteer/pull/66#issuecomment-8240999134；正文替换旧#64未合入说明，反映main3de4b97和实际修订；REST回读与待发布文本在标准化CRLF后完全一致，GitHub将换行保存为CRLF，不是正文漏改 |
| 实际复核邀请 | REST核对requested_reviewers包含mianerworld、OrangeTrees-Code、jiaxinwei39-a11y；邀请不等于批准，未点击Resolve，PR未合并且未关闭#16 |
| 最后核验 | 原5文件及.gitignore暂存内容逐字节一致，源码摘要与实际包一致，SQL核对yi16/yi16m临时数据库及账号残留均0；仅补充发布记录，不冒充又跑全部测试；发布记录另行提交同分支 |
| 学生责任 | Windows完整产包、另一成员换机、HTTPS、备份恢复、#65最终合入后同步复验及成员A理解/人工核验仍待实际完成，不代填 |

#### A-074 PR #66 最新复审要求与主干同步

| 项目 | 实际记录 |
| --- | --- |
| 日期、授权与工具 | 2026-12-31，用户要求读取#66最新意见、修订检查后提交推送并逐项回复；OpenAI Codex / 当前GPT-6会话，精确模型快照和客户端版本未独立核验，GitHub连接器、Git、Python及现有Java/Node/Maven/MySQL工具 |
| 最新评审 | B CHANGES_REQUESTED6568972376确认旧7项修复，要求同步#65最终合入主干重新产包复验、清理README/验证记录/ADR与PR正文过时表述；C COMMENTED6569121938沿用B要求，后续APPROVED6569518929；没有新增行内问题，不将旧7项再当当前阻塞 |
| 主干与保护 | fetch主干f82917e（含#65/#61和后续#69/#70），合入65ae3cc；6份原文件及.gitignore暂存备份，仅stash原4份跟踪改动，恢复--index并逐字节一致，仅删除本轮stash；不提交PR53/PR61未跟踪评审记录 |
| AI源码修订 | 产包入口直接执行现有#65统一quality_check.py，强制A/B/C/D四核心PACKAGE LINE均≥50%、静态检查、测试及实际覆盖率产物存在后才交付verify/打包；加入backend质量Python回归，部署Python保留；源码摘要新增backend/tests以覆盖实际质量输入，build-result保存原始质量摘要 |
| AI文档修订 | README更新当前main/单JAR入口范围；部署说明更新四阶段产包及质量证据位置；ADR当前实现段注明#64/#65已同步，原架构决定/评审保留为历史；部署验证记录旧轮次明确标历史，尾部组员动作改为使用最新包换机，不再等待已合并PR |
| 验证安排与责任 | 本轮将用此组合重新完整产包、普通/优化模式空库及重启验证；实际结果完成后记录，不提前代填；另一成员换机/Windows实机/HTTPS/恢复及学生理解仍待完成，#16不关闭 |

#### A-075 最终质量组合重新产包与实际复验

| 项目 | 实际记录 |
| --- | --- |
| 完整新构建 | main f82917e与issue16当前整合，四个产包阶段退出0；质量内部五命令均退出0；账号57通过/2原条件跳过、业务84、前端125、交付10全过；部署Python8+质量Python9=17项含64子进程通过，Checkstyle三工程0、ESLint0，原看板分块提示保留 |
| 四核心覆盖率 | PACKAGE LINE A545/579=94.13%、B400/667=59.97%、C108/157=68.79%、D114/121=94.21%，全部≥50%；C分支包含独立本人查询入口，未把不同范围的主干153分母替代157；原始XML/JSON来自本轮clean verify |
| 新包HTTP与重启 | 普通与PYTHONOPTIMIZE=1各43次HTTP，均passed=true/cleaned=true；真实空库/口令登录、同源静态、活动发布审批报名、历史确认、看板210→270和时间轴+60/+1、重启图/证明字节及5项完成列表均通过；不是沿用旧包结果 |
| 同包负例 | 优化模式临时wrapper故意提供错误证明预期值，39请求后实际比较失败、退出1、passed=false且清理；当前JAR双真实MySQL同名库错配导入前拒绝，安装端0表、运行端6未初始化账号保持，清理通过；没有修改应用文件或实际业务库 |
| 实际版本 | 构建HEAD65ae3cc保留未提交修改标识；交付源码1c486698fa3537c8a5bb373c7c22b866f2d4ab252eee01460161ef4300083e53，质量源码3ac18829a5b2c5c9c740c4fd7b4097fd5b790dc0939f854a7a95f4829a67bff4（不同范围）；JAR d7f3def022f2bc8c117a9aea07e641b81b5ad5b77a083c6f655d400e32e26048；ZIP 1c0f356caf392295a0f24b1943d2f21ce19522f59495f814850aecc405e2267c |
| 证据与保护 | docs/evidence新增issue16-pr66-main构建/质量/HTML/两正常HTTP/负例/实例错配7份证据；旧证据保留且标历史；六原文件及.gitignore暂存逐字节一致；SQL核对yi16/yi16m残库及用户0/0；源码与新包一致 |
| 责任和未验证范围 | 本轮是AI本机自动化，新包未交另一成员换机；Windows实机/HTTPS/恢复/学生理解和人工验收未执行，不代填批准或关闭#16；发布结果后续实际补记 |

#### A-076 实际发布、逐项回复及复核状态

| 项目 | 实际记录 |
| --- | --- |
| 实际提交与推送 | 4398fb3b1af745ec754a9319ecd9e2d7a4f3891b，13份本次文件；合并main提交65ae3cc一同推送到origin/feature/issue-16-deployment，远端head已核对；原6份文件及.gitignore暂存保持 |
| 发布通道与实际失败 | GitHub更新正文仍403 Resource not accessible by integration，按已授权chrome:control-chrome技能复用用户已登录GitHub标签；无障碍菜单未显示编辑项时用只读DOM快照定位并正常点击编辑；未改连接器权限或浏览器认证设置 |
| 逐项实际回复 | https://github.com/mianerworld/yixing-volunteer/pull/66#issuecomment-8246420620；对B复审6568972376分两项回复主干最终质量组合重新产包与文档基线/待办，附4398fb3及7份新证据，C沿用事项一并覆盖；无新增行内问题，不重复刷旧7条讨论 |
| 正文核对 | 更新main f82917e、4阶段产包、实际57/84/125/10测试结果、四核心覆盖率、同包43+43及故障/实例负例、真实新ZIP摘要和剩余人工项目；REST回读正文及回复标准化CRLF后与拟发布内容完全一致 |
| 实际复核状态 | 推送已使B/D为待复核，保留邀请并补发C新组合复核；随后组长D独立复算当前源码和包记录并对4398fb3批准6571084712，核对时requested_reviewers为C OrangeTrees-Code、B jiaxinwei39-a11y；D未执行完整Windows产包和整包MySQL，未将其环境检查写成换机通过；C旧批准仍对应a1b5edd，不借用作新组合批准 |
| 最后检查 | 原6份文件及.gitignore暂存逐字节一致，交付源码摘要和新包一致；更新记录不影响包内代码/说明，不改写release.json构建HEAD；仅记录发布元信息，不伪称重跑整套测试；本条及验证/构建证据另行提交推送 |
| 边界 | PR仍open、未合并，未代为解决原讨论；#16保持开放，另一成员换机、Windows实机完整产包、HTTPS、恢复和学生理解/人工核验仍待实际完成；评审状态是发布时快照，后续提交由组员复核 |
