"""Issue15: real password login + two JARs, random disposable MySQL database, standard library only.

Requires ISSUE15_MYSQL, ISSUE15_MYSQL_CONFIG and ISSUE15_EVIDENCE_DIR.
The supplied local admin connection is used only to create/drop a random yi15_* database/user.
"""
from pathlib import Path
import base64
import datetime as dt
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

ROOT = Path(__file__).resolve().parents[2]
TABLES = ('user_account', 'volunteer_profile', 'organization_profile', 'file_asset',
          'activity', 'activity_version', 'activity_review_application', 'registration', 'service_record')
PRIVATE_KEYS = {'studentnumber', 'contact', 'proofid', 'storagekey', 'password', 'passwordhash',
                'tokenversion', 'verificationrevision', 'realname', 'leadername', 'rejectionreason'}


def free_port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def private_keys(value):
    if isinstance(value, dict):
        return {key for key in value if key.replace('_', '').lower() in PRIVATE_KEYS} | set().union(
            *(private_keys(item) for item in value.values()))
    if isinstance(value, list):
        return set().union(*(private_keys(item) for item in value))
    return set()


def require(condition, message):
    """Runtime verification: unlike an assert statement, this also executes with -O/-OO."""
    if not condition:
        raise RuntimeError('Security check failed: ' + message)


def checked_response(status, raw_response, expected, fixture_password):
    require(status == expected, 'unexpected HTTP status')
    parsed = json.loads(raw_response)
    require(all(word not in raw_response.decode() for word in
                ['Exception', 'jdbc:mysql', fixture_password]), 'response contains private diagnostics')
    require(bool(parsed.get('requestId')), 'response requestId missing')
    if expected >= 400:
        require(parsed.get('data') is None, 'error response data must be null')
    return parsed


def verify_database_unchanged(snapshot, operation):
    before = snapshot()
    operation()
    after = snapshot()
    require(after == before, 'database changed after denied operation')
    return {'databaseUnchanged': True, 'comparedTables': list(TABLES)}


def verify_public_data(data, private_values):
    require(not private_keys(data), 'public response contains private fields')
    text = json.dumps(data, ensure_ascii=False)
    require(all(value not in text for value in private_values), 'public response contains private fixture values')


