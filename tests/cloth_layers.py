"""GPU readback for two animated, interleaved PMX 2.1 layers."""
import os
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
fixture = subprocess.check_output(
    ['node', 'tests/cloth_layers.cjs', '--fixture'], cwd=ROOT, text=True).strip()
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
        args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.set_content('<canvas style="width:480px;height:270px"></canvas>')
    for module in ('core', 'skinning', 'skeleton', 'physics-data', 'segment-contact', 'secondary-physics',
                   'mmd-core', 'mmd-surface', 'mmd-compat', 'stage-path', 'scene-resources', 'stage-framing',
                   'rig-map', 'camera-bounds', 'director-core', 'stage'):
        page.add_script_tag(path=ROOT / 'src' / (module + '.js'))
    result = page.evaluate('''async encoded => {
        const stage = new PulseStage.Stage(document.querySelector('canvas'));
        if (!stage.available) throw Error(stage.initError);
        stage.environment.hidden = true;
        stage.lights = false;
        const bytes = Uint8Array.from(atob(encoded), c=>c.charCodeAt(0));
        await stage.loadMMD(bytes.buffer, [], null, []);
        const gl = stage.gl, m = stage.custom;
        const read = index => {
            const array = new Float32Array(24);
            gl.bindBuffer(gl.ARRAY_BUFFER,m.geos[0].attributes[index].buffer);
            gl.getBufferSubData(gl.ARRAY_BUFFER,0,array);
            if (gl.getError() || !array.every(Number.isFinite)) throw Error('Invalid GL buffer');
            return [...array];
        };
        const frame = time => {
            stage.render(time);
            if (m.secondaryError) throw Error(m.secondaryError);
            return {xyz:read(0), normals:read(1)};
        };
        stage.secondarySettings = {enabled:true,gravity:0};
        const initial = frame(0), moved = frame(1/60);
        const contacts = m.secondaryWorld.stats.layerContacts;
        const paused = frame(1/60), reset = frame(0), replay = frame(1/60);
        stage.secondarySettings = {enabled:false};
        const restored = frame(1/60);
        return {initial,moved,contacts,paused,reset,replay,restored};
    }''', fixture)
    browser.close()

assert result['contacts'] > 0
assert result['initial'] == result['reset'] == result['restored']
assert result['moved'] == result['paused'] == result['replay']
initial, moved = result['initial'], result['moved']
assert initial['xyz'][:12] == moved['xyz'][:12]
for offset in (12, 18):
    a, b = moved['xyz'][offset + 1], moved['xyz'][offset + 4]
    assert a < initial['xyz'][offset + 1] < initial['xyz'][offset + 4] < b
    assert b - a > .045
    for start in (offset, offset + 3):
        assert initial['normals'][start:start + 3] != moved['normals'][start:start + 3]
print('PASS WebGL2 interleaved layers, visible contact displacement and normals, pause, replay and reset')
