# 真实实名认证与活动、报名联调 · 成员 B

2026-12-30，关联 #18～#24、A 的 #12（PR #56）及 C 的正式令牌适配（PR #57）。结果限于本地组合分支，不等同于组员人工验收或相关 Issue 关闭。

## 组合版本与改动

在独立工作树 D:\Codex\yixing-real-verification 的 integration/real-verification 分支，从 #51 的 20e50f6 组合活动代码合入 main 905ceb0（包含 #56、#57），并合入 #59 密码显隐和 #58 阶段操作说明。原工作树与旧试用端口23118保留。发布前进一步同步 #51 最新已评审修订01381e4；保留其代理实现、双模式HTTP代理测试和现有回归记录。

复用仓库已有 A/C 实现，无新增依赖。解决两个集成冲突：

- 正常业务验签复用 C 的 FormalJwtDecoder，固定 HS256，并校验 issuer、audience、iat/exp/nbf、正整数 sub 和非负整数 ver。保留 canonical ver，不再额外生成 tokenVersion；演示 profile 的 UTF-8 密钥与正常 Base64 密钥仍隔离。业务调用重新读取数据库账号、实名和会话版本。
- Vite 保留 A 的 API_TARGET=auth、PARTICIPATION_TARGET=business 配置，并兼容 B 旧 AUTH_TARGET 写法。私有实名证明和管理员实名审核去 A，活动图片、活动审核、组织活动及本人报名去 C/B。查询参数边界也覆盖。代理测试同时启动真实上游 HTTP 服务器验证路由。

## 环境与真实 HTTP 结果

新隔离库 yixing_rv_0f94d381_test，实际 MySQL 8.0.46；按最新01_schema初始化，不导入02_demo。单独创建只具此库 CRUD 权限的账号。A23919、业务23918、前端23218均仅本机回环地址；正常模式，无 participation-demo。两服务共用库、Base64密钥，JVM UTC，数据库会话使用固定+08:00；A 使用sslMode=REQUIRED。所有71次请求均经过实际Vite代理。

管理员仅由一次SQL将本次新注册账号提升为ADMIN，这是隔离初始化，不是用户管理功能。**实名状态、修订号、组织/志愿者档案全部由真实提交和审批接口产生，未通过SQL设为已通过。** 证明只用无个人信息的24×24测试图片。

| 检查 | 实际结果 |
| --- | --- |
| 新注册组织/志愿者 | UNSUBMITTED、revision0，无实名档案；未通过组织发布403，普通用户访问实名管理403 |
| 私有证明 | 组织上传201；志愿者上传403，非法图片415；匿名读取401、他组织403、本人/管理员200；no-store和nosniff；活动图片入口不能读取证明 |
| 组织实名 | 提交待审、重复提交409、退回原因回读、修改重提revision2、旧revision审批409、批准、重复审批409 |
| 活动发布 | 获批组织上传活动图片、创建草稿、送审、管理员批准；草稿匿名404，生效图公开200 |
| 志愿者实名/报名 | 提交、退回、原因回读、重提、旧revision拒绝、批准；通过前报名403，通过后201，重复409 |
| 本人状态 | 分页报名total1，公开详情REGISTERED、人数1；公开详情不含proofId |
| 已通过后修改实名 | 组织/志愿者再次待审，发布/新报名立即403，原报名逐字段保留；再次批准后同一JWT恢复权限、第二场报名201，total2 |

原始[71次HTTP证据](evidence/real-verification-activity-b.json)按执行时间保留，后续浏览器又新增一条报名，不将两个阶段写成同一数据库快照。

## 浏览器实际验证

使用Edge原生窗口、同一23218地址，HTTP注册的新虚构账号，真实A密码登录：

1. 未实名组织自动进入组织中心。填写资料后，由用户人工在系统文件选择器选sample.png，其余表单与审核操作由Codex执行。上传完成，本人“查看证明”显示私有Blob图片。
2. 组织提交后待审核，资料/提交按钮禁用。管理员实名列表选择账号5，能查看同一证明；填写原因退回。组织重新登录能看到准确原因，修改负责人并重提。
3. 管理员读取修改后的负责人并批准，页面提示“认证已通过”。组织再次登录直接进入活动管理并显示新建活动表单。
4. 志愿者6未通过时活动页显示“先完成实名认证”；个人中心填写姓名学号并提交。管理员批准后，志愿者登录进入活动1详情，真实点击报名并确认，成功后余量4/5变3/5、已报1变2。
5. 刷新详情仍显示已报名和3/5；“我的报名”显示本人1条待参加记录。最后退出，回到空登录表单；未保存测试密码。

