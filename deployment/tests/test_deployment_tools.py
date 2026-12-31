"""Regression fixtures for PR #66; mocked platforms are not Windows machine acceptance."""
import ast
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[2]


def load(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


build = load('issue16_build', ROOT / 'deployment/build.py')
manage = load('issue16_manage', ROOT / 'deployment/manage.py')


class BuildRegressionTest(unittest.TestCase):
    def test_windows_cmd_resolution_preserves_argument_boundaries(self):
        for tool in ('mvn', 'npm'):
            with patch.object(build.os, 'name', 'nt'), patch.object(build.shutil, 'which') as which:
                which.return_value = 'C:\\Tool Folder\\' + tool + '.cmd'
                result = build.tool_command([tool, '-f', 'project with space/pom.xml'])
                which.assert_called_once_with(tool + '.cmd')
                self.assertEqual(result, [which.return_value, '-f', 'project with space/pom.xml'])

    def test_posix_and_missing_tool(self):
        with patch.object(build.os, 'name', 'posix'), patch.object(build.shutil, 'which', return_value='/opt/bin/mvn'):
            self.assertEqual(build.tool_command(['mvn', '-B']), ['/opt/bin/mvn', '-B'])
        with patch.object(build.shutil, 'which', return_value=None):
            with self.assertRaisesRegex(RuntimeError, 'not found'):
                build.tool_command(['mvn'])

    def test_index_and_public_resources_change_source_digest_but_outputs_do_not(self):
        with tempfile.TemporaryDirectory() as directory, patch.object(build, 'ROOT', Path(directory)):
            root = Path(directory)
            (root / 'frontend/public/nested').mkdir(parents=True)
            index = root / 'frontend/index.html'
            asset = root / 'frontend/public/nested/mark.svg'
            index.write_text('first'); asset.write_bytes(b'first')
            first = build.source_digest()
            index.write_text('changed')
            second = build.source_digest()
            self.assertNotEqual(first, second)
            asset.write_bytes(b'changed')
            third = build.source_digest()
            self.assertNotEqual(second, third)
            (root / 'frontend/public/new.png').write_bytes(b'new')
            fourth = build.source_digest()
            self.assertNotEqual(third, fourth)
            (root / 'frontend/public/new.png').unlink()
            self.assertEqual(third, build.source_digest())
            (root / 'deployment/target').mkdir(parents=True)
            (root / 'deployment/target/output').write_text('ignored')
            self.assertEqual(third, build.source_digest())


class DatabaseIdentityTest(unittest.TestCase):
    def test_mismatched_instance_or_database_never_imports_or_updates_accounts(self):
        args = SimpleNamespace(database='same_name', defaults_file=Path(__file__), java='java')
        values = {'spring.datasource.url': 'jdbc:mysql://other:3307/same_name'}
        for identity in ({'serverUuid': 'other-instance', 'database': 'same_name'},
                         {'serverUuid': 'installer-instance', 'database': 'other_db'}):
            with self.subTest(identity=identity), patch.object(manage, 'configuration', return_value=values), \
                    patch.object(manage, 'properties_file', return_value=Path('private.properties')), \
                    patch.object(manage, 'mysql', return_value='installer-instance\tsame_name') as mysql, \
                    patch.object(manage.subprocess, 'run', return_value=SimpleNamespace(
                        returncode=0, stdout=json.dumps(identity))) as java:
                with self.assertRaisesRegex(RuntimeError, 'same MySQL instance'):
                    manage.initialize(args)
                mysql.assert_called_once_with(args, manage.IDENTITY_SQL)
                self.assertEqual(java.call_count, 1)
                self.assertIn('--database-identity', java.call_args.args[0])
                self.assertNotIn('input', java.call_args.kwargs)

    def test_matching_identity_uses_readonly_probe(self):
        args = SimpleNamespace(database='same_name', java='java')
        with patch.object(manage, 'properties_file', return_value=Path('private.properties')), \
                patch.object(manage, 'mysql', return_value='instance\tsame_name'), \
                patch.object(manage.subprocess, 'run', return_value=SimpleNamespace(returncode=0,
                    stdout='{"serverUuid":"instance","database":"same_name"}')):
            manage.check_database_identity(args, {})

    def test_failed_probe_cannot_continue_to_import(self):
        args = SimpleNamespace(database='same_name', java='java')
        with patch.object(manage, 'properties_file', return_value=Path('private.properties')), \
                patch.object(manage, 'mysql', return_value='instance\tsame_name'), \
                patch.object(manage.subprocess, 'run', return_value=SimpleNamespace(returncode=1, stdout='')):
            with self.assertRaisesRegex(RuntimeError, 'probe failed'):
                manage.check_database_identity(args, {})


class OptimizationTest(unittest.TestCase):
    def test_no_optimizable_asserts_in_verification(self):
        tree = ast.parse((ROOT / 'deployment/tests/deployment_http_test.py').read_text())
        self.assertFalse(any(isinstance(node, ast.Assert) for node in ast.walk(tree)))

    def test_restart_requests_and_failures_in_four_interpreter_modes(self):
        script = r'''
import importlib.util,sys
spec=importlib.util.spec_from_file_location('check',sys.argv[1]);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
bad=int(sys.argv[2]);calls=[]
responses=[b'proof',{'data':{'registeredCount':1,'descriptionHtml':'/image'}},{'data':{'minutes':60}},{'data':{'total':60}},b'image']
def http(name,*args,**kwargs):
    i=len(calls);calls.append(name)
    if i==bad:
        return None if i in (0,4) else {'data':{}}
    return responses[i]
result=m.verify_restart(http,'/proof','owner',b'proof',1,'admin','vol',{'minutes':60},{'total':60},'/image',b'image')
if len(calls)!=5 or len(result)!=5:raise RuntimeError('Requests or completion checks missing')
'''
        for flags, optimize in (([], None), ([], '1'), (['-O'], None), (['-OO'], None)):
            for bad in range(-1, 5):
                with self.subTest(flags=flags, optimize=optimize, bad=bad):
                    env = os.environ.copy();env.pop('PYTHONOPTIMIZE', None)
                    if optimize:env['PYTHONOPTIMIZE'] = optimize
                    result = subprocess.run([sys.executable, '-B', *flags, '-c', script,
                        str(ROOT / 'deployment/tests/deployment_http_test.py'), str(bad)],
                        env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                    self.assertEqual(result.returncode, 0 if bad == -1 else 1)


if __name__ == '__main__':
    unittest.main()
