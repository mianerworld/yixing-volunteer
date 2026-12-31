// Sanitized local-lab helper for Issue #23 evidence scripts.
//
// The original run kept this helper next to a private runtime config on the
// operator's machine. This copy contains no credentials, account names, or
// machine-specific paths: every private value is read at call time (never at
// import time) from a local, uncommitted config file. Copy
// config/campaign.local.template.json to config/campaign.local.json (ignored
// by git), fill it in locally, or point YIXING_PERF_LOCAL_CONFIG at a private
// config file outside the repository. Importing this module is always safe
// on a clean checkout; only sql()/verifySignatures() require the config.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

export const EVIDENCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const sha = value => createHash('sha256').update(value).digest('hex')

const PLACEHOLDER = /REPLACE_ME/
export function localConfigPath(explicit) {
  if (explicit) return path.resolve(explicit)
  if (process.env.YIXING_PERF_LOCAL_CONFIG) return path.resolve(process.env.YIXING_PERF_LOCAL_CONFIG)
  const inRepo = path.join(EVIDENCE_ROOT, 'config', 'campaign.local.json')
  return fs.existsSync(inRepo) ? inRepo : null
}

let cached = null
export function loadLocalConfig(explicit) {
  if (cached && !explicit) return cached
  const file = localConfigPath(explicit)
  assert.ok(file && fs.existsSync(file),
    'Local private config required: copy config/campaign.local.template.json to ' +
    'config/campaign.local.json (git-ignored, never commit it) and fill in your isolated ' +
    'lab values, or set YIXING_PERF_LOCAL_CONFIG to a private config path.')
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''))
  if (!explicit) cached = cfg
  return cfg
}

export function requireFields(cfg, fields) {
  for (const field of fields) {
    const value = cfg[field]
    assert.ok(value !== null && value !== undefined && value !== '' &&
      !(typeof value === 'string' && PLACEHOLDER.test(value)),
      'Local private config field ' + field + ' is missing or still a REPLACE_ME placeholder; ' +
      'fill it in your uncommitted campaign.local.json')
  }
  return cfg
}

export function labDir(cfg) {
  const dir = process.env.YIXING_PERF_LAB_DIR || cfg?.LAB_DIR
  assert.ok(dir && !PLACEHOLDER.test(dir),
    'Local lab directory required: set LAB_DIR in campaign.local.json or YIXING_PERF_LAB_DIR')
  return path.resolve(dir)
}

// Run one SQL batch against the isolated local performance database.
// Credentials travel only through the child process environment (MYSQL_PWD),
// never through argv, logs, or error messages.
export function sql(input, root = false, cfg = loadLocalConfig()) {
  requireFields(cfg, root
    ? ['MYSQL_EXE', 'DB_HOST', 'DB_PORT', 'DB_NAME', 'ROOT_PASSWORD']
    : ['MYSQL_EXE', 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'])
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(String(cfg.DB_HOST)),
    'Only a loopback isolated performance database is allowed')
  try {
    return execFileSync(cfg.MYSQL_EXE, [
      '--no-defaults',
      '--host=' + cfg.DB_HOST,
      '--port=' + cfg.DB_PORT,
      '--user=' + (root ? 'root' : cfg.DB_USER),
      '--database=' + cfg.DB_NAME,
      '--default-character-set=utf8mb4', '--raw', '-N', '-B'
    ], {
      input: "SET time_zone='+08:00';\n" + input,
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
      env: { ...process.env, MYSQL_PWD: root ? cfg.ROOT_PASSWORD : cfg.DB_PASSWORD },
      stdio: ['pipe', 'pipe', 'pipe']
    }).trim()
  } catch {
    throw Error('Private lab SQL failed; input and credentials omitted. ' +
      'Check the isolated MySQL instance is running and campaign.local.json matches it.')
  }
}

// Row count + ordered-content SHA256 for every table in the isolated database.
export function signatures(cfg = loadLocalConfig()) {
  const tables = sql('SHOW TABLES;', false, cfg).split('\n').map(x => x.trim()).filter(Boolean)
  assert.equal(tables.length, 11, 'Expected the 11 frozen application tables')
  return Object.fromEntries(tables.map(t => {
    assert.match(t, /^[a-z_]+$/)
    const cols = sql("SELECT COLUMN_NAME FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='" + t + "' ORDER BY ORDINAL_POSITION;", false, cfg)
      .split('\n').map(c => { c = c.trim(); assert.match(c, /^[a-z_]+$/); return c }).join(',')
    return [t, {
      rows: Number(sql('SELECT COUNT(*) FROM ' + t + ';', false, cfg)),
      sha256: sha(sql('SELECT JSON_ARRAY(' + cols + ') FROM ' + t + ' ORDER BY ' + cols + ';', false, cfg))
    }]
  }))
}

// Compare live table signatures with the frozen dataset signatures recorded
// when the snapshot was created. The freeze file is local private material
// (it identifies the exact dataset); point DATASET_FREEZE_FILE at it in
// campaign.local.json or pass freezeFile explicitly.
export function verifySignatures(file, { freezeFile, cfg = loadLocalConfig() } = {}) {
  const expectedFile = freezeFile || cfg.DATASET_FREEZE_FILE
  assert.ok(expectedFile && !PLACEHOLDER.test(expectedFile) && fs.existsSync(path.resolve(expectedFile)),
    'Dataset freeze file required: set DATASET_FREEZE_FILE in campaign.local.json to the ' +
    'local dataset-freeze.json recorded when the snapshot was frozen (contains tableSignatures)')
  const expected = JSON.parse(fs.readFileSync(path.resolve(expectedFile), 'utf8')).tableSignatures
  assert.ok(expected, 'Dataset freeze file has no tableSignatures')
  const actual = signatures(cfg)
  assert.deepEqual(actual, expected, 'Table signatures differ from the frozen dataset')
  const result = { at: new Date().toISOString(), match: true, signatures: actual }
  if (file) {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true })
    fs.writeFileSync(file, JSON.stringify(result, null, 2) + '\n')
  }
  return result
}
