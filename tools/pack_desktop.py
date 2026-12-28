#!/usr/bin/env python3
"""Build a reproducible, portable ZIP containing only the maintained distribution files."""
import argparse
import json
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from installer import FILES, MANIFEST, checksum, encode, safe_path
from build import assemble
from tools.media_inventory import REPORT, encoded, verify as verify_media


def distribution_index(data, source, edition):
    # The repository proof also describes test inputs. Deliver only the
    # entries belonging to the selected game, with the same exact hashes.
    inventory = json.loads(data[REPORT])
    if Path(source).resolve() == ROOT:
        verify_media(source)
    for section in ('files', 'members'):
        inventory[section] = {name:record for name,record in inventory[section].items()
                              if edition in record['editions']}
    external = {name for name in data if name.startswith(('icons/','examples/'))}
    if set(inventory['files']) != external:
        raise ValueError('Inventaire des médias incomplet.')
    for name in external:
        if checksum(data[name]) != inventory['files'][name]['sha256']:
            raise ValueError(f'Empreinte de média incorrecte ({name}).')
    inventory['generators'] = [r for r in inventory['generators'] if edition in r['editions']]
    for group in inventory['generators']:
        for item in group['source']:
            if checksum(safe_path(source, item['path']).read_bytes()) != item['sha256']:
                raise ValueError(f"Code des médias à vérifier ({item['path']}).")
    inventory['edition'] = edition
    inventory['standalone'] = checksum(data['index.html'])
    return encoded(inventory)


def pack(output, source=ROOT, *, creations=False):
    data = assemble(source, creations=True) if creations else {}
    for name in FILES:
        if name in data:
            continue
        path = 'docs/INSTALLATION.md' if name == 'LISEZ-MOI.md' else name
        data[name] = safe_path(source, path).read_bytes()
    if data['index.html'] != data['DIVA_PULSE_JOUER.html']:
        raise ValueError('Les deux fichiers autonomes diffèrent. Relancer build.py.')
    edition = 'creations' if creations else 'studio'
    data[REPORT] = distribution_index(data, source, edition)
    hashes = {name: checksum(value) for name, value in data.items()}
    for name in ('index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'):
        if hashes[name].encode() not in data['sw.js']:
            raise ValueError(f'Cache obsolète pour {name}. Relancer build.py.')
    if f'data-edition="{edition}"'.encode() not in data['index.html']:
        raise ValueError('Le jeu et l’édition de la distribution diffèrent.')
    manifest = encode({'schema': 2, 'format': 'DIVA-PULSE-DESKTOP', 'edition': edition,
                       'version': data['VERSION.txt'].decode().strip(), 'files': hashes})
    data[MANIFEST] = manifest
    output = Path(output)
    output.parent.mkdir(exist_ok=True, parents=True)
    with zipfile.ZipFile(output, 'x') as archive:
        for name in sorted(data):
            info = zipfile.ZipInfo('Diva-Pulse/'+name, (2020, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if name.endswith('.command') else 0o100644) << 16
            archive.writestr(info, data[name], compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise ValueError('Échec de la relecture ZIP.')
    return {'edition': edition, 'version': data['VERSION.txt'].decode().strip(), 'build': hashes['index.html'],
            'distribution': checksum(manifest), 'zip': checksum(output.read_bytes()),
            'bytes': output.stat().st_size, 'files': len(data)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path, help='Nouveau fichier ZIP de sortie')
    parser.add_argument('--creations', action='store_true', help='Inclure seulement les six interprètes originaux.')
    args = parser.parse_args()
    print(encode(pack(args.destination, creations=args.creations)).decode(), end='')
