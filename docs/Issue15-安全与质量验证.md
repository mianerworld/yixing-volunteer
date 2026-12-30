### Issue #15 安全与质量验证

2026-12-30，成员 A，从最新 main `4cbb3f413bbc057669d82eda147d331c09e13752` 创建 `feature/issue-15-security-quality`；实现提交 `4917469737e3fdcbefb54cbdb7e7b83e48d31f78` 已推送，[PR #65](https://github.com/mianerworld/yixing-volunteer/pull/65) 已创建，等待评审与人工验收

**需求依据**：[Issue #15](https://github.com/mianerworld/yixing-volunteer/issues/15)、[架构模块分工](系统架构设计.md)、课程指导书的 AI 披露、测试真实性及人工责任要求；#63 已由用户手动合并，成员 C 的后续专项复核未因此被写作已通过

#### 实现与统计范围

- 账号 POM 保留原整体门槛，并给 auth、security、verification、users、profile 包增加各自 50% 的 LINE 门槛
- 业务 POM 保留 service 和 activity 门槛，增加 statistics 50% 门槛；Surefire 延迟读取独立 JaCoCo 代理参数，保留附加 argLine；verify 要求 exec、XML、HTML 文件存在
- 新增 [quality_check.py](../backend/tests/quality_check.py)，每次 clean verify 两套工程，运行前端测试、ESLint JSON 和 API 构建；按包级 LINE 计数生成四模块 JSON/HTML，不重复累计类和源文件计数，不四舍五入决定达标，缺模块、缺报告、零可执行行或命令失败均返回非零
- 新增 [AuthServiceTest](../backend/src/test/java/cn/edu/hebut/yixing/auth/AuthServiceTest.java) 四项 Mockito/JUnit 检查：重复注册后不再读取账号、未知账号即使编码器返回匹配也不签发、占位摘要异常会走虚拟摘要并拒绝、停用账号密码正确仍不签发
- 新增 [security_http_test.py](../backend/tests/security_http_test.py)，用当前 SQL、新建随机库、两套实际 JAR 和真实密码登录核验，不启用演示 profile，不手工签发令牌；拒绝写入前后逐表快照比较，只公开脱敏响应和布尔断言

| 核心模块 | 统计包范围 | 本轮已覆盖 / 可执行行 | 行覆盖率 | 50% 门槛 |
| --- | --- | ---: | ---: | --- |
| A 账号 | cn.edu.hebut.yixing 下 auth、security、verification、users、profile，含这些包的子包 | 545 / 579 | 94.13% | 通过 |
| B 活动 | cn.yixing.participation.activity 及子包 | 305 / 505 | 60.40% | 通过 |
| C 报名与确认 | cn.yixing.participation 下 controller、mapper、service 及子包，包含 DemoLogin | 100 / 152 | 65.79% | 通过 |
| D 统计 | cn.yixing.participation.statistics 及子包 | 114 / 121 | 94.21% | 通过 |

A 不包含启动类、通用响应和基础探针；C 不包含活动/统计及共用启动、安全适配类，避免重复计数；同一个包只计一次，Mapper 接口与 SQL XML 中无可执行 Java 行的部分不产生行覆盖率。C 的控制层为 22/73，不以 service 单包 73/74 代替整模块结果

基线已有 55 项账号测试、48 项业务测试、99 项前端测试，新增 Mockito 测试后账号为 59 项，覆盖率数值未增加；不宣称本次新测试提高了四模块行覆盖率，新增价值为明确依赖调用和令牌不签发的回归断言

**真实证据**：[质量 JSON](evidence/issue15-quality-a.json)包含包计数、源码指纹、命令退出码和测试/静态结果；[四模块汇总截图](evidence/issue15-quality-summary.jpg)、[账号原生 JaCoCo](evidence/issue15-primary-jacoco.jpg)、[业务原生 JaCoCo](evidence/issue15-business-jacoco.jpg)均由浏览器打开本轮实际生成的 HTML 后截图，无手工改图。原生 JaCoCo 的 Cov. 为指令覆盖率，行覆盖率须由 Lines 与 Missed 计算，不能混用

[表格区域截图](evidence/issue15-core-coverage.jpg)为同一真实页面的浏览器区域截取，便于在聊天中查看

![本轮四核心模块行覆盖率](evidence/issue15-quality-summary.jpg)

#### 安全用例与实际结果

环境：macOS arm64，Corretto21.0.12.1、Maven3.9.16、MySQL8.4.13、Node24.22.2、Vitest3.2.7、Python3.15.0；账号 JaCoCo0.8.16、业务 JaCoCo0.8.13；两套实际 JAR 以 JVM UTC 运行，数据库会话 +08:00

测试只在随机 `yi15_*` 库中导入当前01+02；使用注册接口生成测试密码摘要，将其设给虚构演示账号，再实际调用账号密码登录接口取得令牌；实名 APPROVED 来自演示夹具，不将此轮记作实名提交审批全链路。证明 PNG 由脚本生成并真实上传，测试库中的联系方式和学号放置唯一虚构标记以检查泄露

| 用例 | 身份、操作及预期 | 本轮实测 |
| --- | --- | --- |
| AUTHZ-01 | vol_a PATCH /api/admin/users/21/verification，无管理员权限应403 | 403，data=null，九张相关表前后相同 |
| AUTHZ-02 | vol_a PATCH /api/admin/users/21 尝试停用组织，应403 | 403，账号、资料及业务数据未变化 |
| AUTHZ-03 | org_a 确认归属 org_b 的报名501，应403 | 403，报名仍未确认，没有新增服务或时长 |
| AUTHZ-04 | org_b 对归属 org_a 的报名498提交缺席，应403 | 403，原已确认记录及分钟保持 |
| PRIVACY-01 | vol_b 读取 vol_a 的报名501，应404 | 404，data=null，无他人记录 |
| PRIVACY-02/03 | 匿名、另一组织读取 org_a 实际上传的私有证明 | 匿名401、另一组织403，无证明内容 |
| PUBLIC-01/02 | 匿名读取公开活动列表、活动103详情，无学号、联系方式、证明或存储键 | 两次200，递归检查私有键及夹具标记均未泄露，公开虚构响应保留于JSON |
| PUBLIC-03 | 匿名读取公益榜，无个人私有字段及原始标记 | 200，仅公开排行数据，昵称按既有规则遮罩 |
| 正例对照 | 实际主办方 org_b 确认501；管理员读账号列表；本人读自己的联系方式 | 确认201，新增有效60分钟；管理员列表200，本人联系方式存在但公开响应不含该值 |

共22次HTTP请求通过，包括注册、5次真实登录、业务身份回读、上传、拒绝与公开接口及正例；不是22项独立攻击类型。每个拒绝用例都比较 user_account、volunteer_profile、organization_profile、file_asset、activity、activity_version、activity_review_application、registration、service_record 九表快照

[脱敏安全证据](evidence/issue15-security-a.json)保留方法、路径、状态、错误响应及数据库不变断言，不保存Authorization、密码、令牌、私有文件路径或私有资料原值；本轮临时库、账号、JAR进程、复制JAR和证明文件均已清理，既有业务库保持

#### 静态检查、失败修正与复查

| 检查 | 基线 | 本轮最终 | 修复或遗留 |
| --- | --- | --- | --- |
| 账号 Checkstyle | 0 | 0 | 无静态规则违规需修复 |
| 业务 Checkstyle | 0 | 0 | 无静态规则违规需修复 |
| 前端 ESLint | 0错误、0警告 | 0错误、0警告 | 沿用B代码及既有规则，统一入口实际复跑 |
| 账号 JUnit/Mockito | 55项，53通过、2条件跳过 | 59项，57通过、2条件跳过 | 新增4项全通过，2项原有MySQL条件测试未运行 |
| 业务 JUnit/Mockito | 48通过 | 48通过 | JaCoCo包门槛和产物检查均通过 |
| 前端 Vitest/API构建 | 99通过/构建通过 | 99通过/构建通过 | 原有大于500kB分块提示仍在，非ESLint违规，交由性能优化处理 |
| 质量解析器负例 | 新增 | 6项通过 | 50%边界、四舍五入不误判、缺包、零行、负计数和缺文件 |
| 覆盖率代理缺失 | 业务原无产物兜底 | 独立副本关闭JaCoCo后构建失败，符合预期 | 明确缺exec/XML/HTML，真实报告未借用该副本 |

**实际失败**：首轮新增 Mockito 测试的 Account 编号传 int，目标为 Long，出现2条编译错误；改为1L/2L后从clean verify完整复查通过。首轮HTTP因缺少新JAR在创建数据库前停止，生成passed=false记录；修正构建后22次请求通过。另一次临时计数读取脚本未处理无可执行行的接口包，已对空counter分支处理；最终质量入口有零行及缺包负例

失败轮日志保留在 `other/runtime/issue15/quality-final/`、`security-run.log`，最终为 `quality-rerun/`、`http-rerun/`，这些本地日志不作为公开凭据材料提交。未发现本轮要求范围内的业务权限缺陷，不虚构安全漏洞修复记录

#### 复现方式与人工验收边界

在仓库根执行，JDK21、Maven、Node及已安装前端依赖必须可用；现有本机 `other/dev-env.sh` 仅用于本机工具和离线缓存，不是随仓库交付的通用环境配置

本机先加载工具路径和 Maven 离线设置；该命令不启动MySQL

```bash
source other/dev-env.sh
```

先验证质量核验器的失败边界；`discover -s` 指定测试目录，`-p`仅运行该文件，`-v`显示各用例名

```bash
python3 -B -m unittest discover -s backend/tests -p test_quality_check.py -v
```

统一质量检查会依次运行两套 `clean verify`、前端Vitest、ESLint JSON和API构建，并从新报告核对四模块；输出目录必须不存在，不能覆盖旧证据；任何命令、静态或覆盖率失败返回非零。macOS本机 PATH 前置已安装的Node，避免其他Node签名环境影响

```bash
PATH="/usr/local/bin:$PATH" python3 -B backend/tests/quality_check.py --output other/runtime/issue15/quality-new
```

安全回归需先成功构建两套JAR，再给出MySQL客户端、已有本地管理员连接配置及新证据目录；管理员连接仅用于创建/删除本轮随机库/账号，应用只获该库CRUD权限，业务请求不使用管理员数据库权限。配置文件须在本机创建，不提交密码；MySQL端口非3306时额外设置ISSUE15_DB_PORT

```bash
ISSUE15_MYSQL="$PWD/other/tools/mysql-8.4.13.1-macos15-arm64/bin/mysql" ISSUE15_MYSQL_CONFIG="$PWD/other/runtime/mysql/root.cnf" ISSUE15_EVIDENCE_DIR="$PWD/other/runtime/issue15/http-new" python3 -B backend/tests/security_http_test.py
```

三个环境变量分别指定客户端绝对路径、私有连接文件绝对路径、新建证据目录；`$PWD`是当前仓库目录，前缀赋值仅对本次Python进程及其子进程生效。脚本退出后查看security.json的passed和cleaned均为true，逐项结果与预期一致才算该轮通过

Python的 `-B` 禁止写入本地字节码缓存，不改变测试逻辑；输出目录另取新名字以保留每轮原证据

其他机器将上述工具路径替换为实际安装路径，Maven/Node在PATH内即可；未在Windows复跑本轮Python入口或验收，不将跨平台写法当作换机通过

| 验收项 | AI实际结果 | 学生/组员人工状态 |
| --- | --- | --- |
| 两类安全测试及脱敏证据 | 已执行并保留 | 待本人理解、核对用例和证据 |
| 四核心模块行覆盖率及真实截图 | 已生成并核对 | 待组员按范围复核 |
| 静态检查与修复/遗留清单 | 已列明 | 待本人核验 |
| 代码提交、PR评审 | 实现4917469已提交推送，PR#65为open、非草稿 | 已邀请D主审及B/C专项，实际评审待完成 |
| Issue #15关闭及最终验收 | 未关闭 | 评审和人工验收后决定 |

AI工具、生成范围、失败纠正及责任边界见[Issue15 AI记录](AI交互记录-成员A-Issue15.md)。官方规则依据：[JaCoCo check](https://www.jacoco.org/jacoco/trunk/doc/check-mojo.html)、[JaCoCo report](https://www.jacoco.org/jacoco/trunk/doc/report-mojo.html)、[ESLint格式化报告](https://eslint.org/docs/latest/use/formatters/)
