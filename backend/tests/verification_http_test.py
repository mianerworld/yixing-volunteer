"""Issue12 disposable MySQL/HTTP verification, local root config supplied explicitly.
Creates and drops only its own random yi12_* database and user; never touches normal data.
Uses Python standard library, MySQL client, Java and the two already-built JARs.
"""
from pathlib import Path
import base64
import concurrent.futures
import json
import os
import secrets
import signal
import shutil
import socket
import struct
import subprocess
import time
import urllib.error
import urllib.request
import zlib

root = Path(__file__).resolve().parents[2]
output = Path(os.environ['ISSUE12_EVIDENCE_DIR']).resolve()
output.mkdir(parents=True, exist_ok=False)
mysql = os.environ['ISSUE12_MYSQL']
admin = str(Path(os.environ['ISSUE12_MYSQL_CONFIG']).resolve())
database = 'yi12_' + secrets.token_hex(5)
username = database
password = secrets.token_hex(24)
fixture_password = secrets.token_hex(24)
created_database = created_user = False
processes = []
private_browser = output / 'browser-fixture.json'
checks = []
evidence = {'base': 'd5532915cf298dc98696f4ef0a55770ece26c515', 'checks': checks}


def sql(statement):
    result = subprocess.run([mysql, '--defaults-file=' + admin, '--batch', '--skip-column-names',
                             '--default-character-set=utf8mb4'], input=statement, text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError('Private SQL failed; SQL and credentials omitted')
    return result.stdout.strip()


def port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def call(path, token=None, body=None, method=None, expected=200, base=None, content_type='application/json'):
    headers = {}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    if body is not None:
        headers['Content-Type'] = content_type
    data = body if isinstance(body, bytes) else None if body is None else json.dumps(body).encode()
    request = urllib.request.Request((base or api) + path, data=data, headers=headers, method=method)
    try:
        response = urllib.request.urlopen(request, timeout=15)
    except urllib.error.HTTPError as error:
        response = error
    raw = response.read()
    assert response.status == expected, (path, response.status, expected)
    checks.append({'path': path, 'status': response.status, 'method': method or ('POST' if body is not None else 'GET')})
    if response.headers.get('Content-Type', '').startswith('image/'):
        assert response.headers['Cache-Control'] == 'no-store'
        assert response.headers['X-Content-Type-Options'] == 'nosniff'
        assert 'attachment' in response.headers['Content-Disposition']
        return raw
    parsed = json.loads(raw)
    assert all(word not in raw.decode() for word in ['passwordHash', 'storageKey', 'jdbc:mysql', 'Exception'])
    return parsed.get('data')


def png():
    def chunk(kind, value):
        return struct.pack('!I', len(value)) + kind + value + struct.pack('!I', zlib.crc32(kind + value))
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 24, 24, 8, 2, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress((b'\x00' + b'\x20\x90\x60' * 24) * 24)) + chunk(b'IEND', b''))


def upload(token, data=None, mime='image/png', expected=201):
    boundary = 'issue12' + secrets.token_hex(8)
    body = ('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="../../same.png"\r\n'
            + 'Content-Type: ' + mime + '\r\n\r\n').encode() + (png() if data is None else data)
    body += ('\r\n--' + boundary + '--\r\n').encode()
    return call('files/proofs', token, body, expected=expected, content_type='multipart/form-data; boundary=' + boundary)


def register(name, role):
    row = call('auth/register', body={'username': name, 'password': fixture_password, 'role': role}, expected=201)
    return row['userId']


def login(name):
    return call('auth/login', body={'username': name, 'password': fixture_password})['accessToken']


def snapshot():
    return sql('SELECT id,role,status,verification_status,verification_revision,COALESCE(rejection_reason,\'\') '
               'FROM `' + database + '`.user_account ORDER BY id;') + sql(
        'SELECT * FROM `' + database + '`.volunteer_profile ORDER BY user_id;') + sql(
        'SELECT * FROM `' + database + '`.organization_profile ORDER BY user_id;')


def stop():
    for process in reversed(processes):
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            process.wait(timeout=20)


