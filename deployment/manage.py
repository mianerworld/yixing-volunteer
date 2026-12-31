#!/usr/bin/env python3
"""Configure, initialize an EMPTY demo database, verify, and run this release in the foreground."""
import argparse
import base64
import getpass
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys

ROOT = Path(__file__).resolve().parent


def private_write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8") as stream:
        stream.write(content)


def verify():
    manifest = json.loads((ROOT / "release.json").read_text())
    for name, expected in manifest["files"].items():
        path = (ROOT / name).resolve()
        if not path.is_relative_to(ROOT) or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            raise RuntimeError("Release file verification failed: " + name)
    print("Release files match release.json; source " + manifest["sourceSha256"])


def configuration():
    path = ROOT / "config/runtime.json"
    if not path.is_file():
        raise RuntimeError("Run configure first")
    if os.name == "posix" and path.stat().st_mode & 0o077:
        raise RuntimeError("config/runtime.json must only be readable by its owner (mode 600)")
    values = json.loads(path.read_text(encoding="utf-8"))
    if not values["spring.datasource.password"] or values["spring.datasource.password"] == "REPLACE_LOCALLY":
        raise RuntimeError("A local database password is required")
    key = base64.b64decode(values["security.jwt.secret-base64"], validate=True)
    if len(key) < 32:
        raise RuntimeError("JWT secret must contain at least 32 random bytes")
    return values


def java_properties(values):
    def escaped(value):
        result = []
        for character in str(value):
            if character in "\\\n\r\t":
                result.append({"\\": "\\\\", "\n": "\\n", "\r": "\\r", "\t": "\\t"}[character])
            elif ord(character) > 127:
                units = character.encode("utf-16-be")
                result.extend("\\u" + units[i:i + 2].hex() for i in range(0, len(units), 2))
            elif character == " ":
                result.append("\\ ")
            else:
                result.append(character)
        return "".join(result)
    return "".join(name + "=" + escaped(value) + "\n" for name, value in values.items())


def properties_file(values):
    # Create a fresh owner-only file, avoiding stale values and following no existing symlink.
    path = ROOT / "config/runtime.properties"
    if path.exists() or path.is_symlink():
        path.unlink()
    private_write(path, java_properties(values))
    return path


def configure():
    if (ROOT / "config/runtime.json").exists():
        raise RuntimeError("Configuration already exists; edit it privately instead of overwriting it")
    url = input("JDBC URL [local MySQL 8.4, yixing_volunteer, TLS required]: ").strip()
    url = url or ("jdbc:mysql://127.0.0.1:3306/yixing_volunteer?connectionTimeZone=%2B08:00"
                  "&forceConnectionTimeZoneToSession=true&sslMode=REQUIRED")
    username = input("Application DB user [yixing_app]: ").strip() or "yixing_app"
    password = getpass.getpass("Application DB password: ")
    if not password or username.lower() == "root":
        raise RuntimeError("Use a dedicated application account with a nonempty password")
    values = {"spring.datasource.url": url, "spring.datasource.username": username,
              "spring.datasource.password": password,
              "security.jwt.secret-base64": base64.b64encode(secrets.token_bytes(32)).decode(),
              "verification.proofs.directory": str(ROOT / "data/proofs"),
              "verification.proofs.max-bytes": 5242880,
              "yixing.activity-images.directory": str(ROOT / "data/activity-images"),
              "server.address": "127.0.0.1", "server.port": 8080}
    private_write(ROOT / "config/runtime.json", json.dumps(values, ensure_ascii=False, indent=2) + "\n")
    (ROOT / "logs").mkdir(exist_ok=True, mode=0o700)
    print("Created owner-only config/runtime.json; no secrets printed")


def mysql(args, sql):
    command = [args.mysql, "--defaults-file=" + str(args.defaults_file.resolve()), "--batch",
               "--skip-column-names", "--default-character-set=utf8mb4", "--database=" + args.database]
    result = subprocess.run(command, input=sql, encoding="utf-8", stdout=subprocess.PIPE,
                            stderr=subprocess.PIPE, check=False)
    if result.returncode:
        raise RuntimeError("MySQL initialization command failed; no credentials or raw SQL error printed")
    return result.stdout.strip()


