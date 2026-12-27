#!/usr/bin/env python3
"""Build the zero-dependency standalone game. No network request or package install."""
from pathlib import Path
from base64 import b64encode
from hashlib import sha256
import json
ROOT = Path(__file__).resolve().parent
html = (ROOT / 'src/template.html').read_text(encoding='utf-8')
version = (ROOT / 'VERSION.txt').read_text(encoding='ascii').strip()
assert len(version.split('.')) == 3 and all(n.isdigit() for n in version.split('.'))
html = html.replace('/*__BRAND_VERSION__*/', version)
for token, file in {'STAGEFLAT':'stage-flat.js','PERFORMERGEOMETRY':'performer-geometry.js','PERFORMERART':'performer-art.js','PERFORMERS':'performers.js','NOTETILES':'note-tiles.js','GESTUREPREVIEW':'gesture-preview.js','DANCECYCLE':'dance-routine.js','CAMERABOUNDS41':'camera-bounds.js','ROUTEPANEL41':'route-panel.js','MOTIONROUTE41':'motion-route.js','SHAREDMOTION41':'shared-motion.js','SOLE41':'foot-plant.js','MMDINSPECT41':'mmd-inspection.js','ALBUMCSS':'album.css','ORIGINALSCORE':'original-score.js','ALBUMSYNTH':'album-synth.js','ALBUMCHARTS':'album-charts.js','ALBUMLIVE':'album-live.js','ALBUMAPP':'album-app.js','ENSEMBLE':'ensemble.js','ISSUEHELP':'recovery-actions.js','TIMINGDESK':'calibration.js','PADHUB':'gamepad-input.js','OFFLINE':'offline.js','TAKEREPORT':'take-report.js','HUDCSS':'hud-layout.css','HUDWORK':'hud-layout.js','HUDREFERENCE':'hud-v37.js','LIVECSS':'hud-live.css','REFERENCECSS':'hud-v37.css','ROOMAUDIO':'room-audio.js','SESSIONMETER':'session-meter.js','MESHLOD':'mesh-lod.js','SCENERESOURCES':'scene-resources.js','CONCERTHOUSE':'concert-house.js','FACEMOTION':'face-motion.js','ACTINGDESK':'face-workbench.js','PHONETICCUES':'phonetic-cues.js','SEGMENTCONTACT':'segment-contact.js','REHEARSAL':'rehearsal.js','FRAMING':'stage-framing.js','MOTIONEDIT':'motion-edit.js','MOTIONDESK':'motion-desk.js','RIGMAP':'rig-map.js','HANDLES':'stage-handles.js','STAGEPATH':'stage-path.js','MOTIONCODEC':'motion-codec.js','PMMPROJECT':'pmm.js','MMDX':'directx-mesh.js','MMDPROJECT':'mmd-project.js','CHARTSOURCE':'chart-source.js','IMPORTAUDIO':'import-audio.js','BACKUPCHECK':'backup-reminder.js','STAGEPOST':'stage-post.js','MEDIAVAULT34':'media-vault.js','LIVE34':'live-feedback34.js','FEEDBACK33':'feedback33.js','DIRECTORAUDIO31':'director-audio.js','DIRECTORWORKFLOW30':'director-workflow.js','DIRECTOREDIT29':'director-edit.js','PHYSICSDRAFT28':'physics-drafts.js','PHYSICSDATA27':'physics-data.js','SECONDARY27':'secondary-physics.js','APP27':'v27-app.js','CSS27':'v27.css','MATCH26':'audio-match.js','FACEDRAFT26':'face-drafts.js','APP26':'v26-app.js','CSS26':'v26.css','FACE25':'face-core.js','BUNDLE25':'bundle-core.js','APP25':'v25-app.js','CSS25':'v25.css','SKELETON24':'skeleton.js','MOTION24':'motion-analysis.js','RELIABILITY24':'reliability.js','QUALITY23':'quality.js','SKIN23':'skinning.js','CSS':'style.css','CORE':'core.js','STAGE':'stage.js','SERVICES':'services.js','EDITOR':'editor.js','APP':'app.js','PATTERNS':'pattern-controls.js','CREATOR':'creator.js','EDITORV3':'editor-v3.js','ENHANCEMENTS':'enhancements.js','V3CSS':'v3.css','V4CORE':'live-core.js','V4APP':'live-app.js','V4CSS':'v4.css','V5CORE':'precision-core.js','V5APP':'precision-app.js','V5CSS':'v5.css','ACADEMY':'academy.js','V6CORE':'automap-core.js','V6APP':'automap-app.js','V6CSS':'v6.css','HASH':'hash-core.js','MMDCORE':'mmd-core.js','V7APP':'v7-app.js','V7CSS':'v7.css','V9CORE':'v9-core.js','V9APP':'v9-app.js','V9CSS':'v9.css','V10CORE':'v10-core.js','V10APP':'v10-app.js','V10CSS':'v10.css','MMD19':'mmd-compat.js','DIRECTOR19':'director-core.js','APP19':'director-app.js','CSS19':'director.css','AUTOSHOWCORE':'autoshow-core.js','AUTOSHOWAPP':'autoshow-app.js','AUTOSHOWCSS':'autoshow.css','MMDPACKAGE21':'mmd-package.js','MMDAUDIT21':'mmd-audit.js','MMDAPP21':'mmd-import-app.js','CSS21':'mmd-import.css','SURFACE22':'mmd-surface.js','MOTIONSYNC22':'motion-sync.js','MOTIONAPP22':'motion-sync-app.js'}.items():
    value = (ROOT / 'src' / file).read_text(encoding='utf-8')
    if file.endswith('.js'):
        value = value.replace('</script', r'<\/script')
    html = html.replace(f'/*__{token}__*/', value)
# The offline pair can be auditioned from the single HTML file. The ZIP is
# decoded only after an explicit preview or download action.
relay = ROOT / 'examples/relais/Relais.zip'
html = html.replace('/*__RELAY_PACK__*/', b64encode(relay.read_bytes()).decode('ascii'))
assert '/*__' not in html
(ROOT / 'DIVA_PULSE_JOUER.html').write_bytes(html.encode('utf-8'))
(ROOT / 'index.html').write_bytes(html.encode('utf-8'))

# Key the active offline shell by every delivered file, including the worker
# logic itself. Two releases sharing a marketing version must never mix.
def digest(data):
    return sha256(data).hexdigest()

files = ['index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png']
digests = {'./': digest(html.encode('utf-8'))}
digests.update({'./'+name: digest((ROOT/name).read_bytes()) for name in files})
worker = (ROOT / 'src/offline-worker.js').read_text(encoding='utf-8')
worker = worker.replace('/*__VERSION__*/', json.dumps(version))
worker = worker.replace('/*__DIGESTS__*/', json.dumps(digests, indent=4))
worker = worker.replace('/*__RELEASE__*/', json.dumps(digest(worker.encode('utf-8'))))
assert '/*__' not in worker
(ROOT/'sw.js').write_bytes(worker.encode('utf-8'))
print(f'Build OK: {len(html.encode()) :,} bytes — all code inline, zero CDN dependency')