try:
    sql('CREATE DATABASE `' + database + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci')
    created_database = True
    # Reproduce upgrading an existing schema before testing the application.
    schema = (root / 'database/01_schema.sql').read_text()
    legacy = '\n'.join(line for line in schema.splitlines() if 'verification_revision BIGINT' not in line)
    sql('USE `' + database + '`;' + legacy + (root / 'database/02_demo.sql').read_text())
    old_accounts = sql('SELECT id,username,role,status,verification_status FROM `' + database + '`.user_account ORDER BY id')
    sql('USE `' + database + '`;' + (root / 'database/04_verification_revision.sql').read_text())
    assert sql('SELECT id,username,role,status,verification_status FROM `' + database + '`.user_account ORDER BY id') == old_accounts
    assert sql('SELECT COUNT(*) FROM `' + database + '`.user_account WHERE verification_revision<>0') == '0'
    evidence['migration_preserves_existing_accounts'] = True
    evidence['migration_from_previous_schema'] = True
    sql("CREATE USER '" + username + "'@'127.0.0.1' IDENTIFIED BY '" + password + "'")
    created_user = True
    sql('GRANT SELECT,INSERT,UPDATE,DELETE ON `' + database + "`.* TO '" + username + "'@'127.0.0.1'")
    primary_port, participation_port = port(), port()
    api = 'http://127.0.0.1:' + str(primary_port) + '/api/'
    participation = 'http://127.0.0.1:' + str(participation_port) + '/api/'
    env = dict(os.environ, DB_NAME=database, DB_USER=username, DB_USERNAME=username, DB_PASSWORD=password,
               JWT_SECRET_BASE64=base64.b64encode(secrets.token_bytes(48)).decode(),
               PROOF_STORAGE_DIR=str(output / 'proofs'), PROOF_MAX_BYTES='1048576',
               JAVA_TOOL_OPTIONS='-Duser.timezone=UTC')
    env.pop('DB_URL', None)
    env.pop('SPRING_PROFILES_ACTIVE', None)
    env.pop('JWT_SECRET', None)
    for jar, service_port, name in [
        ('backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar', primary_port, 'primary'),
        (os.environ.get('ISSUE12_ACTIVITY_JAR', 'backend/participation/target/participation-0.1.0.jar'), participation_port, 'participation')]:
        copied_jar = output / (name + '.jar')
        shutil.copyfile(root / jar, copied_jar)
        with (output / (name + '.log')).open('w') as log:
            process = subprocess.Popen([env['JAVA_HOME'] + '/bin/java', '-jar', str(copied_jar)], cwd=root,
                                       env=dict(env, SERVER_PORT=str(service_port)), stdout=log,
                                       stderr=subprocess.STDOUT, start_new_session=True)
        processes.append(process)
    for _ in range(60):
        try:
            urllib.request.urlopen(api + 'system/health', timeout=1).close()
            try:
                urllib.request.urlopen(participation + 'users/me', timeout=1)
            except urllib.error.HTTPError as error:
                if error.code == 401:
                    break
        except (OSError, urllib.error.URLError):
            pass
        if any(process.poll() is not None for process in processes):
            raise RuntimeError('Temporary service exited; inspect private local logs')
        time.sleep(1)
    else:
        raise RuntimeError('Temporary services did not start')
    admin_id = register('i12_admin', 'VOLUNTEER')
    sql('UPDATE `' + database + "`.user_account SET role='ADMIN',verification_status='APPROVED' WHERE id=" + str(admin_id))
    manager = login('i12_admin')
    vol_id, org_id, other_id = register('i12_vol', 'VOLUNTEER'), register('i12_org', 'ORGANIZATION'), register('i12_other', 'ORGANIZATION')
    vol, org, other = login('i12_vol'), login('i12_org'), login('i12_other')
    call('users/me/verification', expected=401)
    call('admin/verifications', vol, expected=403)
    call('activities/103/registrations', vol, {}, expected=403, base=participation)
    activity_input = {'title':'虚构正式身份发布', 'category':'公益测试', 'location':'虚构公园', 'capacity':5,
                      'descriptionHtml':'<p>虚构内容</p>', 'registrationDeadline':'2035-01-01T08:00:00+08:00',
                      'startTime':'2035-01-01T09:00:00+08:00', 'endTime':'2035-01-01T10:00:00+08:00'}
    if os.environ.get('ISSUE12_ACTIVITY_JAR'):
        call('activities', org, activity_input, expected=403, base=participation)
    proof = upload(org)['proofId']
    second = upload(org)['proofId']
    assert proof != second
    assert upload(org, b'<svg/>', expected=415) is None
    upload(org, png(), 'image/jpeg', 415)
    upload(org, b'X' * 1048577, expected=413)
    upload(vol, expected=403)
    before = snapshot()
    call('users/me/verification', other, {'revision': 0, 'organizationName': '虚构组织', 'leaderName': '虚构负责人', 'proofId': proof}, expected=403)
    assert snapshot() == before
    contents = call('files/proofs/' + str(proof), org)
    assert call('files/proofs/' + str(proof), manager) == contents
    call('files/proofs/' + str(proof), expected=401)
    call('files/proofs/' + str(proof), other, expected=403)
    call('files/proofs/' + str(proof), vol, expected=403)
    for account, identity, fields in [
        (vol_id, vol, {'realName': '虚构志愿者', 'studentNumber': 'I12-FICTIONAL-001'}),
        (org_id, org, {'organizationName': '虚构公益组织', 'leaderName': '虚构负责人', 'proofId': proof})]:
        first = call('users/me/verification', identity, dict(fields, revision=0), expected=201)
        assert first['verificationStatus'] == 'PENDING' and first['revision'] == 1
        before = snapshot()
        call('users/me/verification', identity, dict(fields, revision=1), expected=409)
        assert snapshot() == before
        call('admin/users/' + str(account) + '/verification', identity, expected=403)
        call('admin/users/' + str(account) + '/verification', manager, {'revision': 1, 'decision': 'REJECTED', 'reason': '请补齐虚构资料'}, method='PATCH')
        rejected = call('users/me/verification', identity)
        assert rejected['rejectionReason'] == '请补齐虚构资料'
        call('users/me/verification', identity, dict(fields, revision=1), expected=201)
        call('admin/users/' + str(account) + '/verification', manager, {'revision': 1, 'decision': 'APPROVED'}, method='PATCH', expected=409)
        approved = call('admin/users/' + str(account) + '/verification', manager, {'revision': 2, 'decision': 'APPROVED'}, method='PATCH')
        assert approved['verificationStatus'] == 'APPROVED'
        assert call('users/me', identity)['verificationStatus'] == 'APPROVED'
    if os.environ.get('ISSUE12_ACTIVITY_JAR'):
        created = call('activities', org, activity_input, expected=201, base=participation)
        assert created['status'] == 'DRAFT'
        evidence['publishing_with_formal_identity'] = {'before':403, 'after_approval':201, 'activityId':created['id']}
    registration = call('activities/103/registrations' , vol, {}, expected=201, base=participation)
    assert registration['activityId'] == 103
    assert call('participation/activities', org, base=participation) is not None
    call('users/me/verification', vol, {'revision': 2, 'realName': '虚构修改', 'studentNumber': 'I12-FICTIONAL-001'}, expected=201)
    call('activities/103/registrations', vol, {}, expected=403, base=participation)
    call('users/me/verification', org, {'revision': 2, 'organizationName': '虚构修改组织', 'leaderName': '虚构负责人', 'proofId': proof}, expected=201)
    call('participation/activities', org, expected=403, base=participation)
    if os.environ.get('ISSUE12_ACTIVITY_JAR'):
        call('activities', org, activity_input, expected=403, base=participation)
    assert sql('SELECT COUNT(*) FROM `' + database + '`.registration WHERE activity_id=103 AND volunteer_id=' + str(vol_id)) == '1'
    # Fail the next metadata insert to verify filesystem cleanup on rollback.
    storage = output / 'proofs'
    before_files = sorted(p.name for p in storage.iterdir())
    before_assets = sql('SELECT COUNT(*) FROM `' + database + '`.file_asset')
    sql('CREATE TRIGGER `' + database + '`.reject_proof BEFORE INSERT ON `' + database + "`.file_asset FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='test-only failure'")
    try:
        upload(org, expected=500)
    finally:
        sql('DROP TRIGGER `' + database + '`.reject_proof')
    assert sorted(p.name for p in storage.iterdir()) == before_files
    assert sql('SELECT COUNT(*) FROM `' + database + '`.file_asset') == before_assets
    evidence['failed_asset_insert_removes_file'] = True
    sql('UPDATE `' + database + "`.user_account SET status='DISABLED',token_version=token_version+1 WHERE id=" + str(org_id))
    call('files/proofs/' + str(proof), org, expected=403)
    sql('UPDATE `' + database + "`.user_account SET status='ACTIVE' WHERE id=" + str(org_id))
    call('files/proofs/' + str(proof), org, expected=401)
    call('files/proofs/' + str(proof), login('i12_org'))
    race_id = register('i12_race', 'VOLUNTEER')
    race = login('i12_race')
    def competing_submit(_):
        body = json.dumps({'revision': 0, 'realName': '虚构并发', 'studentNumber': 'I12-FICTIONAL-RACE'}).encode()
        request = urllib.request.Request(api + 'users/me/verification', data=body, headers={'Authorization': 'Bearer ' + race, 'Content-Type': 'application/json'})
        try:
            response = urllib.request.urlopen(request, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        return response.status
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        statuses = list(pool.map(competing_submit, range(6)))
    assert statuses.count(201) == 1 and statuses.count(409) == 5, statuses
    evidence['concurrent_submission_statuses'] = sorted(statuses)
    assert sql('SELECT verification_revision FROM `' + database + '`.user_account WHERE id=' + str(race_id)) == '1'
    # Explicit integration limitation: #18 publishing API is not present on the starting main.
    evidence['publishing_integration'] = ('isolated #46 db87116 + current formal JWT adapter; not merged into main'
                                          if os.environ.get('ISSUE12_ACTIVITY_JAR') else 'pending #46 merge')
    evidence['formal_registration_and_authentication_used'] = True
    evidence['passed'] = True
    if os.environ.get('ISSUE12_BROWSER_CHECK') == 'true':
        frontend_port = port()
        with (output / 'frontend.log').open('w') as log:
            process = subprocess.Popen(['/usr/local/bin/npm', 'run', 'dev', '--', '--host', '127.0.0.1',
                                        '--port', str(frontend_port), '--strictPort'], cwd=root / 'frontend',
                                       env=dict(env, PATH='/usr/local/bin:' + env.get('PATH', ''),
                                                API_TARGET=api.removesuffix('/api/'),
                                                PARTICIPATION_TARGET=participation.removesuffix('/api/'),
                                                VITE_AUTH_MODE='api'), stdout=log, stderr=subprocess.STDOUT,
                                       start_new_session=True)
        processes.append(process)
        private_browser.write_text(json.dumps({'frontend':'http://127.0.0.1:' + str(frontend_port),
            'password':fixture_password, 'organizationId':org_id, 'volunteerId':vol_id,
            'admin':'i12_admin','organization':'i12_org','volunteer':'i12_vol'}))
        private_browser.chmod(0o600)
        print('BROWSER_READY:', output, flush=True)
        for _ in range(1800):
            if (output / 'browser-done').exists():
                break
            time.sleep(1)
        else:
            raise RuntimeError('Browser verification timed out; temporary resources will be cleaned')
    print('Issue12 real MySQL/formal JWT/verification/private proofs PASS:', len(checks), 'HTTP checks')
finally:
    stop()
    private_browser.unlink(missing_ok=True)
    for jar in output.glob('*.jar'):
        jar.unlink()
    if created_user:
        sql("DROP USER '" + username + "'@'127.0.0.1'")
    if created_database:
        sql('DROP DATABASE `' + database + '`')
    evidence['temporary_database_user_processes_cleaned'] = True
    (output / 'evidence.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2))
    print('Temporary resources cleaned; evidence:', output)
