#!/usr/bin/env python3
"""Installation locale facultative. Ce script ne lit ni le navigateur ni la bibliothèque."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
RECEIPT = 'DIVA-INSTALLE.json'
MANIFEST = 'DISTRIBUTION.json'
STARTERS = ('LANCER_WINDOWS.bat', 'LANCER_MAC_LINUX.command', 'lancer.py', 'installer.py')
FILES_V1 = (*STARTERS, 'VERSION.txt', 'index.html', 'DIVA_PULSE_JOUER.html', 'sw.js',
         'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'LISEZ-MOI.md',
         'docs/ACOUSTIQUE.md', 'docs/CONCERT_V37.md', 'docs/HUD_ET_MESURES.md',
         'docs/PROJETS_MMD.md', 'docs/VISAGE_ET_VOIX.md', 'docs/REGLES_DIVA_PULSE_V1.md',
         'docs/RELEVES_APPAREILS.md', 'docs/PROVENANCE_SCENE_V37.md',
         'examples/orbite/Orbite.zip', 'examples/couture/Defile.zip', 'examples/lumi/Lumi.zip',
         'examples/lumi/Mila.txt', 'examples/lumi/Mila.pulseface.json',
         'examples/torsion/Verriere-QDEF.pmx', 'examples/torsion/Verriere-SDEF.pmx',
         'examples/torsion/Torsion.vmd')
FILES_V2 = (*FILES_V1,
         'docs/CARTES_DE_NUIT.md', 'docs/DISTRIBUTION_ARTISTIQUE.md', 'docs/ACCESSIBILITE.md',
         'docs/PULSATION_ET_COPIES.md', 'docs/ARCHIVES_VOLUMINEUSES.md',
         'docs/validation/medias.json', 'docs/validation/distribution.json',
         'examples/relais/Relais.zip', 'examples/torsion/ORIGINE.json')
# A previous release is verified against its original, closed set of files.
REPORTS = (
    'archive-capacity', 'cadence', 'camera-stage', 'control-matrix', 'dance-matrix',
    'dynamics-cadence', 'firefox', 'gpu-recovery', 'history', 'limb-poses',
    'long-session', 'model-corpus', 'music-corpus', 'orca', 'parole',
    'quatuor', 'relay', 'reserve', 'skin-ensemble', 'spoken-mix',
    'stance', 'standalone', 'travel', 'vmd-trajectory', 'voix',
    'webkitgtk',
)
FILES = (*FILES_V2,
         'docs/FORMAT_AUTOMAP_V6.md', 'docs/PERFORMANCES_ET_PARCOURS_V37.md',
         'docs/PRISES_ET_CALIBRATION.md', 'docs/SCENE_ET_RETOURS_V37.md',
         'docs/V35_RYTHME_FIABLE.md', 'docs/V36_ARCHIVES_SCENE_CALME.md',
         'docs/V37_PRISES_RECUPERATION.md',
         'examples/orbite/ORIGINE.json', 'examples/orbite/Vela.pmx', 'examples/orbite/Tissu.tga',
         'examples/relais/ORIGINE.json', 'examples/relais/Aube.pmx', 'examples/relais/Relais.vmd',
         *(f'docs/validation/{name}.json' for name in REPORTS))
SCHEMA = 3
FILE_SETS = {1: FILES_V1, 2: FILES_V2, SCHEMA: FILES}
# Running servers stay in their own version. The launcher reads the active receipt.
ENTRY = b"""from pathlib import Path
from hashlib import sha256
import json, re, runpy
base = Path(__file__).resolve().parent
active = json.loads((base/'DIVA-INSTALLE.json').read_text('utf-8'))['active']
if not re.fullmatch('[a-f0-9]{64}',active):
    raise SystemExit('Version active incorrecte. Verifier le dossier du jeu.')
folder = base/'versions'/active
data = (folder/'DISTRIBUTION.json').read_bytes()
launcher = folder/'lancer.py'
if sha256(data).hexdigest()!=active or sha256(launcher.read_bytes()).hexdigest()!=json.loads(data)['files']['lancer.py']:
    raise SystemExit('Lanceur endommage. Verifier le dossier du jeu.')
