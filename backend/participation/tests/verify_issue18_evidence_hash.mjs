// Reproduce PR #68's historical mixed-newline hash without changing source or HTTP evidence.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const sourceCommit = 'bbc43f2d8aba5f1248be7e768dcbc2b499bf0641'
const sourcePath = 'backend/participation/tests/issue18_acceptance_test.mjs'
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const gitBytes = execFileSync('git', ['-C', root, 'show', sourceCommit + ':' + sourcePath], { windowsHide: true })
const text = gitBytes.toString('utf8')
assert.ok(Buffer.from(text, 'utf8').equals(gitBytes), 'Git source must round-trip as UTF-8')
assert.ok(!text.startsWith('\uFEFF') && !text.includes('\r'), 'Expected UTF-8 without BOM and Git LF line endings')
const gitSha256 = sha256(gitBytes)
assert.equal(gitSha256, 'ac08059a0e0c3ce038bc1285d8811010e89baf5416945509cecc3f7d400c3e28')

const lfOnlyLineNumbers = [109, 110, 111, 112, 113, 114, 115]
const lfOnly = new Set(lfOnlyLineNumbers)
const lines = text.match(/[^\n]*\n|[^\n]+$/g)
assert.equal(lines.length, 159)
// One-based line numbers; preserve LF for seven inserted lines and use CRLF for all other lines.
const reconstructed = Buffer.from(lines.map((line, index) =>
  lfOnly.has(index + 1) ? line : line.replace(/\n$/, '\r\n')).join(''), 'utf8')
const normalized = Buffer.from(reconstructed.toString('utf8').replace(/\r\n/g, '\n'), 'utf8')
assert.ok(normalized.equals(gitBytes), 'No content or encoding changes are allowed')
const evidence = JSON.parse(readFileSync(resolve(root, 'docs/evidence/issue18-main-acceptance/http.json'), 'utf8'))
const archivedSha256 = evidence.sourceFilesSha256[sourcePath]
assert.equal(sha256(reconstructed), archivedSha256, 'Reconstructed execution bytes must match the archived SHA-256')

console.log(JSON.stringify({
  result: 'PASS', sourceCommit, sourcePath, encoding: 'UTF-8 without BOM',
  gitBlobLineEndings: 'LF', gitBlobSha256: gitSha256,
  executionConversion: { lineNumbering: 'one-based', lfOnlyLineNumbers, otherLines: 'CRLF', totalLines: lines.length },
  reconstructedExecutionSha256: sha256(reconstructed), archivedExecutionSha256: archivedSha256,
  normalizedContentEqual: true, normalizedSha256: sha256(normalized),
  httpEvidenceModified: false, mysqlHttpRerun: false
}, null, 2))