[浏览器逐项记录](evidence/real-verification-browser-b.json)。组织活动发布审核和实名资料再提交后的即时权限检查由上述HTTP覆盖，本轮浏览器组织范围到获批后活动管理入口，不夸大为重新执行了所有活动编辑、总结页面。

![组织待审与受保护证明预览](evidence/real-verification-pending-b.jpg)

![管理员实名批准](evidence/real-verification-approved-b.jpg)

![获批志愿者报名后刷新](evidence/real-verification-registration-b.jpg)

## 构建与复现

| 验证 | 本轮结果 |
| --- | --- |
| A backend clean verify | 38项：36通过、2个可选MySQL专项跳过；Checkstyle、打包、JaCoCo和enforcer通过；旧TLS依赖下载阻塞已消除 |
| C/B backend/participation clean verify | 51项全部通过；Checkstyle及service/activity覆盖率门槛通过 |
| 前端 | 首轮18文件89项通过；发布前保留#51新增双模式代理测试后，18文件90项通过；ESLint零警告、生产构建通过 |

[两模块Surefire汇总](evidence/real-verification-build-b.json)、[前端结果](evidence/real-verification-frontend-b.json)。MySQL专项跳过不影响另外明确运行的真实MySQL HTTP检查，但不能把跳过写成单元测试通过。

后端按两个pom分别执行mvn clean verify，前端执行npm run test、npm run lint、npm run build。先按业务README和A配置启动同库两服务、Vite，再从仓库根目录运行：

~~~powershell
$env:YIXING_VERIFICATION_CONFIG='D:\Codex\yixing-real-verification-run\private-config.json'
node backend/participation/tests/real_verification_activity_test.mjs
~~~

私有配置不入Git：DB_HOST、DB_PORT、DB_NAME、DB_USER、DB_PASSWORD、MYSQL_EXE、FRONTEND_PORT、TRIAL_PASSWORD。脚本只允许127.0.0.1与yixing_rv_<十六进制>_test命名；维护者需事先创建空隔离库及独立CRUD用户、部署最新schema。每次执行注册新账号，不重设现有用户；输出公开证据只含结果和虚构ID，浏览器账号口令另存私有目录。可用YIXING_FIXTURE_PNG替换仓库提供的测试图片。脚本会生成新浏览器账号清单，复跑后不要混用前次账号和本次证据。

## 发布前增量核验

同步 #51 的01381e4后，保留其简化代理实现及PARTICIPATION_TARGET/AUTH_TARGET两种真实HTTP代理测试。安全配置只调整控制流和注释，继续使用本轮已测的canonical ver，无身份或权限策略改动。重新执行业务mvn test，51项零失败；前端90项、ESLint零警告和生产构建通过。71次真实实名HTTP与浏览器截图保留原时间范围，没有伪称同步后重新执行整套浏览器流程。

本PR以最新#51分支为基线，#58用户说明和#59登录显隐作为已集成的配套提交；#59已有C的APPROVED，不要求重复评审该登录控件。本次只请C复核实名/报名身份衔接及新增记录，不重复邀请A/D重审原有专项。相关Issue保持开放。

## 交接边界与AI记录

这是两个已有JAR共享数据库和JWT的开发联调；单JAR归并、MySQL8.4目标验证、JMeter六组性能、非作者组员实际试用仍另行处理，未声明已完成。A实名审核与活动发布审核是两条独立审批链；本轮不合并团队PR、不关闭Issue，也不自动重复邀请已评审成员。

OpenAI Codex辅助核对已合入实现、解决代理/验签冲突、运行构建及隔离HTTP，并执行浏览器验证；用户人工选取组织证明。Windows窗口输入及原生文件选择器定位曾受工具限制，按实际选择与最终页面核实后才记录通过。第一次前端命令误在根目录触发npx下载提示，立即取消，之后全部使用既有frontend依赖，无新增依赖。文档处理首次命中Windows Python别名后改用已有Node完成。学生理解确认和组员评审不由AI代填。

另外用户已确认此前登录失败是复制密码时多复制了冒号，隐藏输入无法核对；已在登录修订记录更新事实，未修改密码语义或重设账号。
