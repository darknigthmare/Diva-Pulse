#!/usr/bin/env python3
"""Build a self-contained game and its matching offline cache without network access."""
import argparse
from base64 import b64encode
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHELL = ('index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png')


def shell_source(name, creations):
    if creations and name.startswith('icons/'):
        return 'icons/creations/' + name[len('icons/'):]
    return name


def digest(data):
    return sha256(data).hexdigest()


def assemble(root=ROOT, *, creations=False, studio_models=None):
    """Return all files of a single offline shell. Do not edit the studio build on disk."""
    version = (root / 'VERSION.txt').read_text(encoding='ascii').strip()
    if len(version.split('.')) != 3 or not all(n.isdigit() for n in version.split('.')):
        raise ValueError('Version du jeu invalide.')
    html = (root / 'src/template.html').read_text(encoding='utf-8')
    html = html.replace('/*__BRAND_VERSION__*/', version)
    html = html.replace('/*__EDITION__*/', 'creations' if creations else 'studio')
    for token, file in {
        'CSS': 'style.css',
        'LIVECSS': 'hud-live.css',
        'REFERENCECSS': 'hud-v37.css',
        'HUDCSS': 'hud-layout.css',
        'ALBUMCSS': 'album.css',
        'CSS25': 'v25.css',
        'CSS26': 'v26.css',
        'CSS27': 'v27.css',
        'V3CSS': 'v3.css',
        'V4CSS': 'v4.css',
        'V5CSS': 'v5.css',
        'V6CSS': 'v6.css',
        'V7CSS': 'v7.css',
        'V9CSS': 'v9.css',
        'V10CSS': 'v10.css',
        'CSS19': 'director.css',
        'AUTOSHOWCSS': 'autoshow.css',
        'CSS21': 'mmd-import.css',
        'MATCH26': 'audio-match.js',
        'FACEDRAFT26': 'face-drafts.js',
        'PHONETICCUES': 'phonetic-cues.js',
        'VOICEWEIGHTS': 'voice-weights.js',
        'SPOKENSHAPES': 'spoken-shapes.js',
        'FACE25': 'face-core.js',
        'CORE': 'core.js',
        'PHYSICSDATA27': 'physics-data.js',
        'MMDCORE': 'mmd-core.js',
        'PATTERNS': 'pattern-controls.js',
        'CREATOR': 'creator.js',
        'V4CORE': 'live-core.js',
        'V5CORE': 'precision-core.js',
        'HASH': 'hash-core.js',
        'BUNDLE25': 'bundle-core.js',
        'V6CORE': 'automap-core.js',
        'MOTION24': 'motion-analysis.js',
        'MOTIONSYNC22': 'motion-sync.js',
        'SURFACE22': 'mmd-surface.js',
        'MMD19': 'mmd-compat.js',
        'SKELETON24': 'skeleton.js',
        'SEGMENTCONTACT': 'segment-contact.js',
        'SECONDARY27': 'secondary-physics.js',
        'PHYSICSDRAFT28': 'physics-drafts.js',
        'SKIN23': 'skinning.js',
        'STAGEPOST': 'stage-post.js',
        'MESHLOD': 'mesh-lod.js',
        'SCENERESOURCES': 'scene-resources.js',
        'CONCERTHOUSE': 'concert-house.js',
        'STAGEPATH': 'stage-path.js',
        'FRAMING': 'stage-framing.js',
        'HANDLES': 'stage-handles.js',
        'ENSEMBLE': 'ensemble.js',
        'PERFORMERGEOMETRY': 'performer-geometry.js',
        'PERFORMERART': 'performer-art.js',
        'PERFORMERS': 'performers.js',
        'STAGEFLAT': 'stage-flat.js',
        'STUDIOSCULPT': 'studio-geometry.js',
        'STUDIOROSTER': 'studio-roster.js',
        'STUDIOMODELS': 'studio-models.js',
        'STAGELAYOUT': 'stage-layout.js',
        'TEXTUREQUALITY': 'texture-quality.js',
        'THREERUNTIME': '../vendor/three-runtime.js',
        'THREESTAGE': 'three-stage.js',
        'STAGEWORLDS': 'stage-worlds.js',
        'STAGEDIRECTION': 'stage-direction.js',
        'STAGEHORIZON': 'stage-horizon.js',
        'STAGE': 'stage.js',
        'AUDIOTRANSPORT': 'audio-transport.js',
        'APPEXTENSIONS': 'app-extensions.js',
        'SERVICES': 'services.js',
        'EDITOR': 'editor.js',
        'EDITORV3': 'editor-v3.js',
        'ENHANCEMENTS': 'enhancements.js',
        'CHARTSOURCE': 'chart-source.js',
        'OFFLINE': 'offline.js',
        'V4APP': 'live-app.js',
        'V5APP': 'precision-app.js',
        'ACADEMY': 'academy.js',
        'IMPORTAUDIO': 'import-audio.js',
        'V6APP': 'automap-app.js',
        'V7APP': 'v7-app.js',
        'V9CORE': 'v9-core.js',
        'V10CORE': 'v10-core.js',
        'DIRECTOR19': 'director-core.js',
        'DIRECTOREDIT29': 'director-edit.js',
        'DIRECTORWORKFLOW30': 'director-workflow.js',
        'V9APP': 'v9-app.js',
        'V10APP': 'v10-app.js',
        'DIRECTORAUDIO31': 'director-audio.js',
        'APP19': 'director-app.js',
        'AUTOSHOWCORE': 'autoshow-core.js',
        'REHEARSAL': 'rehearsal.js',
        'AUTOSHOWAPP': 'autoshow-app.js',
        'MOTIONCODEC': 'motion-codec.js',
        'PMMPROJECT': 'pmm.js',
        'MMDX': 'directx-mesh.js',
        'RIGMAP': 'rig-map.js',
        'MMDPROJECT': 'mmd-project.js',
        'PADHUB': 'gamepad-input.js',
        'TIMINGDESK': 'calibration.js',
        'GESTUREPREVIEW': 'gesture-preview.js',
        'DANCECYCLE': 'dance-routine.js',
        'MMDPACKAGE21': 'mmd-package.js',
        'MMDAUDIT21': 'mmd-audit.js',
        'CAMERABOUNDS41': 'camera-bounds.js',
        'MOTIONROUTE41': 'motion-route.js',
        'MOTIONEDIT': 'motion-edit.js',
        'SOLE41': 'foot-plant.js',
        'ROUTEPANEL41': 'route-panel.js',
        'MOTIONDESK': 'motion-desk.js',
        'MMDINSPECT41': 'mmd-inspection.js',
        'MMDMATERIALS': 'mmd-materials.js',
        'SHAREDMOTION41': 'shared-motion.js',
        'MMDAPP21': 'mmd-import-app.js',
        'MOTIONAPP22': 'motion-sync-app.js',
        'QUALITY23': 'quality.js',
        'RELIABILITY24': 'reliability.js',
        'BACKUPCHECK': 'backup-reminder.js',
        'FACEMOTION': 'face-motion.js',
        'ACTINGDESK': 'face-workbench.js',
        'APP25': 'v25-app.js',
        'APP26': 'v26-app.js',
        'APP27': 'v27-app.js',
        'ROOMAUDIO': 'room-audio.js',
        'FEEDBACK33': 'feedback33.js',
        'MEDIAVAULT34': 'media-vault.js',
        'TAKEREPORT': 'take-report.js',
        'HUDWORK': 'hud-layout.js',
        'HUDREFERENCE': 'hud-v37.js',
        'LIVE34': 'live-feedback34.js',
        'SESSIONMETER': 'session-meter.js',
        'ISSUEHELP': 'recovery-actions.js',
        'ORIGINALSCORE': 'original-score.js',
        'ALBUMSYNTH': 'album-synth.js',
        'ALBUMCHARTS': 'album-charts.js',
        'ALBUMLIVE': 'album-live.js',
        'ALBUMAPP': 'album-app.js',
        'NOTETILES': 'note-tiles.js',
        'VENUEDESK': 'venue-desk.js',
        'SONGTRANSACTIONS': 'song-transactions.js',
        'APP': 'app.js',
    }.items():
        marker = f'/*__{token}__*/'
        if html.count(marker) != 1:
            raise ValueError(f'Emplacement absent ou dupliqué pour {file}.')
        if creations and file == 'studio-roster.js':
            value = ''
        else:
            value = (root / 'src' / file).read_text(encoding='utf-8')
            if file == 'studio-models.js' and studio_models is not None:
                if creations:
                    raise ValueError('Le catalogue de personnages est réservé au Studio.')
                from tools.build_studio_pack import catalogue
                value = value.replace('root.PulseStudioModelData = null;',
                    'root.PulseStudioModelData = '+json.dumps(catalogue(studio_models), ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')+';')
            if file.endswith('.js'):
                value = value.replace('</script', r'<\/script')
        html = html.replace(marker, value)
    data = {name: (root / shell_source(name, creations)).read_bytes() for name in SHELL[1:]}
    if html.count('/*__APP_ICON__*/') != 1:
        raise ValueError('Emplacement de l’icône invalide.')
    html = html.replace('/*__APP_ICON__*/', b64encode(data['icons/icon-192.png']).decode('ascii'))
    # The independent choreography is decoded only on explicit request.
    relay = root / 'examples/relais/Relais.zip'
    html = html.replace('/*__RELAY_PACK__*/', b64encode(relay.read_bytes()).decode('ascii'))
    if '/*__' in html:
        raise ValueError('Un module du jeu est resté vide.')
    if creations:
        html = html.replace('<title>DIVA PULSE — ', '<title>DIVA PULSE — Créations · ', 1)
        manifest = json.loads(data['manifest.webmanifest'])
        manifest.update(name=f'DIVA PULSE — Créations V{version.split(".")[0]}',
                        short_name='Pulse Créations')
        for icon in manifest['icons']:
            icon['purpose'] = 'any maskable'
        data['manifest.webmanifest'] = (json.dumps(manifest, indent=2, ensure_ascii=False)+'\n').encode()
    data['index.html'] = data['DIVA_PULSE_JOUER.html'] = html.encode('utf-8')
    # The scope, all delivered bytes and the worker itself identify a cache.
    digests = {'./': digest(data['index.html'])}
    digests.update({'./'+name: digest(data[name]) for name in SHELL})
    worker = (root / 'src/offline-worker.js').read_text(encoding='utf-8')
    worker = worker.replace('/*__VERSION__*/', json.dumps(version))
    worker = worker.replace('/*__DIGESTS__*/', json.dumps(digests, indent=4))
    worker = worker.replace('/*__RELEASE__*/', json.dumps(digest(worker.encode('utf-8'))))
    if '/*__' in worker:
        raise ValueError('Cache hors ligne incomplet.')
    data['sw.js'] = worker.encode('utf-8')
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--creations', type=Path, metavar='DOSSIER',
                        help='Créer un dossier distinct pour les six interprètes de Diva Pulse.')
    parser.add_argument('--studio-models', type=Path, metavar='DOSSIER', help='Catalogue local de modèles et notices.')
    parser.add_argument('--output', type=Path, metavar='DOSSIER', help='Dossier distinct de livraison Studio.')
    options = parser.parse_args()
    if options.studio_models and (not options.output or options.creations):
        parser.error('--studio-models exige --output et ne se combine pas avec --creations.')
    standalone = options.creations is not None
    data = assemble(creations=standalone, studio_models=options.studio_models)
    directory = options.creations if standalone else options.output or ROOT
    standalone = standalone or options.output is not None
    if standalone:
        directory.mkdir(parents=True, exist_ok=False)
    for name in (data if standalone else ('index.html', 'DIVA_PULSE_JOUER.html', 'sw.js')):
        output = directory/name
        output.parent.mkdir(exist_ok=True, parents=True)
        output.write_bytes(data[name])
    print(f"Build OK: {len(data['index.html']):,} bytes — all code inline, zero CDN dependency")


if __name__ == '__main__':
    main()
