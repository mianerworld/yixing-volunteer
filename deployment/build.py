#!/usr/bin/env python3
"""Build a tested, explicitly allowlisted distribution; no workstation data is copied."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def source_digest():
    paths = []
    for directory in ("backend/src", "backend/participation/src", "backend/tests", "frontend/src", "frontend/tests", "frontend/public", "deployment"):
        for path in (ROOT / directory).rglob("*"):
            relative = path.relative_to(ROOT)
            if path.is_file() and not {"target", "__pycache__"}.intersection(relative.parts):
                paths.append(path)
    paths += [ROOT / p for p in ("backend/pom.xml", "backend/participation/pom.xml", "frontend/package.json",
                                "frontend/package-lock.json", "frontend/index.html", "frontend/vite.config.js", "frontend/eslint.config.js",
                                "backend/checkstyle.xml", "backend/participation/checkstyle.xml",
                                "docs/Issue16-部署说明书.md")]
    paths += list((ROOT / "database").glob("*.sql"))
    value = hashlib.sha256()
    for path in sorted(set(paths)):
        if path.exists():
            value.update(path.relative_to(ROOT).as_posix().encode() + b"\0" + path.read_bytes() + b"\0")
    return value.hexdigest()


def tool_command(command):
    if command[0] not in ("mvn", "npm"):
        return list(command)
    # Resolve .cmd/.exe via PATHEXT on Windows; never pass a bare Unix tool name.
    executable = shutil.which(command[0] + ".cmd" if os.name == "nt" else command[0])
    if executable is None:
        raise RuntimeError("Required build tool not found on PATH: " + command[0])
    return [executable, *command[1:]]


def build(output):
    output.mkdir(parents=True, exist_ok=False)
    logs = output / "build-logs"
    logs.mkdir()
    commands = [
        ("deployment-python", [sys.executable, "-B", "-m", "unittest", "discover", "-s",
                               "deployment/tests", "-p", "test_*.py", "-v"], ROOT),
        ("quality-python", [sys.executable, "-B", "-m", "unittest", "discover", "-s",
                            "backend/tests", "-p", "test_*.py", "-v"], ROOT),
        ("core-quality", [sys.executable, "-B", "backend/tests/quality_check.py",
                          "--output", str(output / "core-quality")], ROOT),
        ("distribution", ["mvn", "-B", "-f", "deployment/pom.xml", "clean", "verify"], ROOT),
    ]
    environment = os.environ.copy()
    environment["VITE_AUTH_MODE"] = "api"
    environment["VITE_API_BASE_URL"] = "/api"
    before = source_digest()
    report = {"passed": False, "sourceSha256": before, "commands": []}
    try:
        for name, command, directory in commands:
            print("Running", name, flush=True)
            with (logs / f"{name}.log").open("w") as log:
                result = subprocess.run(tool_command(command), cwd=directory, env=environment, stdout=log,
                                        stderr=subprocess.STDOUT, check=False)
            report["commands"].append({"name": name, "exitCode": result.returncode})
            if result.returncode:
                raise RuntimeError(f"{name} failed; see build-logs/{name}.log")
        quality = json.loads((output / "core-quality/quality.json").read_text(encoding="utf-8"))
        if not quality["passed"]:
            raise RuntimeError("Core quality gates did not pass; refusing to package")
        report["quality"] = {key: quality[key] for key in ("sourceSha256", "modules", "tests", "static")}
        if source_digest() != before:
            raise RuntimeError("Source changed during the build; rerun with a new output directory")
        jar = ROOT / "deployment/target/yixing.jar"
        with zipfile.ZipFile(jar) as archive:
            names = archive.namelist()
            required = ["BOOT-INF/classes/static/index.html", "BOOT-INF/classes/mapper/ParticipationQuery.xml",
                        "BOOT-INF/classes/cn/yixing/deployment/DeploymentApplication.class",
                        *["BOOT-INF/classes/static/" + p.name for p in (ROOT / "frontend/public").iterdir()
                          if p.is_file()]]
            if not all(name in names for name in required):
                raise RuntimeError("Distribution is missing required resources")
            forbidden = ("/DemoLogin.class", "/ParticipationProfileController.class", "/SecurityConfig.class",
                         "/SecurityConfiguration.class", "/YixingApplication.class", "/ParticipationApplication.class")
            if any(name.endswith(forbidden) for name in names):
                raise RuntimeError("Standalone/demo infrastructure was unexpectedly packaged")
        package = output / "yixing"
        package.mkdir()
        shutil.copy2(jar, package / "yixing.jar")
        shutil.copy2(ROOT / "deployment/manage.py", package / "manage.py")
        shutil.copy2(ROOT / "deployment/runtime.example.json", package / "runtime.example.json")
        shutil.copy2(ROOT / "docs/Issue16-部署说明书.md", package / "README.md")
        (package / "database").mkdir()
        for filename in ("01_schema.sql", "02_demo.sql", "03_verify.sql", "04_verification_revision.sql",
                         "05_user_role_change.sql"):
            shutil.copy2(ROOT / "database" / filename, package / "database" / filename)
        commit = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        manifest = {"version": "0.1.0", "baseCommit": commit, "sourceSha256": before,
                    "frontendAuthMode": "api", "java": 21, "mysql": "8.4",
                    "includesUncommittedDevelopment": bool(subprocess.check_output(
                        ["git", "status", "--porcelain", "--", "deployment", "backend", "frontend", "database"],
                        cwd=ROOT, text=True).strip()),
                    "files": {path.relative_to(package).as_posix(): digest(path)
                              for path in sorted(package.rglob("*")) if path.is_file()}}
        (package / "release.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n")
        with zipfile.ZipFile(output / "yixing.zip", "x", compression=zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(package.rglob("*")):
                if path.is_file():
                    archive.write(path, Path("yixing") / path.relative_to(package))
        report["passed"] = True
        report["jarSha256"] = digest(package / "yixing.jar")
        report["zipSha256"] = digest(output / "yixing.zip")
        print("Built", output / "yixing.zip", flush=True)
    finally:
        (output / "build-result.json").write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True, help="New directory; never overwrites an old release")
    arguments = parser.parse_args()
    try:
        build(arguments.output.resolve())
    except (OSError, RuntimeError, subprocess.SubprocessError) as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
