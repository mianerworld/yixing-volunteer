# C 评审后的 main 同步与回归 · 成员 B

关联 [#46 C 评审](https://github.com/mianerworld/yixing-volunteer/pull/46#pullrequestreview-6556629160)。基线为 #46 `94f47a8` 与 main `905ceb0`；后续功能 PR 依赖链保持 #46 → #49 → #50 → #51，不提前改为 main，不合并 PR，不关闭 Issue。

## 修改

- 正常模式直接复用 main 的 `FormalJwtDecoder`，不保留重复的正式校验实现。统一签名字段 `ver` 与内部 tokenVersion 映射，保留 issuer/audience/时间/主体约束。匿名活动读取与独立演示模式均保留。
- 开发代理采用 main 的默认认证目标与 `PARTICIPATION_TARGET` 业务目标，并兼容旧 `AUTH_TARGET`。实名认证、证明和实名审核走认证端；活动、带分页报名、组织活动及活动图片走业务端。
- 两组代理测试合并，新增真实 HTTP 请求验证两套双服务配置及路由边界，不只匹配配置字符串。

## #46 实测

| 检查 | 结果与范围 |
| --- | --- |
| Maven clean verify | 27 项，Checkstyle 0，既有覆盖率门槛通过 |
| 前端 test / lint / build | 66 项，ESLint 0，生产构建通过 |
| Windows 隔离 MySQL `test` | 原 system_test.py 通过；匿名公开详情 200、匿名创建 401 |
| Windows 隔离 MySQL `auth-test` | 编译实际 A JwtService 与原 C AuthFlow，真实 HTTP 通过；未调用密码登录 |
| 显式演示 profile | 存在不同正式密钥时仍能独立登录与本人查询 |

[机器摘要](evidence/c-review-main-sync/46/results.json)、[业务测试输出](evidence/c-review-main-sync/46/system-test.txt)、[认证交接输出](evidence/c-review-main-sync/46/auth-test.txt)。可复现入口与参数见 [README](../backend/participation/README.md#windows-隔离回归)。测试只使用新建的独立 MySQL 8.0.46、随机回环端口和随机密钥，结束核对本轮进程已停止，未连接已有试用实例。

本轮没有运行 Linux `local.sh`、MySQL 8.4、浏览器、真实密码登录及实名认证完整链路，不将上述自动化结果表述为这些验证通过。最初私有脚本误用 #49 才有的列表路由作为 #46 就绪断言，修正为已有公开详情后，在新实例完整重跑三模式通过。测试入口只复用仓库现有固定版本 Python 依赖，没有新增依赖。

## AI 与人工评审

OpenAI Codex 辅助处理新增差异、隔离回归及记录；C 已在修订前对 #49 的 6d5c8c3、#50 的 e8d7763、#51 的 20e50f6 正式主审通过，这些批准保留为历史事实。三者没有新的功能阻塞反馈，本次仅同步 C 要求的前置认证/代理修订；请 C 只检查各自旧头至新头的增量，原功能审批不重新展开。本次不重请职责未受影响的 A/D；新的组合提交仍由 C 决定是否更新批准。

## #49 同步回归

修订前基线 6d5c8c3。Maven clean verify **37 项**、Checkstyle 0、既有覆盖率门槛通过；前端 **71 项**、ESLint 0、生产构建通过。隔离 MySQL 三模式通过，使用 `--check-browse` 要求业务夹具及实际 A 签发的 C AuthFlow 都验证列表/详情名额与本人状态。

[机器摘要](evidence/c-review-main-sync/49/results.json)、[业务输出](evidence/c-review-main-sync/49/system-test.txt)、[认证输出](evidence/c-review-main-sync/49/auth-test.txt)。未复测浏览器，不以原基线结果代替新组合。#20/#21 保持开放，目标保留 #46 分支。

## #50 同步回归

修订前基线 e8d7763。Maven clean verify **45 项**、Checkstyle 0、既有覆盖率门槛通过；前端 **83 项**、ESLint 0、生产构建通过，含编辑器和鉴权 Blob 图片预览既有用例。富文本图片匿名 GET 规则保留，证明文件路由仍归 A。隔离 MySQL 三模式通过并启用 `--check-browse`。

[机器摘要](evidence/c-review-main-sync/50/results.json)、[业务输出](evidence/c-review-main-sync/50/system-test.txt)、[认证输出](evidence/c-review-main-sync/50/auth-test.txt)。本轮系统脚本覆盖认证、报名与活动浏览，没有重新操作浏览器上传，不将其作为富文本上传端到端新证据。#19 保持开放，目标保留 #49 分支。

## #51 同步回归

修订前基线 20e50f6。Maven clean verify **51 项**、Checkstyle 0、既有覆盖率门槛通过；前端 **87 项**、ESLint 0、生产构建通过，含总结/介绍草稿独立保存和上传状态等既有用例。隔离 MySQL 三模式通过并启用 `--check-browse`，本轮进程均已停止。

[机器摘要](evidence/c-review-main-sync/51/results.json)、[业务输出](evidence/c-review-main-sync/51/system-test.txt)、[认证输出](evidence/c-review-main-sync/51/auth-test.txt)。本轮系统脚本不新增总结发布的端到端证据，不复用旧浏览器结果声称新组合已人工验收。#22 保持开放，目标保留 #50 分支。
