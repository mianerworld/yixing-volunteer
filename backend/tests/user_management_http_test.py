"""Issue13 disposable MySQL/HTTP verification, local root config supplied explicitly.
Creates and drops only its own random yi13_* database and user; never touches normal data.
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
output = Path(os.environ['ISSUE13_EVIDENCE_DIR']).resolve()
output.mkdir(parents=True, exist_ok=False)
mysql = os.environ['ISSUE13_MYSQL']
admin = str(Path(os.environ['ISSUE13_MYSQL_CONFIG']).resolve())
database = 'yi13_' + secrets.token_hex(5)
username = database
password = secrets.token_hex(24)
fixture_password = secrets.token_hex(24)
created_database = created_user = False
processes = []
private_browser = output / 'browser-fixture.json'
checks = []
evidence = {'base': '1c483832143d0845279c9bf16345c23be296593e', 'checks': checks}
evidence['source_commit'] = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip()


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
    boundary = 'issue13' + secrets.token_hex(8)
    body = ('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="../../same.png"\r\n'
            + 'Content-Type: ' + mime + '\r\n\r\n').encode() + (png() if data is None else data)
    body += ('\r\n--' + boundary + '--\r\n').encode()
    return call('files/proofs', token, body, expected=expected, content_type='multipart/form-data; boundary=' + boundary)


def register(name, role):
    row = call('auth/register', body={'username': name, 'password': fixture_password, 'role': role}, expected=201)
    return row['userId']


def login(name):
    return call('auth/login', body={'username': name, 'password': fixture_password})['accessToken']


def stop():
    for process in reversed(processes):
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            process.wait(timeout=20)


def snapshot():
    return '\n'.join(sql('SELECT * FROM `' + database + '`.' + table + ' ORDER BY 1')
                     for table in ['user_account', 'volunteer_profile', 'organization_profile',
                                   'user_role_change', 'registration', 'service_record', 'activity'])


def edit(identity, body, expected=200):
    return call('admin/users/' + str(identity), manager, body, method='PATCH', expected=expected)


def change(identity, before, after, expected=200):
    return call('admin/users/' + str(identity) + '/role', manager,
                {'role': after, 'expectedRole': before}, method='PUT', expected=expected)


try:
    sql('CREATE DATABASE `' + database + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci')
    created_database = True
    schema = (root / 'database/01_schema.sql').read_text()
    previous = schema.split('\nCREATE TABLE user_role_change (', 1)[0]
    sql('USE `' + database + '`;' + previous + (root / 'database/02_demo.sql').read_text())
    before_migration = sql('SELECT * FROM `' + database + '`.user_account ORDER BY id')
    sql('USE `' + database + '`;' + (root / 'database/05_user_role_change.sql').read_text())
    assert sql('SELECT * FROM `' + database + '`.user_account ORDER BY id') == before_migration
    assert sql('SELECT COUNT(*) FROM `' + database + '`.user_role_change') == '0'
    evidence['migration_05_preserves_existing_accounts'] = True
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
    for key in ['DB_URL', 'SPRING_PROFILES_ACTIVE', 'JWT_SECRET']:
        env.pop(key, None)
    for jar, service_port, name in [
        ('backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar', primary_port, 'primary'),
        ('backend/participation/target/participation-0.1.0.jar', participation_port, 'participation')]:
        copied = output / (name + '.jar')
        shutil.copyfile(root / jar, copied)
        with (output / (name + '.log')).open('w') as log:
            process = subprocess.Popen([env['JAVA_HOME'] + '/bin/java', '-jar', str(copied)], cwd=root,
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
            raise RuntimeError('Temporary service exited; inspect local logs')
        time.sleep(1)
    else:
        raise RuntimeError('Temporary services did not start')
    admin_id = register('i13_admin', 'VOLUNTEER')
    sql('UPDATE `' + database + "`.user_account SET role='ADMIN' WHERE id=" + str(admin_id))
    manager = login('i13_admin')
    vol_id = register('i13_vol', 'VOLUNTEER')
    org_id = register('i13_org', 'ORGANIZATION')
    other_id = register('i13_other', 'ORGANIZATION')
    vol, org, other = login('i13_vol'), login('i13_org'), login('i13_other')
    proof = upload(org)['proofId']
    for identity, token, fields in [
        (vol_id, vol, {'realName': '虚构姓名13', 'studentNumber': 'I13-FICTIONAL-001'}),
        (org_id, org, {'organizationName': '虚构组织13', 'leaderName': '虚构负责人', 'proofId': proof})]:
        call('users/me/verification', token, dict(fields, revision=0), expected=201)
        call('admin/users/' + str(identity) + '/verification', manager,
             {'revision': 1, 'decision': 'APPROVED'}, method='PATCH')
    call('admin/users', expected=401)
    before = snapshot()
    for token, identity in [(vol, vol_id), (org, org_id)]:
        call('admin/users', token, expected=403)
        call('admin/users/' + str(identity), token, {'displayName': 'forbidden'}, method='PATCH', expected=403)
        call('admin/users/' + str(identity) + '/role', token,
             {'role': 'ADMIN', 'expectedRole': 'VOLUNTEER'}, method='PUT', expected=403)
    assert snapshot() == before
    evidence['ordinary_user_denials_preserve_all_rows'] = True
    page = call('admin/users?keyword=i13_&pageSize=2', manager)
    assert page['total'] == 3 and len(page['items']) == 2
    assert all(set(row) == {'id', 'username', 'displayName', 'role', 'status', 'verificationStatus'}
               and row['role'] != 'ADMIN' for row in page['items'])
    page2 = call('admin/users?keyword=i13_&page=2&pageSize=2', manager)
    assert len(page2['items']) == 1
    assert len({row['id'] for row in page['items'] + page2['items']}) == 3
    assert call('admin/users?role=ORGANIZATION&keyword=i13_', manager)['total'] == 2
    for query in ['role=ADMIN', 'status=PENDING', 'page=0', 'pageSize=101', 'page=abc']:
        call('admin/users?' + query, manager, expected=400)
    edit(vol_id, {'displayName': ' 虚构100%显示名 '})
    assert call('admin/users?keyword=%25', manager)['total'] == 1
    assert call('admin/users?keyword=%27%20OR%201%3D1%20--', manager)['total'] == 0
    call('users/me', vol)
    before = snapshot()
    for body in [{'role': 'ADMIN'}, {'verificationStatus': 'APPROVED'}, {'passwordHash': 'x'},
                 {'displayName': 123}, {'displayName': False}, {'status': 'DISABLED'},
                 {'displayName': ''}, {'displayName': 'x' * 51}]:
        edit(vol_id, body, 400)
    edit(admin_id, {'displayName': 'x'}, 403)
    change(vol_id, 'VOLUNTEER', 'ADMIN', 400)
    edit(999999, {'displayName': 'x'}, 404)
    assert snapshot() == before
    # Exercise actual administrative APIs, rather than SQL state toggles, across both JARs.
    for identity, token, name in [(vol_id, vol, 'i13_vol'), (org_id, org, 'i13_org')]:
        edit(identity, {'status': 'DISABLED', 'expectedStatus': 'ACTIVE'})
        call('users/me', token, expected=403)
        call('users/me', token, expected=403, base=participation)
        call('auth/login', body={'username': name, 'password': fixture_password}, expected=403)
        if identity == org_id:
            call('files/proofs/' + str(proof), token, expected=403)
        edit(identity, {'status': 'DISABLED', 'expectedStatus': 'DISABLED'})
        edit(identity, {'status': 'ACTIVE', 'expectedStatus': 'DISABLED'})
        call('users/me', token, expected=401)
        call('users/me', token, expected=401, base=participation)
        fresh = login(name)
        assert call('users/me', fresh)['verificationStatus'] == 'APPROVED'
        call('users/me', fresh, base=participation)
        assert sql('SELECT token_version FROM `' + database + '`.user_account WHERE id=' + str(identity)) == '1'
        if identity == vol_id:
            vol = fresh
        else:
            org = fresh
            call('files/proofs/' + str(proof), fresh)
    registration = call('activities/103/registrations', vol, {}, expected=201, base=participation)
    before = snapshot()
    change(vol_id, 'VOLUNTEER', 'ORGANIZATION', 409)
    change(21, 'ORGANIZATION', 'VOLUNTEER', 409)  # Seed organization owns activities.
    assert snapshot() == before
    evidence['business_links_and_registration_preserved'] = registration['id']
    before_files = sorted(p.name for p in (output / 'proofs').iterdir())
    change(org_id, 'ORGANIZATION', 'VOLUNTEER')
    call('users/me', org, expected=401)
    call('users/me', org, expected=401, base=participation)
    archive = json.loads(sql('SELECT previous_profile_json FROM `' + database
                            + '`.user_role_change WHERE user_id=' + str(org_id)))
    assert archive['proofId'] == proof and archive['organizationName'] == '虚构组织13'
    assert sql('SELECT COUNT(*) FROM `' + database + '`.organization_profile WHERE user_id=' + str(org_id)) == '0'
    assert sorted(p.name for p in (output / 'proofs').iterdir()) == before_files
    new_vol = login('i13_org')
    current = call('users/me', new_vol)
    assert current['role'] == 'VOLUNTEER' and current['verificationStatus'] == 'UNSUBMITTED'
    assert call('users/me/verification', new_vol)['realName'] is None
    call('participation/activities', new_vol, base=participation)
    call('activities/103/registrations', new_vol, expected=403, base=participation)
    call('activities/103/registrations', new_vol, {}, expected=403, base=participation)
    call('files/proofs/' + str(proof), other, expected=403)
    call('files/proofs/' + str(proof), manager)
    call('users/me/verification', new_vol,
         {'revision': 2, 'realName': '虚构新志愿者', 'studentNumber': 'I13-FICTIONAL-NEW'}, expected=201)
    call('admin/users/' + str(org_id) + '/verification', manager,
         {'revision': 2, 'decision': 'APPROVED'}, method='PATCH', expected=409)
    call('admin/users/' + str(org_id) + '/verification', manager,
         {'revision': 3, 'decision': 'APPROVED'}, method='PATCH')
    call('activities/103/registrations', new_vol, {}, expected=201, base=participation)
    # Fail after archive insertion/profile deletion, proving atomic rollback on MySQL.
    fail_id = register('i13_rollback', 'VOLUNTEER')
    fail_token = login('i13_rollback')
    call('users/me/verification', fail_token,
         {'revision': 0, 'realName': '虚构回滚', 'studentNumber': 'I13-ROLLBACK'}, expected=201)
    before = snapshot()
    sql('DELIMITER $$\nCREATE TRIGGER `' + database + '`.fail_role BEFORE UPDATE ON `' + database
        + "`.user_account FOR EACH ROW BEGIN IF NEW.id=" + str(fail_id)
        + " AND NEW.role='ORGANIZATION' THEN SIGNAL SQLSTATE '23000' SET MESSAGE_TEXT='test-only'; END IF; END$$"
        + '\nDELIMITER ;\n')
    try:
        change(fail_id, 'VOLUNTEER', 'ORGANIZATION', 409)
    finally:
        sql('DROP TRIGGER `' + database + '`.fail_role')
    assert snapshot() == before
    evidence['mysql_archive_profile_and_account_rollback'] = True
    race_id = register('i13_race', 'VOLUNTEER')
    def disable(_):
        body = json.dumps({'status': 'DISABLED', 'expectedStatus': 'ACTIVE'}).encode()
        request = urllib.request.Request(api + 'admin/users/' + str(race_id), data=body, method='PATCH',
                                         headers={'Authorization': 'Bearer ' + manager, 'Content-Type': 'application/json'})
        try:
            response = urllib.request.urlopen(request, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        response.read()
        return response.status
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        statuses = sorted(pool.map(disable, range(6)))
    assert statuses == [200, 409, 409, 409, 409, 409], statuses
    assert sql('SELECT token_version FROM `' + database + '`.user_account WHERE id=' + str(race_id)) == '1'
    evidence['concurrent_disable_statuses'] = statuses
    evidence['formal_identity_and_two_jar_status_revocation'] = True
    evidence['passed'] = True
    if os.environ.get('ISSUE13_BROWSER_CHECK') == 'true':
        browser_id = register('i13_browser', 'VOLUNTEER')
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
        private_browser.write_text(json.dumps({'frontend': 'http://127.0.0.1:' + str(frontend_port),
            'password': fixture_password, 'admin': 'i13_admin', 'user': 'i13_browser', 'userId': browser_id}))
        private_browser.chmod(0o600)
        print('BROWSER_READY:', output, flush=True)
        for _ in range(1800):
            if (output / 'browser-done').exists():
                break
            time.sleep(1)
        else:
            raise RuntimeError('Browser verification timed out')
    print('Issue13 MySQL/formal JWT/user management PASS:', len(checks), 'HTTP checks')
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
