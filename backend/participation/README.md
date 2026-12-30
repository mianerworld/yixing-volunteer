# 成员 C · 报名与服务确认

关联 #25–#32。数据库见[建表脚本](../../database/01_schema.sql)、[数据字典与 E-R 图](../../docs/数据库设计-成员C.md)。验证情况见[系统测试报告](../../docs/系统测试报告-成员C.md)和 [AI 使用记录](../../docs/AI交互记录-成员C.md)。

## 本机演示

在仓库根目录以普通用户运行。两个命令分别创建新的本机临时库，端口由脚本选择，互不依赖。测试完成或正常退出会删除该次临时库。保留真实业务数据时请用下文的独立库方式。

```bash
bash backend/participation/local.sh demo
# 演示结束后按 Ctrl+C
bash backend/participation/local.sh test
```

1. 打开 <http://127.0.0.1:15173/>。本次口令由终端随机生成。用 vol_a 登录，查看活动大厅中的校园公益集市，确认报名后进入“我的报名”，刷新核对待参加状态。点击“报名详情”查看编号与处理结果，展开另一条会收起前一条。可换 vol_b、vol_c 测试其他志愿者。
2. 退出，使用 org_a 查看“报名名单”，选择校园公益集市，按“甲”检索。历史场次图书整理有 2 条已确认、1 条缺席。
3. 使用 org_b 进入“服务确认”，选择陪伴阅读。为志愿者甲填写“绘本导读”和 60 分钟。保存后刷新，无法重复确认。换 vol_a 登录，在“我的报名”核对记录。有效服务全站由 210 变成 270 分钟。再次启动演示可从初始数据改测缺席。
4. 测试命令运行 Maven、前端检查和真实 HTTP 并发脚本。以最后的 PASS 为准。打开 `backend/participation/target/site/jacoco/index.html` 查看覆盖率。运行时请勿在其他进程中重建同一 JAR。

本机便携工具在 Git 忽略的 `.yixing-tools/`。新克隆不含这些二进制文件。另机需 Linux、Bash、JDK 17、Maven 3.9、MySQL 8.4 的 mysqld、OpenSSL、Node 22.18+ 与 npm、Python 3.10+。用虚拟环境安装测试库后运行同一命令，首次构建需要联网。普通用户须能在临时目录启动自己的 MySQL 实例。

```bash
python3 -m venv /tmp/yixing-c-venv
source /tmp/yixing-c-venv/bin/activate
python3 -m pip install -r backend/participation/tests/requirements.txt
bash backend/participation/local.sh test
```

## 独立库与团队联调

