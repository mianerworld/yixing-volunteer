// Windows isolated environment helper. Does not touch existing databases or services.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
const [mode, runRoot, mysqlBin, dbPort, authPort, businessPort] = process.argv.slice(2)
assert.ok(['setup','cleanup'].includes(mode))
assert.ok(runRoot && /^[dD]:[\\/]/.test(resolve(runRoot)), 'Use a private D-drive run directory')
const file = join(runRoot, 'private-config.json')
const read = path => JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
const save = cfg => writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n')
function sql(cfg, text, root = false) {
  try {
    return execFileSync(cfg.MYSQL_EXE, ['--no-defaults', '--connect-timeout=3', '--host=127.0.0.1',
      '--port=' + cfg.DB_PORT, '--user=' + (root ? 'root' : cfg.DB_USER), '--default-character-set=utf8mb4',
      '-N', '-B', ...(root ? [] : ['--database=' + cfg.DB_NAME])], {
      input: "SET time_zone='+08:00';\n" + text, encoding: 'utf8', stdio: ['pipe','pipe','pipe'],
      env: { ...process.env, MYSQL_PWD: root ? (cfg.rootPasswordSet ? cfg.ROOT_PASSWORD : '') : cfg.DB_PASSWORD }
    }).trim()
  } catch { throw Error('Isolated MySQL operation failed; no credentials or SQL dumped') }
}
if (mode === 'setup') {
  assert.ok(!existsSync(file), 'Do not reuse a previous run/configuration')
  const hex = randomBytes(4).toString('hex')
  const cfg = { DB_HOST: '127.0.0.1', DB_PORT: Number(dbPort), DB_NAME: 'yi18_' + hex + '_test',
    DB_USER: 'yi18_' + hex, DB_PASSWORD: randomBytes(24).toString('hex'),
    ROOT_PASSWORD: randomBytes(24).toString('hex'), TRIAL_PASSWORD: randomBytes(24).toString('hex'),
    JWT_SECRET_BASE64: randomBytes(32).toString('base64'), MYSQL_EXE: join(mysqlBin,'mysql.exe'),
    AUTH_PORT: Number(authPort), BUSINESS_PORT: Number(businessPort),
    databaseCreated: false, userCreated: false, rootPasswordSet: false }
  assert.ok([cfg.DB_PORT,cfg.AUTH_PORT,cfg.BUSINESS_PORT].every(p=>Number.isSafeInteger(p)&&p>1024&&p<65536))
  save(cfg)
  for (let n=0;n<30;n++) {
    try { sql(cfg,'SELECT 1;',true);break } catch(error) { if(n===29)throw error;await new Promise(r=>setTimeout(r,300)) }
  }
  sql(cfg,'CREATE DATABASE `' + cfg.DB_NAME + '` CHARACTER SET utf8mb4;',true)
  cfg.databaseCreated=true;save(cfg)
  sql(cfg,"CREATE USER '" + cfg.DB_USER + "'@'127.0.0.1' IDENTIFIED BY '" + cfg.DB_PASSWORD + "';",true)
  cfg.userCreated=true;save(cfg)
  sql(cfg,'GRANT SELECT,INSERT,UPDATE,DELETE ON `' + cfg.DB_NAME + "`.* TO '" + cfg.DB_USER + "'@'127.0.0.1';",true)
  const schema=readFileSync(new URL('../../../database/01_schema.sql',import.meta.url),'utf8')
  sql(cfg,'USE `' + cfg.DB_NAME + '`;\n' + schema,true)
  sql(cfg,"ALTER USER 'root'@'localhost' IDENTIFIED BY '" + cfg.ROOT_PASSWORD + "';",true)
  cfg.rootPasswordSet=true;save(cfg)
  console.log(JSON.stringify({database:cfg.DB_NAME,mysqlVersion:sql(cfg,'SELECT VERSION();'),applicationPrivileges:'CRUD on this database only'}))
} else {
  const cfg=read(file)
  assert.equal(cfg.DB_HOST,'127.0.0.1');assert.match(cfg.DB_USER,/^yi18_[a-f0-9]{8}$/)
  assert.equal(cfg.DB_NAME,cfg.DB_USER+'_test')
  if(cfg.databaseCreated)sql(cfg,'DROP DATABASE `' + cfg.DB_NAME + '`;',true)
  if(cfg.userCreated)sql(cfg,"DROP USER '" + cfg.DB_USER + "'@'127.0.0.1';",true)
  const absentDatabase=sql(cfg,"SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='"+cfg.DB_NAME+"';",true)==='0'
  const absentUser=sql(cfg,"SELECT COUNT(*) FROM mysql.user WHERE User='"+cfg.DB_USER+"' AND Host='127.0.0.1';",true)==='0'
  assert.ok(absentDatabase&&absentUser,'Cleanup verification failed')
  writeFileSync(join(runRoot,'database-cleanup.json'),JSON.stringify({checkedAt:new Date().toISOString(),databaseAbsent:absentDatabase,userAbsent:absentUser,originalDatabasesModified:false},null,2)+'\n')
  console.log('Task-owned database/user removed and absence verified; original databases untouched')
}