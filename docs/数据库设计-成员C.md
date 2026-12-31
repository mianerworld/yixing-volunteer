# 益行数据库设计与数据字典

选题七 · 成员 C · #25、#26 · 2026-12-30 · 已汇总四人数据库设计评审，T02-2 在 #49 分支完成[列表与详情联调](evidence/T02-2/README.md)

依据仓库[需求规格说明书](需求规格说明书.pdf)第 4、7 页及 [#18](https://github.com/mianerworld/yixing-volunteer/issues/18)。以 [#38](https://github.com/mianerworld/yixing-volunteer/pull/38) 修订稿作为联调参考。原六张核心表保留，活动版本、审核申请、文件和引用四张表支撑新增需求。见[空库复验与分工记录](#34-m2-空库复验与分工记录)。

## 3.1 E-R 图与关系模式

```mermaid
erDiagram
  user_account ||--o| volunteer_profile : "志愿者资料"
  user_account ||--o| organization_profile : "组织资料"
  user_account ||--o{ file_asset : "上传"
  user_account ||--o{ user_role_change : "被变更角色"
  user_account ||--o{ user_role_change : "管理员执行变更"
  file_asset o|--o| organization_profile : "证明"
  organization_profile ||--o{ activity : "主办"
  activity ||--o{ activity_version : "保存版本"
  activity o|--o| activity_version : "指向生效版"
  activity o|--o| activity_version : "指向当前草稿"
  activity_version o|--o{ activity_version : "复制来源"
  activity_version o|--o{ activity_version : "基准版本"
  activity_version ||--o| activity_review_application : "送审"
  user_account o|--o{ activity_review_application : "审批"
  activity ||--o{ activity_image : "图文引用"
  activity_version o|--o{ activity_image : "介绍图片"
  file_asset ||--o{ activity_image : "图片"
  activity ||--o{ registration : "活动报名"
  volunteer_profile ||--o{ registration : "参与"
  organization_profile o|--o{ registration : "处理出勤"
  registration ||--o| service_record : "确认出勤"
  organization_profile ||--o{ service_record : "确认"
```

账号和角色资料共享主键。注册后尚无资料，实名提交时写对应资料。管理员不建两类资料。组织、志愿者 ID 均为账号 ID。报名将志愿者与活动的多对多关系拆成两条一对多关系。服务记录通过报名回查志愿者和稳定活动，再从活动查主办方及当前版本。组织的证明归属受复合外键约束，文件用途、图片引用归属、审核权限和组织实名由 A、B 在写入和读取时检查。活动草稿创建事务先插活动，再插版本。提交后业务上至少有一个版本。

### 活动版本与 T02-2

- 场内版本号唯一。首次创建显式写入 DRAFT，来源和基线均为空。后续创建在事务中先锁活动，校验组织、当前基线、时间、无待审申请和无草稿。复制同场生效版或允许重提的驳回、失效版本及合法图片引用，记录来源和当前生效基线，修订号从 1 开始，设置草稿指针。驳回重提时来源可不同于基线。
- 仅 DRAFT 的 draft_activity_id 非空且唯一。冻结版的 frozen_activity_id 用于约束来源、基线、生效和送审引用。草稿指针只能指向同场 DRAFT。默认 FROZEN，避免漏填状态导致历史版本可编辑。
- #18 服务在活动锁内执行 PATCH，限定主办方、当前草稿指针、DRAFT、版本 ID、修订号及基线（与请求和当前生效版均用空值安全比较），成功递增修订号，冲突返回 409。送审复核同组条件，同事务先清指针，再冻结快照并插入申请，失败整体回滚。禁止解冻或直接改写历史内容。外键约束版本引用，内容更新必须通过上述条件写入。
- 单个活动只有一个生效指针，复合外键排除跨活动引用。由生成列和唯一索引限制同场仅一份 PENDING，其余值为 NULL。服务端须在同一事务内先锁活动、后锁申请，检查版本、人数、时间和权限，通过才同时写决定并切换指针。任何已报名场次都不得改变起止时间。名额小于锁后人数时保留待审，返回 409。首次到报名截止、复审到原版结束则提交失效记录后返回 409。
- 演示活动 103 的 1003 版为“校园公益集市 / 图书馆”，1004 版为“校园公益义卖 / 体育馆”。列表和详情都按生效指针读取。待审及驳回展示前者，通过后同时展示后者。报名始终引用 103，已报人数不变。系统脚本用保存点独立验证两种决定，回滚模拟数据。另见下文 T02-2 接口联调，驳回后从 1004 复制的 1005 才是最终获批版本。
- 报名与审批共用活动行锁。确认的固定顺序为用户共享锁、活动排他锁、报名排他锁。服务记录唯一键防止重复计时，缺席仅更新报名。组织、志愿者和管理员的角色互斥、服务分钟数不超过实际活动时长等跨表规则由业务层校验。

## 3.2 表名清单

| 序号 | 中文表名 | 英文表名 | 功能及对接人 |
|---|---|---|---|
| 1 | 账号 | user_account | A 的身份、实名、停用与会话版本 |
| 2 | 文件 | file_asset | A、B 的受控文件元数据 |
| 3 | 志愿者资料 | volunteer_profile | A 维护，C 按归属查询名单 |
| 4 | 组织资料 | organization_profile | A 维护，B、C 校验主办方 |
| 5 | 活动 | activity | B 管理版本指针，C 维护报名人数 |
| 6 | 活动版本 | activity_version | B 的内容、容量和时间快照 |
| 7 | 活动审核申请 | activity_review_application | B 的审批状态和历史 |
| 8 | 图片引用 | activity_image | B 的介绍和总结用图 |
| 9 | 报名 | registration | C 的参与关系与出勤结果 |
| 10 | 服务记录 | service_record | C 确认写入，D 实时聚合 |
| 11 | 角色变更归档 | user_role_change | A 的#13私有资料归档；新增设计待C专项复核 |

## 3.3 字段详细清单

MySQL 8.4、InnoDB、utf8mb4。时间统一保存北京时间，连接会话设为 +08:00，接口输出带偏移的时间。整数 ID 由数据库分配，业务使用正数。时间和时长保留到微秒与整数分钟。可空列省略时默认为 NULL，无默认值的必填列由插入方提供。外键均限制删除与更新。下表根据 [01_schema.sql](../database/01_schema.sql) 列出，枚举内直接展示可选值。索引除显式列出的项目外，还包括 InnoDB 为外键建立的支撑索引。

### 1. `user_account`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 账号编号 | `id` | `BIGINT` | PRIMARY KEY AUTO_INCREMENT |
| 2 | 登录名 | `username` | `VARCHAR(32)` | NOT NULL UNIQUE |
| 3 | 密码摘要，! 表示未设置 | `password_hash` | `VARCHAR(255)` | NOT NULL |
| 4 | 显示名 | `display_name` | `VARCHAR(50)` | NOT NULL |
| 5 | 联系方式 | `contact` | `VARCHAR(100)` | 可空 |
| 6 | 角色 | `role` | `ENUM('ADMIN','VOLUNTEER','ORGANIZATION')` | NOT NULL |
| 7 | 账号状态 | `status` | `ENUM('ACTIVE','DISABLED')` | NOT NULL DEFAULT 'ACTIVE' |
| 8 | 会话版本 | `token_version` | `BIGINT` | NOT NULL DEFAULT 0 |
| 9 | 实名状态 | `verification_status` | `ENUM('UNSUBMITTED','PENDING','APPROVED','REJECTED')` | NOT NULL DEFAULT 'UNSUBMITTED' |
| 10 | 实名提交修订号 | `verification_revision` | `BIGINT` | NOT NULL DEFAULT 0，#12 新增 |
| 11 | 实名退回原因 | `rejection_reason` | `VARCHAR(500)` | 可空 |

### 2. `file_asset`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 文件编号 | `id` | `BIGINT` | PRIMARY KEY AUTO_INCREMENT |
| 2 | 上传账号 | `owner_user_id` | `BIGINT` | NOT NULL |
| 3 | 用途 | `purpose` | `ENUM('PROOF','DESCRIPTION','SUMMARY')` | NOT NULL |
| 4 | 私有存储键 | `storage_key` | `VARCHAR(255)` | NOT NULL UNIQUE |
| 5 | 文件格式 | `mime_type` | `VARCHAR(100)` | NOT NULL |

- `UNIQUE (owner_user_id,id)`
- `FOREIGN KEY (owner_user_id) REFERENCES user_account(id)`

### 3. `volunteer_profile`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 志愿者账号 | `user_id` | `BIGINT` | PRIMARY KEY |
| 2 | 姓名 | `real_name` | `VARCHAR(100)` | NOT NULL |
| 3 | 学号 | `student_number` | `VARCHAR(100)` | NOT NULL UNIQUE |

- `FOREIGN KEY (user_id) REFERENCES user_account(id)`

### 4. `organization_profile`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 组织账号 | `user_id` | `BIGINT` | PRIMARY KEY |
| 2 | 组织名称 | `organization_name` | `VARCHAR(200)` | NOT NULL |
| 3 | 负责人 | `leader_name` | `VARCHAR(100)` | NOT NULL |
| 4 | 本组织证明 | `proof_id` | `BIGINT` | 可空 |

- `FOREIGN KEY (user_id) REFERENCES user_account(id)`
- `FOREIGN KEY (user_id,proof_id) REFERENCES file_asset(owner_user_id,id)`

### 5. `activity`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 稳定活动编号 | `id` | `BIGINT` | PRIMARY KEY AUTO_INCREMENT |
| 2 | 主办方 | `organization_id` | `BIGINT` | NOT NULL |
| 3 | 已报人数 | `registered_count` | `INT` | NOT NULL DEFAULT 0 |
| 4 | 生效版本，空为未发布 | `effective_version_id` | `BIGINT` | 可空 |
| 5 | 当前可编辑草稿 | `draft_version_id` | `BIGINT` | 可空 |
| 6 | 活动总结 | `summary_html` | `TEXT` | 可空 |
| 7 | 总结更新时间 | `summary_updated_at` | `DATETIME(6)` | 可空 |

- `CHECK (registered_count >= 0)`
- `FOREIGN KEY (organization_id) REFERENCES organization_profile(user_id)`
- `FOREIGN KEY (id,effective_version_id) REFERENCES activity_version(frozen_activity_id,id)`
- `FOREIGN KEY (id,draft_version_id) REFERENCES activity_version(draft_activity_id,id)`

### 6. `activity_version`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 版本编号 | `id` | `BIGINT` | PRIMARY KEY AUTO_INCREMENT |
| 2 | 所属活动 | `activity_id` | `BIGINT` | NOT NULL |
| 3 | 场内版本号 | `version_no` | `INT` | NOT NULL |
| 4 | 送审基线 | `base_version_id` | `BIGINT` | 可空 |
| 5 | 草稿修订号 | `draft_revision` | `INT` | NOT NULL DEFAULT 1 |
| 6 | 复制来源 | `source_version_id` | `BIGINT` | 首次创建为空 |
| 7 | 编辑状态 | `edit_state` | `ENUM('DRAFT','FROZEN')` | NOT NULL DEFAULT 'FROZEN' |
| 8 | 同场唯一草稿 | `draft_activity_id` | `BIGINT` | GENERATED ALWAYS AS (IF(edit_state='DRAFT',activity_id,NULL)) STORED UNIQUE |
| 9 | 同场冻结版本引用 | `frozen_activity_id` | `BIGINT` | GENERATED ALWAYS AS (IF(edit_state='FROZEN',activity_id,NULL)) STORED |
| 10 | 标题 | `title` | `VARCHAR(100)` | NOT NULL |
| 11 | 集合点 | `location` | `VARCHAR(200)` | NOT NULL |
| 12 | 类别 | `category` | `VARCHAR(50)` | NOT NULL |
| 13 | 受限图文 | `description_html` | `MEDIUMTEXT` | NOT NULL |
| 14 | 名额 | `capacity` | `INT` | NOT NULL |
| 15 | 报名截止 | `registration_deadline` | `DATETIME(6)` | NOT NULL |
| 16 | 开始时间 | `start_time` | `DATETIME(6)` | NOT NULL |
| 17 | 结束时间 | `end_time` | `DATETIME(6)` | NOT NULL |

- `UNIQUE (activity_id,version_no)`
- `UNIQUE (activity_id,id)`
- `UNIQUE (draft_activity_id,id)`
- `UNIQUE (frozen_activity_id,id)`
- `KEY idx_end_category (end_time,category)`
- `KEY idx_start (start_time)`
- `CHECK (capacity > 0 AND version_no > 0 AND draft_revision > 0)`
- `CHECK (registration_deadline <= start_time AND end_time >= start_time + INTERVAL 1 MINUTE)`
- `FOREIGN KEY (activity_id) REFERENCES activity(id)`
- `FOREIGN KEY (activity_id,source_version_id) REFERENCES activity_version(frozen_activity_id,id)`
- `FOREIGN KEY (activity_id,base_version_id) REFERENCES activity_version(frozen_activity_id,id)`

### 7. `activity_review_application`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 申请编号 | `id` | `BIGINT` | PRIMARY KEY AUTO_INCREMENT |
| 2 | 所属活动 | `activity_id` | `BIGINT` | NOT NULL |
| 3 | 候选快照 | `candidate_version_id` | `BIGINT` | NOT NULL UNIQUE |
| 4 | 审核状态及决定 | `status` | `ENUM('PENDING','APPROVED','REJECTED','EXPIRED')` | NOT NULL DEFAULT 'PENDING' |
| 5 | 待审活动唯一键 | `pending_activity_id` | `BIGINT` | GENERATED ALWAYS AS (IF(status='PENDING',activity_id,NULL)) STORED UNIQUE |
| 6 | 失效时刻 | `expires_at` | `DATETIME(6)` | NOT NULL |
| 7 | 审核人 | `reviewer_id` | `BIGINT` | 可空 |
| 8 | 决定时间 | `decided_at` | `DATETIME(6)` | 可空 |
| 9 | 决定原因 | `reason` | `VARCHAR(500)` | 可空 |

- `CHECK (status <> 'REJECTED' OR COALESCE(CHAR_LENGTH(TRIM(reason)),0) > 0)`
- `KEY idx_pending (status,expires_at)`
- `FOREIGN KEY (activity_id,candidate_version_id) REFERENCES activity_version(frozen_activity_id,id)`
- `FOREIGN KEY (reviewer_id) REFERENCES user_account(id)`

### 8. `activity_image`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 活动编号 | `activity_id` | `BIGINT` | NOT NULL |
| 2 | 介绍版本，空为总结 | `version_id` | `BIGINT` | 可空 |
| 3 | 图片编号 | `file_id` | `BIGINT` | NOT NULL |
| 4 | 引用槽 | `reference_slot` | `BIGINT` | GENERATED ALWAYS AS (COALESCE(version_id,0)) STORED |

- `UNIQUE (activity_id,reference_slot,file_id)`
- `FOREIGN KEY (activity_id) REFERENCES activity(id)`
- `FOREIGN KEY (activity_id,version_id) REFERENCES activity_version(activity_id,id)`
- `FOREIGN KEY (file_id) REFERENCES file_asset(id)`

### 9. `registration`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 报名编号 | `id` | `BIGINT` | PRIMARY KEY AUTO_INCREMENT |
| 2 | 稳定活动编号 | `activity_id` | `BIGINT` | NOT NULL |
| 3 | 志愿者 | `volunteer_id` | `BIGINT` | NOT NULL |
| 4 | 报名时间 | `registered_at` | `DATETIME(6)` | NOT NULL DEFAULT CURRENT_TIMESTAMP(6) |
| 5 | 出勤状态 | `status` | `ENUM('REGISTERED','CONFIRMED','ABSENT')` | NOT NULL DEFAULT 'REGISTERED' |
| 6 | 处理组织 | `handled_by` | `BIGINT` | 可空 |
| 7 | 处理时间 | `handled_at` | `DATETIME(6)` | 可空 |

- `UNIQUE (activity_id,volunteer_id)`
- `KEY idx_mine (volunteer_id,registered_at)`
- `KEY idx_roster (activity_id,status,id)`
- `FOREIGN KEY (activity_id) REFERENCES activity(id)`
- `FOREIGN KEY (volunteer_id) REFERENCES volunteer_profile(user_id)`
- `FOREIGN KEY (handled_by) REFERENCES organization_profile(user_id)`

### 10. `service_record`

| 序号 | 字段中文名 | 字段英文名 | 类型 | 约束与默认值 |
|---|---|---|---|---|
| 1 | 服务编号 | `id` | `BIGINT` | PRIMARY KEY AUTO_INCREMENT |
| 2 | 对应报名 | `registration_id` | `BIGINT` | NOT NULL UNIQUE |
| 3 | 实际服务分钟 | `minutes` | `INT` | NOT NULL |
| 4 | 服务内容 | `content` | `VARCHAR(2000)` | NOT NULL |
| 5 | 确认组织 | `confirmed_by` | `BIGINT` | NOT NULL |
| 6 | 确认时间 | `confirmed_at` | `DATETIME(6)` | NOT NULL DEFAULT CURRENT_TIMESTAMP(6) |

- `CHECK (minutes > 0 AND CHAR_LENGTH(TRIM(content)) > 0)`
- `FOREIGN KEY (registration_id) REFERENCES registration(id)`
- `FOREIGN KEY (confirmed_by) REFERENCES organization_profile(user_id)`

## 3.4 M2 空库复验与分工记录

### 复现初始数据

在 MySQL 8.4 的**新建空库**中，从仓库根目录启动已选中该库的 MySQL 客户端。前两步只执行一次，第三步可重复执行。请勿导入业务库。

```sql
SOURCE database/01_schema.sql
SOURCE database/02_demo.sql
SOURCE database/03_verify.sql
```

2026-12-29 用独立 MySQL 8.4.4 实例和 PyMySQL 按上述顺序执行。六张核心表和四张扩展表共 72 列，逐列比对表名、列名和类型与 §3.3 一致。元数据包含 9 个主键、14 个唯一约束、20 个外键、5 个 CHECK。图片引用表用活动、引用槽、文件组成的唯一键去重。

| 核查对象 | 初始结果 |
|---|---|
| 账号 | 管理员 1、志愿者 3、组织 2。六个密码摘要均为未设置标记。 |
| 人数 | 活动 101、102、103 的计数器、报名数和去重人数分别为 3、1、0，三种口径一致。 |
| 青协 21 | 服务 699 → 报名 498 → 志愿者 11、活动 101，计 120 分钟。服务 700 → 报名 499 → 志愿者 12、活动 101，计 90 分钟。丙的报名 500 缺席，无服务记录。 |
| 读书社 22 | 报名 501 → 志愿者 11、活动 102，待确认。60 分钟是后续确认输入，初始无服务记录。 |
| 按活动结束月统计 | 210 分钟，即 3.5 人时，2 人、2 人次、1 场。出勤状态与服务记录不一致的查询返回 0 行。 |
| 开放场次 | 103 的 1003 版生效，余 20 席。1004 版待审。截止为初始化日后第 6 天北京时间 09:00，过期后请用新空库重新初始化。 |

### 额外事务验证

以下为在临时库单独执行的写入测试，未加入[日常核查 SQL](../database/03_verify.sql)。每组测试后回滚。

- 重复写入活动 101 与志愿者 11 的报名、为报名 498 再写一条服务记录，两次均返回 MySQL 1062。
- 将报名 501 更新为已确认并由组织 22 写入 60 分钟，合计升至 270 分钟，回滚后恢复 210 分钟。
- T02-2 在活动 103 插入一条报名并同步人数，以待审状态为保存点分别模拟驳回、通过。待审和驳回均读到“校园公益集市 / 图书馆”，通过并切换指针后读到“校园公益义卖 / 体育馆”。三次查询的报名编号相同，已报人数均为 1。这里只验证生效版查询，列表和详情的实际展示另见下文 T02-2 联调记录。

### 字段归属与评审

| 成员 | 已有依据与待确认项 |
|---|---|
| A | [主审通过 #44](https://github.com/mianerworld/yixing-volunteer/pull/44#pullrequestreview-6541333783)。在 MySQL 8.4.13 独立复验空库、换版及账号状态变更，确认停用时递增会话版本，恢复时保留该版本和实名状态。JWT 撤销仍需接口验证。 |
| B | 根据[草稿意见](https://github.com/mianerworld/yixing-volunteer/pull/41#discussion_r5080691909)补齐草稿指针、复制来源、修订号和冻结约束。[复审通过](https://github.com/mianerworld/yixing-volunteer/pull/41#pullrequestreview-6538872169)。 |
| C | 维护活动计数、报名及服务记录。本轮补充角色、服务归属和版本可见性查询。自动复验范围见上文。 |
| D | [独立空库复核](https://github.com/mianerworld/yixing-volunteer/pull/41#pullrequestreview-6538608513)确认统计关联和唯一约束，[复审通过](https://github.com/mianerworld/yixing-volunteer/pull/41#pullrequestreview-6538878974)。正式统计接口仍由 #7 跟踪。 |

[D 复核 #44](https://github.com/mianerworld/yixing-volunteer/pull/44#pullrequestreview-6541238838)确认服务记录可追溯至报名、稳定活动及主办组织。C 根据 A、B、D 的反馈补齐上述记录，并将账号与文件的校验职责明确如下。

A 实测组织 22 引用组织 21 的证明时触发外键错误 1452，组织 21 可引用自己的证明。用同组织的介绍图片（DESCRIPTION）也能通过外键检查，因此 #12 提交和重提认证时必须同时核对上传者与用途 PROOF。证明存入私有目录，读取时逐次鉴权，公开响应不得包含证明编号、路径或材料。

### T02-2 公开列表与详情联调（2026-12-30）

在 [#49 的 37a300c](https://github.com/mianerworld/yixing-volunteer/commit/37a300c77f0e80e477acb922c0a8292475c5c3c8) 上使用独立 MySQL 8.4.4 演示库，通过报名接口为活动 103 建立报名 502。每次核对均匿名请求 `GET /api/activities` 和 `GET /api/activities/103`，再用已报名志愿者会话打开列表与详情，回查数据库中的申请状态、生效指针和报名记录。

| 申请状态 | 生效版 | 列表与详情共同显示 | 报名与人数 |
|---|---|---|---|
| 申请 4 待审 | 1003 | 校园公益集市 · 图书馆 | 502，1 人 |
| 申请 4 驳回 | 1003 | 校园公益集市 · 图书馆 | 502，1 人 |
| 申请 5 批准 | 1005 | 校园公益义卖 · 体育馆 | 502，1 人 |

组织从驳回的 1004 复制新稿 1005 再次送审。批准后仅切换生效指针，原报名仍为 REGISTERED，剩余名额始终为 19。六组检查均通过，详见[复验步骤、接口字段与页面截图](evidence/T02-2/README.md)。本次验证范围是 #49 分支，正式认证及主分支集成另行验收。

### #12 实名修订号扩展与迁移复验

2026-12-30，基于 main 的 `905ceb0` 复核 [#56](https://github.com/mianerworld/yixing-volunteer/pull/56) 引入的实名修订号。提交与审批事务都锁定目标账号。提交时在同一事务写资料、置为 PENDING 并递增修订号。审批要求状态仍为 PENDING 且修订号相同，过期决定返回 409。账号的 `token_version` 用于会话失效，和实名修订号分别维护。当前仅保存最新资料及退回原因，未提供完整审核历史。详见 [#12 说明](Issue12-实名认证实现与验证.md)。

以下 10 表、73 列仅对应 `905ceb0`，在两个独立的 MySQL 8.4.4 测试库复验。当前结构包含下节的角色变更归档表。实际升级前先备份并确认缺少该字段，新库不要重复执行迁移。

| 路径 | 操作 | 结果 |
|---|---|---|
| 新建库 | 执行 `git show 905ceb0:database/01_schema.sql` 导出的建表脚本 | 10 表、73 列 |
| 已有库 | 使用 `git show d553291:database/01_schema.sql` 获取旧结构，导入 [02](../database/02_demo.sql) 虚构数据，再执行一次 [04](../database/04_verification_revision.sql) | 10 表、73 列，6 个账号原有字段值全部保留，修订号均为 0。4 条报名、2 条服务记录，共 210 分钟 |

复验时在两库分别运行下方查询并逐行比较，结果一致。04 在表尾追加字段，01 将其放在实名状态之后，故按字段名比较。业务读写应显式指定列名。原 72 列记录对应升级前版本。

```sql
SELECT table_name, column_name, column_type, is_nullable, column_default,
       column_key, extra, generation_expression
FROM information_schema.columns
WHERE table_schema = DATABASE()
ORDER BY table_name, column_name;
```

### #13 角色变更归档补充，待成员 C 复核

本分支在#12基础上新增user_role_change，空库01已包含，已有库由维护者备份检查后执行一次05；本轮随机MySQL空库实测11表82列，原有10表72列及#12的73列记录是历史版本，不改写历史结果

| 字段 | 类型及约束 | 用途 |
| --- | --- | --- |
| id | BIGINT主键自增 | 归档编号 |
| user_id | BIGINT非空，外键user_account.id | 被变更普通账号 |
| changed_by | BIGINT非空，外键user_account.id | 操作管理员，角色由服务层校验 |
| from_role / to_role | VARCHAR(20)非空 | CHECK限定两类普通角色且前后不同 |
| previous_verification_status | VARCHAR(20)非空 | 原实名状态 |
| previous_rejection_reason | VARCHAR(500)可空 | 原退回原因 |
| previous_profile_json | MEDIUMTEXT非空 | 原角色资料、修订号、审核结果及proofId私有快照，无密码/联系方式/存储路径 |
| changed_at | DATETIME(6)非空，默认CURRENT_TIMESTAMP(6) | 归档时间 |

账号/编号联合索引idx_role_change_user；同一次角色变更中先锁定账号、检查最新业务关联，再归档、清空当前角色资料、更新角色/UNSUBMITTED、递增会话版本和实名修订号；事务失败时全部回滚，原证明文件和元数据保留且归属不变。报名写事务已有用户FOR SHARE，与变更FOR UPDATE互斥；READ_COMMITTED下取得锁后检查业务关联，外键继续兜底禁止破坏历史引用

归档不提供HTTP读取/导出接口，私有性按核验材料保护，维护者仅按授权查库；该表只记录角色互转前快照，不替代完整实名审批历史。迁移、关联检查、锁顺序和保留策略尚待C评审，未代填已通过

具体权限及实测见[Issue13说明](Issue13-用户管理实现与验证.md)及[AI记录](AI交互记录-成员A-Issue13.md)
