### Issue #11 认证实现与验证

**目的**：实现注册、登录、JWT 与本人资料读取，保持注册和实名认证分开；本分支从最新 main 的 f153f39 创建为 feature/issue-11-auth，本地实现见 A-021，后续发布操作见 A-022，#11 待评审和本人复核后再验收关闭

#### 需求与实现范围

已核对远端 #11、#12、#13、需求规格说明书及接口约定，沿用三个接口，不另建 /auth/me

| 接口 | 输入与结果 |
| --- | --- |
| POST /api/auth/register | username、password、role；仅 VOLUNTEER 或 ORGANIZATION；成功 201，返回 userId、role、verificationStatus=UNSUBMITTED |
| POST /api/auth/login | username、password；成功 200，返回 accessToken、tokenType=Bearer、expiresIn、user |
| GET /api/users/me | Bearer 令牌；成功返回 id、username、role、status、verificationStatus、displayName |

用户名为 3–32 位 ASCII 字母、数字或下划线，密码为 12–128 字符、不自动裁剪空格；显示名初始为用户名；注册不写 volunteer_profile 或 organization_profile，不进入认证待审队列，实名资料仍由 #12 提交；MySQL 用户名唯一性沿用数据表排序规则，大小写等价账号不能重复注册

密码使用 Spring Security PBKDF2 默认 5.8 参数：随机盐 16 字节、310000 次、HMAC-SHA256，摘要带格式标识存入 password_hash，不提供明文存储和无哈希回退；演示数据中的 ! 仍表示密码未设置，不是演示密码，不能真实登录；管理员不开放自助注册，须由受控初始化提供密码摘要

JWT 使用 Spring Security Nimbus 编码/解码组件，固定 HS256，校验签名、issuer、audience、iat、exp 与 nbf（存在时），不允许过期宽限；sub 为账号 ID，包含角色及会话版本，令牌不包含密码、学号、联系信息或证明材料；每次带令牌请求重新读取账号，停用先返回 403，恢复后旧版本返回 401，角色变化也使旧令牌失效；停用/恢复/角色管理接口仍属 #13，本轮用数据库测试夹具验证消费端

默认有效期 3600 秒，可用 JWT_TTL_SECONDS 设置为 60–86400 秒；JWT_SECRET_BASE64 必须是至少 32 字节随机密钥的 Base64，不配置或过短时启动失败；生产与测试密钥不能混用，测试源码中的已知密钥只供内存数据库测试

前端默认 api 模式，两类注册表单校验确认密码，注册成功回登录页；sessionStorage 保存令牌，刷新调用 /users/me 恢复，退出清除令牌和当前用户；本期退出只清前端会话，不是服务端撤销，停用使用版本机制；VITE_AUTH_MODE=demo 才启用原演示导航，演示模式不提交真实注册

#### 启动与复现

**数据库**：先按 [新副本指南](Issue9-新副本空库启动.md)创建空库与应用账号；在尚无业务表的库由维护者执行 database/01_schema.sql，应用账号保留 SELECT、INSERT、UPDATE、DELETE；已有库不要重复建表或导入演示数据，先核对结构；本轮实测只使用随机临时库，未给作者现有库自动建表或修改密码

**当前作者机器**：以下从仓库根执行；source 加载本地工具和数据库环境，Python 在忽略目录中首次生成随机密钥并设置仅本人读写，已有文件不覆盖，不输出密钥；随后 source 将密钥加载到当前终端，Maven 完整构建后用 Java 启动 JAR

```sh
source other/dev-env.sh
python3 - <<'PY'
from pathlib import Path
import base64
import secrets
path = Path('other/runtime/issue11/jwt.env')
path.parent.mkdir(parents=True, exist_ok=True)
if not path.exists():
    with path.open('x') as output:
        output.write('export JWT_SECRET_BASE64=' + base64.b64encode(secrets.token_bytes(32)).decode() + '\n')
    path.chmod(0o600)
PY
source other/runtime/issue11/jwt.env
mvn -B -f backend/pom.xml clean verify
java -jar backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar
```

-B 为非交互构建；-f 指定后端 POM；clean 删除旧构建产物，verify 执行测试、Checkstyle、覆盖率及报告存在检查；-jar 运行可执行后端包；私有环境、密钥文件不进入 Git，不能将作者 other/ 目录复制为交付依赖；普通机器自行安装 Java/Maven/MySQL，并由部署环境提供 DB_* 和 JWT_SECRET_BASE64

