#!/usr/bin/env python3
"""Build a reproducible, portable ZIP containing only the maintained distribution files."""
import argparse
from pathlib import Path
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from installer import FILES, MANIFEST, checksum, encode, safe_path


def pack(output, source=ROOT):
    data = {}
    for name in FILES:
        path = 'docs/INSTALLATION.md' if name == 'LISEZ-MOI.md' else name
        data[name] = safe_path(source, path).read_bytes()
    if data['index.html'] != data['DIVA_PULSE_JOUER.html']:
        raise ValueError('Les deux fichiers autonomes diffèrent. Relancer build.py.')
    hashes = {name: checksum(value) for name, value in data.items()}
    for name in ('index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'):
        if hashes[name].encode() not in data['sw.js']:
            raise ValueError(f'Cache obsolète pour {name}. Relancer build.py.')
    manifest = encode({'schema': 1, 'format': 'DIVA-PULSE-DESKTOP',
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
    return {'version': data['VERSION.txt'].decode().strip(), 'build': hashes['index.html'],
            'distribution': checksum(manifest), 'zip': checksum(output.read_bytes()),
            'bytes': output.stat().st_size, 'files': len(data)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path, help='Nouveau fichier ZIP de sortie')
    args = parser.parse_args()
    print(encode(pack(args.destination)).decode(), end='')
