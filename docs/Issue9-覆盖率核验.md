### Issue #9 覆盖率核验与跨平台运行条件

**核心意思**：测试通过与覆盖率检查通过是两件事；标准交付使用 clean verify，既要看到覆盖率门槛通过，也要生成本次执行数据及报告。原版 JaCoCo 在缺少执行数据时会跳过 report/check，新版增加产物存在检查，缺失时构建失败

**反馈与边界**：组长在 Windows、Temurin JDK 21.0.13.1、Maven 3.9.16、中文路径的 e44d619 副本中报告 18 项测试通过、2 项跳过，但 jacoco.exec 未生成、report/check 跳过；组长仍维持 #9 功能批准。本轮 AI 没有 Windows 执行环境，不将中文路径直接定为根因，也不声称已完成 Windows 复测

**本轮构建修订**

- JaCoCo prepare-agent 将参数写入专用 jacoco.agent.argLine，Surefire 通过 @{jacoco.agent.argLine} 延迟读取，确保 initialize 阶段生成的参数进入测试 JVM；原有 argLine 作为附加 JVM 参数保留，两个空属性避免未生成参数时出现未展开占位符
- verify 先生成报告并检查当前基础工程行覆盖率至少 50%，再由 Maven Enforcer 3.6.2 要求 target/jacoco.exec、target/site/jacoco/jacoco.xml、target/site/jacoco/index.html 全部存在
- 本轮新增一个配置回归测试，因此默认变为 19 项通过、2 项 MySQL 测试跳过，真实 MySQL 为 21 项全部通过；历史 20/18 项记录保留原版日期及来源

#### 标准验证与通过条件

**从仓库根目录执行**：mvn -B 使用批处理输出；-f 指定后端 POM；clean 删除后端 target 的旧产物，防止旧执行数据造成误判；verify 执行测试、报告、覆盖率门槛和产物检查。先停止自己运行中的旧 JAR，或在独立源码副本构建，不能重建正在使用的同一 JAR

```sh
mvn -B -f backend/pom.xml clean verify
```

**必须同时满足**：最终 BUILD SUCCESS；测试 0 失败、0 错误；日志包含 All coverage checks have been met. 和 RequireFilesExist passed；以下三个文件本次生成且非空；XML 中当前基础工程整体行覆盖比例至少 0.50。不要使用跳过测试、跳过 JaCoCo、跳过 Enforcer 或 forkCount=0 的参数作为验收方式；直接 package 不执行 verify 检查

| 文件 | 用途 |
| --- | --- |
| backend/target/jacoco.exec | 本次测试 JVM 退出后写入的执行数据 |
| backend/target/site/jacoco/jacoco.xml | 可机器读取的覆盖率计数 |
| backend/target/site/jacoco/index.html | 浏览器可查看的覆盖率报告 |

**macOS/Linux 文件检查**：ls -l 显示大小与修改时间，三个文件都应存在、大小大于 0，时间对应刚才构建；再用浏览器打开 HTML 查看 Total 的行覆盖率。这里不改变文件

```sh
ls -l backend/target/jacoco.exec backend/target/site/jacoco/jacoco.xml backend/target/site/jacoco/index.html
```

**Windows PowerShell**：同样从仓库根目录运行上述 mvn 命令；紧接着读取 $LASTEXITCODE，应为 0。Get-Item 获取三个文件，管道 | 将结果交给 Select-Object，只显示完整路径和大小；缺文件时 PowerShell 报错，不应忽略

```powershell
$LASTEXITCODE
Get-Item backend/target/jacoco.exec, backend/target/site/jacoco/jacoco.xml, backend/target/site/jacoco/index.html | Select-Object FullName, Length
```

Windows 可进一步读取 XML：Get-Content -Raw -Encoding UTF8 按 UTF-8 读取整个文件，[xml] 将文本解析为 XML；$ 开头为变量；Where-Object 用 $_ 指代当前节点，-eq 选择 type 等于 LINE 的根计数；[double] 将计数转为数值，最后计算覆盖行数除以总行数。该段是待 Windows 本机执行的核验方法，AI 未在 PowerShell 运行

```powershell
[xml]$coverage = Get-Content -Raw -Encoding UTF8 backend/target/site/jacoco/jacoco.xml
$line = $coverage.report.counter | Where-Object { $_.type -eq 'LINE' }
$covered = [double]$line.covered
$missed = [double]$line.missed
$covered / ($covered + $missed)
```

**Windows 对照条件**：使用 Java 21、Maven 3.9.16，从新副本完整执行 clean verify，不附加 JVM/跳过参数。若中文或空格路径仍失败，可在 C:\work\yixing-volunteer 的 ASCII 源码路径，以及同样为 ASCII 路径的 JDK 和 Maven 本地仓库作对照，记录 Maven、Java 版本及代理参数与文件生成结果；这属于待 Windows 实测的对照方案，不是已经证实的根因或保证成功的修复。保留日志时先遮盖凭据和个人路径

#### 本轮已验证与未验证

本轮 AI 在 macOS 14.8.8、Corretto JDK 21.0.12.1、Maven 3.9.16 的独立副本验证，源码路径包含“中文 路径”及空格；复用已安装工具与依赖缓存，新增 Enforcer 依赖经已有联网授权下载。具体覆盖率、文件大小、默认/真实库结果及故意停用代理的负例以[验证记录](Issue9-验证记录.md)为准

本机中文和空格路径通过不代表 Windows 已通过；若 Windows 仍无法产生执行数据，新版标准构建应失败并保留为待修复，不能仅因原版 BUILD SUCCESS 或本机报告存在就填写 Windows 覆盖率验收通过

**官方依据**：[JaCoCo prepare-agent 与延迟参数](https://www.jacoco.org/jacoco/trunk/doc/prepare-agent-mojo.html)、[JaCoCo check 门槛](https://www.jacoco.org/jacoco/trunk/doc/check-mojo.html)、[Maven Enforcer 3.6.2 文件存在规则](https://maven.apache.org/enforcer-archives/enforcer-3.6.2/enforcer-rules/requireFilesExist.html)