**前端另开终端**：cd 切到前端目录；PATH 优先使用本机 /usr/local/bin 的 Node，避免本机 ChatGPT 内置 Node 的模块签名问题；VITE_AUTH_MODE 明确接真实接口，API_TARGET 指定 Vite 代理目标；--host 仅本机监听，--port 指定端口，--strictPort 在端口占用时直接失败

```sh
cd frontend
PATH="/usr/local/bin:$PATH" VITE_AUTH_MODE=api API_TARGET=http://127.0.0.1:8080 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

打开 http://127.0.0.1:5173 ，注册虚构账号再登录；已有 .env.local 的显式设置仍可能影响不带环境变量的启动，修改后需重启 Vite；后台需已配置 JWT 密钥和业务表，单有 #9 的 SELECT 1 成功不能代替注册表已准备

**测试**：默认构建使用 H2，MySQL 专项默认跳过；如要验证当前指定的真实 MySQL 连接，在已载入本机环境与密钥的终端执行以下命令，RUN_MYSQL_TESTS=true 仅对本条命令启用真实库测试；新增认证集成用例本身仍使用独立的 H2 表，真实 MySQL 注册链路另见下表的 HTTP 实测

```sh
RUN_MYSQL_TESTS=true mvn -B -f backend/pom.xml clean verify
```

#### 实际验证记录与人工复核

**日期与环境**：2026-12-29；macOS、Corretto 21.0.12.1、Maven 3.9.16、MySQL 8.4.13、Node 24.22.2；以下由 AI 执行，不代填学生人工验收

| 检查 | 实际结果 |
| --- | --- |
| 默认 clean verify | 28 项，26 通过、2 项 MySQL 专项跳过，0 失败、0 错误 |
| 开启 MySQL 的 clean verify | 28 项全部通过，0 失败、0 错误、0 跳过；其中认证集成 7 项使用 H2，另两项专项使用真实库 |
| Checkstyle 与覆盖率 | Checkstyle 0；JaCoCo 行 242/253=95.65%，分支 70/82=85.37%；50% 整体门槛和 exec/XML/HTML 存在检查实际通过，不代表 #15 四模块分别达标 |
| 两类账号实际 HTTP 注册 | 在随机 MySQL 库执行正式 01、02 脚本，注册两类账号均 201、UNSUBMITTED，登录及本人查询 200；未在作者原库写测试账号 |
| 输入与凭据拒绝 | 重复账号 409、管理员自注册 400、错误密码与裁剪后密码 401；补核真实演示账号 vol_a 的 ! 不可登录，临时受控设置摘要后 admin_demo 可登录，随即恢复 !；H2 另测用户名格式、短密码及超过 128 字符拒绝 |
| 并发唯一性 | 同名注册 8 请求，1 个 201、7 个 409，数据库恰好 1 行 |
| 令牌校验 | H2 的真实框架签发/校验覆盖缺失、无效、过期、错误签发者/受众/密钥、未来签发时间，均 401；真实 MySQL HTTP 复核缺失与无效为 401 |
| 状态和版本 | 真实 MySQL HTTP：停用后 403；恢复后旧令牌 401；重新登录 200，APPROVED 保留；H2 另测角色变化及账号删除 |
| 数据与响应 | 新账号摘要带 PBKDF2 格式，同密码盐不同；未去除密码空格；登录和本人视图无密码摘要、tokenVersion 或实名信息；requestId 与响应头一致 |
| 前端自动检查 | ESLint、35 项 Vitest 和生产构建通过；包括 API 登录、刷新恢复、退出和失效缓存清除 |
| Chrome 真实链路 | Vite 61551 → JAR 61550 → MySQL；志愿者确认密码不一致提示、注册成功回登录、错误密码提示、正确登录、刷新、退出后受限页跳登录通过；组织注册后登录进入尚未认证的组织中心 |
| 业务联调边界 | 志愿者登录后活动大厅的业务请求为 404，C 的独立报名服务尚未合入该 JAR，未将活动流程认定为通过；#12/#14 中心业务仍为占位页 |
| 运行清理 | 临时 JAR、Vite、数据库、账号及私有客户端配置在验证结束后清理，原有服务保留 |

**失败与修订**：首轮 Checkstyle 报一处超过 120 字符，换行后通过；第二轮旧 Web 层用例的模拟 JWT 服务返回 null，补充“无效令牌抛异常”的替身行为后完整复跑通过；辅助脚本最初把演示用户名写为不存在的 demo_volunteer，发现后改为真实 vol_a 并独立补核 ! 状态和 401；真实 JWT 校验已由认证集成用例覆盖，未将辅助脚本错误写成产品缺陷

**证据**：本地 other/runtime/issue11/final-verify.log、live-20261229-154744/mysql-verify.log、evidence.json、browser-and-additional-evidence.json、backend.log、vite.log；前端测试由终端和后续复核日志记录；不提交依赖、target、实际密钥或客户端私有配置

**待本人复核**：按上述步骤在自己的库与端口实际注册两类账号，确认重复和错误提示、刷新与退出；解释随机盐、JWT 签名校验、令牌版本和前端退出的区别；不得以 AI 已测代替本人理解，也未在 Windows 运行本轮修订；下一步由组长主审，成员 C 专项核对账号表与会话边界

**官方依据**：[PBKDF2 参数与 PasswordEncoder](https://docs.spring.io/spring-security/reference/6.5/features/integrations/cryptography.html)、[Nimbus 对称密钥解码器](https://docs.spring.io/spring-security/reference/6.5/api/java/org/springframework/security/oauth2/jwt/NimbusJwtDecoder.html)、[时间校验器](https://docs.spring.io/spring-security/reference/6.5/api/java/org/springframework/security/oauth2/jwt/JwtTimestampValidator.html)

本轮 AI 工作及人工待办见 [A-021](AI交互记录-成员A.md)

#### PR #48 评审修订

2026-12-30 根据 C 的三条行内意见及 D 的复审修改，原始 A-021 结果保留，上表为初版历史结果，本轮以以下结果为准

- **认证测试隔离**：AuthIntegrationTest 使用 AutoConfigureTestDatabase 的 ANY 替换策略，固定选择 H2；首次 DDL/DELETE 前检查数据源为 EmbeddedDatabase，实际 JDBC URL 为框架生成的 UUID 内存库，不接受文件库或外部 MySQL 作为认证夹具
- **外部配置回归**：新增 AuthDataSourceIsolationTest，通过高优先级动态属性指向独立外部库，运行实际初始化、重复注册和状态/版本修改用例后，外部预置账号仍为唯一一行且 ACTIVE；另用 SPRING_DATASOURCE_* 环境变量指定一次性 H2 文件库运行原 7 项认证用例，预置记录前后均为 1 行且内容未变
- **注册角色**：路由 meta.registrationRole 显式记录 VOLUNTEER/ORGANIZATION，注册页不再比较原始 path；新增四项组件回归，标准和尾斜杠路径均核对真实渲染标题、提交角色和成功返回登录页；测试使用服务端渲染加实际 submit，不冒充新增浏览器点击验收
- **启动指南**：更新 #9 新副本指南的分支、测试数量、JWT_SECRET_BASE64 安全生成/加载、空库诊断与注册前建业务表的区别；C 的 JWT_SECRET 不替代本工程配置

**本轮结果**：默认 clean verify 共 29 项，27 通过、2 项 MySQL 专项跳过；随机 MySQL 8.4.13 空库中 29 项全部通过，Checkstyle 0、JaCoCo 整体门槛与报告存在检查通过；配置随机 JWT 密钥后 JAR 的 /api/system/database 返回 200、databaseReachable=true、probe=1，检查前后仍无业务表；临时库、账号和进程清理，既有服务与数据保留

前端 ESLint、39 项 Vitest 和 API 模式构建通过；文档相对链接和 Shell 语法检查通过；本轮未新增 Windows、完整业务模块联调或学生人工验收

证据保存于本地 other/runtime/issue11/revision48/，包括 backend-default.log、backend-mysql.log、external-file-test.log、empty-database-startup.log、frontend-test/lint/build.log 及 evidence.json；过程与失败修订见 [A-025 AI 辅助记录](AI交互记录-成员A-PR48修订.md)，修订提交后的组员复核仍待完成