1. 新库执行 [01_schema.sql](../../database/01_schema.sql)。仅在独立演示空库继续导入 [02_demo.sql](../../database/02_demo.sql)，用 [03_verify.sql](../../database/03_verify.sql) 核对。演示账号密码摘要为占位符，不能用于正式登录。旧库先备份并核对结构，仅缺实名修订号时按[迁移说明](../../docs/数据库设计-成员C.md)升级。
2. 按[认证服务文档](../README.md)启动正式后端（示例端口 8080）。报名服务设置同库的 `DB_HOST`、`DB_PORT`、`DB_NAME`、`DB_USER`、`DB_PASSWORD`，其中认证服务使用 `DB_USERNAME`。两端注入相同的 `JWT_SECRET_BASE64`，报名服务将正式令牌的 `ver` 映射为内部会话版本。不要开启演示登录。用独立端口启动报名服务，例如在 `backend/participation` 执行 `mvn verify && java -jar target/participation-0.1.0.jar --server.port=8081`。
3. 在 `frontend` 执行 `npm ci` 和 `VITE_AUTH_MODE=api API_TARGET=http://127.0.0.1:8080 PARTICIPATION_TARGET=http://127.0.0.1:8081 npm run dev`。登录、本人资料与实名审核走认证端，活动、报名详情、名单和服务确认走报名端。未配置第二目标时，所有请求都走 API_TARGET。
4. 独立并发测试请使用上面的 `local.sh test`，脚本只在临时库使用随机 `JWT_SECRET`。要复验正式签发与报名详情，请运行 [auth-test](#m3-正式令牌联调)。

## 接口及状态

所有路径以 `/api` 开头，响应包含 code、message、data 和 requestId。服务端从身份令牌确定操作者。未登录 401，无权限 403，资源缺失 404，非法输入 400，状态冲突 409。表中的查询均需登录。

| 方法和路径 | 身份与输入 | 成功响应 data |
|---|---|---|
| GET /participation/activities | 志愿者看生效版，已实名组织仅看自己的生效版。after 为上一页末尾 ID | 按 ID 升序最多 100 条，含时间、地点、余量和可报名状态 |
| POST /activities/{id}/registrations | 已实名志愿者，无请求体 | 201，id、activityId、status |
| GET /users/me/registrations | 志愿者本人，status、page、pageSize | items、total、page、pageSize |
| GET /users/me/registrations/{id} | 仅本人报名编号 | 活动时间地点、报名时间、出勤状态、出勤处理时间 handledAt（处理后）、已确认分钟和内容 |
| GET /activities/{id}/registrations | 已实名主办方，keyword 搜索姓名，另可传 status 和分页 | 分页名单，含姓名，不返回学号、联系方式或证明 |
| POST /registrations/{id}/confirmation | 已实名主办方，已结束。出勤传 attendance、minutes、content，缺席只传 attendance | 出勤 201，缺席 200。registrationId、status、serviceRecordId |

分页从 1 开始，默认每页 20，上限 100。REGISTERED 结合北京时间派生 UPCOMING、ONGOING、PENDING，最终状态为 CONFIRMED 或 ABSENT。示例为对报名 501 的出勤请求和重复提交响应。

```json
{"attendance":"PRESENT","minutes":60,"content":"绘本导读"}
```

```json
{"code":"ALREADY_HANDLED","message":"该报名已处理，请刷新名单","data":null,"requestId":"demo-request"}
```

缺席请求为 `{"attendance":"ABSENT"}`，成功后 serviceRecordId 为空。分钟必须为 1 到活动实际总分钟数之间的整数，时长向下取整，非空白内容最多 2000 字符。

## 事务设计与答辩要点

[ParticipationService](src/main/java/cn/yixing/participation/service/ParticipationService.java) 使用 READ COMMITTED。先共享锁定账号以校验实名和会话，再与审批共用活动行锁。MySQL 的 NOW 在语句开始时取值，独立的下一条查询才读取时间及生效版，避免锁等待跨过截止时仍接受请求。报名写入包括两步。

```sql
UPDATE activity SET registered_count=registered_count+1
WHERE id=#{id} AND registered_count < #{capacity}
```

更新行数为 0 时拒绝满员请求。更新成功再插报名，联合唯一键防重复。异常必须离开事务边界，Spring 才会同时回滚名额。数据库约束可挡住绕开页面的重复请求。代价是同场活动报名串行，不同活动可以并行。

确认按活动、报名依次加锁，再检查结束时刻、归属和 REGISTERED。条件更新只允许一次转为终态，出勤才插入服务记录，缺席保留原报名。统计以已确认记录的整数分钟求和，按生效活动结束月份归属。

## 移除本机工具

停止脚本后，在仓库根目录删除 `.yixing-tools/` 即移除本次便携 JDK、Maven 和本地依赖缓存、MySQL、Node、Python 测试库。可另删 `frontend/node_modules/`、`frontend/dist/`、`backend/participation/target/` 清理依赖和构建产物。源码、数据库脚本、证据和指导书都在这些目录之外。另机自行创建的 Python 虚拟环境先 deactivate，再删除对应目录。

## M3 跨模块回归

默认的 `bash backend/participation/local.sh test` 只依赖报名与确认模块。它检查个人详情、按状态筛选的本人列表和主办方名单，并在临时库中调整测试场次 203 的时段，覆盖待参加、进行中、待确认和缺席。场次 102 的报名 501 另测待确认到已确认。

在已集成相应接口的代码副本中，可显式启用以下检查。每次都由脚本创建新库。联调分支需要将本次更新的 `tests/system_test.py` 一同放入副本，使用仓库根目录运行。

```bash
# 含 #47 统计接口，核对确认前后两个时点
CHECK_STATS=1 bash backend/participation/local.sh test
# 含 #49 活动列表及详情，核对最后一个名额与本人状态
CHECK_BROWSE=1 bash backend/participation/local.sh test
# 同一后端同时提供两组接口
CHECK_STATS=1 CHECK_BROWSE=1 bash backend/participation/local.sh test
```

开启后若接口缺失或返回错误，测试会失败。统计检查应输出两行 `P04 HTTP`，浏览检查应输出 `B1 HTTP`，整轮最后一行为 `PASS`。测试仅使用本轮临时密钥和虚构身份，未验证正式登录签发。

## M3 正式令牌联调

从 main 的 `905ceb0` 起，可直接执行 `bash backend/participation/local.sh auth-test`。命令核对本人报名详情和组织确认后的处理时间、内容与分钟数。活动浏览和统计的可选断言需要对应的接口。

| 联调副本所含代码 | 在仓库根目录运行 | 额外核对 |
|---|---|---|
| 本次改动和 #49（包含 #46） | `CHECK_BROWSE=1 bash backend/participation/local.sh auth-test` | 活动 103 的列表、详情余量和本人报名状态 |
| 本次改动和 #47 | `CHECK_STATS=1 bash backend/participation/local.sh auth-test` | 服务确认后的本人时间轴、榜单、全站及组织看板 |

使用完整 JDK（含 javac 和 jar）。脚本新建临时库，生成本次专用的随机密钥，使用报名工程的依赖将 #11 的 Account、UserRole 和 JwtService 编译到临时目录。[AuthFlow](tests/AuthFlow.java) 通过 JwtService.issue 为虚构身份签发令牌，经 HTTP 访问报名工程；启动时不启用演示登录。检查本人及组织授权、重复报名和确认、停用与恢复后旧会话失效。失败时检查退出码和首个断言，测试结束后自动清理。未调用密码登录或浏览器，也不向报名 JAR 打包签发程序。

按状态筛选本人记录或组织名单时，服务只取一次数据库时间，列表与总数共用该时刻。未筛选状态时，详情和列表沿用 MySQL 语句时间。重新翻页是新的请求，状态会按最新时间计算。
