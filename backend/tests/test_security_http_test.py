"""Run deliberately failing security checks in real normal/-O/-OO child interpreters."""
import json
import os
from pathlib import Path
import subprocess
import sys
import unittest


PROBE = r'''
import json
from security_http_test import checked_response, require, verify_database_unchanged, verify_public_data

case = __import__('sys').argv[1]
calls = []
evidence = {'passed': False, 'checks': [{}]}

def snapshot():
    calls.append('snapshot')
    return 'before' if len(calls) == 1 else ('before' if case == 'unchanged' else 'after')

def request():
    calls.append('request')

try:
    if case in ('changed', 'unchanged'):
        evidence['checks'][0].update(verify_database_unchanged(snapshot, request))
    elif case == 'status':
        checked_response(200, b'{"requestId":"fixture","data":null}', 403, 'private-sentinel')
    elif case == 'error-data':
        checked_response(403, b'{"requestId":"fixture","data":{"unexpected":true}}', 403, 'private-sentinel')
    elif case == 'request-id':
        checked_response(403, b'{"data":null}', 403, 'private-sentinel')
    elif case == 'private-diagnostic':
        checked_response(403, b'{"requestId":"Exception","data":null}', 403, 'private-sentinel')
    elif case == 'private-key':
        verify_public_data({'nested': [{'studentNumber': 'fictional'}]}, ['private-sentinel'])
    elif case == 'private-value':
        verify_public_data({'description': 'private-sentinel'}, ['private-sentinel'])
    elif case == 'minute-delta':
        require(210 == 270, 'owner confirmation minute delta must be 60')
    elif case == 'self-profile':
        request()
        require('wrong' == 'private-sentinel', 'self profile contact mismatch')
    evidence['passed'] = True
except RuntimeError as error:
    evidence['failure'] = str(error)
print(json.dumps({'evidence': evidence, 'calls': calls, 'optimized': not __debug__}))
'''


class OptimizationSafetyTest(unittest.TestCase):
    def probe(self, mode, case):
        environment = os.environ.copy()
        environment.pop('PYTHONOPTIMIZE', None)
        flags = []
        if mode == 'environment':
            environment['PYTHONOPTIMIZE'] = '1'
        elif mode in ('-O', '-OO'):
            flags.append(mode)
        result = subprocess.run([sys.executable, '-B', *flags, '-c', PROBE, case],
                                cwd=Path(__file__).resolve().parent, env=environment,
                                capture_output=True, text=True, check=True)
        return json.loads(result.stdout)

    def test_changed_database_never_emits_a_pass_flag(self):
        for mode in ('normal', 'environment', '-O', '-OO'):
            with self.subTest(mode=mode):
                result = self.probe(mode, 'changed')
                self.assertEqual(result['calls'], ['snapshot', 'request', 'snapshot'])
                self.assertFalse(result['evidence']['passed'])
                self.assertNotIn('databaseUnchanged', result['evidence']['checks'][0])
                self.assertIn('database changed', result['evidence']['failure'])
                self.assertEqual(result['optimized'], mode != 'normal')

    def test_unchanged_database_only_passes_after_both_snapshots_and_request(self):
        for mode in ('normal', 'environment', '-O', '-OO'):
            with self.subTest(mode=mode):
                result = self.probe(mode, 'unchanged')
                self.assertEqual(result['calls'], ['snapshot', 'request', 'snapshot'])
                self.assertTrue(result['evidence']['passed'])
                self.assertTrue(result['evidence']['checks'][0]['databaseUnchanged'])
                self.assertEqual(len(result['evidence']['checks'][0]['comparedTables']), 9)

    def test_status_privacy_response_and_positive_control_failures_remain_failures(self):
        cases = ('status', 'error-data', 'request-id', 'private-diagnostic', 'private-key', 'private-value',
                 'minute-delta', 'self-profile')
        for mode in ('normal', 'environment', '-O', '-OO'):
            for case in cases:
                with self.subTest(mode=mode, case=case):
                    result = self.probe(mode, case)
                    self.assertFalse(result['evidence']['passed'])
                    self.assertIn('failure', result['evidence'])
                    self.assertNotIn('databaseUnchanged', result['evidence']['checks'][0])
                    if case == 'self-profile':
                        self.assertEqual(result['calls'], ['request'])


if __name__ == '__main__':
    unittest.main()
