#!/usr/bin/env python3
"""AI-operated isolated MySQL/JAR verification; never represents another member's machine."""
import argparse
import builtins
from datetime import datetime, timedelta, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import secrets
import signal
import socket
import struct
import subprocess
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen
import zipfile
import zlib


def png():
    def chunk(name, data):
        return struct.pack(">I", len(data)) + name + data + struct.pack(">I", zlib.crc32(name + data))
    raw = b"".join(b"\0" + b"\x35\x91\xc7" * 24 for _ in range(24))
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 24, 24, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))


def execute(args):
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    database = "yi16_" + secrets.token_hex(5)
    password = secrets.token_hex(24)
    report = {"passed": False, "cleaned": False, "verification": "AI local isolated MySQL + actual release ZIP",
              "publicActivityImages": "BLOCKED: PR #64 not merged into baseline", "cases": []}
    process = None
    database_created = False
    user_created = False
    package = output / "runtime with space/yixing"

    def sql(statement):
        result = subprocess.run([args.mysql, "--defaults-file=" + str(args.defaults_file.resolve()),
                                 "--batch", "--skip-column-names"], input=statement, text=True,
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
        if result.returncode:
            raise RuntimeError("Isolated fixture SQL command failed")
        return result.stdout.strip()

    with socket.socket() as free_port:
        free_port.bind(("127.0.0.1", 0))
        port = free_port.getsockname()[1]
    base = "http://127.0.0.1:" + str(port)

    def http(name, method, path, expected=200, token=None, body=None, content_type=None, binary=False):
        headers = {}
        if token:
            headers["Authorization"] = "Bearer " + token
        if isinstance(body, dict):
            body = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        elif content_type:
            headers["Content-Type"] = content_type
        request = Request(base + path, data=body, headers=headers, method=method)
        try:
            response = urlopen(request, timeout=20)
        except HTTPError as error:
            response = error
        with response:
            status = response.status
            data = response.read()
        report["cases"].append({"name": name, "method": method, "path": path,
                                "status": status, "expected": expected, "passed": status == expected})
        assert status == expected, name + " returned " + str(status)
        if binary:
            return data
        decoded = json.loads(data)
        assert decoded.get("requestId"), name + " missing requestId"
        return decoded

    def stop():
        nonlocal process
        if process is not None:
            if process.poll() is None:
                os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=20)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait(timeout=10)
            process = None

    def start(round_name):
        nonlocal process
        environment = os.environ.copy()
        with (output / (round_name + ".log")).open("w") as log:
            process = subprocess.Popen([sys.executable, "-B", str(package / "manage.py"), "start",
                                        "--java", args.java], stdout=log, stderr=subprocess.STDOUT,
                                       env=environment, start_new_session=True)
        for _ in range(120):
            if process.poll() is not None:
                raise RuntimeError("Release process exited; inspect local " + round_name + ".log")
            try:
                with urlopen(base + "/api/system/health", timeout=1) as response:
                    if response.status == 200:
                        return
            except (OSError, URLError):
                pass
            time.sleep(0.25)
        raise RuntimeError("Release readiness timed out")

    def count_state():
        return sql("SELECT CONCAT((SELECT COUNT(*) FROM `" + database + "`.registration),':',"
                   "(SELECT COUNT(*) FROM `" + database + "`.service_record),':',"
                   "(SELECT COALESCE(SUM(minutes),0) FROM `" + database + "`.service_record));")

    try:
        with zipfile.ZipFile(args.release) as archive:
            for name in archive.namelist():
                target = (package.parent / name).resolve()
                if not target.is_relative_to(package.parent.resolve()):
                    raise RuntimeError("Unsafe release archive path")
            archive.extractall(package.parent)
        spec = importlib.util.spec_from_file_location("issue16_release_manage", package / "manage.py")
        manage = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(manage)
        manage.verify()
        readme = package / "README.md"
        original_readme = readme.read_bytes()
        try:
            readme.write_bytes(original_readme + b"\nchanged\n")
            try:
                manage.verify()
            except RuntimeError:
                report["tamperDetected"] = True
            else:
                raise AssertionError("Modified release file was accepted")
        finally:
            readme.write_bytes(original_readme)
        report["release"] = json.loads((package / "release.json").read_text())
        sql("CREATE DATABASE `" + database + "` CHARACTER SET utf8mb4;")
        database_created = True
        sql("CREATE USER '" + database + "'@'127.0.0.1' IDENTIFIED BY '" + password + "';")
        user_created = True
        sql("GRANT SELECT,INSERT,UPDATE,DELETE ON `" + database + "`.* TO '" + database + "'@'127.0.0.1';")
        url = ("jdbc:mysql://127.0.0.1:" + str(args.db_port) + "/" + database
               + "?connectionTimeZone=%2B08:00&forceConnectionTimeZoneToSession=true&sslMode=REQUIRED")
        inputs = iter([url, database])
        original_input, original_getpass = builtins.input, manage.getpass.getpass
        try:
            builtins.input = lambda prompt: next(inputs)
            manage.getpass.getpass = lambda prompt: password
            manage.configure()
            config = package / "config/runtime.json"
            values = json.loads(config.read_text())
            values["server.port"] = port
            config.write_text(json.dumps(values), encoding="utf-8")
            initialization = argparse.Namespace(mysql=args.mysql, defaults_file=args.defaults_file,
                                                database=database, java=args.java)
            manage.initialize(initialization)
            hashes = sql("SELECT GROUP_CONCAT(password_hash ORDER BY id) FROM `" + database + "`.user_account;")
            try:
                manage.initialize(initialization)
            except RuntimeError as error:
                assert "not empty" in str(error)
            else:
                raise AssertionError("Nonempty database initialization was not refused")
            assert hashes == sql("SELECT GROUP_CONCAT(password_hash ORDER BY id) FROM `"
                                 + database + "`.user_account;")
            repeated = subprocess.run([args.java, "-jar", str(package / "yixing.jar"),
                                       "--initialize-demo-passwords", str(package / "config/runtime.properties")],
                                      input=json.dumps({role: password for role in
                                                        ("ADMIN", "VOLUNTEER", "ORGANIZATION")}),
                                      text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
            assert repeated.returncode == 1
            assert hashes == sql("SELECT GROUP_CONCAT(password_hash ORDER BY id) FROM `"
                                 + database + "`.user_account;")
            report["repeatPasswordResetRefused"] = True
            report["emptyDatabaseImported"] = True
            report["repeatInitializationRefused"] = True
        finally:
            builtins.input, manage.getpass.getpass = original_input, original_getpass
        # Markers are fictitious; public responses must not expose them.
        sql("UPDATE `" + database + "`.user_account SET contact='PRIVATE-ISSUE16-CONTACT' WHERE id=11;")
        start("start")
        html = http("same-JAR page", "GET", "/", binary=True)
        assert b'<div id="app"' in html
        import re
        assets = re.findall(rb'(?:src|href)="(/assets/[^\"]+)"', html)
        assert assets
        for asset in assets:
            assert http("same-JAR asset", "GET", asset.decode(), binary=True)
        http("private database diagnostic", "GET", "/api/system/database", 401)
        tokens = {}
        for name, role in [("admin_demo", "ADMIN"), ("vol_a", "VOLUNTEER"),
                           ("org_a", "ORGANIZATION"), ("org_b", "ORGANIZATION")]:
            login = http("formal login " + name, "POST", "/api/auth/login",
                         body={"username": name, "password": password})["data"]
            tokens[name] = login["accessToken"]
            me = http("formal account " + name, "GET", "/api/users/me", token=tokens[name])["data"]
            assert me["role"] == role
        timeline = http("timeline baseline", "GET", "/api/users/me/timeline", token=tokens["vol_a"])["data"]
        before = count_state()
        http("volunteer cannot disable account", "PATCH", "/api/admin/users/21", 403,
             tokens["vol_a"], {"status": "DISABLED"})
        http("other organization cannot confirm", "POST", "/api/registrations/501/confirmation", 403,
             tokens["org_a"], {"attendance": "PRESENT", "minutes": 60, "content": "隔离部署验证"})
        assert count_state() == before
        future = datetime.now(timezone(timedelta(hours=8))).replace(microsecond=0) + timedelta(days=8)
        activity = http("create activity", "POST", "/api/activities", 201, tokens["org_a"], {
            "title": "Issue16隔离部署活动", "category": "社区服务", "location": "虚构集合点",
            "startTime": future.isoformat(), "endTime": (future + timedelta(hours=2)).isoformat(),
            "registrationDeadline": (future - timedelta(days=1)).isoformat(), "capacity": 8,
            "descriptionHtml": "<p>仅用于隔离部署测试</p>"})["data"]
        activity_id, version = activity["id"], activity["draftVersionId"]
        application = http("submit activity", "POST", f"/api/activities/{activity_id}/review-applications", 201,
                           tokens["org_a"], {"candidateVersionId": version, "baseVersionId": None,
                                             "draftRevision": activity["draftRevision"]})["data"]
        http("approve activity", "POST", f'/api/admin/activity-review-applications/{application["applicationId"]}/decision',
             token=tokens["admin_demo"], body={"candidateVersionId": version, "baseVersionId": None,
                                              "decision": "APPROVED", "reason": None})
        detail = http("anonymous published activity", "GET", f"/api/activities/{activity_id}")["data"]
        assert detail["registeredCount"] == 0
        http("register for published activity", "POST", f"/api/activities/{activity_id}/registrations", 201,
             token=tokens["vol_a"])
        detail = http("registration count persisted", "GET", f"/api/activities/{activity_id}")["data"]
        assert detail["registeredCount"] == 1
        dashboard = http("dashboard baseline", "GET", "/api/statistics/dashboard", token=tokens["admin_demo"])["data"]
        http("historical owner confirmation", "POST", "/api/registrations/501/confirmation", 201, tokens["org_b"],
             {"attendance": "PRESENT", "minutes": 60, "content": "历史服务部署核验"})
        after_dashboard = http("dashboard plus 60 minutes", "GET", "/api/statistics/dashboard",
                               token=tokens["admin_demo"])["data"]
        assert after_dashboard["totalMinutes"] == dashboard["totalMinutes"] + 60
        after_timeline = http("timeline plus 60 minutes", "GET", "/api/users/me/timeline",
                              token=tokens["vol_a"])["data"]
        assert after_timeline["totalMinutes"] == timeline["totalMinutes"] + 60
        assert after_timeline["participationCount"] == timeline["participationCount"] + 1
        boundary = "Issue16" + secrets.token_hex(10)
        multipart = (f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="fictional.png"\r\n'
                     'Content-Type: image/png\r\n\r\n').encode() + png() + f"\r\n--{boundary}--\r\n".encode()
        proof_id = http("upload private proof image", "POST", "/api/files/proofs", 201, tokens["org_a"],
                        multipart, "multipart/form-data; boundary=" + boundary)["data"]["proofId"]
        proof_path = f"/api/files/proofs/{proof_id}"
        proof = http("owner proof before restart", "GET", proof_path, token=tokens["org_a"], binary=True)
        http("anonymous proof denied", "GET", proof_path, 401)
        http("other organization proof denied", "GET", proof_path, 403, tokens["org_b"])
        public = http("public activities sanitized", "GET", "/api/activities")
        public_ranking = http("public ranking sanitized", "GET", "/api/rankings")
        forbidden = {"studentNumber", "contact", "proofId", "storageKey", "passwordHash", "tokenVersion"}

        def privacy(value):
            if isinstance(value, dict):
                assert not forbidden.intersection(value)
                for item in value.values():
                    privacy(item)
            elif isinstance(value, list):
                for item in value:
                    privacy(item)
            elif isinstance(value, str):
                assert "PRIVATE-ISSUE16-CONTACT" not in value and "TEST-A" not in value
        privacy(public)
        privacy(public_ranking)
        http("unknown API returns JSON", "GET", "/api/missing", 404, tokens["vol_a"])
        state = count_state()
        stop()
        start("restart")
        assert count_state() == state
        assert http("owner proof after restart", "GET", proof_path, token=tokens["org_a"], binary=True) == proof
        assert http("activity after restart", "GET", f"/api/activities/{activity_id}")["data"]["registeredCount"] == 1
        assert http("dashboard after restart", "GET", "/api/statistics/dashboard",
                    token=tokens["admin_demo"])["data"] == after_dashboard
        assert http("timeline after restart", "GET", "/api/users/me/timeline",
                    token=tokens["vol_a"])["data"] == after_timeline
        report["data"] = {"serviceMinutesBefore": dashboard["totalMinutes"],
                          "serviceMinutesAfter": after_dashboard["totalMinutes"],
                          "registeredCount": 1, "proofSha256": hashlib.sha256(proof).hexdigest()}
        report["passed"] = True
    except Exception as error:
        report["failureType"] = type(error).__name__
        print("Verification failed: " + type(error).__name__ + "; inspect the last sanitized case/local log", file=sys.stderr)
    finally:
        stop()
        if database_created:
            sql("DROP DATABASE `" + database + "`;")
        if user_created:
            sql("DROP USER '" + database + "'@'127.0.0.1';")
        # Remove generated private configuration and uploaded proof bytes; retain public release files/logs.
        import shutil
        for path in (package / "config", package / "data"):
            if path.exists():
                shutil.rmtree(path)
        report["cleaned"] = True
        report["httpRequestCount"] = len(report["cases"])
        (output / "deployment.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    return 0 if report["passed"] and report["cleaned"] else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--mysql", required=True)
    parser.add_argument("--defaults-file", type=Path, required=True)
    parser.add_argument("--java", default="java")
    parser.add_argument("--db-port", type=int, default=3306)
    sys.exit(execute(parser.parse_args()))
