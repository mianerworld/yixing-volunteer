import test from 'node:test'
import assert from 'node:assert/strict'
import { requireBrowseAccounts } from './browse_fixture_accounts.mjs'
const fixture = () => Array.from({ length: 36 }, (_, i) => `${2001+i}\tbtest${i}\tVOLUNTEER\tACTIVE\tAPPROVED\t0\t${2001+i}`)
test('accepts the 36 accounts prepared by the system fixture, repeatedly without mutation', () => {
  const rows = fixture().join('\n')
  assert.equal(requireBrowseAccounts(rows), 36)
  assert.equal(requireBrowseAccounts(rows), 36)
})
test('missing accounts fail with the exact setup order before any business request', () => {
  assert.throws(() => requireBrowseAccounts(fixture().slice(0, 35).join('\n')), /2036.*activity_runtime\.mjs.*activity_system_test\.mjs.*activity_browse_test\.mjs/)
  assert.throws(() => requireBrowseAccounts(''), /2001/)
})
test('rejects mismatched identity, role, state, token version or missing profile', () => {
  for (const [index, value] of [[1, 'normal-user'], [2, 'ADMIN'], [3, 'DISABLED'], [4, 'PENDING'], [5, '1'], [6, '0']]) {
    const rows = fixture(), row = rows[0].split('\t')
    row[index] = value
    rows[0] = row.join('\t')
    assert.throws(() => requireBrowseAccounts(rows.join('\n')), /2001/)
  }
})
