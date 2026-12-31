# #23 测试基线冻结记录

状态：FROZEN，executionEnabled=false。完成准备与验证，未执行六组正式压测，不能据此判断响应时间、P90、TPS 或错误率达标。

## 冻结对象

- 代码：mianerworld/yixing-volunteer，main 的 3de4b977e543aa50e5bedec823bc51c97d05d44d（#64 合并提交）。独立干净工作树 D:\Codex\yixing-issue23-baseline，未改动原项目分支。
- 清单：freeze-baseline.json；完整环境、固定账号 ID、接口预期值、计时参数见 config/campaign.local.json。源代码、数据快照、七个执行工具文件及两个 JAR 均有摘要记录。
- 原生 Apache JMeter 5.6.3，Groovy 3.0.20；官方 ZIP SHA512 校验通过，来源和安装记录见 SOURCES.md、D:\Codex\yixing-issue23-tools\installation.json。便携启动器只设置本进程 Java/PATH，不修改系统环境。
- Java 21.0.9；鉴权/业务 JVM 分别固定 512 MiB 堆、G1GC；Hikari 池分别 5/10。JMeter 固定 1 GiB 堆。实际启动参数已写入冻结清单。
- MySQL 实际版本 8.0.46，127.0.0.1:23623；独立数据目录及应用账号，应用权限仅限该库 CRUD。不是其他 MySQL 版本的验证结果。
- CPU i9-14900HX，24 核/32 线程，内存 34,141,495,296 字节。被测服务、MySQL 和负载发生器同机，正式测量须控制其他工作负载；所得结果仅适用于此拓扑。

## 数据与接口预期

专用库 yixing_perf_20261231_16ea3e86_test：1,051 个账号、10,000 条已发布活动、50,000 条报名、25,000 条服务记录。账号与业务数据均为合成测试夹具，实名状态由 SQL 预置，不代表本次重测了实名流程。

11 张表的快照在另一新建验证库完整恢复，逐表行数及全部字段内容摘要一致；验证库随后删除，原专用库数据在接口预检前后保持一致。不存在名额超限、登记人数不一致、服务记录归属不一致或确认记录缺少服务记录。快照约 9.83 MB，路径及摘要见 validation/dataset-freeze.json；包含测试账号密码散列，仅存 runtime/private，不可提交 GitHub。

固定 VOLUNTEER ID 52 测列表和详情；固定 ORGANIZATION ID 2 测看板。列表总数 10,000，第一页固定 20 个 ID 已记录。详情 ID 1001、生效版本 1001、已报名 5、剩余 95、状态 OPEN。组织看板累计 30,000 分钟、100 名志愿者、500 次参与、20 条活动。未来活动夹具在 2035-06-29 前有效。

本阶段 HTTP 操作：造数前真实注册 1 次、登录 2 次、三个业务接口各预检 1 次，均成功。业务预检不计入性能指标，没有正式压力请求。

## 验证证据

- validation/jmeter-runtime.json：真实 SaveService.loadTree 加载 JMX，9 个组件；3 段 Groovy 编译通过；6 个纯内存正反断言及测量窗口检查通过。未启动引擎、未执行 HTTP 采样器。
- validation/dataset-freeze.json：快照、逐表内容摘要、恢复验证、接口预检及 MySQL 设置。
- validation/offline-tests.log：9 项离线测试通过。
- D:\Codex\yixing-issue23-runtime\logs\auth-build.log：mvn clean verify 成功，55 项测试（53 通过、2 跳过），无失败/错误；业务 business-build.log：62 项通过，无失败/错误；原有代码检查及覆盖率门禁通过。
- 默认 run --case list-50 为 DRY_RUN，networkRequests=0；未传 --enable-execution，冻结文件 executionEnabled=false。结果模板 12 行继续保留 NOT_RUN。

## 环境恢复与后续边界

本阶段结束已停止本次鉴权、业务和 MySQL 进程，23623/24323/24324 三个端口已释放；保留数据目录、私有配置和快照。启停脚本语法检查通过；下次启动仍须检查就绪、数据摘要与接口预检。

```powershell
& 'D:\Codex\yixing-issue23-runtime\manage-mysql.ps1' -Action Start
# 确认 MySQL 就绪后，再启动两个应用（不会启动 JMeter）
& 'D:\Codex\yixing-issue23-runtime\start-apps.ps1' -Start
# 用完停止本次专用实例
& 'D:\Codex\yixing-issue23-runtime\stop-stack.ps1'
```

当前冻结文件不允许执行压测。下一阶段明确开始正式压测后，需要保留本次冻结文件另建启用清单，核对代码/JAR/工具摘要、恢复相同数据、获取新令牌，再依次运行列表/详情/看板的 50/100 线程六组；30 秒爬坡、60 秒预热、120 秒测量、15 秒尾部、组间冷却至少 30 秒、思考时间 200 毫秒。保存完整原始 JTL、测量窗及报告；优化后严格保持相同协议与数据再做比较。

#23 仍开放；本次没有推送代码、创建 PR 或发布评审。AI 辅助完成准备脚本、造数与验证记录；尚待组员人工复核及正式压测。