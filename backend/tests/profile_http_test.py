"""Issue14 disposable MySQL and two-JAR HTTP checks, using only the standard library.

Requires built primary/participation JARs and an explicitly supplied local MySQL admin config.
Only the randomly named yi14_* database, database user and spawned processes are removed.
"""
from pathlib import Path
import base64
import concurrent.futures
import datetime
import json
import os
import secrets
import shutil
import signal
import socket
import struct
import subprocess
import time
import urllib.error
import urllib.request
import zlib

root = Path(__file__).resolve().parents[2]
output = Path(os.environ['ISSUE14_EVIDENCE_DIR']).resolve()
output.mkdir(parents=True, exist_ok=False)
mysql = os.environ['ISSUE14_MYSQL']
admin = str(Path(os.environ['ISSUE14_MYSQL_CONFIG']).resolve())
database = 'yi14_' + secrets.token_hex(5)
username = database
password = secrets.token_hex(24)
fixture_password = secrets.token_hex(24)
created_database = created_user = False
processes = []
checks = []
private_browser = output / 'browser-fixture.json'
evidence = {'base': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=root, text=True).strip(),
            'checks': checks, 'passed': False}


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
    checks.append({'path': path, 'status': response.status,
                   'method': method or ('POST' if body is not None else 'GET')})
    parsed = json.loads(raw)
    assert all(word not in raw.decode() for word in
               ['passwordHash', 'storageKey', 'jdbc:mysql', 'Exception', 'tokenVersion'])
    if expected >= 400:
        assert parsed.get('data') is None
    return parsed.get('data')


def register(name, role):
    return call('auth/register', body={'username': name, 'password': fixture_password, 'role': role},
                expected=201)['userId']


def login(name):
    return call('auth/login', body={'username': name, 'password': fixture_password})['accessToken']


def upload(token):
    def chunk(kind, value):
        return struct.pack('!I', len(value)) + kind + value + struct.pack('!I', zlib.crc32(kind + value))
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 24, 24, 8, 2, 0, 0, 0))
           + chunk(b'IDAT', zlib.compress((b'\x00' + b'\x20\x90\x60' * 24) * 24)) + chunk(b'IEND', b''))
    boundary = 'issue14' + secrets.token_hex(8)
    body = ('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="fixture.png"\r\n'
            + 'Content-Type: image/png\r\n\r\n').encode() + png + ('\r\n--' + boundary + '--\r\n').encode()
    return call('files/proofs', token, body, expected=201,
                content_type='multipart/form-data; boundary=' + boundary)['proofId']


def stop_process(process):
    if process.poll() is None:
        os.killpg(process.pid, signal.SIGTERM)
        process.wait(timeout=20)


def snapshot():
    return '\n'.join(sql('SELECT * FROM `' + database + '`.' + table + ' ORDER BY 1')
                     for table in ['user_account', 'volunteer_profile', 'organization_profile',
                                   'activity', 'activity_version', 'activity_review_application', 'registration'])


