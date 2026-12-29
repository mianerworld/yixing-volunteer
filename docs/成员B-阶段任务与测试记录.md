# 成员 B 当前任务与 #24 阶段验证

核对日期：2026-12-29。GitHub #17–#24 当前均开放；不能把代码完成、AI 验证或 PR 已提交等同于人工验收。

| 任务 | 当前进展 | 现阶段可推进内容 |
| --- | --- | --- |
| #17 原型 | #36/#39 交付导航、原型、预览与评审记录；Issue 尚开放 | 按三项验收清单整理最终索引，由组员确认后收尾 |
| #18 草稿与审核 | #46 已推送 f17214d，等待 C/A 增量复审；报名与演示身份已可测试 | 优先响应后续评审，正式身份等 A 集成后联调 |
| #19 富文本图片 | HTML 文本清洗已实现，编辑器和图片存储未实现 | 先按接口约定评估编辑器与图片校验，公开权限须绑定生效版本 |
| #20 搜索、#21 详情 | 当前 C 的参与列表仅支撑报名；公开详情已有基础接口 | 下一开发优先项：独立列表查询、多条件分页、详情路由和服务端状态，复用 C 报名按钮；可用演示身份开发 |
| #22 总结 | 数据库已有字段，真实总结接口和页面未实现 | 可先实现已结束、主办方校验与纯文本/受限格式，图文整体验收依赖 #19 |
| #23 性能 | 真实报名/审批并发已测，但不是要求的 JMeter 六组压测 | 可先准备计划和数据；列表/详情/看板稳定后再做 50/100 并发前后对照，不能以现有并发结果替代 |
| #24 测试与操作说明 | 本轮完成当前活动包覆盖率门槛；见下 | 后续随查询、图片和总结扩展回归；完整图文操作说明和组员试用仍待功能齐备 |

## 本轮 #24 覆盖率子项

分支 `feature/issue-24-activity-tests` 基于 #46 的 f17214d，新建测试分支以保持原 PR 评审范围稳定。未新增依赖，未改活动业务实现。

原 Maven 门槛只检查 `*/service`，不能说明 `cn.yixing.participation.activity` 的覆盖率。本轮新增活动包 PACKAGE/LINE/COVEREDRATIO >= 0.50 的独立门槛，不排除控制器、存储类、记录类型或困难分支。

在 #46 已有测试上新增六项业务回归：

- 获批活动创建独立草稿、保留公开版和报名人数、拒绝第二份草稿。
- 拒绝错误基线、跨组织来源和不存在来源。
- 主办方详情分别返回草稿与公开版容量，拒绝其他组织读取。
- 公开详情只使用生效版本，未发布活动返回 404。
- 审核详情包含版本差异与最新人数，历史分页保留申请。
- 驳回必须填写原因，合法驳回只改变申请，不切换公开版。

执行 `clean verify`，防止混入旧执行数据。结果：后端 26 项（活动 18 项、报名 8 项）全部通过；Checkstyle 0 违规；打包与原 service 包、活动包两项覆盖率门槛均通过。活动包 JaCoCo 行覆盖为 **255/424 = 60.14%**。

证据：[原始 JaCoCo CSV](evidence/issue24/jacoco.csv)、[完整 HTML/XML/CSV 报告压缩包](evidence/issue24/jacoco-report.zip)。解压后打开 index.html，进入 activity 包查看未覆盖行；其他包的未覆盖数据一并保留，不代表那些模块完成验收。

Windows 复现命令（在仓库根目录 PowerShell 执行，Maven/JDK 路径按本机配置替换）：

```powershell
$env:JAVA_HOME='D:\IDEA\IntelliJ IDEA Community Edition 2025.2.4\jbr'
& 'D:\IDEA\IntelliJ IDEA Community Edition 2025.2.4\plugins\maven\lib\maven3\bin\mvn.cmd' -B -ntp '-Dmaven.repo.local=D:\Codex\frontend-tools\maven-cache' -f backend/participation/pom.xml clean verify
```

常规 JDK 17+、Maven 在 PATH 的环境可执行：

```text
mvn -B -f backend/participation/pom.xml clean verify
```

前端本轮执行 ESLint，结果为 0 问题，可交 A 汇总。

本轮测试使用 JUnit/Mockito，不依赖数据库；不替代已有真实 MySQL/HTTP 和浏览器结果，也不证明所有并发调度均正确。未覆盖的 ActivityStore SQL、控制器和其他分支可在后续功能开发中补测。#24 完整验收还包括查询与总结测试、ESLint 汇总、图文操作说明和另一组员试用，保持开放。

## AI 使用与人工核验

OpenAI Codex 辅助核对 Issues、补充测试、配置门槛及运行 Maven。首次新增测试因 Mockito 的 Long 默认值不是 null，调整为显式模拟查无来源后重跑通过。上述结果均为 AI 执行的自动化验证，不代填学生本人理解确认或组员评审。
