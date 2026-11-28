"""V39 accessibility report: browser measurements C1-C10 tied to the exact build hash.

The static theme checks live in tests/v39_a11y.test.cjs (`npm test`). This report
only relays qa/v39/accessibility/browser.json: without measurements from the same
build, every check stays pending instead of being replaced by a weaker copy.
"""
from pathlib import Path
import hashlib
import json
import subprocess

R = Path(__file__).resolve().parents[1]
Q = R / 'qa/v39/accessibility'
Q.mkdir(parents=True, exist_ok=True)
VERSION = (R / 'VERSION.txt').read_text().strip()
BUILD = hashlib.sha256((R / 'index.html').read_bytes()).hexdigest()
try:
    COMMIT = subprocess.run(['git', 'rev-parse', 'HEAD'], cwd=R, capture_output=True, text=True, check=True).stdout.strip() or None
except Exception:
    COMMIT = None

CHECKS = [
    ('C1', 'Contraste texte 4,5:1'),
    ('C2', 'Focus visible 2 px'),
    ('C3', 'Cibles 24 px / actions 44 px'),
    ('C4', 'Reflow 320 px'),
    ('C5', 'Zoom 200 %'),
    ('C6', 'État sans couleur seule'),
    ('C7', 'Contraste non textuel 3:1'),
    ('C8', 'Absence de piège de focus'),
    ('C9', 'Parcours clavier première visite → résultats'),
    ('C10', 'Contraste du texte posé sur la scène 3D'),
]

browser_path = Q / 'browser.json'
browser = None
if browser_path.exists():
    raw = json.loads(browser_path.read_text(encoding='utf-8'))
    if raw.get('version') == VERSION and raw.get('buildSha256') == BUILD and not raw.get('failure'):
        browser = raw
browser_checks = {item['id']: item for item in (browser or {}).get('checks', [])}

checks = []
for check_id, name in CHECKS:
    item = browser_checks.get(check_id)
    if item is None:
        checks.append({'id': check_id, 'name': name, 'kind': 'browser', 'status': 'pending',
                       'detail': f'Mesure navigateur non exécutée sur le build {BUILD}.'})
    else:
        checks.append({'id': check_id, 'name': name, 'kind': 'browser',
                       'status': 'passed' if item.get('passed') else 'failed',
                       'detail': f"{item.get('name', '')} · {item.get('detail', '')}".strip(' ·')})

summary = {
    'passed': sum(1 for c in checks if c['status'] == 'passed'),
    'failed': sum(1 for c in checks if c['status'] == 'failed'),
    'pending': sum(1 for c in checks if c['status'] == 'pending'),
    'total': len(checks),
}
report = {
    'version': VERSION,
    'buildSha256': BUILD,
    'commit': COMMIT,
    'kind': 'rapport technique de mesures',
    'audit': False,
    'browserMeasured': browser is not None,
    'checks': checks,
    'summary': summary,
    'scope': "Mesures DOM et viewport émulé : le canvas, les lecteurs d’écran, le daltonisme réel et les appareils physiques restent hors preuve. Aucune conformité WCAG n’est revendiquée.",
}
(Q / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'version': VERSION, 'buildSha256': BUILD, 'summary': summary}, ensure_ascii=False, indent=2))
if summary['failed']:
    raise SystemExit(1)
