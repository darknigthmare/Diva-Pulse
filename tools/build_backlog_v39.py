"""Regenerate the V39 workbook's data sheet and Synthèse cells from tracked sources.

The workbook is kept as its own style template: sheets, tables, charts and every
other cell are preserved byte for byte. Two blocks are rewritten:

* "Manquants" (A6:K148) from BACKLOG_V39.json, after checking that the CSV
  carries exactly the same rows as the JSON;
* "Synthèse" A25 and A29 from SYNTHESE_V39.json, which holds the counters, the
  C1-C10 labels, the still-partial backlog IDs and the two text templates.

Cross-checks keep the dedicated source honest: its version and build hash must
match VERSION.txt and index.html, its C1-C10 labels must equal the report's
CHECKS table, and every ID named as partial must be "Partiel" in the backlog.

Writing is deterministic: entries keep their order, compression and attributes,
with a fixed ZIP timestamp, so running the tool twice produces the same bytes
and the gate can pin one hash.

Usage:
    python3 tools/build_backlog_v39.py           # rewrite the workbook
    python3 tools/build_backlog_v39.py --check   # fail if it is out of date
"""
from pathlib import Path
import ast
import csv
import hashlib
import io
import json
import re
import sys
import zipfile
from xml.sax.saxutils import escape

R = Path(__file__).resolve().parents[1]
W = R / 'planning/DIVA_PULSE_MANQUANTS_V39.xlsx'
J = R / 'planning/BACKLOG_V39.json'
C = R / 'planning/MANQUANTS_V39.csv'
S = R / 'planning/SYNTHESE_V39.json'
FIRST_ROW = 6
SHEET = 'xl/worksheets/sheet2.xml'
SYNTHESIS_SHEET = 'xl/worksheets/sheet1.xml'
SYNTHESIS_CELLS = ('A25', 'A29')
EXPECTED_SHEETS = 17
EXPECTED_TABLES = 16
FRENCH_COUNTS = {1: 'une', 2: 'deux', 3: 'trois', 4: 'quatre', 5: 'cinq',
                 6: 'six', 7: 'sept', 8: 'huit', 9: 'neuf', 10: 'dix'}


def load_rows():
    backlog = json.loads(J.read_text(encoding='utf-8'))
    rows = backlog['rows']
    with C.open(encoding='utf-8-sig', newline='') as handle:
        csv_rows = list(csv.reader(handle))
    assert csv_rows == [backlog['columns']] + rows, 'CSV et JSON divergent'
    assert len(rows) == 143, len(rows)
    assert all(len(row) == len(backlog['columns']) == 11 for row in rows), 'lignes incomplètes'
    assert len({row[0] for row in rows}) == len(rows), 'identifiants dupliqués'
    return backlog, rows


def fr(number):
    """French thousands: 1429 -> '1 429' (plain space, as in the workbook)."""
    return f'{number:,}'.replace(',', ' ')


def join_fr(items):
    if len(items) == 1:
        return items[0]
    return ', '.join(items[:-1]) + ' et ' + items[-1]


def report_labels():
    """The C1-C10 ids and labels declared by tools/a11y_report.py, read statically."""
    tree = ast.parse((R / 'tools/a11y_report.py').read_text(encoding='utf-8'))
    for node in tree.body:
        if isinstance(node, ast.Assign) and getattr(node.targets[0], 'id', None) == 'CHECKS':
            return [tuple(item) for item in ast.literal_eval(node.value)]
    raise AssertionError('CHECKS absent de tools/a11y_report.py')


def synthese(backlog):
    """Validate the dedicated source and render the Synthèse cells."""
    data = json.loads(S.read_text(encoding='utf-8'))
    version = (R / 'VERSION.txt').read_text().strip()
    assert data['version'] == version, f"version {data['version']} au lieu de {version}"
    digest = hashlib.sha256((R / 'index.html').read_bytes()).hexdigest()
    assert data['buildSha256'] == digest, f"build {data['buildSha256']} au lieu de {digest}"
    checks = [(item['id'], item['label']) for item in data['accessibilityChecks']]
    assert checks == report_labels(), 'libellés C1-C10 différents de tools/a11y_report.py'
    ids = [check_id for check_id, _ in checks]
    assert ids == [f'C{i}' for i in range(1, len(ids) + 1)], ids
    statuses = {row[0]: row[3] for row in backlog['rows']}
    for item in data['partialIds']:
        assert statuses.get(item) == 'Partiel', f'{item} n’est pas Partiel dans le backlog'
    assert data['independentReview'] in data['partialIds'], data['independentReview']
    sessions = data['humanSessions']
    assert FRENCH_COUNTS.get(sessions['count']) == sessions['word'], sessions
    values = {
        'build': digest[:8] + '…',
        'logic': fr(data['logicTests']),
        'launcher': fr(data['launcherChecks']),
        'firstVisit': fr(data['firstVisitChecks']),
        'a11yCount': fr(len(ids)),
        'a11yRange': ids[0] + '–' + ids[-1],
        'sample': data['sample'],
        'gate': data['gate'],
        'report': data['report'],
        'receipt': data['receipt'],
        'review': data['independentReview'],
        'sessions': sessions['word'],
        'sessionsId': sessions['id'],
        'partialList': join_fr(data['partialIds']),
    }
    assert set(data['lines']) == set(SYNTHESIS_CELLS), sorted(data['lines'])
    return data, {cell: template.format(**values) for cell, template in data['lines'].items()}