runpy.run_path(str(launcher),run_name='__main__')
"""


def checksum(data):
    return sha256(data).hexdigest()


def encode(info):
    return (json.dumps(info, indent=2, ensure_ascii=False, sort_keys=True)+'\n').encode()


def safe_path(root, name):
    """Only allow files named in this installer. Do not follow links in managed directories."""
    path = root
    for part in Path(name).parts:
        if part in ('..', '.') or Path(part).anchor:
            raise ValueError(f'Chemin invalide dans la distribution ({name}).')
        path = path/part
        if path.is_symlink() or getattr(path, 'is_junction', lambda: False)():
            raise ValueError(f'Lien non pris en charge ({path}).')
    if not path.resolve().is_relative_to(root.resolve()):
        raise ValueError('Chemin extérieur au dossier du jeu.')
    return path


def verify_files(root, files):
    for name, expected in files.items():
        path = safe_path(root, name)
        if not path.is_file() or checksum(path.read_bytes()) != expected:
            raise ValueError(f'Fichier modifié ou absent ({path}). Préserve tes modifications avant de continuer.')


def release(folder, expected=None):
    raw = safe_path(folder, MANIFEST).read_bytes()
    key = checksum(raw)
    info = json.loads(raw)
    if (expected is not None and key != expected) or not isinstance(info, dict):
        raise ValueError('Empreinte de distribution incorrecte.')
    files = info.get('files')
    schema = info.get('schema')
    if type(schema) is not int or schema not in FILE_SETS:
        raise ValueError('Version de distribution inconnue.')
    expected_files = FILE_SETS[schema]
    if (info.get('format') != 'DIVA-PULSE-DESKTOP'
            or (schema >= 2 and info.get('edition') not in ('studio', 'creations'))
            or not isinstance(files, dict) or set(files) != set(expected_files)
            or files.get('index.html') != files.get('DIVA_PULSE_JOUER.html')):
        raise ValueError('Distribution incomplète ou version inconnue.')
    verify_files(folder, files)
    if schema >= 3:
        version = safe_path(folder, 'VERSION.txt').read_text('ascii').strip()
        head = safe_path(folder, 'index.html').read_bytes()[:512]
        marker = f'data-edition="{info["edition"]}"'.encode()
        if info.get('version') != version or marker not in head:
            raise ValueError('Le jeu, sa version et son édition ne correspondent pas au manifeste.')
    return key, files


def read_receipt(root):
    data = json.loads(safe_path(root, RECEIPT).read_bytes())
    if not isinstance(data, dict) or type(data.get('schema')) is not int or data.get('schema') != 1:
        raise ValueError('Dossier sans reçu Diva Pulse valide.')
    ids = data.get('versions')
    if (not isinstance(ids, list) or not ids or not all(isinstance(s, str) and
            re.fullmatch('[a-f0-9]{64}', s) for s in ids) or len(set(ids)) != len(ids)
            or data.get('active') != ids[-1] or not isinstance(data.get('starters'), dict)
            or set(data['starters']) != set(STARTERS)):
        raise ValueError('Reçu incohérent. Aucune suppression effectuée.')
    # The receipt is written before replacing the local updater. A crash
    # either side of that atomic replacement leaves a verifiable pair.
    pending = data.pop('pendingInstaller', None)
    if pending is not None:
        if not isinstance(pending, str) or not re.fullmatch('[a-f0-9]{64}', pending):
            raise ValueError('Mise à jour de l’installeur non identifiable.')
        _, incoming = release(safe_path(root, 'versions/'+pending), pending)
        if checksum(safe_path(root, 'installer.py').read_bytes()) == incoming['installer.py']:
            data['starters']['installer.py'] = incoming['installer.py']
        if pending not in ids:
            ids.insert(0, pending)
    verify_files(root, data['starters'])
    for key in ids:
        release(safe_path(root, 'versions/'+key), key)
    return data


def write_file(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as handle:
        temp = Path(handle.name)
        handle.write(data)
        handle.flush()
        os.fsync(handle.fileno())
    try:
        if path.suffix == '.command':
            temp.chmod(0o755)
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def activate(root, receipt):
    receipt['active'] = receipt['versions'][-1]
    write_file(root/RECEIPT, encode(receipt))
    print('Version active', receipt['active'][:12], 'dans', root)


def install(source, root):
    key, files = release(source)
    if root.resolve() == source.resolve() or root.resolve().is_relative_to(source.resolve()):
        raise ValueError('Choisis un dossier distinct du dossier de distribution.')
    fresh = not root.exists() or not any(root.iterdir())
    if fresh:
        receipt = {'schema': 1, 'versions': [], 'starters': {}}
    elif not (root/RECEIPT).is_file():
        raise ValueError('Ce dossier contient déjà des fichiers. Choisis un dossier vide.')
    else:
        receipt = read_receipt(root)
    target = safe_path(root, 'versions/'+key)
    if key not in receipt['versions']:
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            # A crash just before the receipt switch may leave a fully staged build.
            release(target, key)
        else:
            with tempfile.TemporaryDirectory(dir=target.parent) as temp:
                stage = Path(temp)/'incoming'
                for name in (*files, MANIFEST):
                    write_file(stage/name, safe_path(source, name).read_bytes())
                release(stage, key)
                stage.rename(target)
    if fresh:
        for name in STARTERS:
            data = ENTRY if name == 'lancer.py' else (target/name).read_bytes()
            write_file(root/name, data)
            receipt['starters'][name] = checksum(data)
    elif files['installer.py'] != receipt['starters']['installer.py']:
        # A previous installer cannot understand a newer fixed file set.
        # Only the updater being run from the verified distribution is copied.
        updated = safe_path(target, 'installer.py').read_bytes()
        if checksum(updated) != files['installer.py'] or updated != Path(__file__).read_bytes():
            raise ValueError('Utilise l’installeur fourni avec cette distribution.')
        write_file(root/RECEIPT, encode({**receipt, 'pendingInstaller': key}))
        write_file(root/'installer.py', updated)
        receipt['starters']['installer.py'] = files['installer.py']
    if key in receipt['versions']:
        receipt['versions'].remove(key)
    receipt['versions'].append(key)
    activate(root, receipt)
    print('Ferme le lanceur précédent avant de relancer le jeu à la même adresse.')


def remove(root, receipt):
    # All version folders and starters have been verified before the first unlink.
    # User exports and unknown files are never traversed, moved or deleted.
    folders = {root, root/'versions'}
    inventory = {key: release(safe_path(root, 'versions/'+key), key)[1]
                 for key in receipt['versions']}
    for key, files in inventory.items():
        base = root/'versions'/key
        folders.add(base)
        for name in (*files, MANIFEST):
            path = safe_path(base, name)
            path.unlink()
            parent = path.parent
            while parent != base:
                folders.add(parent)
                parent = parent.parent
    for name in (*STARTERS, RECEIPT):
        safe_path(root, name).unlink()
    for folder in sorted(folders, key=lambda p: len(p.parts), reverse=True):
        try:
            folder.rmdir()
        except OSError:
            pass
    print('Jeu retiré. Les autres fichiers, les exports et le stockage du navigateur sont conservés.')


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', nargs='?', default='installer',
                        choices=('installer', 'verifier', 'precedente', 'retirer'))
    parser.add_argument('--dossier', type=Path, help='Dossier privé de cette installation.')
    args = parser.parse_args(argv)
    default = ROOT if (ROOT/RECEIPT).is_file() else Path.home()/'Diva-Pulse local'
    root = (args.dossier or default).expanduser().absolute()
    try:
        if root.is_symlink() or getattr(root, 'is_junction', lambda: False)():
            raise ValueError('Choisis un dossier réel pour le jeu.')
        if args.action == 'installer':
            install(ROOT, root)
        else:
            receipt = read_receipt(root)
            if args.action == 'retirer':
                remove(root, receipt)
            elif args.action == 'precedente':
                if len(receipt['versions']) < 2:
                    raise ValueError('Aucune version précédente installée.')
                receipt['versions'].insert(0, receipt['versions'].pop())
                activate(root, receipt)
            else:
                print(len(receipt['versions']), 'distribution(s) vérifiée(s). Active', receipt['active'][:12])
    except (OSError, ValueError, TypeError) as err:
        print('Opération interrompue.', err, file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    sys.exit(main())
