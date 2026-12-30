### Issue #14 个人信息维护与账号管理

从最新 `main` 的 `b6a3323f3bd0d8e0ceddc16c956265006d41cc58` 创建 `feature/issue-14-profile`，该基线包含 PR #60、#46、#49；本轮完成个人中心代码与本地验证，发布进度见文末；不代表组员批准或学生人工验收

需求来源：[Issue #14](https://github.com/mianerworld/yixing-volunteer/issues/14)，核对时为 Todo，无新增讨论；要求本人资料查看/修改/校验/状态显示，普通资料与实名资料分离，实名变更走重审，禁止修改角色和审核结论

#### 实现与权限边界

志愿者 `/#/volunteer/profile`、组织 `/#/organization/profile` 使用同一 `ProfileView`，上半部分维护普通资料，下半部分复用 #12 的 `VerificationView`。保存普通资料不会提交实名表单或覆盖其未提交输入；待审期间仍可维护普通资料，实名表单冻结。显示名保存后立即同步顶部头像，联系方式不写入前端会话缓存

| 接口 | 行为 |
| --- | --- |
| GET `/api/users/me` | 保持原六字段身份视图，供登录恢复等功能使用，无联系方式 |
| GET `/api/users/me/profile` | 有效志愿者/组织本人读取 `id,username,displayName,contact,role,status,verificationStatus`，未实名也允许 |
| PATCH `/api/users/me` | 至少一个普通字段，白名单仅 `displayName/contact`；返回最新本人七字段视图 |
| GET/POST `/api/users/me/verification` | 继续使用 #12 私有实名资料及修订号接口，不混入普通资料保存 |

**字段校验**：只接受JSON字符串，显式null/数字/布尔/数组/对象、空请求及未知字段400。显示名去除首尾空白后1～50个UTF-16代码单元，联系方式最多100个；联系方式为空字符串时清除为NULL，省略时不改变，不限制为邮箱或手机号。两字段均拒绝ISO控制字符，服务端先验证全部字段再写入，混合合法/非法字段不产生部分更新。前端同步常规校验并展示服务端原因，失败保留输入和原资料

**权限与事务**：身份仅来自JWT，目标始终为当前账号；数据库再次检查ACTIVE、角色和会话版本。修改在本人账号行锁下完成，只更新明确提供的普通字段，不改用户名、角色、状态、密码、实名状态/原因/修订号或会话版本；并发不同字段不会互相覆盖，同字段最后成功写入生效。管理员不属于本接口主体，403；普通用户不能使用管理员编辑接口，403；不存在任意账号的普通资料编辑路径，404

**隐私**：联系方式是仅本人接口允许读取的私有字段；其他账号联系方式、密码摘要、学号、证明、文件路径和内部版本不会出现在该接口。错误响应data为null，登录响应及管理员用户列表不增加联系方式。公开活动模块未改动；本轮不把本人认证接口原本允许读取的本人实名字段误记为泄露

**重审**：#12提交必须匹配当前revision，已通过后修改提交进入PENDING、修订号加1；待审不能覆盖，旧审核修订号409。业务后端每次读取实际认证状态，待审时直接调用报名、活动创建、活动送审均403，重新通过后才恢复，普通资料保存不会绕过重审

**数据与兼容**：复用现有display_name/contact，无新增SQL、迁移或依赖，原有业务库没有修改。前端代理将`/users/me/profile`送往主后端，报名等路径仍去业务后端，兼容API_TARGET/PARTICIPATION_TARGET与AUTH_TARGET两种已有配置

#### 实际验证

全部为 AI 执行的自动化或浏览器验证，测试账号及资料均为虚构；没有填写为学生人工通过

| 验证 | 实际结果与证据 |
| --- | --- |
| 主后端 `clean verify` | 55项，53通过、2项原有MySQL条件测试跳过，0失败/错误；本轮9项ProfileIntegrationTest全部通过；Checkstyle 0，JaCoCo门禁通过 |
| 主后端覆盖率 | 总体行633/671=94.34%，分支288/348=82.76%；profile包行41/41=100%，分支24/26=92.31%；不代表全组四模块均达到门禁 |
| 业务后端 `clean verify` | 初版37项通过；合入最新main后48项全部通过，Checkstyle及原覆盖率门禁通过，本轮未改其业务代码 |
| 前端 | 初版94项、合入最新main后99项通过；含12项profile用例及本人接口代理边界检查；ESLint 0错误/警告，API模式生产构建通过 |
| 真实MySQL/双JAR | 106项HTTP检查通过，完整当前01/02脚本建临时库，应用仅CRUD权限；资料字段边界/非法类型/未知字段/越权不变快照、两角色持久化、部分更新、并发不同字段、实际主JAR重启回读、停用与恢复旧令牌限制均通过 |
| 真实实名重审 | 志愿者和组织通过实际接口提交并审批；重提进入PENDING，旧修订409，报名/创建活动/活动送审403且SQL快照不变；修订2重新通过后报名及活动送审201 |
| 浏览器 | 使用应用内浏览器，Vite→主/业务JAR→临时MySQL；两角色普通资料保存和全页刷新、非法空白显示名不覆盖、联系方式清除、顶部头像即时更新、待审仍可保存普通资料、两角色实名PENDING冻结和组织导航限制均通过；最后退出登录 |
| 资源清理 | 临时yi14随机库/用户、测试JAR副本、Java/Vite进程和私有浏览器凭据文件已清理，原业务库/服务保留 |

机器可读脱敏结果：[issue14-profile-a.json](evidence/issue14-profile-a.json)

本地完整日志：`other/runtime/issue14/backend-first.log`（两处行长错误）、`backend-second.log`（通过）、`participation.log`、`frontend-test.log`（初版93通过）、`frontend-avatar-mock-failure.log`（替身非响应式导致1项失败）、`frontend-test-final.log`、`frontend-lint.log`（初次正则规范失败）、`frontend-lint-final.log`、`frontend-build-final.log`；HTTP和浏览器结果在`http-browser/evidence.json`、`http-browser/browser-evidence.json`。本地日志不随源码提交

**实际修订**：首轮两行Java代码超过120字符，换行后通过；前端控制字符正则被ESLint拒绝，改为逐字符数值检查；浏览器发现布局解构显示名导致头像不即时刷新，改为computed并添加回归测试；新增测试最初用普通对象模拟Pinia顶层状态，退出清空的断言失败，修订为响应式替身后通过。上述均为AI修订，未记为学生本人修改

#### 学生人工验收步骤

使用已有开发环境启动主后端和业务后端，前端选择真实API模式，并按现有代理配置连接两后端；需要两类普通测试账号和一个管理员测试账号。具体启动方法沿用 [后端说明](../backend/README.md)、[业务后端说明](../backend/participation/README.md) 和 [前端说明](../frontend/README.md)，只使用测试环境与虚构资料

| 验收项 | 具体操作及通过判断 | 本轮实际结果 | 学生人工核验 |
| --- | --- | --- | --- |
| 有效修改刷新保留 | 分别登录志愿者、组织，进入本人中心，改显示名/联系方式并保存；顶部头像立即变化，全页刷新仍显示新值；实名状态保持不变 | HTTP+浏览器通过 | 待学生执行 |
| 空值与非法输入 | 显示名输入三个空格后保存，提示显示名原因；重新读取后原值保留；联系方式清空保存后刷新为空；API提交contact超100或非字符串返回400且两个字段均不变 | HTTP+浏览器通过；超长/类型由自动HTTP验证 | 待学生执行 |
| 普通与实名隔离 | 在实名姓名/组织名输入未提交的修改，再保存普通联系方式；实名输入仍保留，数据库实名状态不改变；待审时普通资料仍可保存 | 代码独立表单，自动测试及浏览器待审保存通过 | 待学生执行 |
| 越权与隐私 | 用普通账号的API客户端请求PATCH `/api/users/另一账号ID`返回404，PATCH管理员编辑路径返回403；在本人PATCH中加入userId/role/verificationStatus/实名字段返回400；另一账号数据不变，失败data为null | H2+真实MySQL快照通过 | 待学生执行 |
| 实名重审限制 | 管理员先通过实名，再由本人修改实名并提交；显示待审核，实名表单禁用；直接请求报名/创建/送审返回403且不产生业务记录；管理员按最新修订通过后再执行允许的业务操作成功 | HTTP+浏览器通过；重新批准恢复由HTTP验证 | 待学生执行 |
| 重复提交与失败恢复 | 保存中连续点击只产生一次PATCH；断开后端后尝试保存，提示失败且输入保留；重读失败时旧普通资料清空且不能继续提交，恢复后可重新读取 | 前端组件生命周期测试通过，浏览器未模拟断网 | 待学生执行 |

人工结果必须由学生实际执行后再补充，不能把本表的AI结果改名为人工验收。Issue #14 保持待验收/待评审，下一步由学生理解核验后提交、推送并创建PR

**复现自动检查命令**：在仓库根目录执行，`source`加载本机已有Java/Maven/MySQL路径和离线设置；`mvn -f`选择模块，`clean verify`重建并执行测试/静态检查/覆盖率；不手动指定数据库地址，测试使用独立内存数据库

```sh
source other/dev-env.sh
mvn -f backend/pom.xml clean verify
mvn -f backend/participation/pom.xml clean verify
```

真实HTTP脚本需要上面已构建的两个JAR；`ISSUE14_MYSQL`指定客户端，`ISSUE14_MYSQL_CONFIG`指定本机私有管理配置，`ISSUE14_EVIDENCE_DIR`指定尚不存在的输出目录，Python启动临时环境并在finally清理。脚本只对自己生成的随机yi14库/用户做创建删除，不操作原业务库；不要提交私有配置或凭据

```sh
ISSUE14_MYSQL="$MYSQL_HOME/bin/mysql" \
ISSUE14_MYSQL_CONFIG="$PWD/other/runtime/mysql/root.cnf" \
ISSUE14_EVIDENCE_DIR="$PWD/other/runtime/issue14/http-repeat" \
python3 backend/tests/profile_http_test.py
```

前端命令中`cd`切换目录，PATH优先使用本机已验证Node，`npm test`运行Vitest，`npm run lint`执行ESLint，`npm run build -- --mode api`把`--mode api`传给Vite生成真实API模式产物

```sh
cd frontend
PATH="/usr/local/bin:$PATH" npm test
PATH="/usr/local/bin:$PATH" npm run lint
PATH="/usr/local/bin:$PATH" npm run build -- --mode api
```

AI使用说明见 [本轮交互记录](AI交互记录-成员A-Issue14.md)

#### 发布前同步与复验

实现提交为`af2c718`；发布前发现main已合入#47统计接口和#52看板，已合入`73594a1`，合并提交`906f369`。导航和代理测试自动合并，无冲突，原三份未提交文件及.gitignore索引恢复后与备份一致

合并后重新执行主后端55项（53通过/2原有跳过）、业务后端48项、前端99项，Checkstyle/ESLint/覆盖率门禁及API构建均通过；Vite提示统计看板集成后的大于500kB分块，构建退出0。使用新构建的两JAR再跑106项真实MySQL HTTP检查通过，临时资源清理完成。日志为`other/runtime/issue14/publish-*.log`及`publish-http/evidence.json`

浏览器验证仍为初版b6a3323基线的记录，本次未重复浏览器操作，不扩大其证据范围。分支已成功推送至origin/feature/issue-14-profile，cbef049为首次推送头；GitHub插件恢复联网后创建PR曾返回403 Resource not accessible by integration，后按用户要求使用已登录Chrome成功创建[PR #63](https://github.com/mianerworld/yixing-volunteer/pull/63)，目标main，非草稿；组长D、成员B和成员C均已收到评审邀请，#14保持打开

#### PR发布结果

[PR #63](https://github.com/mianerworld/yixing-volunteer/pull/63)已通过Chrome网页创建，可评审；主审mianerworld及专项jiaxinwei39-a11y、OrangeTrees-Code均为待审，没有伪造批准。正文包含最终验证结果、实现与验收说明、AI记录和证据链接；本轮只补充发布文档，不重新认定学生人工验收通过。插件网络故障及其403写入限制保持独立记录，没有把网页创建成功写作插件权限已修复
