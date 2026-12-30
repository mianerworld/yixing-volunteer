# 已批准活动成果与 main 整合 · 成员 B

2026-12-30。关联 #19、#22、#18、#24、#12，相关开放Issue保持开放，不因代码整合代填验收。

## 整合对象与兼容修订

初始以 main 73594a1 为基线，发布前又同步已合入 #63 个人中心的 main 4cbb3f4，合入 feature/issue-22-activity-summary 的 cfc4fee。该来源包含 #50 富文本/图片、#51 总结、#59 登录显隐和 #62 真实实名认证联调的已批准成果；保留各自作者和原评审记录，不重新实现功能。main 已有 #47/#52 统计/看板、#60 用户管理及 #63 普通资料/实名组合个人中心一并保留。

只有一处文件合并冲突：SecurityConfig 合并双方允许的GET路由，继续公开生效活动、活动图片和排行榜；私有实名证明、本人时间轴、统计看板和写接口保留鉴权。

依照C在[#62批准意见](https://github.com/mianerworld/yixing-volunteer/pull/62)提出的兼容要求，StatisticsController的身份字段从tokenVersion改为ver，对应既有控制器夹具同步。正式验签器不生成旧字段别名。原FormalStatisticsAccessTest在组合版本复现200预期/实际401，修复后该测试及全套业务回归通过。没有新增依赖，也没有放宽令牌、角色、组织归属或实名检查。

## 本轮实际验证

| 检查 | 结果 |
| --- | --- |
| A工程 clean verify | 55项：53通过、2个可选MySQL专项跳过；Checkstyle、JaCoCo、enforcer通过 |
| C/B业务工程 clean verify | 62项全通过、Checkstyle零违规、service/activity覆盖率门槛通过 |
| 前端 | 21文件118项通过，ESLint零警告，生产构建通过；保留Vite大包提示，未宣称体积优化 |
| 真实名/发布/报名 | 新MySQL8.0.46隔离实例、正常模式、真实Vite代理，原71次HTTP脚本完整通过 |
| 时间轴/看板/总结 | 新增30次HTTP通过，真实A密码登录令牌只有ver；时间轴和看板读取成功；拒绝匿名、错误角色、未实名组织及跨组织查询 |
| 非零统计 | 测试活动经组织真实服务确认产生60分钟，志愿者时间轴、组织及管理员按组织筛选的看板均一致；无记录的另一组织为0 |
| 图文成果 | 真实上传SUMMARY图片并保存总结，匿名回读正文/更新时间一致，公开图是有效PNG且尺寸保持；未结束总结409 |
| 实名重提 | 组织重提进入PENDING，同一令牌看板403；真实批准后同一令牌恢复200，60分钟数据保留 |

公开证据：[构建与整合摘要](evidence/approved-main/validation.json)、[71次实名结果](evidence/approved-main/real-verification.json)、[30次统计与成果结果](evidence/approved-main/statistics-summary.json)。历史证据和截图未覆盖；本次未重跑浏览器，不把此前截图写成本轮截图。

## 隔离与复现

原测试库23518以外的实例和用户数据未修改。新库仅导入01_schema，应用账号仅具此库CRUD权限。两服务均为UTC JVM，MySQL会话固定北京时间，A连接使用TLS。仅为本轮新建账号的管理员角色初始化使用SQL；实名状态、档案、报名和服务确认全部经真实接口产生。为测试已结束活动，只对本轮新库中主办方名下的一场生效版本设置历史起止时间；这属于测试夹具，不是允许产品中的已报名活动改时段。

先在全新隔离库启动同一组合A/C-B JAR及Vite。私有配置及实际运行日志在本机D:\Codex\yixing-approved-main-run，未提交口令、JWT或密钥。YIXING_VERIFICATION_CONFIG所需字段同[真实实名记录](真实实名认证联调-成员B.md)，端口以私有配置为准。在准备好的临时运行目录执行两个脚本，避免覆盖历史公开证据：

~~~powershell
$env:YIXING_VERIFICATION_CONFIG='D:\Codex\yixing-approved-main-run\private-config.json'
node D:\Codex\yixing-approved-main\backend\participation\tests\real_verification_activity_test.mjs
node D:\Codex\yixing-approved-main\backend\participation\tests\main_statistics_handoff_test.mjs
~~~

发布前同步 #63 后，业务源文件与此前62项完整构建一致；只补跑实际受影响的A后端和前端，再完整重跑71+30次HTTP，加入组织/志愿者普通资料读取200。两个脚本均经过实际Vite代理。

本次专用A、业务、Vite进程和MySQL实例在验证后已停止，四个专用端口均释放；新库文件与私有配置保留，所有旧实例/数据未修改。

后一个脚本依赖前一个生成的新账号清单，应完整重跑前置脚本后再执行，不能将已确认夹具当成新报名重放。所有测试图及姓名学号均虚构。首次补充脚本错误地要求重编码后的活动图片与原始字节完全一致，已按现有安全重编码行为修正为PNG格式/尺寸检查，重新创建账号夹具后完整通过；不是修改图片存储规则以迎合测试。

## 评审与交付边界

本次整合遵循原有固定主审C，复核范围为main兼容修订和本轮证据，沿用原功能批准。代码整合不等于组员人工验收，不关闭相关开放Issue，也不把 #58 草稿的人工试用待办记成完成。单JAR归并、目标MySQL8.4整合复测、JMeter六组性能和非作者组员试用仍单独跟踪。

OpenAI Codex辅助核对原批准、解决冲突、按C意见调整字段、运行测试与整理证据；原FormalStatisticsAccessTest先复现再通过。学生理解、C对转main后的兼容修订最终主审和人工验收由本人记录，不自审代批。
