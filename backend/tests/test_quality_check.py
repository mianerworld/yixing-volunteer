"""Negative gates for the four-module report parser; no generated project data used."""
from pathlib import Path
import tempfile
import unittest
import xml.etree.ElementTree as ET
from quality_check import MODULES, coverage


class QualityGateTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.paths = [Path(self.temp.name) / name for name in ('primary.xml', 'business.xml')]

    def reports(self, covered=50, missed=50, omit=None):
        roots = {'backend': ET.Element('report'), 'backend/participation': ET.Element('report')}
        for project, prefixes in MODULES.values():
            for prefix in prefixes:
                if prefix == omit:
                    continue
                package = ET.SubElement(roots[project], 'package', name=prefix)
                ET.SubElement(package, 'counter', type='LINE', covered=str(covered), missed=str(missed))
                # Nested counters must not be counted a second time.
                source = ET.SubElement(package, 'sourcefile', name='Fixture.java')
                ET.SubElement(source, 'counter', type='LINE', covered='99999', missed='0')
        for root, path in zip(roots.values(), self.paths):
            ET.ElementTree(root).write(path)

    def test_exactly_half_passes_and_nested_counters_are_not_double_counted(self):
        self.reports()
        rows = coverage(*self.paths)
        self.assertEqual(len(rows), 4)
        self.assertTrue(all(row['passed'] and row['linePercent'] == 50 for row in rows))
        self.assertEqual(rows[0]['total'], 500)

    def test_below_half_fails_without_rounding_up_to_pass(self):
        self.reports(49999, 50001)
        rows = coverage(*self.paths)
        self.assertTrue(all(row['linePercent'] == 50 for row in rows))
        self.assertTrue(all(not row['passed'] for row in rows))

    def test_missing_required_package_is_failure(self):
        self.reports(omit='cn/yixing/participation/statistics')
        with self.assertRaisesRegex(ValueError, 'Missing coverage package'):
            coverage(*self.paths)

    def test_zero_executable_lines_is_failure(self):
        self.reports(0, 0)
        with self.assertRaisesRegex(ValueError, 'No executable lines'):
            coverage(*self.paths)

    def test_negative_counter_is_failure(self):
        self.reports(-1, 2)
        with self.assertRaisesRegex(ValueError, 'Negative coverage'):
            coverage(*self.paths)

    def test_missing_report_is_failure(self):
        with self.assertRaises(FileNotFoundError):
            coverage(*self.paths)


if __name__ == '__main__':
    unittest.main()
