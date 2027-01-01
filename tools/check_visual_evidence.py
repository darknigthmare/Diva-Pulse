"""QA-08. Verify complete, build-linked classic captures and real mutation controls."""
import argparse
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import struct

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = '61d87a5929a91331b699005c4a5582e312a84abf821460fa915091f5b4bfd8ba'
BUDGET = dict(meanAbsolute=0.25, noiseThreshold=8, significantRatio=0.001, alphaPixels=0)
STAGES = ['arena', 'rooftop', 'sakura', 'orbital']
SHOTS = [('front', 'pose', 2.2), ('high', 'step', 3.3), ('close', 'clap', 4.5),
         ('wide', 'wave', 6.6), ('orbit', 'idol', 8.4)]
VIEWPORTS = [(320, 568), (390, 844), (568, 320), (800, 520), (1280, 720)]
TAKES = ['lead', 'hold', 'late', 'slide', 'miss', 'concert']


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def exact(row):
    return all(row.get(key) == 0 for key in
               ['changed', 'peak', 'meanAbsolute', 'significantPixels', 'significantRatio', 'alphaPixels'])


def accepts(row):
    return all(isinstance(row.get(key), (int, float)) and math.isfinite(row[key]) and
               0 <= row[key] <= BUDGET[key] for key in ['meanAbsolute', 'significantRatio', 'alphaPixels'])


def image(path, expected, width, height):
    raw = path.read_bytes()
    require(len(raw) >= 24 and raw.startswith(b'\x89PNG\r\n\x1a\n') and raw[12:16] == b'IHDR' and
            struct.unpack_from('>II', raw, 16) == (width, height) and sha256(raw).hexdigest() == expected,
            'Capture manquante ou empreinte différente : '+str(path))


def verify(folder, build):
    digest = sha256(build.read_bytes()).hexdigest()
    contracts = [read(folder/name/'capture-contract.json') for name in ['matrix', 'hud']]
    for contract, suite in zip(contracts, ['classic-stage', 'classic-hud']):
        require(contract.get('schema') == 1 and contract.get('suite') == suite, 'Contrat visuel inconnu.')
        require(contract.get('build') == digest and contract.get('reference') == REFERENCE,
                'Preuve visuelle provenant d’un autre build ou d’une autre référence.')
        require(re.fullmatch(r'[0-9a-f]{40}', contract.get('codeSha', '')) is not None,
                'Révision source de la capture absente.')
        require(contract.get('browser') and contract.get('deviceScaleFactor') == 1 and
                contract.get('adaptiveRendering') is False and contract.get('exactPixelsRequired') is True and
                contract.get('renderEngine') == 'webgl2' and contract.get('layoutSeed') == 514,
                'Caméra, seed ou échelle de rendu non fixés.')
        clock = contract.get('clock', {})
        require(clock.get('epoch') == '2026-01-01T00:00:00+00:00' and
                clock.get('pausedAt') == '2026-01-01T01:00:00+00:00', 'Horloge visuelle non fixée.')
        require(contract.get('noiseBudget') == BUDGET, 'Budget visuel différent de la revue QA-08.')
    require(contracts[0]['codeSha'] == contracts[1]['codeSha'], 'Matrices prises sur deux révisions différentes.')
    require(contracts[0].get('viewport') == [960, 540] and contracts[0]['clock'].get('tempo') == 120 and
            contracts[0].get('camera') == 'per-frame' and contracts[0].get('time') == 'explicit musical seconds',
            'Cadrage ou temps des scènes non fixés.')
    require(contracts[1].get('camera') == 'front' and contracts[1].get('sceneTime') == 2.2 and
            contracts[1].get('stage') == 'arena' and contracts[1].get('viewports') == [list(v) for v in VIEWPORTS],
            'Cadrage ou tailles du HUD non fixés.')
    scenes, hud = (read(folder/name/'comparison.json') for name in ['matrix', 'hud'])
    expected = {(stage, *shot) for stage in STAGES for shot in SHOTS}
    require(len(scenes) == 20 and {(r['stage'], r['camera'], r['dance'], r['t']) for r in scenes} == expected,
            'La matrice doit couvrir exactement les 20 scènes de référence.')
    mutations = []
    for row in scenes:
        require(exact(row) and row['baseline'] == row['classic'] and row['baseline'] > 0,
                'Régression classique : '+str((row['stage'], row['camera'])))
        for kind in ['reference', 'build']:
            record = row[kind+'Image']
            expected_name = f"{row['stage']}-{row['camera']}-{row['dance']}-{kind}.png"
            require(record.get('path') == expected_name, 'Chemin de capture non canonique.')
            image(folder/'matrix'/expected_name, record['sha256'], 960, 540)
        rounding = row['rounding']
        require(rounding['changed'] > 0 and rounding['peak'] == 1 and rounding.get('accepted') is True and accepts(rounding),
                'Le bruit de quantification contrôlé doit être identifié et rester dans le budget.')
        if row['camera'] == 'front':
            mutation = row['shaderMutation']
            require(mutation['changed'] > 0 and mutation.get('accepted') is False and not accepts(mutation),
                    'Une modification effective des uniformes du shader doit être rejetée.')
            mutations.append(dict(kind='shader-color-uniform', stage=row['stage'], **mutation))
    expected = {(w, h, take) for w, h in VIEWPORTS for take in TAKES}
    require(len(hud) == 30 and {(r['width'], r['height'], r['take']) for r in hud} == expected,
            'La matrice doit couvrir exactement les 30 vues du HUD.')
    for row in hud:
        require(exact(row), 'Régression du HUD : '+str((row['width'], row['take'])))
        for kind, field in [('main', 'reference'), ('build', 'build')]:
            image(folder/'hud'/f"{row['width']}-{row['take']}-{kind}.png", row[field], row['width'], row['height'])
    css = contracts[1].get('mutations', [])
    require(len(css) == 5 and {(r['width'], r['height']) for r in css} == set(VIEWPORTS) and
            all(r.get('kind') == 'score-css-color-and-position' and r['changed'] > 0 and
                r.get('accepted') is False and not accepts(r) for r in css),
            'Les cinq modifications CSS effectives doivent être rejetées.')
    return dict(schema=1, build=digest, reference=REFERENCE, codeSha=contracts[0]['codeSha'],
                browsers=[c['browser'] for c in contracts], exactScenes=len(scenes), exactHud=len(hud),
                verifiedPngs=100, roundingControls=20, noiseBudget=BUDGET, mutations=[*mutations, *css],
                scope='V37 classic WebGL2 and reference HUD. New worlds, Three PBR baselines and physical GPUs remain outside this comparison.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folder', type=Path, help='PULSE_QA_DIR used for the scene and HUD matrices')
    parser.add_argument('--build', type=Path, default=ROOT/'index.html')
    args = parser.parse_args()
    report = verify(args.folder, args.build)
    (args.folder/'visual-regression.json').write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    print('PASS QA-08: 50 exact frames, 100 verified PNGs, 20 rounding controls and 9 real shader/CSS mutations')
