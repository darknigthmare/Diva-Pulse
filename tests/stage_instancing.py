"""PER-01 / QA-08: compare WebGL2 scene submissions and pixels with batching on/off.

Runs the source renderer alone using Chromium software WebGL. This measures draw
calls for the scenery, not physical GPU frame time or gameplay performance.
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
        headless=True,
        args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.set_content('<canvas style="width:480px;height:270px"></canvas>')
    for source in ('core.js', 'skinning.js', 'skeleton.js', 'scene-resources.js',
                   'stage-path.js', 'stage-framing.js', 'rig-map.js', 'camera-bounds.js', 'studio-roster.js', 'stage.js'):
        page.add_script_tag(path=ROOT / 'src' / source)
    stats = page.evaluate('''async () => {
        const s = new PulseStage.Stage(document.querySelector('canvas'));
        if (!s.available || !s.instancing) throw Error(s.initError || 'No WebGL2 instancing');
        const cast = s.cast;
        s.setCast([]);
        s.cameraMode = 'wide';
        const gl = s.gl, scenes = PulseStage.STAGES.map(x => x.id);
        for (const id of scenes) s.setStage(id);
        const calls = {};
        for (const key of ['drawElements', 'drawElementsInstanced', 'createBuffer', 'createVertexArray']) {
            const fn = gl[key].bind(gl);
            calls[key] = 0;
            gl[key] = (...args) => {
                calls[key]++;
                if (key === 'drawElementsInstanced') calls.instances += args[4];
                return fn(...args);
            };
        }
        function capture(enabled, time) {
            calls.drawElements = calls.drawElementsInstanced = calls.instances = 0;
            s.instancing = enabled;
            s.render(time, 120);
            const {width, height} = s.canvas, pixels = new Uint8Array(width*height*4);
            gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
            const err = gl.getError();
            if (err) throw Error('WebGL error ' + err);
            if (gl.getUniform(s.program, s.u.Instanced)) throw Error('Batch state leaked');
            return {pixels, total:calls.drawElements + calls.drawElementsInstanced,
                batches:calls.drawElementsInstanced, instances:calls.instances};
        }
        const rows = [];
        for (const id of scenes) {
            s.setStage(id);
            for (const [time, lights, calm] of [[0,true,false], [3.7,true,true], [8.2,false,false]]) {
                s.lights = lights;
                s.reduceMotion = calm;
                s.reducedEffects = !lights;
                const ref = capture(false, time), actual = capture(true, time);
                let delta = 0, bright = 0;
                for (let i=0; i<ref.pixels.length; i++) {
                    if (i%4 === 3) continue;
                    delta += Math.abs(ref.pixels[i] - actual.pixels[i]);
                    if (ref.pixels[i] > 45) bright++;
                }
                rows.push({id, lights, calm, before:ref.total, after:actual.total, bright,
                    delta:delta/(ref.pixels.length*.75), instances:actual.instances, batches:actual.batches});
            }
        }
        const stats = {rows, buffers:calls.createBuffer, vaos:calls.createVertexArray};
        const loss = gl.getExtension('WEBGL_lose_context');
        if (!loss) throw Error('WEBGL_lose_context required for the Chromium recovery check');
        s.setCast(cast);
        s.lights = s.cinematicLighting = true;
        s.reducedEffects = false;
        s.quality = 2;
        const original = capture(true, 2);
        const oldShadow = s.shadow;
        if (!s.shadowDraws || !oldShadow || oldShadow.size !== 1024)
            throw Error('Missing initial shadow pass');
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => reject(Error('Context did not restore')), 5000);
            s.canvas.addEventListener('webglcontextlost', () => setTimeout(() => loss.restoreContext(), 50), {once:true});
            s.canvas.addEventListener('webglcontextrestored', () => {clearTimeout(timeout); resolve();}, {once:true});
            loss.loseContext();
        });
        if (!s.available) throw Error('Stage failed to recover');
        const recovered = capture(true, 2);
        if (!s.shadowDraws || !s.shadow || oldShadow === s.shadow ||
            !gl.isTexture(s.shadow.texture) || !gl.isFramebuffer(s.shadow.framebuffer))
            throw Error('Shadow resources did not recover');
        if (!original.batches || recovered.batches !== original.batches ||
            !original.pixels.every((x,i) => x === recovered.pixels[i]))
            throw Error('Instance data changed after context restoration');
        return stats;
    }''')
    browser.close()

assert stats['buffers'] == stats['vaos'] == 0, stats
assert len(stats['rows']) >= 12
for row in stats['rows']:
    print(row)
    assert 0 < row['batches'] * 5 < row['instances'], row
    assert row['before'] - row['after'] == row['instances'] - row['batches'], row
    # Equivalent transforms can round differently near subpixel edges.
    assert row['bright'] > 500 and row['delta'] < 0.25, row
print('PASS', len(stats['rows']), 'scene variants, stable buffer/VAO counts, WebGL context restored')
