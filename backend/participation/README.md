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

> **版本说明**　下方步骤按所在分支的验签实现使用。独立基线 `d553291` 的 `JWT_SECRET` 和 `tokenVersion` 仅用于隔离测试。#11 实际签发 `ver`，使用 `JWT_SECRET_BASE64`，前端默认使用 API 模式。联调前请核对所用分支，参见 [M3 正式令牌联调](#m3-正式令牌联调)。

1. 在空 MySQL 库按顺序执行 [01_schema.sql](../../database/01_schema.sql)、[02_demo.sql](../../database/02_demo.sql)、[03_verify.sql](../../database/03_verify.sql)。第二步只用于虚构数据。脚本不清库，不可重复导入。开放场次以初始化日加 7 天计算，两场历史活动取上月同月。占位摘要 `!` 不可用于实际密码登录。旧库先备份，再按[迁移说明](../../docs/数据库设计-成员C.md)核对是否需要执行 04、05。
2. 正式账号联调配置 `DB_HOST`、`DB_PORT`、`DB_NAME`、`DB_USER`、`DB_PASSWORD`，以及与 A 服务相同的 `JWT_SECRET_BASE64`（至少 32 个随机字节的 Base64，参见 [A 的配置说明](../../docs/Issue11-认证实现与验证.md)）。执行 `cd backend/participation && mvn verify && java -jar target/participation-0.1.0.jar --server.port=8081`。A 使用 `DB_USERNAME`，本服务使用 `DB_USER`，必须指向同一个已初始化业务库。密钥仅注入本地服务，不提交或交给前端。
3. 正常模式接受 A 签发的 HS256 Bearer JWT：`sub` 为十进制用户 ID，会话版本统一读 `ver`，要求 `iss=yixing`、`aud` 包含 `yixing-web`、有效 `iat/exp`。每次业务调用仍重新读取账号状态、角色、实名和数据库 `token_version`。旧 `tokenVersion` 令牌需重新登录，不做双字段回退。当前采用两个现有 JAR 共享数据库与令牌；尚未把 C/B 的启动类、安全配置和业务代码迁入 A 的单体 JAR。
4. 前端默认使用真实 API；执行 `npm ci` 和 `VITE_AUTH_MODE=api API_TARGET=http://127.0.0.1:8080 PARTICIPATION_TARGET=http://127.0.0.1:8081 npm run dev`。活动、报名、服务确认、组织活动、活动审核、活动图片、时间轴、榜单、统计看板、本人报名列表 `/api/users/me/registrations`（含分页参数）及详情 `/api/users/me/registrations/{id}` 走业务服务；其余 `/api`（含登录、本人资料、实名认证、证明材料及实名审核）走 A。兼容原 `API_TARGET=业务 AUTH_TARGET=认证` 配置；`AUTH_TARGET` 优先指定认证目标，`PARTICIPATION_TARGET` 优先指定业务目标，缺省均回退 `API_TARGET`。生产反向代理需配置同样的路由，Vite 配置不构成生产部署。真实实名操作与71次HTTP证据见[B的真实实名联调记录](../../docs/真实实名认证联调-成员B.md)。
5. 原独立演示/并发脚本仅限隔离库。演示模式显式启用 `participation-demo`，注入随机 UTF-8 `JWT_SECRET` 和 `DEMO_PASSWORD`；`local.sh test` 则不启用演示 profile，同时将测试密钥字节编码为 `JWT_SECRET_BASE64`。`system_test.py` 仍用同一测试专用 `JWT_SECRET` 构造 `ver/iss/aud/iat/exp` 夹具令牌，不能将其写成 A 真实登录验证。`local.sh` 自动选择端口并在退出时清理临时库。完整交接说明见 [B 的正式认证联调记录](../../docs/正式认证与活动模块联调-成员B.md)。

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

## Windows 隔离回归

C 的 Linux 入口 `local.sh test` 和 `local.sh auth-test` 保留。Windows 可在已完成 Maven 打包、已安装 `tests/requirements.txt` 中依赖的 Python 环境下，从仓库根目录运行：

```powershell
python backend/participation/tests/windows_modes.py --output D:\Codex\yixing-test-new --mysql-bin 'C:\Program Files\MySQL\MySQL Server 8.0\bin' --java-home '你的完整JDK目录'
# 含 #49 后加 --check-browse，额外要求列表/详情名额与本人状态检查通过
```

输出目录必须不存在；脚本只在该目录初始化全新 MySQL，随机回环端口、独立库及密钥，依次运行现有 `system_test.py`、实际 A `JwtService` + C `AuthFlow`、独立演示 profile。结束会停止本轮自建进程，保留私有数据目录便于排查；不连接团队已有数据库。仅 `results.json`、`system-test.log`、`auth-test.log` 经检查后可用于评审，勿公开其他运行日志、数据库目录或环境。该入口不替代浏览器、真实密码登录、实名审核全链路或 Linux/MySQL 8.4 验收。本次 Windows/MySQL 8.0.46 结果见 [C 评审同步记录](../../docs/C评审-main同步与回归-成员B.md)。
