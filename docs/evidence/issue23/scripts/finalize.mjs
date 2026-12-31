
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {metrics,parseCsv,readJson,fileSha,formatCsv,compareSummaries} from './engine/scripts/lib.mjs';
const root='D:/Codex/yixing-issue23-optimization',campaignPath=process.argv[2];
assert.ok(campaignPath&&campaignPath.startsWith(root+'/campaigns/'));
const status=readJson(campaignPath+'/status.json'),cleanup=readJson(campaignPath+'/cleanup.json');
assert.equal(status.stage,'completed');assert.equal(status.completed.length,6);assert.equal(cleanup.ownedStackStoppedAndPortsClosed,true);assert.equal(cleanup.dataMatchesFrozenSnapshot,true);
const baseline=readJson(root+'/analysis/baseline-metrics-verified.json').cases;
const protections=readJson(root+'/analysis/original-results-manifest.json');
for(const f of protections)assert.equal(fileSha(f.Path).toUpperCase(),f.Hash,'Original result changed');
const rows=[], comparisons=[];
for(const done of status.completed){
 const dir=done.evidenceDir,saved=readJson(dir+'/summary.json');
 const actual=metrics(parseCsv(fs.readFileSync(dir+'/raw.jtl','utf8')),readJson(dir+'/timing.json'),saved.case);
 for(const[k,v]of Object.entries(actual))assert.equal(saved[k],v);
 const before=baseline.find(x=>x.case===saved.case);assert.ok(before);
 assert.equal(saved.actorId,before.actorId);assert.equal(saved.role,before.role);
 const comparison=compareSummaries(before,saved);
 comparisons.push({...comparison,before,after:saved,meanDecreasePercent:100*(before.meanMs-saved.meanMs)/before.meanMs,p90DecreasePercent:100*(before.p90Ms-saved.p90Ms)/before.p90Ms,tpsIncreasePercent:100*(saved.tps-before.tps)/before.tps,optimizedEvidenceDir:dir});
 for(const s of [before,saved])rows.push({case:s.case,phase:s.phase,commit:s.commit,samples:s.samples,meanMs:s.meanMs,p90Ms:s.p90Ms,tps:s.tps,errorPercent:s.errorPercent,assertionFailures:s.assertionFailures,scenarioValid:s.scenarioValid,verdict:s.verdict,evidenceDir:s===before?before.evidenceDir:dir});
}
const summary={checkedAt:new Date().toISOString(),baselineCommit:baseline[0].baselineCommit,optimizedCommit:status.completed[0].summary.commit,protocolSha256:baseline[0].protocolSha256,dataSha256:baseline[0].dataSha256,rawBaselineAndOptimizedMetricsRecomputed:true,originalProtectedFiles:protections.length,originalFilesUnchanged:true,originalDataDirectoryUntouched:true,cleanup,comparisons};
fs.writeFileSync(root+'/comparison-summary.json',JSON.stringify(summary,null,2)+'\n',{flag:'wx'});
fs.writeFileSync(root+'/results-comparison.csv',formatCsv(rows),{flag:'wx'});
const p=v=>v.toFixed(2),table=comparisons.map(c=>'| '+c.case+' | '+p(c.before.meanMs)+' → '+p(c.after.meanMs)+' | '+c.before.p90Ms+' → '+c.after.p90Ms+' | '+p(c.before.tps)+' → '+p(c.after.tps)+' | '+p(c.before.errorPercent)+' → '+p(c.after.errorPercent)+' | '+c.after.verdict+' |');
const lines=[
 '# Issue #23 列表查询优化及六组复测',
 '',
 '状态：六组优化后有效复测完成。每组独立判定，不跨组平均；原始基线、失败轮、模板和冻结清单未覆盖。是否通过见下表，不将优化后结果等同于整套系统或人工验收。',
 '',
 '## 优化依据',
 '',
 '从Muse原始JTL及timing.json重新核算六组基线，结果与归档summary.json逐字段一致。基线列表50/100线程平均368.47/1081.59ms，P90 388/1464ms，TPS 86.73/77.70；详情和看板平均个位数毫秒。',
 '',
 '在恢复同一快照的新MySQL8.0.46实例执行EXPLAIN ANALYZE：原列表先将10000行完整结果放进临时表、排序，并执行10000次本人报名状态子查询；窄键分页方案先取20个活动/生效版本编号，再读正文和报名状态，子查询降至20次。首次诊断单次SQL约43.6ms→13.7ms；该数字只是计划样本，不是并发压测结果。',
 '',
 '仅修改ActivityBrowseStore.rows的列表分支，详情/总数/筛选规则、双字段降序、页容量/偏移、公开生效版本、本人状态及权限不变；不新增缓存、依赖、索引或改数据库配置。10种条件的有序完整返回值逐字段一致（排除动态serverTime），数据11表行数/内容摘要未变。业务clean verify 62项全通过，Checkstyle及既有覆盖率门槛通过。',
 '',
 '## 六组前后对照',
 '',
 '| 场景 | 平均ms：基线→优化 | P90ms：基线→优化 | TPS：基线→优化 | 错误率%：基线→优化 | 优化判定 |',
 '| --- | --- | --- | --- | --- | --- |',
 ...table,
 '',
 'TPS以120秒测量窗内发起请求数为分子，P90采用nearest-rank；超时、非200和业务断言失败均计错误。完整JTL含预热，测量结果只按原冻结窗口计算。原/新JTL均已独立重算；原始失败轮不删，详情/看板微小波动也如实保留。',
 '',
 '## 同条件及可比性',
 '',
 '基线源码3de4b977e543aa50e5bedec823bc51c97d05d44d，优化源码'+summary.optimizedCommit+'，从基线仅增加列表SQL优化。没有混入后来main的功能改动，因此只能把本次性能结论用于这两个精确版本；后续整合main需另做功能回归。',
 '',
 '同一i9-14900HX主机（24核/32线程、34141495296字节内存）、Java21.0.9、MySQL8.0.46、JMeter5.6.3；两应用512MiB/G1GC、Hikari5/10，JMeter1GiB。连接目标及端口不变。30s爬坡、60s预热、120s测量、15s尾部、200ms思考、3000/10000ms超时、相同顺序、组间冷却均不低于30s。',
 '',
 '原快照SHA256 '+summary.dataSha256+'；协议SHA256 '+summary.protocolSha256+'。七个JMX/Groovy/统计及启动工具文件字节与基线完全相同，每组新登录同一VOL ID52及ORG ID2。10000已发布活动、50000报名、25000服务记录和1051账号；逐组前后11张表签名均匹配。',
 '',
 '为保留原日志、JAR和数据库目录，本次使用新的物理MySQL数据目录与日志/临时/私有目录，同数据库身份/快照/配置及端口；鉴权JAR仍为原件，业务JAR另存。冻结environment保留基线参考参数，actualDeploymentArgs单独记录真实命令并验证除业务-jar操作数外完全相同；部署路径不是隐藏的性能参数变化。原物理数据目录不动，150个原始证据文件逐组和最终SHA256不变。',
 '',
 '两轮同机闭环、固定账号热点；不是独立压测机或生产用户分布。基线只有资源前后快照、无CPU/池等待时间序列，不追溯虚构原时序；优化轮也保留快照和GC。执行计划证明减少冗余行处理，性能幅度仍受同机负载、JIT/缓存/温度影响，不外推生产容量。',
 '',
 '## 文件和复现',
 '',
 '- comparison-summary.json：逐组差值、有效性、原/新指标与源码及协议摘要。',
 '- results-comparison.csv：12行完整基线/优化值。',
 '- analysis/baseline-metrics-verified.json、original-results-manifest.json：基线复算及保护清单。',
 '- analysis/original-explain.txt、candidate-explain.txt、count-explain.txt、query-parity.json：计划与十种有序结果等价性。',
 '- engine/freeze-optimized.json与config/campaign.optimized.json：优化冻结；原基线文件不改。',
 '- '+campaignPath+'：编排状态、同条件核对、签名、资源、每组日志和最终清理。',
 '- engine/results各时间戳目录：raw.jtl、measurement.jtl、timing.json、run.json、summary及comparison。',
 '',
 '先在独立目录恢复同一快照、核对源码/JAR/环境、启动实验服务，再运行run-campaign.mjs；该脚本只允许冻结目标并拒绝数据/工具/协议漂移，每组新目录。凭证在lab/private中，仅本机使用；不要公开runtime.json、baseline-data.sql、令牌或数据库数据目录。发布时仅选择脱敏代码、计划、结果和证明。',
 '',
 '## 失败记录及AI边界',
 '',
 '原Muse09:37管道卡死及10:03执行策略失败、10:04起有效六组均保留原样。本次另有一次正式压力请求前的协议预检失败：PowerShell日期序列化将.000Z缩为Z，摘要不一致被守卫拒绝；该轮数据匹配且栈已停止。随后使用JSON原文本复制，恢复完全相同协议再重跑，旧失败目录保留。',
 '',
 'OpenAI Codex读取基线、复算JTL、检查官方MySQL源码/文档、定位计划、修改单一SQL、执行构建/等价验证及六组复测并归档。没有启动浏览器、代填学生理解或组员评审；本次未推送GitHub、未关闭#23。',
 ''
];
fs.writeFileSync(root+'/REPORT.md',lines.join('\n'),{flag:'wx'});
console.log(JSON.stringify({result:'COMPLETE',cases:comparisons.map(c=>({case:c.case,verdict:c.after.verdict,meanDecreasePercent:c.meanDecreasePercent,p90DecreasePercent:c.p90DecreasePercent,tpsIncreasePercent:c.tpsIncreasePercent})),report:root+'/REPORT.md'}));
