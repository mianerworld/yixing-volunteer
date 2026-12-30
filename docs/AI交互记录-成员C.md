# AI 交互记录 · 成员 C

时间为 2026-12-28。使用 OpenAI Codex（GPT-6）阅读本地《软件系统开发实践》项目实践指导书（2026版）、仓库需求和 #25–#32，按选题七的个人分工辅助设计、实现、验证和整理报告。成员 C 已确认完成本人核验，未提供分项操作和个人修改明细。以下标注的测试由工具执行。

| 阶段 | 交给工具的任务 | 生成内容与自动检查 | 本人核验和修改明细 |
|---|---|---|---|
| 需求与设计 | 对照选题七及已合并需求，明确报名、换版、统计归属 | E-R 图、10 表字典和 SQL，空库初始化、换版模拟和唯一约束检查 | 待补充明细 |
| 开发 | 完成 #27–#30，保留 A、B、D 联调边界 | Spring Boot 和 MyBatis-Plus 事务、Vue 页面，独立演示适配器。运行 Checkstyle、ESLint 和构建 | 待补充明细 |
| 测试 | 验证 B1–B6、S1–S6 和 P02、P03 | JUnit、Mockito、JaCoCo、Vitest、HTTP 并发、浏览器走查和 SQL 对照。修复测试桩默认值，调整故障注入方式 | 待补充明细 |
| 文档 | 整理运行方式、测试报告和答辩材料 | 结合实际输出记录环境、结果和未验证项，未代填个人贡献或团队审批 | 待补充明细 |

## 核验与协作记录待补项

- [ ] 阅读[数据库设计](数据库设计-成员C.md)，跟踪 501 → 102 → 22 的归属，解释为什么换版后报名仍能追溯。向 A、B、D 核对字段和接口。
- [ ] 运行 `bash backend/participation/local.sh demo`，本人走查报名、名单、出勤、缺席及越权边界，记下日期、输入、预期和实际。确认自己可以解释为什么时间在取得锁后读取。
- [ ] 运行 `bash backend/participation/local.sh test`，对照三种人数、失败回滚和服务记录唯一键。检查 JaCoCo 行覆盖率及实际报告。
- [ ] 根据个人理解完成修改并复测，在表格补充本人实际操作、修改内容和理由。检查演示口令、学号、实名材料和本机路径未进入公开内容。
- [ ] 记录实际提交、PR、评审与修订链接。汇总其他成员交付的测试证据，标出仍未通过或未验证的范围。

## 已有协作依据

[架构评审 #38](https://github.com/mianerworld/yixing-volunteer/pull/38#pullrequestreview-6527181392) 讨论了活动换版、报名行锁、缺席和样例编号。[后续评审](https://github.com/mianerworld/yixing-volunteer/pull/38#pullrequestreview-6527582210) 指出了创建后续草稿的接口缺口。这些记录属于架构讨论，不代表本分支已经过同伴审核。

## 2026-12-29 · PR #41 评审修订

使用 OpenAI Codex（GPT-6）根据[名单重试意见](https://github.com/mianerworld/yixing-volunteer/pull/41#discussion_r5080666462)和[草稿持久化意见](https://github.com/mianerworld/yixing-volunteer/pull/41#discussion_r5080691909)调整活动选择、版本约束、演示数据和数据字典，补充 Vue 回归用例与 MySQL 双会话测试。隔离环境运行 local.sh test，前端 24 项、后端 8 项及 HTTP 并发检查通过。#18 的草稿创建、冻结和驳回重提按 SQL 事务验证，尚未联调正式草稿接口。本人复核与采纳情况待补。

## 2026-12-29 · M2 数据库复验

使用 OpenAI Codex 辅助核对 #25、#26 与已合并的 [#41](https://github.com/mianerworld/yixing-volunteer/pull/41)，补充只读核查 SQL 和[数据库设计 §3.4](数据库设计-成员C.md#34-m2-空库复验与分工记录)。Codex 在禁用网络的临时 MySQL 8.4.4 实例中执行建表、演示数据、查询和回滚测试，核对字段类型、唯一约束、统计与换版。未接入真实账号，未执行页面联调。本轮本人操作待实际核验后补充。

## 2026-12-30 · M3 报名与确认回归

OpenAI Codex 辅助核对 #27–#30，调整名单的姓名查询、刷新及分页逻辑，补充 Vitest 和 Python HTTP 断言。四套断网临时副本分别运行 local.sh test，Chrome 使用虚构组织账号复验姓名筛选。组合验证临时解决公开路由冲突，未修改 B、D 分支。详见[系统测试报告 §5](系统测试报告-成员C.md#5-m3-报名与确认联调)。正式认证与本人核验尚待完成。

## 2026-12-29 · #44 合并后补记

使用 OpenAI Codex 核对 [A 的专项评审](https://github.com/mianerworld/yixing-volunteer/pull/44#pullrequestreview-6541333783)与 [D 的复审](https://github.com/mianerworld/yixing-volunteer/pull/44#pullrequestreview-6541238838)，补充证明归属与用途校验的分工，整理 T02-2 联调清单。本次仅核对文档、源码和评审记录。MySQL 8.4.13 结果来自 A 的复验，未重新运行数据库或页面测试。

## 2026-12-30 · M2 活动换版联调

使用 OpenAI Codex 辅助核对 #25、#45 与 #49，在断网临时环境启动 MySQL、Spring Boot 和 Chrome，调用报名、驳回、复制、送审及批准接口，核对匿名响应、已报名页面和数据库。六组检查均通过，结果及版本见 [T02-2 记录](evidence/T02-2/README.md)。使用虚构数据和演示登录，未代填个人核验与采纳情况。
