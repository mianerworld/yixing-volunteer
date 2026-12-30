# M2 · 活动 103 换版联调记录

2026-12-30，按 [#25 最后一项验收标准](https://github.com/mianerworld/yixing-volunteer/issues/25) 和 [#45 联调清单](https://github.com/mianerworld/yixing-volunteer/pull/45) 验证。**三种状态的列表和详情共 6 组检查全部通过。** 活动编号始终为 103，报名 502 始终为 REGISTERED，已报 1 人，剩余 19 / 20。

测试使用 [#49 的提交 37a300c](https://github.com/mianerworld/yixing-volunteer/commit/37a300c77f0e80e477acb922c0a8292475c5c3c8)。联调时 main 已合入 #45，#49 尚未合并。以下结果仅对应本次测试提交。

| 申请与状态 | 候选版 | 生效版 | 两处显示的标题与地点 | 页面证据 |
|---|---:|---:|---|---|
| 4 待审 | 1004 | 1003 | 校园公益集市 · 图书馆 | [列表](pending-list.png) · [详情](pending-detail.png) |
| 4 驳回 | 1004 | 1003 | 校园公益集市 · 图书馆 | [列表](rejected-list.png) · [详情](rejected-detail.png) |
| 5 批准 | 1005 | 1005 | 校园公益义卖 · 体育馆 | [列表](approved-list.png) · [详情](approved-detail.png) |

[脱敏记录](results.json) 包含匿名 GET 请求的活动 103 响应字段、数据库回查结果和已报名志愿者看到的页面文字。待审和驳回阶段分别重新请求并截图，公开展示相同，两个阶段的对应截图逐字节一致。申请号与审核状态以数据库回查为准。

## 复验步骤

1. 在独立 MySQL 8.4.4 空库依次执行 `database/01_schema.sql`、`database/02_demo.sql`。使用 Java 17 对 `backend/participation` 执行 Maven verify，启动 participation-demo。前端以 `VITE_AUTH_MODE=api` 构建并将 /api 代理至该服务。
2. 用虚构志愿者 vol_a 调用 `POST /api/activities/103/registrations` 一次，保留返回的报名编号。此时修改申请 4 待审。执行下方核对步骤。
3. 用 admin_demo 调用 `POST /api/admin/activity-review-applications/4/decision`，指定基线 1003、候选 1004、REJECTED 和驳回原因。再次核对。
4. 用 org_a 调用 `POST /api/activities/103/drafts`，从驳回版 1004 复制，基线为 1003。使用返回的新草稿编号和修订号调用 `POST /api/activities/103/review-applications`。管理员批准新申请 5，最后核对。驳回记录保持原样，未通过手工改表切换版本。

每次核对均匿名请求 `GET /api/activities` 和 `GET /api/activities/103`，两者均返回 HTTP 200。检查标题、地点、生效版、人数和余量，匿名响应的本人报名状态应为 null。Chrome 使用志愿者演示登录接口取得的会话，分别重新加载 `#/volunteer/activities` 与 `#/volunteer/activities/103`，检查活动卡片、详情和“查看报名记录”入口。按当前申请号回查以下字段，复验时以实际生成的编号为准。

```sql
SELECT a.effective_version_id, a.registered_count, r.id AS registration_id,
       r.status AS registration_status, x.status AS review_status, x.candidate_version_id
FROM activity a
JOIN registration r ON r.activity_id = a.id
JOIN activity_review_application x ON x.activity_id = a.id
WHERE a.id = 103 AND x.id IN (4, 5)
ORDER BY x.id;
```

## 验证范围与 AI 记录

OpenAI Codex 辅助核对需求、搭建断网临时环境、执行 HTTP 请求和 SQL 回查、驱动 Chrome 159 截图并整理结果。使用虚构数据，浏览器通过演示登录会话进入页面，未测试登录表单、正式认证或人工操作。未代填人工验收。若合入前版本读取或展示逻辑变化，应在更新后的代码上复验。
