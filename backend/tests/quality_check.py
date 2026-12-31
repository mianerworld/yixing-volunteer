"""Run fresh builds and check four core modules; standard library only, no database needed."""
import argparse
import datetime as dt
import hashlib
import html
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2]
MODULES = {
    'A-account': ('backend', tuple('cn/edu/hebut/yixing/' + name for name in
                                  ('auth', 'security', 'verification', 'users', 'profile'))),
    'B-activity': ('backend/participation', ('cn/yixing/participation/activity',)),
    'C-participation': ('backend/participation', tuple('cn/yixing/participation/' + name for name in
                                                    ('controller', 'mapper', 'service'))),
    'D-statistics': ('backend/participation', ('cn/yixing/participation/statistics',)),
}


def coverage(primary, business):
    """Sum package LINE counters once; never sum class/sourcefile counters again."""
    reports = {'backend': ET.parse(primary).getroot(), 'backend/participation': ET.parse(business).getroot()}
    result = []
    for name, (project, prefixes) in MODULES.items():
        packages = reports[project].findall('package')
        selected = [p for p in packages if any(p.get('name') == prefix or
                    p.get('name', '').startswith(prefix + '/') for prefix in prefixes)]
        for prefix in prefixes:
            if not any(p.get('name') == prefix or p.get('name', '').startswith(prefix + '/') for p in selected):
                raise ValueError('Missing coverage package: ' + prefix)
        covered = missed = 0
        details = []
        for package in selected:
            line = package.find("counter[@type='LINE']")
            c, m = (0, 0) if line is None else (int(line.get('covered')), int(line.get('missed')))
            if min(c, m) < 0:
                raise ValueError('Negative coverage counter')
            covered += c
            missed += m
            details.append({'package': package.get('name'), 'covered': c, 'missed': m})
        total = covered + missed
        if total == 0:
            raise ValueError('No executable lines: ' + name)
        result.append({'module': name, 'covered': covered, 'missed': missed, 'total': total,
                       'linePercent': round(100 * covered / total, 2), 'minimumPercent': 50,
                       'passed': covered * 2 >= total, 'packages': details})
    return result


def junit(directory):
    files = list(directory.glob('TEST-*.xml'))
    if not files:
        raise ValueError('JUnit reports missing')
    result = dict(tests=0, failures=0, errors=0, skipped=0)
    for file in files:
        suite = ET.parse(file).getroot()
        for key in result:
            result[key] += int(suite.get(key, 0))
    if result['tests'] == 0:
        raise ValueError('No backend tests executed')
    return result


def static_results(primary, business, eslint):
    result = {}
    for name, path in [('primaryCheckstyle', primary), ('businessCheckstyle', business)]:
        root = ET.parse(path).getroot()
        result[name] = {'problems': len(root.findall('.//error'))}
    rows = json.loads(eslint.read_text(encoding='utf-8'))
    if not rows:
        raise ValueError('ESLint reports missing files')
    result['eslint'] = {'errors': sum(row['errorCount'] for row in rows),
                        'warnings': sum(row['warningCount'] for row in rows)}
    return result


def source_fingerprint():
    """Include new source files too; exclude local runtime data and unrelated personal notes."""
    digest = hashlib.sha256()
    files = []
    for directory in ['backend/src', 'backend/participation/src', 'backend/tests', 'frontend/src', 'frontend/tests']:
        files.extend(p for p in (ROOT / directory).rglob('*') if p.is_file()
                     and p.suffix in {'.java', '.xml', '.yml', '.properties', '.js', '.vue', '.json', '.py'})
    files.extend(ROOT / name for name in ['backend/pom.xml', 'backend/checkstyle.xml',
                 'backend/participation/pom.xml', 'backend/participation/checkstyle.xml',
                 'frontend/package.json', 'frontend/package-lock.json', 'frontend/vite.config.js',
                 'frontend/eslint.config.js'])
    for file in sorted(set(files)):
        digest.update(file.relative_to(ROOT).as_posix().encode() + b'\0' + file.read_bytes() + b'\0')
    return digest.hexdigest()


