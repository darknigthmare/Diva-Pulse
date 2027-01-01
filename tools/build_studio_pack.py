"""Assemble verified local PMX/PMD model folders, textures and author notices."""
import argparse
import base64
import hashlib
import json
import re
from pathlib import Path, PurePosixPath

ALLOWED = {'.pmx', '.pmd', '.png', '.jpg', '.jpeg', '.bmp', '.tga', '.spa', '.sph', '.txt', '.md'}
CHARACTERS = {'miku', 'rin', 'len', 'luka', 'kaito', 'meiko', 'gumi', 'calne-ca', 'hagane-miku'}


def catalogue(directory):
    models = []
    seen = set()
    total = 0
    for source in sorted(Path(directory).glob('*/SOURCE.json')):
        info = json.loads(source.read_text())
        identity = info.get('id')
        character=info.get('character',identity)
        if (not isinstance(identity,str) or not re.fullmatch('[a-z][a-z0-9-]{0,62}',identity)
                or character not in CHARACTERS or identity in seen):
            raise ValueError('Identité du modèle inconnue ou dupliquée.')
        seen.add(identity)
        for field in ('name', 'author', 'notice', 'terms', 'source', 'revision', 'variant'):
            if not isinstance(info.get(field), str) or not info[field].strip():
                raise ValueError('Métadonnée manquante '+field)
        rows = []
        names = set()
        for record in info['files']:
            name = record['name']
            p = PurePosixPath(name)
            if p.is_absolute() or p.as_posix()!=name or '..' in p.parts or '\\' in name or p.suffix.lower() not in ALLOWED:
                raise ValueError('Nom de fichier de modèle invalide.')
            if name.casefold() in names:
                raise ValueError('Chemin de modèle ambigu.')
            names.add(name.casefold())
            path = source.parent.joinpath(*p.parts)
            if path.is_symlink() or not path.resolve().is_relative_to(source.parent.resolve()):
                raise ValueError('Source du modèle hors du dossier.')
            data = path.read_bytes()
            digest = hashlib.sha256(data).hexdigest()
            if len(data) != record['bytes'] or digest != record['sha256']:
                raise ValueError('Source de modèle modifiée '+name)
            total += len(data)
            if total > 180*1024*1024:
                raise ValueError('Les modèles dépassent 180 Mo.')
            rows.append(dict(name=name, bytes=len(data), sha256=digest,
                             data=base64.b64encode(data).decode('ascii')))
        meshes = [r['name'] for r in rows if Path(r['name']).suffix.lower() in {'.pmx', '.pmd'}]
        if len(meshes) != 1 or info['notice'] not in {r['name'] for r in rows}:
            raise ValueError('Un modèle et sa notice originale sont requis par dossier.')
        model = {k: info[k] for k in ('id', 'name', 'author', 'notice', 'terms', 'source', 'revision', 'variant')}
        accent=info.get('accent','#9de7dc')
        if not isinstance(accent,str) or not re.fullmatch('#[0-9a-fA-F]{6}',accent):
            raise ValueError('Couleur du personnage invalide.')
        model.update(character=character,accent=accent)
        prohibited=info.get('redistributionProhibited',False)
        if type(prohibited) is not bool:
            raise ValueError('Condition de redistribution invalide.')
        model['redistributionProhibited']=prohibited
        ignored = info.get('fitBounds', {}).get('ignoredMaterials', [])
        if not isinstance(ignored, list) or len(ignored) > 32 or any(not isinstance(n, str) for n in ignored):
            raise ValueError('Surfaces exclues du cadrage invalides.')
        model.update(ignoreBoundsMaterials=ignored, noticeOriginal=info.get('noticeOriginal', True))
        model.update(model=meshes[0], files=rows)
        models.append(model)
    if not models:
        raise ValueError('Aucun SOURCE.json de modèle trouvé.')
    raw = json.dumps(models, ensure_ascii=False, separators=(',', ':'))
    return dict(version=1, revision=hashlib.sha256(raw.encode()).hexdigest(), models=models)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--input', required=True, type=Path)
    p.add_argument('--output', required=True, type=Path)
    args = p.parse_args()
    data = catalogue(args.input)
    with args.output.open('x') as out:
        json.dump(data, out, ensure_ascii=False, separators=(',', ':'))
    print(len(data['models']), 'modèle(s) et notices vérifiés')
