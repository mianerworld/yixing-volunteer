// Read-only validation; never overwrite existing fixture or normal accounts.
export function requireBrowseAccounts(output) {
  const rows = new Map(output.trim().split(/\r?\n/).filter(Boolean)
    .map(line => { const values = line.split('\t'); return [Number(values[0]), values] }))
  const invalid = []
  for (let id = 2001; id <= 2036; id++) {
    const row = rows.get(id)
    if (!row || row[1] !== `btest${id - 2001}` || row[2] !== 'VOLUNTEER'
        || row[3] !== 'ACTIVE' || row[4] !== 'APPROVED' || Number(row[5]) !== 0
        || Number(row[6]) !== id) invalid.push(id)
  }
  if (invalid.length) throw new Error(`浏览测试前置账号缺失或状态不符：${invalid.join(',')}。新隔离库须依次执行 activity_runtime.mjs、activity_system_test.mjs，再执行 activity_browse_test.mjs；已有库请核对夹具，不要覆盖账号或重复初始化。`)
  return 36
}