def main():
    output = Path(os.environ['ISSUE15_EVIDENCE_DIR']).resolve()
    output.mkdir(parents=True, exist_ok=False)
    mysql = os.environ['ISSUE15_MYSQL']
    admin = str(Path(os.environ['ISSUE15_MYSQL_CONFIG']).resolve())
    database = 'yi15_' + secrets.token_hex(5)
    password, fixture_password = secrets.token_hex(24), secrets.token_hex(24)
    created_database = created_user = False
    processes = []
    evidence = {'generatedAt': dt.datetime.now(dt.timezone.utc).isoformat(),
                'head': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
                'identity': 'Actual primary password login; no demo profile or hand-signed tokens',
                'fixture': 'Current 01+02 in random isolated database; seeded accounts receive a test-only password hash',
                'checks': [], 'passed': False, 'cleaned': False}

    def sql(statement):
        result = subprocess.run([mysql, '--defaults-file=' + admin, '--batch', '--skip-column-names',
                                 '--default-character-set=utf8mb4'], input=statement, text=True, capture_output=True)
        if result.returncode:
            raise RuntimeError('Private SQL failed; statement and credentials omitted')
        return result.stdout.strip()

    def snapshot():
        return '\n'.join(sql('SELECT * FROM `' + database + '`.' + table + ' ORDER BY 1') for table in TABLES)

    def call(base, path, token=None, body=None, method=None, expected=200, record=True,
             content_type='application/json', label=None):
        headers = {'Content-Type': content_type}
        if token:
            headers['Authorization'] = 'Bearer ' + token
        raw = body if isinstance(body, bytes) else None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(base + path, data=raw, headers=headers, method=method)
        try:
            response = urllib.request.urlopen(request, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            status = response.status
            raw_response = response.read()
        parsed = checked_response(status, raw_response, expected, fixture_password)
        if record:
            # Deliberately never record headers, passwords, request bodies or login tokens.
            evidence['checks'].append({'case': label or path, 'service': 'primary' if base == api else 'business',
                                       'method': method or ('POST' if body is not None else 'GET'),
                                       'path': '/api/' + path, 'status': status,
                                       'code': parsed['code'],
                                       'errorResponse': parsed if expected >= 400 else None})
        return parsed.get('data')

    def denied(label, base, path, token, body=None, method=None, expected=403):
        comparison = verify_database_unchanged(snapshot,
                lambda: call(base, path, token, body, method, expected, label=label))
        evidence['checks'][-1].update(comparison)

    def start(name, port, env):
        with (output / (name + '.log')).open('w') as log:
            process = subprocess.Popen([env['JAVA_HOME'] + '/bin/java', '-jar', str(output / (name + '.jar'))],
                                       cwd=ROOT, env=dict(env, SERVER_PORT=str(port)),
                                       stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
        processes.append(process)
        return process

    def wait_service(url, process, expected):
        for _ in range(90):
            try:
                response = urllib.request.urlopen(url, timeout=1)
                if response.status == expected:
                    response.close()
                    return
            except urllib.error.HTTPError as error:
                if error.code == expected:
                    return
            except OSError:
                pass
            if process.poll() is not None:
                raise RuntimeError('Temporary JAR exited; inspect private local log')
            time.sleep(.5)
        raise RuntimeError('Temporary JAR startup timed out')

    try:
        for source, name in [('backend/target/yixing-volunteer-backend-0.1.0-SNAPSHOT.jar', 'primary'),
                             ('backend/participation/target/participation-0.1.0.jar', 'business')]:
            shutil.copyfile(ROOT / source, output / (name + '.jar'))
        sql('CREATE DATABASE `' + database + '` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci')
        created_database = True
        sql('USE `' + database + '`;' + (ROOT / 'database/01_schema.sql').read_text()
            + (ROOT / 'database/02_demo.sql').read_text())
        sql("CREATE USER '" + database + "'@'127.0.0.1' IDENTIFIED BY '" + password + "'")
        created_user = True
        sql('GRANT SELECT,INSERT,UPDATE,DELETE ON `' + database + "`.* TO '" + database + "'@'127.0.0.1'")
        primary_port, business_port = free_port(), free_port()
        api = 'http://127.0.0.1:' + str(primary_port) + '/api/'
        business = 'http://127.0.0.1:' + str(business_port) + '/api/'
        # Ignore inherited application overrides; use only this run's fixture configuration.
        env = {key: value for key, value in os.environ.items() if not key.startswith('SPRING_')
               and key not in {'DB_URL', 'JWT_SECRET', 'DEMO_PASSWORD'}}
        env.update(DB_HOST='127.0.0.1', DB_PORT=os.environ.get('ISSUE15_DB_PORT', '3306'), DB_NAME=database,
                   DB_USER=database, DB_USERNAME=database, DB_PASSWORD=password,
                   JWT_SECRET_BASE64=base64.b64encode(secrets.token_bytes(48)).decode(),
                   PROOF_STORAGE_DIR=str(output / 'proofs'), PROOF_MAX_BYTES='1048576',
                   YIXING_IMAGE_DIR=str(output / 'activity-images'), JAVA_TOOL_OPTIONS='-Duser.timezone=UTC')
        primary = start('primary', primary_port, env)
        secondary = start('business', business_port, env)
        wait_service(api + 'system/health', primary, 200)
        wait_service(business + 'users/me', secondary, 401)
        call(api, 'auth/register', body={'username': 'i15_password_seed', 'password': fixture_password,
                                        'role': 'VOLUNTEER'}, expected=201)
        encoded = sql('SELECT HEX(password_hash) FROM `' + database + "`.user_account WHERE username='i15_password_seed'")
        sql('UPDATE `' + database + '`.user_account SET password_hash=CONVERT(0x' + encoded + ' USING utf8mb4)'
            " WHERE id IN (1,11,12,21,22)")
        contact = 'I15-PRIVATE-CONTACT-' + secrets.token_hex(6)
        student = 'I15-PRIVATE-STUDENT-' + secrets.token_hex(6)
        sql("UPDATE `" + database + "`.user_account SET contact='" + contact + "' WHERE id=11")
        sql("UPDATE `" + database + "`.volunteer_profile SET student_number='" + student + "' WHERE user_id=11")

        def login(name):
            return call(api, 'auth/login', body={'username': name, 'password': fixture_password},
                        label='Password login: ' + name)['accessToken']

        admin_token, volunteer, second_volunteer, owner, second_owner = (
            login(name) for name in ['admin_demo', 'vol_a', 'vol_b', 'org_a', 'org_b'])
        for token in [volunteer, owner]:
            call(business, 'users/me', token)
        # Real upload makes a private proof available without fabricating a file path.
        def chunk(kind, value):
            return struct.pack('!I', len(value)) + kind + value + struct.pack('!I', zlib.crc32(kind + value))
        png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!2I5B', 24, 24, 8, 2, 0, 0, 0))
               + chunk(b'IDAT', zlib.compress((b'\x00' + b'\x20\x90\x60' * 24) * 24)) + chunk(b'IEND', b''))
        boundary = 'i15' + secrets.token_hex(8)
        upload = ('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="fixture.png"\r\n'
                  'Content-Type: image/png\r\n\r\n').encode() + png + ('\r\n--' + boundary + '--\r\n').encode()
        proof = call(api, 'files/proofs', owner, upload, expected=201,
                     content_type='multipart/form-data; boundary=' + boundary)['proofId']
        proof_key = sql('SELECT storage_key FROM `' + database + '`.file_asset WHERE id=' + str(proof))
        sql('UPDATE `' + database + '`.organization_profile SET proof_id=' + str(proof) + ' WHERE user_id=21')
        # Two distinct vertical authorization cases, with complete before/after table comparison.
        denied('AUTHZ-01 volunteer cannot decide verification', api, 'admin/users/21/verification', volunteer,
               {'revision': 0, 'decision': 'APPROVED'}, 'PATCH')
        denied('AUTHZ-02 volunteer cannot disable organization', api, 'admin/users/21', volunteer,
               {'status': 'DISABLED', 'expectedStatus': 'ACTIVE'}, 'PATCH')
        denied('AUTHZ-03 organization cannot confirm other owner pending record', business,
               'registrations/501/confirmation', owner, {'attendance': 'PRESENT', 'minutes': 60, 'content': 'fixture'})
        denied('AUTHZ-04 organization cannot confirm other owner historical record', business,
               'registrations/498/confirmation', second_owner, {'attendance': 'ABSENT'})
        denied('PRIVACY-01 other volunteer cannot read personal record', business,
               'users/me/registrations/501', second_volunteer, expected=404)
        denied('PRIVACY-02 anonymous cannot read private proof', api, 'files/proofs/' + str(proof), None, expected=401)
        denied('PRIVACY-03 other organization cannot read private proof', api, 'files/proofs/' + str(proof), second_owner)
        for label, path in [('PUBLIC-01 activity list', 'activities'), ('PUBLIC-02 activity detail', 'activities/103'),
                            ('PUBLIC-03 all ranking', 'rankings')]:
            data = call(business, path, label=label)
            verify_public_data(data, [contact, student, proof_key, fixture_password, encoded])
            evidence['checks'][-1]['noPrivateFieldsOrFixtureSentinels'] = True
            # All contents are fictional public fixture data; keeps concrete evidence of the whitelist.
            evidence['checks'][-1]['publicData'] = data
        profile = call(api, 'users/me/profile', volunteer)
        require(profile['contact'] == contact, 'self profile contact mismatch')
        # Positive control proves the same valid endpoint accepts the actual owner.
        before_minutes = sql('SELECT SUM(minutes) FROM `' + database + '`.service_record')
        call(business, 'registrations/501/confirmation', second_owner,
             {'attendance': 'PRESENT', 'minutes': 60, 'content': '虚构安全正例15'}, expected=201)
        after_minutes = sql('SELECT SUM(minutes) FROM `' + database + '`.service_record')
        require(int(after_minutes) == int(before_minutes) + 60, 'owner confirmation minute delta must be 60')
        call(api, 'admin/users', admin_token)
        evidence['positiveControls'] = {'ownerConfirmationAccepted': True, 'serviceMinuteDelta': 60,
                                        'adminListAccepted': True, 'selfContactPresentButPublicAbsent': True}
        evidence['passed'] = True
    finally:
        for process in processes:
            if process.poll() is None:
                os.killpg(process.pid, signal.SIGTERM)
                process.wait(timeout=20)
        if created_database:
            sql('DROP DATABASE `' + database + '`')
        if created_user:
            sql("DROP USER '" + database + "'@'127.0.0.1'")
        for name in ['primary.jar', 'business.jar']:
            (output / name).unlink(missing_ok=True)
        for name in ['proofs', 'activity-images']:
            if (output / name).exists():
                shutil.rmtree(output / name)
        evidence['cleaned'] = True
        (output / 'security.json').write_text(json.dumps(evidence, ensure_ascii=False, indent=2), encoding='utf-8')
    print('PASS', len(evidence['checks']), 'HTTP checks; temporary database/user/processes/files cleaned')


if __name__ == '__main__':
    main()
