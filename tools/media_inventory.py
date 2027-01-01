#!/usr/bin/env python3
"""PUB-05. Generate and check the provenance of the shipped media and test fixtures."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import re
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
REPORT = 'docs/validation/medias.json'
REFERENCE = 'ea1c815af3d90c9640e043f7765bce2d3aecc1f5'
DECLARED = 'Diva Pulse'
PROJECT = 'Aucune licence générale de redistribution précisée dans le dépôt.'
USAGE = 'Utilisation dans ce projet. Obtenir les autorisations nécessaires avant une diffusion indépendante.'
QA = 'Diagnostic dans le projet. Hors des deux distributions de jeu.'
BOTH = ['studio', 'creations']
CC0_URL = 'https://creativecommons.org/publicdomain/zero/1.0/'
PACKS = {
    'examples/orbite/Orbite.zip': 'tools/orbit_pack.py',
    'examples/couture/Defile.zip': 'tools/couture.py',
    'examples/lumi/Lumi.zip': 'tools/lumi.py',
    'examples/relais/Relais.zip': 'tools/relay.py',
}
ROOTS = ('icons', 'examples', 'tests/assets', 'tests/fixtures')
# A procedural entry identifies its generating source, not a particular
# recording or image rendered at an unspecified time and sample rate.
SOURCES = [
    ('Instruments des démos et cinq partitions par titre',
     ['NEON PROMISE', 'GLASS ORBIT', 'SAKURA VOLTAGE'], ['core.js']),
    ('Exercices rythmiques et instrumental de l’Académie',
     ['Trouver la pulsation', 'Les quatre symboles', 'Les accords', 'Tenir le HOLD',
      'Slides et chaînes', 'Premier concert'], ['academy.js']),
    ('Cartes de nuit · partitions, voix instrumentale, clip et synthèse',
     ['Dernier quai', 'Parhélie', 'Verre filé'],
     ['original-score.js', 'album-synth.js', 'album-charts.js', 'album-live.js']),
    ('Interprètes · corps, imprimés et expressions', ['Soléa', 'Onde', 'Corail'],
     ['performer-geometry.js', 'performer-art.js', 'performers.js', 'stage-flat.js']),
    ('Automates · armature, textures et affichage', ['Ambra', 'Prisme', 'Silex'],
     ['ensemble.js', 'stage-flat.js']),
    ('Scènes, accessoires, public, projecteurs et traitements de lumière',
     ['Neon Arena', 'Midnight City', 'Sakura Garden', 'Glass Orbit', 'Foundry', 'Cathedral', 'Abyss', 'Greenhouse', 'Lagune', 'Braise', 'Aurore'],
     ['stage.js', 'stage-layout.js', 'stage-worlds.js', 'stage-direction.js', 'stage-horizon.js', 'stage-flat.js', 'concert-house.js', 'stage-post.js', 'three-stage.js', 'texture-quality.js']),
    ('Mouvements, formations et expressions', ['Auto Show', 'Gestes de scène', 'Visèmes'],
     ['dance-routine.js', 'autoshow-core.js', 'face-core.js', 'face-motion.js']),
    ('Effets sonores de jeu et acoustique',
     ['Impacts', 'Foule', 'Résultats', 'Réverbérations de salles', 'Calibration', 'Métronome'],
     ['feedback33.js', 'audio-transport.js', 'precision-app.js',
      'calibration.js', 'room-audio.js']),
    ('Repères visuels en jeu et effets de jugement',
     ['Symboles et trajectoires', 'HOLD', 'Étincelles', 'HUD V37', 'Mise en page et palettes'],
     ['app.js', 'feedback33.js', 'live-feedback34.js', 'note-tiles.js', 'hud-layout.js',
      'hud-layout.css', 'hud-v37.js', 'hud-v37.css']),
]
NOTICES = {
    'v5': 'LIRE_EN_PREMIER.md',
    'v6': 'LIRE_AVANT_IMPORT.md',
    'v19': 'LIRE.md',
    'v21': 'README.md',
    'v22': 'README.md',
    'v25': 'README.md',
    'v26': 'README.md',
    'v27': 'LIRE.txt',
}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def fingerprint(data):
    return {'bytes': len(data), 'sha256': sha256(data).hexdigest()}


def origin(source, author=DECLARED, license=PROJECT, use=USAGE):
    return dict(author=author, source=source, license=license, use=use)


def historical(root):
    records = {}
    for line in (root/'SHA256SUMS.txt').read_text(encoding='utf-8').splitlines():
        checksum, _, name = line.partition('  ')
        if not name.startswith(('examples/', 'icons/', 'tests/assets/')):
            continue
        require(name not in records, 'Référence répétée '+name)
        source = f'{REFERENCE} / {name}'
        source_type = 'diagnostic V37'
        author = 'Dépôt Diva-Pulse fourni. Auteur individuel non documenté.'
        use = QA
        license = PROJECT
        if name.startswith('icons/'):
            source_type = 'icône PWA'
            use = USAGE
        if name.startswith('examples/'):
            sub = name.split('/')[1]
            note = NOTICES.get(sub)
            if note:
                source += f' · examples/{sub}/{note}'
                author = 'Diva Pulse, selon le dossier de diagnostic'
            elif '/' not in name[9:]:
                source += ' · examples/LIRE_LES_EXEMPLES.md'
            if sub == 'v19':
                license = 'Utilisation, modification et redistribution de ces diagnostics avec le projet, selon LIRE.md.'
            if sub == 'CLIP_CONTROLE.mp4':
                source_type = 'mire testsrc2 de FFmpeg'
        data = (root/name).read_bytes()
        if name == 'examples/LIRE_LES_EXEMPLES.md':
            # Relais added a new section after the original guide. Preserve
            # the previous bytes and record the full file in the new report.
            data, marker, extra = data.partition(b'\n## Relais\n')
            require(marker and b'relais/Relais.zip' in extra, 'Guide de Relais manquant')
            source += ' · section Relais ajoutée dans cette branche'
            source_type = 'guide de diagnostic enrichi'
        require(fingerprint(data)['sha256'] == checksum, 'Fichier historique modifié '+name)
        records[name] = dict(kind=source_type, **origin(source, author, license, use))
    require(len(records)==96, 'Manifeste historique incomplet.')
    return records


def validate_pack(source, data, generator):
    meta = json.loads(data['ORIGINE.json'])
    require(meta['generator'] == generator and meta['producer'] == DECLARED
            and meta['license']=='CC0-1.0' and meta['licenseURL']==CC0_URL,
            'Provenance inattendue '+source)
    require(set(data) == set(meta['files']) | {'ORIGINE.json'}, 'Contenu non déclaré '+source)
    for name, info in meta['files'].items():
        require(info == fingerprint(data[name]), f'Empreinte invalide {source} / {name}')
    return dict(kind='exemple original MMD', title=meta['title'],
                **origin(generator+' · '+source, meta['producer'], meta['license'],
                         'Réutilisation des créations du pack selon '+CC0_URL))


def original_cast(root, generators):
    """Match the selectable actors to the exact producers shipped in Créations."""
    sources = {item['path']:item['sha256'] for generator in generators
               if 'creations' in generator['editions'] for item in generator['source']}
    roles = {}
    for script, test, skin, model, ids in (
        ('performers', 'performers', 'performer-art', 'performer-geometry', ['solea', 'onde', 'corail']),
        ('ensemble', 'ensemble', 'ensemble', 'ensemble', ['ambra', 'prisme', 'silex']),
    ):
        rig = f'src/{script}.js'
        roster = re.findall(r"\bid:\s*'(\w+)',\s*name:\s*'([^']+)',\s*full:\s*'([^']+)'",
                            (root/rig).read_text('utf-8'))
        require([slot for slot, _, _ in roster] == ids, 'Distribution à revoir '+rig)
        proof = [f'tests/{test}.py', 'tests/flat_cast.py', 'tests/edition.py']
        require(all((root/f).is_file() for f in proof), 'Protocole manquant '+rig)
        for key, name, title in roster:
            paths = dict(model=f'src/{model}.js', albedo=f'src/{skin}.js', rig=rig,
                         choreography='src/dance-routine.js', animation='src/stage.js',
                         fallback='src/stage-flat.js')
            roles[key] = dict(name=name, role=title, checks=proof, editions=BOTH,
                **origin({k:dict(path=n, sha256=sources[n]) for k,n in paths.items()},
                         use='Interprète original construit dans le jeu. Aucun modèle importé requis.'))
    return roles


def runtime_libraries(root):
    """Keep third-party code provenance separate from media and original generators."""
    manifest_path = 'vendor/three-source.json'
    manifest = (root/manifest_path).read_bytes()
    record = json.loads(manifest)
    package = json.loads((root/'package.json').read_bytes())
    lock = json.loads((root/'package-lock.json').read_bytes())
    dependency = lock.get('packages', {}).get('node_modules/three', {})
    require(record.get('name') == 'Three.js' and record.get('license') == 'MIT',
            'Bibliothèque de rendu non identifiée.')
    version, commit = record.get('version'), record.get('commit')
    require(isinstance(version, str) and re.fullmatch(r'\d+\.\d+\.\d+', version)
            and package.get('dependencies', {}).get('three') == version
            and dependency.get('version') == version and dependency.get('license') == 'MIT',
            'Version Three.js différente entre le manifeste et les dépendances figées.')
    require(isinstance(commit, str) and re.fullmatch(r'[0-9a-f]{40}', commit)
            and record.get('source') == 'https://github.com/mrdoob/three.js/tree/'+commit,
            'Révision source Three.js non figée.')
    require(record.get('npmIntegrity') and record['npmIntegrity'] == dependency.get('integrity'),
            'Intégrité npm Three.js différente du verrou.')
    require(record.get('runtime') == 'vendor/three-runtime.js'
            and record.get('licenseFile') == 'vendor/THREE-LICENSE.txt'
            and record.get('builder') == 'tools/build_three.mjs' and record.get('use'),
            'Fichiers de bibliothèque Three.js à revoir.')
    runtime = (root/record['runtime']).read_bytes()
    license_bytes = (root/record['licenseFile']).read_bytes()
    require(fingerprint(runtime)['sha256'] == record.get('runtimeSha256'),
            'Empreinte du bundle Three.js différente du manifeste.')
    require(b'Copyright' in license_bytes and b'three.js authors' in license_bytes
            and b'Permission is hereby granted, free of charge' in license_bytes
            and b'THE SOFTWARE IS PROVIDED "AS IS"' in license_bytes
            and license_bytes.strip() in runtime,
            'Notice MIT Three.js absente ou incomplète dans le bundle autonome.')
    files = dict(metadata=manifest_path, runtime=record['runtime'],
                 licenseFile=record['licenseFile'], builder=record['builder'],
                 entry='vendor/three-entry.mjs')
    return {'three': dict(name=record['name'], version=version, author='Three.js authors',
                         license=record['license'], source=record['source'], commit=commit,
                         npmIntegrity=record['npmIntegrity'], editions=BOTH, use=record['use'],
                         **{key:dict(path=name, **fingerprint((root/name).read_bytes()))
                            for key, name in files.items()})}


def catalog(root=ROOT):
    from build import SHELL, shell_source
    records = historical(root)
    icons = [name for name in SHELL if name.startswith('icons/')]
    for name in icons:
        records[shell_source(name, True)] = dict(kind='Icône originale de Créations', destination=name,
            **origin('tools/creation_icon.cjs', use='Jeu, PWA et guides de l’édition Créations.'))
    members = {}
    for archive, generator in PACKS.items():
        with ZipFile(root/archive) as bundle:
            entries = bundle.infolist()
            require(all(info.file_size <= 8_000_000 for info in entries)
                    and sum(info.file_size for info in entries) <= 16_000_000,
                    'Volume de démonstration inattendu '+archive)
            contents = {Path(m.filename).name: bundle.read(m) for m in entries}
            require(len(contents) == len(entries), 'Entrée ambiguë '+archive)
            meta = validate_pack(archive, contents, generator)
            records[archive] = meta
            for m in entries:
                name = Path(m.filename).name
                value = contents[name]
                members[f'{archive}!{m.filename}'] = dict(**fingerprint(value), **meta)
                path = (Path(archive).parent/name).as_posix()
                if (root/path).is_file():
                    require(value == (root/path).read_bytes(), 'Archive et extrait différents '+path)
                    records[path] = meta
    torsion = Path('examples/torsion')
    torsion_files = {p.name:p.read_bytes() for p in (root/torsion).iterdir() if p.is_file()}
    info = validate_pack('examples/torsion/ORIGINE.json', torsion_files, 'tools/torsion.py')
    for name in torsion_files:
        records[(torsion/name).as_posix()] = info
    for name in ['Mila.txt', 'Mila.pulseface.json']:
        records['examples/lumi/'+name] = dict(kind='réplique et visèmes alignés',
            **origin('tools/lumi.py · alignement de la réplique de Lumi'))
    # The unlabelled V21 diagnostic ZIPs include intentionally invalid input.
    for archive in (root/'examples/v21').glob('*.zip'):
        relative = archive.relative_to(root).as_posix()
        with ZipFile(archive) as z:
            for m in z.infolist():
                members[f'{relative}!{m.filename}'] = dict(**fingerprint(z.read(m)), **records[relative])
    base = 'tests/fixtures/versions/'
    manifest = base+'origin.json'
    records[manifest] = dict(kind='relevé technique', **origin('tests/archive_matrix.py', use=QA))
    for rev in json.loads((root/manifest).read_text(encoding='utf-8')):
        name = base+rev['pack']
        require(sha256((root/name).read_bytes()).hexdigest()==rev['sha256'],
                'Archive de test modifiée '+name)
        require(all('examples/'+m in records for m in rev['media']), 'Source de mire inconnue '+name)
        records[name] = dict(kind='mire de migration V'+str(rev['profile']),
                             **origin(f"{manifest} · export V{rev['exporter']}", use=QA))
    records['tests/fixtures/rules-contract-v1.json'] = dict(kind='contrat de règles',
        **origin('tests/rules-contract.test.cjs', use=QA))
    files = {f.relative_to(root).as_posix() for parent in ROOTS
             for f in (root/parent).rglob('*') if f.is_file()}
    require(files == set(records), f'Fiches manquantes ou orphelines {sorted(files ^ set(records))}')
    content = (root/'src/template.html').read_text(encoding='utf-8')
    require(re.findall(r'data:(?:audio|image|video)/[^\s"]+', content) == ['data:image/png;base64,/*__APP_ICON__*/'],
            'Icône embarquée ou média intégré non documenté.')
    from installer import FILES
    delivered = {name for name in FILES if name.startswith(('icons/','examples/'))}
    require(delivered <= files, 'Média livré sans fiche')
    editions = {name: BOTH for name in delivered}
    for name in icons:
        editions[name] = ['studio']
        editions[shell_source(name, True)] = ['creations']
    external = {name:dict(editions=editions.get(name, []), **records[name],
                          **fingerprint((root/name).read_bytes()))
                for name in sorted(files)}
    for key, entry in members.items():
        entry['editions'] = BOTH if key.split('!')[0] in delivered else []
    generators = []
    for group, items, names in SOURCES:
        names = ['src/'+f for f in names]
        generators.append(dict(kind=group, items=items, editions=BOTH,
            **origin([dict(path=n, **fingerprint((root/n).read_bytes())) for n in names])))
    voice = ['src/voice-weights.js', 'src/spoken-shapes.js']
    notice = (root/voice[0]).read_text(encoding='utf-8')
    require(all(line in notice for line in ('Carnegie Mellon University', 'AN4 License Terms',
            'THIS SOFTWARE IS PROVIDED', 'OF THIS SOFTWARE, EVEN IF ADVISED', 'b567d132f43304e70a2b2eca6077f22255311812')),
            'Notice du corpus de parole manquante.')
    generators.append(dict(kind='Propositions de bouche sur voix parlée isolée',
        items=['Cinq voyelles', 'Cinq groupes de consonnes'], editions=BOTH,
        corpus='https://github.com/cmusphinx/an4/tree/b567d132f43304e70a2b2eca6077f22255311812',
        **origin([dict(path=n, **fingerprint((root/n).read_bytes())) for n in voice],
                 author='Diva Pulse, apprentissage sur AN4 de Carnegie Mellon University',
                 license='Conditions AN4 et clause de non-garantie reproduites avec les coefficients.',
                 use='Propositions locales. Aucun enregistrement ni texte du corpus dans le jeu.')))
    series = 'src/studio-roster.js'
    generators.append(dict(kind='Silhouettes V37 conservées dans le studio',
        items=re.findall(r"\bid: '([a-z]+)'", (root/series).read_text(encoding='utf-8')),
        editions=['studio'],
        **origin([dict(path=series, **fingerprint((root/series).read_bytes()))],
                 author='Code et références préexistants dans le projet fourni '+REFERENCE,
                 license='Droits sur les personnages, noms et signes distinctifs non établis ici.',
                 use='Étude de compatibilité dans le studio. Exclu de l’édition Créations.')))
    return dict(schema=1, reference=REFERENCE, files=external, members=dict(sorted(members.items())),
                characters=original_cast(root, generators), generators=generators,
                runtimeLibraries=runtime_libraries(root))


def encoded(data):
    return (json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True)+'\n').encode()


def verify(root=ROOT, *, write=False):
    data = catalog(root)
    proof = encoded(data)
    if write:
        (root/REPORT).write_bytes(proof)
    require(proof == (root/REPORT).read_bytes(),
            'Inventaire à vérifier. Relire les sources avant de relancer tools/media_inventory.py --write.')
    return data


if __name__ == '__main__':
    import sys
    sys.path.insert(0,str(ROOT))
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write',action='store_true',help='Recalculer les empreintes des producteurs déclarés.')
    summary = verify(write=parser.parse_args().write)
    print('Inventaire conforme', {k:len(summary[k]) for k in ('files','members','generators')})