def replace_inline_text(xml, cell, value):
    pattern = re.compile(r'(<c r="%s"[^>]*t="inlineStr"[^>]*>\s*<is>\s*<t[^>]*>)(.*?)(</t>)' % cell, re.S)
    match = pattern.search(xml)
    assert match, f'cellule {cell} absente du modèle'
    return xml[:match.start(2)] + escape(value) + xml[match.end(2):]


def build(original: bytes, rows, synth_lines):
    with zipfile.ZipFile(io.BytesIO(original)) as source:
        names = source.namelist()
        assert len([n for n in names if re.fullmatch(r'xl/tables/table\d+\.xml', n)]) == EXPECTED_TABLES
        sheet = source.read(SHEET).decode('utf-8')
        synthesis = source.read(SYNTHESIS_SHEET).decode('utf-8')
        sheet_count = len(re.findall(r'<sheet ', source.read('xl/workbook.xml').decode('utf-8')))
        assert sheet_count == EXPECTED_SHEETS, sheet_count
        blocks = {}
        for index, row in enumerate(rows):
            ref = FIRST_ROW + index
            block = re.search(r'<row r="%d".*?</row>' % ref, sheet, re.S)
            assert block, f'ligne {ref} absente du modèle'
            text = block.group(0)
            for column, value in enumerate(row):
                cell = chr(65 + column) + str(ref)
                pattern = re.compile(r'(<c r="%s"[^>]*>\s*<is>\s*<t[^>]*>)(.*?)(</t>)' % cell, re.S)
                match = pattern.search(text)
                assert match, f'cellule {cell} absente du modèle'
                text = text[:match.start(2)] + escape(value) + text[match.end(2):]
            blocks[ref] = text
        for ref, text in blocks.items():
            sheet = re.sub(r'<row r="%d".*?</row>' % ref, lambda _: text, sheet, count=1, flags=re.S)
        for extra in re.finditer(r'<row r="(14[9]|1[5-9]\d|2\d\d)".*?</row>', sheet, re.S):
            assert '<is>' not in extra.group(0) and '<v>' not in extra.group(0), 'données au-delà de 148'
        for cell, value in synth_lines.items():
            synthesis = replace_inline_text(synthesis, cell, value)
        rewritten = {SHEET: sheet.encode('utf-8'), SYNTHESIS_SHEET: synthesis.encode('utf-8')}
        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as target:
            for item in source.infolist():
                data = rewritten.get(item.filename, source.read(item.filename))
                clone = zipfile.ZipInfo(item.filename, date_time=(1980, 1, 1, 0, 0, 0))
                clone.compress_type = item.compress_type
                clone.external_attr = item.external_attr
                clone.internal_attr = item.internal_attr
                clone.create_system = item.create_system
                target.writestr(clone, data)
    return out.getvalue()


def main():
    backlog, rows = load_rows()
    data, synth_lines = synthese(backlog)
    original = W.read_bytes()
    payload = build(original, rows, synth_lines)
    if '--check' in sys.argv[1:]:
        if payload != original:
            raise SystemExit('Classeur V39 périmé : exécuter tools/build_backlog_v39.py.')
        print('Classeur V39 identique au JSON/CSV et à la Synthèse.')
        return
    W.write_bytes(payload)
    print(json.dumps({'workbook': str(W.relative_to(R)), 'rows': len(rows),
                      'synthesisCells': sorted(synth_lines), 'accessibilityChecks': len(data['accessibilityChecks']),
                      'buildSha256': hashlib.sha256(payload).hexdigest(),
                      'sheets': EXPECTED_SHEETS, 'tables': EXPECTED_TABLES}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