IDENTITY_SQL = "SELECT @@GLOBAL.server_uuid, DATABASE();"


def check_database_identity(args, values):
    installer = mysql(args, IDENTITY_SQL).split("\t")
    settings = properties_file(values)
    result = subprocess.run([args.java, "-jar", str(ROOT / "yixing.jar"),
                             "--database-identity", str(settings)], text=True,
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False)
    if result.returncode:
        raise RuntimeError("Runtime database identity probe failed; no SQL has been imported")
    try:
        runtime = json.loads(result.stdout)
    except (ValueError, TypeError) as error:
        raise RuntimeError("Invalid runtime database identity response") from error
    if (len(installer) != 2 or not installer[0] or installer[1] != args.database
            or runtime != {"serverUuid": installer[0], "database": installer[1]}):
        raise RuntimeError("Installer and runtime must connect to the same MySQL instance and database; no import")


def initialize(args):
    if not re.fullmatch(r"[A-Za-z0-9_]{1,64}", args.database):
        raise RuntimeError("Use an ASCII database name containing letters, digits and underscores")
    if not args.defaults_file.is_file():
        raise RuntimeError("Provide your own MySQL installer defaults file")
    values = configuration()
    match = re.match(r"jdbc:mysql://[^/]+/([^?]+)(?:\?|$)", values["spring.datasource.url"])
    if not match or match.group(1) != args.database:
        raise RuntimeError("Installer database must match the runtime JDBC URL")
    check_database_identity(args, values)
    if mysql(args, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE();") != "0":
        raise RuntimeError("Database is not empty; refusing to import or reset any existing data")
    passwords = {}
    for role in ("ADMIN", "VOLUNTEER", "ORGANIZATION"):
        password = getpass.getpass(role + " initial demo password (8..128 characters): ")
        if not 8 <= len(password) <= 128:
            raise RuntimeError("Password length must be 8..128")
        if password != getpass.getpass("Confirm " + role + " password: "):
            raise RuntimeError("Passwords do not match")
        passwords[role] = password
    mysql(args, (ROOT / "database/01_schema.sql").read_text(encoding="utf-8") + "\n"
          + (ROOT / "database/02_demo.sql").read_text(encoding="utf-8"))
    settings = properties_file(values)
    result = subprocess.run([args.java, "-jar", str(ROOT / "yixing.jar"), "--initialize-demo-passwords", str(settings)],
                            input=json.dumps(passwords), text=True, check=False)
    if result.returncode:
        raise RuntimeError("Schema was imported, but account initialization failed; inspect configuration privately")
    print("Imported 01 + 02 only; 04/05 must NOT be run on this fresh schema")


def start(args):
    settings = properties_file(configuration())
    command = [args.java, "-jar", str(ROOT / "yixing.jar"),
               "--spring.config.location=classpath:/application.yml," + settings.as_uri()]
    # Explicit private runtime properties take precedence over inherited workstation environment overrides.
    environment = {name: value for name, value in os.environ.items()
                   if not name.startswith("SPRING_") and name not in ("JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS")}
    process = subprocess.Popen(command, cwd=ROOT, env=environment)
    try:
        return process.wait()
    except KeyboardInterrupt:
        if process.poll() is None:
            process.terminate()
        return process.wait()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("verify")
    sub.add_parser("configure")
    initialization = sub.add_parser("initialize-demo")
    initialization.add_argument("--database", required=True)
    initialization.add_argument("--defaults-file", type=Path, required=True)
    initialization.add_argument("--mysql", default="mysql")
    initialization.add_argument("--java", default="java")
    startup = sub.add_parser("start")
    startup.add_argument("--java", default="java")
    args = parser.parse_args()
    verify()
    if args.action == "configure":
        configure()
    elif args.action == "initialize-demo":
        initialize(args)
    elif args.action == "start":
        return start(args)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
