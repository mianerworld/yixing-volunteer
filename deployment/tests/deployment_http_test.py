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


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def verify_restart(http, proof_path, proof_token, proof, activity_id, admin_token, volunteer_token,
                   dashboard, timeline, image_path, image):
    # Each request is evaluated unconditionally, including under PYTHONOPTIMIZE/-O/-OO.
    actual_proof = http("owner proof after restart", "GET", proof_path, token=proof_token, binary=True)
    require(actual_proof == proof, "Private proof changed after restart")
    activity = http("activity after restart", "GET", f"/api/activities/{activity_id}")["data"]
    require(activity["registeredCount"] == 1, "Registration count changed after restart")
    actual_dashboard = http("dashboard after restart", "GET", "/api/statistics/dashboard", token=admin_token)["data"]
    require(actual_dashboard == dashboard, "Dashboard changed after restart")
    actual_timeline = http("timeline after restart", "GET", "/api/users/me/timeline", token=volunteer_token)["data"]
    require(actual_timeline == timeline, "Timeline changed after restart")
    actual_image = http("public activity image after restart", "GET", image_path, binary=True)
    require(actual_image == image, "Published activity image changed after restart")
    require(image_path in activity["descriptionHtml"], "Published image reference missing after restart")
    return ["proof", "activity", "dashboard", "timeline", "publicActivityImage"]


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
              "publicActivityImages": "not yet verified", "cases": []}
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
        require(status == expected, name + " returned " + str(status))
        if binary:
            return data
        decoded = json.loads(data)
        require(decoded.get("requestId"), name + " missing requestId")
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
            # The management parent may exit before the JVM finishes graceful shutdown.
            deadline = time.monotonic() + 20
            while time.monotonic() < deadline:
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.2):
                        pass
                except OSError:
                    break
                time.sleep(0.1)
            else:
                raise RuntimeError("Previous release listener did not stop")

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
                require("not empty" in str(error), 'Deployment verification failed at original line 167')
            else:
                raise AssertionError("Nonempty database initialization was not refused")
            require(hashes == sql("SELECT GROUP_CONCAT(password_hash ORDER BY id) FROM `"
                                 + database + "`.user_account;"), 'Deployment verification failed at original line 170')
            repeated = subprocess.run([args.java, "-jar", str(package / "yixing.jar"),
                                       "--initialize-demo-passwords", str(package / "config/runtime.properties")],
                                      input=json.dumps({role: password for role in
                                                        ("ADMIN", "VOLUNTEER", "ORGANIZATION")}),
                                      text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
            require(repeated.returncode == 1, 'Deployment verification failed at original line 177')
            require(hashes == sql("SELECT GROUP_CONCAT(password_hash ORDER BY id) FROM `"
                                 + database + "`.user_account;"), 'Deployment verification failed at original line 178')
            report["repeatPasswordResetRefused"] = True
            report["emptyDatabaseImported"] = True
            report["repeatInitializationRefused"] = True
        finally:
            builtins.input, manage.getpass.getpass = original_input, original_getpass
        # Markers are fictitious; public responses must not expose them.
        sql("UPDATE `" + database + "`.user_account SET contact='PRIVATE-ISSUE16-CONTACT' WHERE id=11;")
        start("start")
        html = http("same-JAR page", "GET", "/", binary=True)
        require(b'<div id="app"' in html, 'Deployment verification failed at original line 189')
        import re
        assets = re.findall(rb'(?:src|href)="(/assets/[^\"]+)"', html)
        require(assets, 'Deployment verification failed at original line 192')
        for asset in assets:
            require(http("same-JAR asset", "GET", asset.decode(), binary=True), 'Deployment verification failed at original line 194')
        for resource in ("/mark.svg", "/welcome.png", "/trail.svg"):
            require(http("same-JAR public root resource", "GET", resource, binary=True), "Empty root resource")
        http("private database diagnostic", "GET", "/api/system/database", 401)
        tokens = {}
        for name, role in [("admin_demo", "ADMIN"), ("vol_a", "VOLUNTEER"),
                           ("org_a", "ORGANIZATION"), ("org_b", "ORGANIZATION")]:
            login = http("formal login " + name, "POST", "/api/auth/login",
                         body={"username": name, "password": password})["data"]
            tokens[name] = login["accessToken"]
            me = http("formal account " + name, "GET", "/api/users/me", token=tokens[name])["data"]
            require(me["role"] == role, 'Deployment verification failed at original line 203')
        timeline = http("timeline baseline", "GET", "/api/users/me/timeline", token=tokens["vol_a"])["data"]
        before = count_state()
        http("volunteer cannot disable account", "PATCH", "/api/admin/users/21", 403,
             tokens["vol_a"], {"status": "DISABLED"})
        http("other organization cannot confirm", "POST", "/api/registrations/501/confirmation", 403,
             tokens["org_a"], {"attendance": "PRESENT", "minutes": 60, "content": "隔离部署验证"})
        require(count_state() == before, 'Deployment verification failed at original line 210')
        future = datetime.now(timezone(timedelta(hours=8))).replace(microsecond=0) + timedelta(days=8)
        image_boundary = "Issue16Image" + secrets.token_hex(10)
        image_form = (f'--{image_boundary}\r\nContent-Disposition: form-data; name="purpose"\r\n\r\nDESCRIPTION\r\n'
                      f'--{image_boundary}\r\nContent-Disposition: form-data; name="file"; filename="fictional.png"\r\n'
                      'Content-Type: image/png\r\n\r\n').encode() + png() + f"\r\n--{image_boundary}--\r\n".encode()
        uploaded = http("upload activity image", "POST", "/api/files/activity-images", 201, tokens["org_a"],
                        image_form, "multipart/form-data; boundary=" + image_boundary)["data"]
        image_path = uploaded["readPath"]
        http("unpublished activity image private", "GET", image_path, 401)
        activity = http("create activity", "POST", "/api/activities", 201, tokens["org_a"], {
            "title": "Issue16隔离部署活动", "category": "社区服务", "location": "虚构集合点",
            "startTime": future.isoformat(), "endTime": (future + timedelta(hours=2)).isoformat(),
            "registrationDeadline": (future - timedelta(days=1)).isoformat(), "capacity": 8,
            "descriptionHtml": f'<p>仅用于隔离部署测试</p><img src="{image_path}">'})["data"]
        activity_id, version = activity["id"], activity["draftVersionId"]
        application = http("submit activity", "POST", f"/api/activities/{activity_id}/review-applications", 201,
                           tokens["org_a"], {"candidateVersionId": version, "baseVersionId": None,
                                             "draftRevision": activity["draftRevision"]})["data"]
        http("approve activity", "POST", f'/api/admin/activity-review-applications/{application["applicationId"]}/decision',
             token=tokens["admin_demo"], body={"candidateVersionId": version, "baseVersionId": None,
                                              "decision": "APPROVED", "reason": None})
        published_image = http("published activity image before restart", "GET", image_path, binary=True)
        require(published_image, "Published image empty")
        detail = http("anonymous published activity", "GET", f"/api/activities/{activity_id}")["data"]
        require(detail["registeredCount"] == 0, 'Deployment verification failed at original line 225')
        http("register for published activity", "POST", f"/api/activities/{activity_id}/registrations", 201,
             token=tokens["vol_a"])
        detail = http("registration count persisted", "GET", f"/api/activities/{activity_id}")["data"]
        require(detail["registeredCount"] == 1, 'Deployment verification failed at original line 229')
        dashboard = http("dashboard baseline", "GET", "/api/statistics/dashboard", token=tokens["admin_demo"])["data"]
        http("historical owner confirmation", "POST", "/api/registrations/501/confirmation", 201, tokens["org_b"],
             {"attendance": "PRESENT", "minutes": 60, "content": "历史服务部署核验"})
        after_dashboard = http("dashboard plus 60 minutes", "GET", "/api/statistics/dashboard",
                               token=tokens["admin_demo"])["data"]
        require(after_dashboard["totalMinutes"] == dashboard["totalMinutes"] + 60, 'Deployment verification failed at original line 235')
        after_timeline = http("timeline plus 60 minutes", "GET", "/api/users/me/timeline",
                              token=tokens["vol_a"])["data"]
        require(after_timeline["totalMinutes"] == timeline["totalMinutes"] + 60, 'Deployment verification failed at original line 238')
        require(after_timeline["participationCount"] == timeline["participationCount"] + 1, 'Deployment verification failed at original line 239')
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
                require(not forbidden.intersection(value), 'Deployment verification failed at original line 255')
                for item in value.values():
                    privacy(item)
            elif isinstance(value, list):
                for item in value:
                    privacy(item)
            elif isinstance(value, str):
                require("PRIVATE-ISSUE16-CONTACT" not in value and "TEST-A" not in value, 'Deployment verification failed at original line 262')
        privacy(public)
        privacy(public_ranking)
        http("unknown API returns JSON", "GET", "/api/missing", 404, tokens["vol_a"])
        state = count_state()
        stop()
        start("restart")
        require(count_state() == state, 'Deployment verification failed at original line 269')
        completed = verify_restart(http, proof_path, tokens["org_a"], proof, activity_id,
                                   tokens["admin_demo"], tokens["vol_a"], after_dashboard, after_timeline,
                                   image_path, published_image)
        require(completed == ["proof", "activity", "dashboard", "timeline", "publicActivityImage"],
                "Restart verification incomplete")
        report["restartChecks"] = completed
        report["publicActivityImages"] = "published image byte-for-byte equal after restart"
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
