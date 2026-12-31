
import fs from 'node:fs';import assert from 'node:assert/strict';import {sql,verifySignatures,sha} from '../lab/lib.mjs';
const from=' FROM activity a JOIN activity_version v ON v.id=a.effective_version_id JOIN organization_profile o ON o.user_id=a.organization_id ';
const fieldBase="a.id,a.effective_version_id,v.title,v.category,v.location,o.organization_name,v.capacity,a.registered_count,v.start_time,v.end_time,v.registration_deadline,'stable' AS server_time,v.description_html,a.summary_html,a.summary_updated_at";
const cases=[
 {name:'first-page-volunteer',where:'1=1',user:'52',limit:20,offset:0},
 {name:'second-page-volunteer',where:'1=1',user:'52',limit:20,offset:20},
 {name:'later-page-anonymous',where:'1=1',user:'NULL',limit:100,offset:500},
 {name:'past-last-page',where:'1=1',user:'52',limit:20,offset:10000},
 {name:'keyword-location',where:"(LOCATE('虚构',v.title)>0 OR LOCATE('虚构',v.location)>0 OR LOCATE('虚构',o.organization_name)>0)",user:'52',limit:20,offset:0},
 {name:'no-match-literal-percent',where:"LOCATE('%_missing',v.title)>0",user:'52',limit:20,offset:0},
 {name:'date-category-combination',where:"v.start_time>='2035-07-01' AND v.start_time<'2035-08-01' AND v.category=(SELECT category FROM activity_version WHERE id=1001)",user:'52',limit:20,offset:20},
 {name:'history-range',where:"v.start_time>='2025-01-01' AND v.start_time<'2026-01-01'",user:'NULL',limit:20,offset:0},
 {name:'one-result-size',where:'1=1',user:'52',limit:1,offset:1},
 {name:'unknown-volunteer-empty-mine',where:'1=1',user:'999999',limit:20,offset:0}
];
const results=cases.map(c=>{
 const fields=fieldBase+', (SELECT r.status FROM registration r WHERE r.activity_id=a.id AND r.volunteer_id='+c.user+') AS mine';
 const old='SELECT '+fields+from+' WHERE '+c.where+' ORDER BY v.start_time DESC,a.id DESC LIMIT '+c.limit+' OFFSET '+c.offset;
 const next='SELECT '+fields+' FROM (SELECT a.id,a.effective_version_id,v.start_time'+from+' WHERE '+c.where+' ORDER BY v.start_time DESC,a.id DESC LIMIT '+c.limit+' OFFSET '+c.offset+') page JOIN activity a ON a.id=page.id JOIN activity_version v ON v.id=page.effective_version_id JOIN organization_profile o ON o.user_id=a.organization_id ORDER BY page.start_time DESC,page.id DESC';
 const a=sql(old),b=sql(next);assert.equal(b,a,c.name);
 return{name:c.name,result:'PASS',rows:a?a.split('\n').length:0,orderedAllFieldsSha256:sha(a)};
});
verifySignatures('D:/Codex/yixing-issue23-optimization/analysis/after-sql-parity-signatures.json');
fs.writeFileSync('D:/Codex/yixing-issue23-optimization/analysis/query-parity.json',JSON.stringify({checkedAt:new Date().toISOString(),result:'PASS',serverTimeExcludedFromByteEquality:true,cases:results},null,2)+'\n');
console.log(JSON.stringify(results));
