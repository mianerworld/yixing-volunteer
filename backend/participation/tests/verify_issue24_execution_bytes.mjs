
// Reconstruct historical #24 executed bytes from committed LF sources, without running HTTP or changing evidence.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'../../..');
const manifestPath=process.argv[2]||resolve(root,'docs/evidence/issue24-boundaries/execution-byte-layout.json');
const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
assert.equal(manifest.version,1);assert.equal(manifest.encoding,'UTF-8 without BOM');
assert.match(manifest.sourceCommit,/^[a-f0-9]{40}$/);
const evidence=JSON.parse(readFileSync(resolve(root,manifest.evidencePath),'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=manifest.files.map(file=>{
 assert.ok(['backend/participation/tests/issue24_boundaries_test.mjs','backend/participation/tests/run_issue24_boundaries.mjs'].includes(file.path));
 const git=execFileSync('git',['-C',root,'show',manifest.sourceCommit+':'+file.path],{windowsHide:true});
 const current=execFileSync('git',['-C',root,'show','HEAD:'+file.path],{windowsHide:true});
 const text=git.toString('utf8');
 assert.ok(Buffer.from(text,'utf8').equals(git)&&!text.startsWith('\uFEFF')&&!text.includes('\r'));
 assert.equal(sha(git),file.gitBlobSha256);assert.ok(current.equals(git),'Current committed source changed; inspect before using historical proof');
 const lines=text.match(/[^\n]*\n|[^\n]+$/g)||[];assert.equal(lines.length,file.lineCount);
 const endings=[];let next=1;
 for(const run of file.lineEndingRuns){
  assert.equal(run.startLine,next);assert.ok(Number.isSafeInteger(run.endLine)&&run.endLine>=next&&run.endLine<=lines.length);
  assert.ok(['LF','CRLF','NONE'].includes(run.ending));
  for(let i=run.startLine;i<=run.endLine;i++)endings.push(run.ending);
  next=run.endLine+1;
 }
 assert.equal(next,lines.length+1);
 const reconstructed=Buffer.from(lines.map((line,i)=>{
  if(!line.endsWith('\n')){assert.equal(endings[i],'NONE');return line}
  assert.notEqual(endings[i],'NONE');return endings[i]==='CRLF'?line.slice(0,-1)+'\r\n':line;
 }).join(''),'utf8');
 const archived=evidence.sourceFilesSha256[file.path];
 assert.equal(sha(reconstructed),file.archivedExecutionSha256);
 assert.equal(sha(reconstructed),archived);
 assert.ok(Buffer.from(reconstructed.toString('utf8').replace(/\r\n/g,'\n')).equals(git));
 return {path:file.path,gitBlobSha256:sha(git),currentGitBlobSha256:sha(current),reconstructedExecutionSha256:sha(reconstructed),archivedExecutionSha256:archived,lineEndingRuns:file.lineEndingRuns,normalizedContentEqual:true,fullLfMatches:sha(git)===archived,fullCrlfMatches:sha(Buffer.from(text.replace(/\n/g,'\r\n')))===archived};
});
console.log(JSON.stringify({result:'PASS',sourceCommit:manifest.sourceCommit,encoding:manifest.encoding,files,httpEvidenceModified:false,httpRerun:false},null,2));