def render(report):
    rows = ''.join('<tr><td>' + html.escape(r['module']) + '</td><td>' + str(r['covered']) +
                   ' / ' + str(r['total']) + '</td><td><b>' + str(r['linePercent']) +
                   '%</b></td><td>' + ('PASS' if r['passed'] else 'FAIL') + '</td></tr>'
                   for r in report.get('modules', []))
    return ('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Issue 15 quality evidence</title>'
            '<style>body{font:17px system-ui;margin:40px;color:#183e35;max-width:1100px}h1{font-size:28px}'
            'table{border-collapse:collapse;width:100%}td,th{padding:14px;border:1px solid #bbcfc9;text-align:left}'
            'pre{white-space:pre-wrap;font-size:14px;background:#f1f7f5;padding:18px}small{overflow-wrap:anywhere}'
            '</style><h1>Issue #15 · 四核心模块质量检查</h1><p>Fresh clean verify · JaCoCo XML · LINE ≥ 50%</p>'
            '<small>HEAD ' + html.escape(report['head']) + ' · ' + html.escape(report['generatedAt']) + '</small>'
            '<p>源码及质量脚本 SHA-256: ' + report['sourceSha256'] + '</p>'
            '<table><tr><th>核心模块</th><th>已覆盖 / 可执行行</th><th>行覆盖率</th><th>门槛</th></tr>' + rows +
            '</table><h2>测试与静态检查（本轮实际结果）</h2><pre>' +
            html.escape(json.dumps({'tests': report.get('tests'), 'static': report.get('static'),
                                   'passed': report['passed'], 'failures': report['failures']},
                                  ensure_ascii=False, indent=2)) +
            '</pre><p>AI 自动执行，不替代学生人工验收；覆盖率不包含真实 MySQL HTTP 场景</p></html>')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True, help='New evidence directory; must not already exist')
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=False)
    report = {'generatedAt': dt.datetime.now(dt.timezone.utc).isoformat(),
              'head': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT, text=True).strip(),
              'sourceSha256': source_fingerprint(),
              'trackedDiffSha256': hashlib.sha256(subprocess.check_output(['git', 'diff', 'HEAD'], cwd=ROOT)).hexdigest(),
              'commands': [], 'passed': False, 'failures': []}
    try:
        maven = shutil.which('mvn')
        node = shutil.which('node')
        if not maven or not node:
            raise ValueError('mvn and node must be on PATH')
        frontend = ROOT / 'frontend'
        commands = [
            ('primary', [maven, '-B', '-ntp', 'clean', 'verify'], ROOT / 'backend'),
            ('business', [maven, '-B', '-ntp', 'clean', 'verify'], ROOT / 'backend/participation'),
            ('frontend-tests', [node, 'node_modules/vitest/vitest.mjs', 'run', '--reporter=json',
                                '--outputFile=' + str(output / 'vitest.json')], frontend),
            ('eslint', [node, 'node_modules/eslint/bin/eslint.js', '.', '--max-warnings=0',
                        '--format=json', '--output-file=' + str(output / 'eslint.json')], frontend),
            ('frontend-build', [node, 'node_modules/vite/bin/vite.js', 'build', '--mode', 'production'], frontend),
        ]
        for name, command, cwd in commands:
            with (output / (name + '.log')).open('w', encoding='utf-8') as log:
                run = subprocess.run(command, cwd=cwd, env=dict(os.environ, VITE_AUTH_MODE='api'),
                                     stdout=log, stderr=subprocess.STDOUT)
            report['commands'].append({'name': name, 'exitCode': run.returncode})
            if run.returncode:
                report['failures'].append(name + ' failed; inspect its local log')
        # Snapshot fresh reports for provenance and to avoid later builds replacing evidence.
        for project, name in [('backend', 'primary'), ('backend/participation', 'business')]:
            target = ROOT / project / 'target'
            for relative in ['jacoco.exec', 'site/jacoco/jacoco.xml', 'site/jacoco/index.html']:
                if not (target / relative).is_file() or not (target / relative).stat().st_size:
                    raise ValueError(name + ' coverage data/report missing or empty')
            shutil.copyfile(target / 'site/jacoco/jacoco.xml', output / (name + '-jacoco.xml'))
        report['modules'] = coverage(output / 'primary-jacoco.xml', output / 'business-jacoco.xml')
        report['tests'] = {name: junit(ROOT / project / 'target/surefire-reports')
                           for project, name in [('backend', 'primary'), ('backend/participation', 'business')]}
        front = json.loads((output / 'vitest.json').read_text(encoding='utf-8'))
        report['tests']['frontend'] = {key: front[key] for key in
                                       ['numTotalTests', 'numPassedTests', 'numFailedTests', 'numPendingTests']}
        if not front.get('success') or front['numTotalTests'] == 0:
            report['failures'].append('Frontend tests missing or failed')
        for result in report['tests'].values():
            if result.get('failures', 0) or result.get('errors', 0):
                report['failures'].append('Backend test failure')
        report['static'] = static_results(ROOT / 'backend/target/checkstyle-result.xml',
                                          ROOT / 'backend/participation/target/checkstyle-result.xml',
                                          output / 'eslint.json')
        if any(any(result.values()) for result in report['static'].values()):
            report['failures'].append('Static problems remain')
        if not all(module['passed'] for module in report['modules']):
            report['failures'].append('Core module LINE coverage below 50%')
        report['passed'] = not report['failures']
    except (OSError, ValueError, KeyError, ET.ParseError) as error:
        report['failures'].append(type(error).__name__ + ': ' + str(error))
    finally:
        (output / 'quality.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
        (output / 'index.html').write_text(render(report), encoding='utf-8')
    print(json.dumps({'passed': report['passed'], 'modules': report.get('modules'),
                      'failures': report['failures']}, ensure_ascii=False, indent=2))
    return 0 if report['passed'] else 1


if __name__ == '__main__':
    sys.exit(main())
