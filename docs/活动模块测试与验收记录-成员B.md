# 活动模块测试与验收记录 · #24

核对日期2026-12-30。基于活动组合源码 `20e50f68f48e458d62cefd5a6126961125083823`，本轮只补说明与证据；对应源码仍依赖 #46→#49→#50→#51，不代表 main 已包含这些功能。#24 保持开放。

## 本轮独立执行

| 检查 | 结果与范围 |
| --- | --- |
| 业务工程 `clean verify` | 47项全部通过，0失败、0错误、0跳过；JUnit/Mockito，不启动真实数据库 |
| Checkstyle | 0违规；service与activity包门槛通过 |
| 活动包 JaCoCo 行覆盖率 | 包级XML/HTML统计391已覆盖、276未覆盖，共667行，58.62% ≥ 50% |
| 前端 | 提交内73项测试通过；`npm run lint` 0问题；API模式生产构建通过 |
| 操作说明 | 对照当前模板、按钮、状态规则与已有截图核对，不冒充本轮新增浏览器执行 |

活动包包含控制器、Service、Store、图片类及记录类型，没有为达到门槛而排除困难代码。JaCoCo只使用本次`clean verify`生成的执行数据，没有混入HTTP或浏览器执行；不将本结果称为A正式认证工程的覆盖率。

类级CSV相加为391已覆盖、277未覆盖，因为不同类可能共享源码行，不能直接当成包级分母。已分别核对CSV与XML类级计数、源码文件与包级计数；验收采用JaCoCo XML的activity包直接LINE counter，即391/667。原始数据保留，未人为删除一行。

## 原始报告与复现

本次独立目录为 [2026-12-30-formal-auth](evidence/issue24/2026-12-30-formal-auth/verification.json)：

- [完整HTML/XML/CSV报告ZIP](evidence/issue24/2026-12-30-formal-auth/jacoco-report.zip)，解压后打开`index.html`，进入`cn.yixing.participation.activity`。
- [原始XML](evidence/issue24/2026-12-30-formal-auth/jacoco.xml)、[类级CSV](evidence/issue24/2026-12-30-formal-auth/jacoco.csv)、[本次exec](evidence/issue24/2026-12-30-formal-auth/jacoco.exec)。未覆盖行可以在HTML中逐项查看。
- [结构化核验结果](evidence/issue24/2026-12-30-formal-auth/verification.json)，包含源码提交、源码树、测试数、门槛及口径说明。

首轮255/424=60.14%的旧报告仍在原`evidence/issue24`根目录，与本次的功能范围/分母不同；不能仅凭百分比下降认定回归。当前覆盖包含新增搜索、图片和总结代码。

在项目根目录执行，前提为JDK17+、Maven3.9+及前端锁文件对应的Node/npm；A基础工程仍按其JDK21约定，下面的Maven命令仅指独立业务工程：

```text
mvn -B -ntp -f backend/participation/pom.xml clean verify
cd frontend
npm ci
npm test
npm run lint
npm run build
```

`npm ci`是新副本安装步骤；本次复用已有依赖，只执行测试、lint和build，没有称作重新安装。Maven/Node不在PATH时可按[旧阶段记录](成员B-阶段任务与测试记录.md)使用本机显式路径。报告在`backend/participation/target/site/jacoco`，`clean`会重建临时target，但不得覆盖已归档的历史证据。

## ESLint交接清单

供A汇总的实际记录：2026-12-30、源码20e50f6、前端73项、ESLint0问题、API构建通过。此次没有新增前端业务代码，未将后端Checkstyle结果写成ESLint结果；未向A另发消息或代填A的汇总表。

## 操作与人工验收

[图文用户操作说明](活动模块用户操作说明-成员B.md)覆盖组织创建/图文上传/送审，管理员预览/批准/驳回，志愿者搜索/详情/报名，修改复审保留旧版与报名，及历史总结发布/修改。附四张此前实际浏览器截图，明确图片选择首次上传的人工待办。

| #24验收要求 | 当前状态 |
| --- | --- |
| 活动核心模块行覆盖≥50%、报告与命令 | 已完成本轮47项干净执行和报告归档，包级58.62% |
| ESLint数量与修复结果可交A汇总 | 本轮0问题，记录已形成；A汇总与人工确认未代填 |
| 按说明串联图文发布、搜索、报名、历史总结 | 说明已完成；已有HTTP/浏览器证据可查，非作者组员试用仍待填写 |

正式账号53次HTTP和三角色浏览器是上一轮实际结果，本次未重跑；SQL准备实名、档案、管理员和历史活动的边界见[原交接记录](正式认证与活动模块联调-成员B.md)。#56已合入main，但本次验证的活动组合基线20e50f6仍使用维护者准备的实名测试账号，本轮未验证正式实名全流程，不宣称本轮已完成真正实名审核链验收；#23的六组JMeter前后对照也尚未执行，不能用47项单元测试或报名/审批并发代替。

## AI使用

OpenAI Codex辅助核对Issue、源码与截图、编写用户说明，执行本轮Maven/前端检查、导出并交叉核对报告。初次归档时发现类级CSV与包级XML分母差1，已按分别对应的计数层级复核并保留原始数据，没有把报告读取失败当作测试失败或篡改覆盖率。学生本人理解、组员评审与非作者试用均待实际完成。
