#!/usr/bin/env python3
"""Build a reproducible, portable ZIP containing only the maintained distribution files."""
import argparse
import json
from pathlib import Path
import posixpath
import re
from urllib.parse import quote, unquote
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from installer import FILES, MANIFEST, SCHEMA, checksum, encode, safe_path
from build import assemble
from tools.media_inventory import REPORT, encoded, verify as verify_media


SOURCE = 'https://github.com/darknigthmare/Diva-Pulse'
BRANCH = 'feat/eclairage-scene-feedback'
MARKDOWN_LINK = re.compile(r'\]\(([^\s()]+)\)')


def guide(raw, name, revision):
    """Keep local links portable. Only developer references leave the ZIP."""
    def link(match):
        url = match.group(1)
        if url.startswith(('https://', 'http://', '#')):
            return match.group()
        path, sep, fragment = url.partition('#')
        parent = 'docs' if name == 'LISEZ-MOI.md' else posixpath.dirname(name)
        target = posixpath.normpath(posixpath.join(parent, unquote(path)))
        if target in FILES or any(f.startswith(target.rstrip('/')+'/') for f in FILES):
            relative = posixpath.relpath(target, posixpath.dirname(name) or '.')
            return f']({quote(relative)}{sep}{fragment})'
        if (target.startswith(('/', '..')) or '\\' in target or ':' in target
                or not (ROOT/target).is_file()):
            raise ValueError(f'Lien de guide invalide {name} → {url}.')
        return f']({SOURCE}/blob/{revision}/{quote(target)}{sep}{fragment})'
    return MARKDOWN_LINK.sub(link, raw.decode()).encode()


def distribution_index(data, source, edition):
    # The repository proof also describes test inputs. Deliver only the
    # entries belonging to the selected game, with the same exact hashes.
    inventory = json.loads(data[REPORT])
    if Path(source).resolve() == ROOT:
        verify_media(source)
    for section in ('files', 'members'):
        entries = {}
        for name, record in inventory[section].items():
            if edition not in record['editions']:
                continue
            target = record.get('destination', name)
            if target in entries:
                raise ValueError('Média en double '+target)
            entries[target] = record
        inventory[section] = entries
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
    artwork = {record['path']:record['sha256'] for group in inventory['generators']
               for record in group['source']}
    for role in inventory['characters'].values():
        if any(artwork.get(record['path'])!=record['sha256'] for record in role['source'].values()):
            raise ValueError(f"Distribution à vérifier ({role['name']}).")
    inventory['edition'] = edition
    inventory['standalone'] = checksum(data['index.html'])
    return encoded(inventory)


def pack(output, source=ROOT, *, creations=False, revision=BRANCH, studio_models=None):
    if revision != BRANCH and not re.fullmatch('[a-f0-9]{40}', revision):
        raise ValueError('Identifiant de révision invalide.')
    if creations and studio_models is not None:
        raise ValueError('Les modèles d’auteurs sont réservés au Studio.')
    author_models=None
    if studio_models is not None:
        from tools.build_studio_pack import catalogue
        author_models=catalogue(studio_models)
        if any(m['redistributionProhibited'] for m in author_models['models']):
            raise ValueError('Ce catalogue contient un modèle dont la redistribution est interdite. Utiliser uniquement une édition locale, sans paquet de distribution.')
    data = assemble(source, creations=creations, studio_models=studio_models) if creations or studio_models is not None else {}
    for name in FILES:
        if name in data:
            continue
        path = 'docs/INSTALLATION.md' if name == 'LISEZ-MOI.md' else name
        payload = safe_path(source, path).read_bytes()
        data[name] = guide(payload, name, revision) if name.endswith('.md') else payload
    if data['index.html'] != data['DIVA_PULSE_JOUER.html']:
        raise ValueError('Les deux fichiers autonomes diffèrent. Relancer build.py.')
    supplements = {}
    if studio_models is not None:
        public=[]
        for model in author_models['models']:
            record = {k:v for k,v in model.items() if k!='files'}
            record['files'] = [{k:v for k,v in f.items() if k!='data'} for f in model['files']]
            public.append(record)
            for f in model['files']:
                if f['name']==model['notice'] or Path(f['name']).suffix.lower() in {'.txt','.md'}:
                    import base64
                    supplements['Notices-modeles/'+model['id']+'/'+f['name']]=base64.b64decode(f['data'])
        supplements['Notices-modeles/SOURCES.json']=encode({'revision':author_models['revision'],'models':public})
    edition = 'creations' if creations else 'studio'
    data[REPORT] = distribution_index(data, source, edition)
    if studio_models is not None:
        inventory=json.loads(data[REPORT])
        inventory['authorModels']={'revision':author_models['revision'],'models':public}
        inventory['charactersRole']='Repli procédural. Le catalogue authorModels assure la présentation des personnages du Studio.'
        data[REPORT]=encoded(inventory)
    hashes = {name: checksum(value) for name, value in data.items()}
    for name in ('index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'):
        if hashes[name].encode() not in data['sw.js']:
            raise ValueError(f'Cache obsolète pour {name}. Relancer build.py.')
    if f'data-edition="{edition}"'.encode() not in data['index.html']:
        raise ValueError('Le jeu et l’édition de la distribution diffèrent.')
    manifest = encode({'schema': SCHEMA, 'format': 'DIVA-PULSE-DESKTOP', 'edition': edition,
                       'version': data['VERSION.txt'].decode().strip(), 'files': hashes})
    data[MANIFEST] = manifest
    output = Path(output)
    output.parent.mkdir(exist_ok=True, parents=True)
    with zipfile.ZipFile(output, 'x') as archive:
        # Author notices accompany the portable ZIP. The installed HTML also
        # carries them, while the managed file manifest keeps its closed schema.
        members = {'Diva-Pulse/'+name:value for name,value in data.items()}
        members.update(supplements)
        for name in sorted(members):
            info = zipfile.ZipInfo(name, (2020, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = (0o100755 if name.endswith('.command') else 0o100644) << 16
            archive.writestr(info, members[name], compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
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
    parser.add_argument('--revision', default=BRANCH, help='SHA complet pour les liens vers le code source.')
    parser.add_argument('--studio-models', type=Path, help='Catalogue local de modèles et notices pour le Studio.')
    args = parser.parse_args()
    print(encode(pack(args.destination, creations=args.creations, revision=args.revision, studio_models=args.studio_models)).decode(), end='')
