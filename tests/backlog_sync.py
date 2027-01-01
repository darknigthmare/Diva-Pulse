"""The current tracker can change without rewriting its historical sheets."""
import csv
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tools.sync_backlog37 import sync, NS


class Tracker(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        shutil.copytree(ROOT/'planning', self.root/'planning')
        self.json = self.root/'planning/BACKLOG_V37.json'
        self.book = self.root/'planning/DIVA_PULSE_MANQUANTS_V37.xlsx'

    def tearDown(self):
        self.temp.cleanup()

    def test_roundtrip_keeps_history_styles_formulas_and_is_deterministic(self):
        with zipfile.ZipFile(self.book) as archive:
            original = {name:archive.read(name) for name in archive.namelist()}
        data = json.loads(self.json.read_text())
        row = next(r for r in data['rows'] if r[3] != 'Fait')
        row[3], row[6] = 'Fait', 'Validation locale <sans extrapolation> & preuve.'
        self.json.write_text(json.dumps(data, ensure_ascii=False))
        counts = sync(self.root)
        with zipfile.ZipFile(self.book) as archive:
            changed = {name:archive.read(name) for name in archive.namelist()}
        self.assertEqual(set(changed), set(original))
        for name in original:
            if name not in {'xl/worksheets/sheet1.xml','xl/worksheets/sheet2.xml'}:
                self.assertEqual(changed[name], original[name], name)
        ns = {'x':NS}
        main = ET.fromstring(changed['xl/worksheets/sheet2.xml'])
        lookup = {c.attrib['r']:c for c in main.findall('.//x:c', ns)}
        n = data['rows'].index(row)+6
        self.assertEqual(''.join(lookup[f'D{n}'].find('x:is', ns).itertext()), 'Fait')
        self.assertEqual(''.join(lookup[f'G{n}'].find('x:is', ns).itertext()), row[6])
        summary = ET.fromstring(changed['xl/worksheets/sheet1.xml'])
        c = summary.find('.//x:c[@r="D10"]', ns)
        self.assertIn('COUNTIF', c.find('x:f', ns).text)
        self.assertEqual(int(c.find('x:v', ns).text), counts['Fait'])
        with (self.root/'planning/MANQUANTS_V37.csv').open(encoding='utf-8-sig', newline='') as stream:
            self.assertEqual(list(csv.reader(stream)), [data['columns'], *data['rows']])
        first = self.book.read_bytes()
        self.assertEqual(sync(self.root), counts)
        self.assertEqual(self.book.read_bytes(), first)

    def test_wrong_order_cannot_replace_the_workbook(self):
        before = self.book.read_bytes()
        data = json.loads(self.json.read_text())
        data['rows'][0], data['rows'][1] = data['rows'][1], data['rows'][0]
        self.json.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, 'Ordre'):
            sync(self.root)
        self.assertEqual(before, self.book.read_bytes())

    def test_unknown_status_or_missing_row_cannot_replace_the_workbook(self):
        before = self.book.read_bytes()
        data = json.loads(self.json.read_text())
        data['rows'][0][3] = 'Fini sans preuve'
        self.json.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, 'Statut'):
            sync(self.root)
        data['rows'].pop()
        self.json.write_text(json.dumps(data))
        with self.assertRaisesRegex(ValueError, '136'):
            sync(self.root)
        self.assertEqual(before, self.book.read_bytes())


if __name__ == '__main__':
    unittest.main()