def start(name, service_port):
    with (output / (name + '.log')).open('a') as log:
        process = subprocess.Popen([env['JAVA_HOME'] + '/bin/java', '-jar', str(output / (name + '.jar'))],
                                   cwd=root, env=dict(env, SERVER_PORT=str(service_port)),
                                   stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    processes.append(process)
    return process


def wait_service(url, process, expected):
    for _ in range(60):
        try:
            response = urllib.request.urlopen(url, timeout=1)
            if response.status == expected:
                response.close()
                return
        except urllib.error.HTTPError as error:
            if error.code == expected:
                return
        except (OSError, urllib.error.URLError):
            pass
        if process.poll() is not None:
            raise RuntimeError('Temporary service exited; inspect local logs')
        time.sleep(1)
    raise RuntimeError('Temporary service did not start')


try:
    sql('CREATE DATABASE `' + database + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci')
    created_database = True
    sql('USE `' + database + '`;' + (root / 'database/01_schema.sql').read_text()
        + (root / 'database/02_demo.sql').read_text())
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
    for jar, name in [('backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar', 'primary'),
                      ('backend/participation/target/participation-0.1.0.jar', 'participation')]:
        shutil.copyfile(root / jar, output / (name + '.jar'))
    primary_process = start('primary', primary_port)
    participation_process = start('participation', participation_port)
    wait_service(api + 'system/health', primary_process, 200)
    wait_service(participation + 'users/me', participation_process, 401)

    manager_id = register('i14_admin', 'VOLUNTEER')
    sql('UPDATE `' + database + "`.user_account SET role='ADMIN' WHERE id=" + str(manager_id))
    manager = login('i14_admin')
    vol_id, org_id = register('i14_vol', 'VOLUNTEER'), register('i14_org', 'ORGANIZATION')
    vol, org = login('i14_vol'), login('i14_org')
    proof = upload(org)
    for identity, token, fields in [
        (vol_id, vol, {'realName': '虚构姓名14', 'studentNumber': 'I14-FICTIONAL-001'}),
        (org_id, org, {'organizationName': '虚构组织14', 'leaderName': '虚构负责人', 'proofId': proof})]:
        call('users/me/verification', token, dict(fields, revision=0), expected=201)
        call('admin/users/' + str(identity) + '/verification', manager,
             {'revision': 1, 'decision': 'APPROVED'}, method='PATCH')

    for token in [vol, org]:
        saved = call('users/me', token, {'displayName': ' 新显示名 ', 'contact': ' fixture@example.invalid '},
                     method='PATCH')
        assert saved['displayName'] == '新显示名' and saved['contact'] == 'fixture@example.invalid'
        assert set(saved) == {'id', 'username', 'displayName', 'contact', 'role', 'status', 'verificationStatus'}
        assert call('users/me/profile', token) == saved
        assert len(call('users/me', token)) == 6
        assert call('users/me', token, base=participation)['verificationStatus'] == 'APPROVED'
        call('users/me', token, {'displayName': 'x' * 50, 'contact': 'x' * 100}, method='PATCH')
        call('users/me', token, {'displayName': "显示名' OR 1=1 --"}, method='PATCH')
        assert call('users/me/profile', token)['contact'] == 'x' * 100
        call('users/me', token, {'contact': ''}, method='PATCH')
        assert call('users/me/profile', token)['contact'] is None
        assert sql('SELECT CONCAT(token_version,\':\',verification_revision) FROM `' + database
                   + '`.user_account WHERE id=' + str(saved['id'])) == '0:1'
    evidence['both_roles_persistence_partial_update_and_no_reverification'] = True

    before = snapshot()
    invalid = [{}, {'displayName': ''}, {'displayName': 'x' * 51}, {'contact': 'x' * 101},
               {'displayName': 123}, {'displayName': False}, {'displayName': []}, {'contact': {}},
               {'displayName': None}, {'contact': None}, {'displayName': 'valid', 'contact': 'a\nb'},
               {'displayName': 'a\x00b'}, {'displayName': 'a\x7fb'}, {'contact': 'a\x85b'}]
    invalid += [{'displayName': 'would-change', key: 'forbidden'} for key in
                ['id', 'userId', 'role', 'status', 'verificationStatus', 'username', 'password',
                 'realName', 'studentNumber', 'organizationName', 'leaderName', 'proofId', 'tokenVersion']]
    for body in invalid:
        call('users/me', vol, body, method='PATCH', expected=400)
    call('users/me', vol, b'[]', method='PATCH', expected=400)
    call('users/me', vol, b'null', method='PATCH', expected=400)
    call('users/' + str(org_id), vol, {'displayName': 'other'}, method='PATCH', expected=404)
    call('users/' + str(org_id) + '/profile', vol, expected=404)
    call('admin/users/' + str(org_id), vol, {'displayName': 'other'}, method='PATCH', expected=403)
    assert call('users/me/profile?userId=' + str(org_id), vol)['id'] == vol_id
    call('users/me/profile', expected=401)
    call('users/me', body={'contact': 'other'}, method='PATCH', expected=401)
    call('users/me/profile', manager, expected=403)
    call('users/me', manager, {'displayName': 'other'}, method='PATCH', expected=403)
    assert snapshot() == before
    assert all(len(item) == 6 and 'contact' not in item for item in call('admin/users', manager)['items'])
    evidence['invalid_and_cross_user_requests_preserve_sql_snapshot'] = True

    def patch_field(body):
        return call('users/me', vol, body, method='PATCH')
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        list(pool.map(patch_field, [{'displayName': '并发显示名'}, {'contact': 'concurrent@example.invalid'}]))
    saved = call('users/me/profile', vol)
    assert saved['displayName'] == '并发显示名' and saved['contact'] == 'concurrent@example.invalid'
    stop_process(primary_process)
    primary_process = start('primary', primary_port)
    wait_service(api + 'system/health', primary_process, 200)
    assert call('users/me/profile', vol) == saved
    evidence['concurrent_partial_patches_and_real_jar_restart_persistence'] = True

    now = datetime.datetime.now(datetime.timezone.utc)
    activity_body = {'title': '虚构重审活动14', 'category': '社区服务', 'location': '虚构地点', 'capacity': 10,
                     'descriptionHtml': '<p>虚构活动</p>', 'registrationDeadline': (now + datetime.timedelta(days=1)).isoformat(),
                     'startTime': (now + datetime.timedelta(days=2)).isoformat(),
                     'endTime': (now + datetime.timedelta(days=2, hours=2)).isoformat()}
    draft = call('activities', org, activity_body, expected=201, base=participation)
    submit_path = 'activities/' + str(draft['id']) + '/review-applications'
    submit_body = {'candidateVersionId': draft['draftVersionId'], 'baseVersionId': None,
                   'draftRevision': draft['draftRevision']}
    call('users/me/registrations', vol, base=participation)
    for token, fields in [(vol, {'realName': '变更姓名14', 'studentNumber': 'I14-CHANGED'}),
                          (org, {'organizationName': '变更组织14', 'leaderName': '新负责人', 'proofId': proof})]:
        result = call('users/me/verification', token, dict(fields, revision=1), expected=201)
        assert result['verificationStatus'] == 'PENDING' and result['revision'] == 2
        call('users/me/verification', token, dict(fields, revision=1), expected=409)
        call('users/me', token, {'contact': 'pending@example.invalid'}, method='PATCH')
        assert call('users/me/profile', token)['verificationStatus'] == 'PENDING'
    before = snapshot()
    call('activities/103/registrations', vol, {}, expected=403, base=participation)
    call('activities', org, activity_body, expected=403, base=participation)
    call(submit_path, org, submit_body, expected=403, base=participation)
    assert snapshot() == before
    for identity in [vol_id, org_id]:
        call('admin/users/' + str(identity) + '/verification', manager,
             {'revision': 1, 'decision': 'APPROVED'}, method='PATCH', expected=409)
        call('admin/users/' + str(identity) + '/verification', manager,
             {'revision': 2, 'decision': 'APPROVED'}, method='PATCH')
    call('activities/103/registrations', vol, {}, expected=201, base=participation)
    call(submit_path, org, submit_body, expected=201, base=participation)
    evidence['real_name_change_pending_blocks_registration_and_activity_publication_until_approved'] = True

    for identity, token, name in [(vol_id, vol, 'i14_vol'), (org_id, org, 'i14_org')]:
        path = 'admin/users/' + str(identity)
        call(path, manager, {'status': 'DISABLED', 'expectedStatus': 'ACTIVE'}, method='PATCH')
        call('users/me/profile', token, expected=403)
        call('users/me', token, {'contact': 'bad'}, method='PATCH', expected=403)
        call(path, manager, {'status': 'ACTIVE', 'expectedStatus': 'DISABLED'}, method='PATCH')
        call('users/me/profile', token, expected=401)
        call('users/me', token, {'contact': 'bad'}, method='PATCH', expected=401)
        fresh = login(name)
        assert call('users/me/profile', fresh)['contact'] == 'pending@example.invalid'
        if identity == vol_id:
            vol = fresh
        else:
            org = fresh
    evidence['disabled_and_revoked_sessions_cannot_read_or_write_profile'] = True
    evidence['http_checks'] = len(checks)
    evidence['passed'] = True

    if os.environ.get('ISSUE14_BROWSER_CHECK') == 'true':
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
            'password': fixture_password, 'admin': 'i14_admin', 'volunteer': 'i14_vol', 'organization': 'i14_org'}))
        private_browser.chmod(0o600)
        print('BROWSER_READY:', output, flush=True)
        for _ in range(1800):
            if (output / 'browser-done').exists():
                break
            time.sleep(1)
        else:
            evidence['passed'] = False
            raise RuntimeError('Browser verification timed out')
    print('Issue14 MySQL/two-JAR HTTP PASS:', len(checks), 'checks')
finally:
    for process in reversed(processes):
        stop_process(process)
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
