"""MMD-09/15: WebGL2 silhouettes and resource lifetimes on original PMX/PMD octahedra."""
from pathlib import Path
from struct import pack
import os

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
VERTICES = [(1, 0, 0), (0, 1, 0), (-1, 0, 0), (0, -1, 0), (0, 0, -1), (0, 0, 1)]
INDICES = [j for i in range(4) for j in (4, (i+1) % 4, i, 5, i, (i+1) % 4)]
SURFACE = [.34, .34, .34, 1] + [0]*7


def pmx(flags=16, size=2, scales=(1,)*6, alpha=1):
    data = pack('<4sf9B4iI', b'PMX ', 2., 8, 1, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 6)
    for vertex, scale in zip(VERTICES, scales):
        data += pack('<8fBBf', *vertex, *vertex, 0, 0, 0, 0, scale)
    data += pack('<I24Bii5s3i', 24, *INDICES, 1, 5, b'w.tga', 1, 0, 0)
    material = [*SURFACE[:3], alpha, *SURFACE[4:]]
    data += pack('<11fB5f5Bii', *material, flags, 1, 0, 0, 1, size, 0, 255, 0, 1, 0, 0, 24)
    data += pack('<ii4si3fBiH3fi', 1, 4, b'root', 0, 0, 0, 0, 255, 0, 0, 0, 1, 0, 2)
    for name, operation, delta, width in [(b'Grow', 1, [-1, 1, 0, 0], 2),
                                           (b'Hush', 0, [1, 1, 1, .5], .5)]:
        data += pack('<i4siBBiBB', 4, name, 0, 4, 8, 1, 0 if operation else 255, operation)
        neutral = 0 if operation else 1
        data += pack('<28f', *([neutral]*11), *delta, width, *([neutral]*12))
    return list(data+pack('<3i', 0, 0, 0))


def pmd(masked):
    data = pack('<3sf20s256si', b'Pmd', 1., b'Octahedron', b'', 6)
    for vertex in VERTICES:
        data += pack('<8fHHBB', *vertex, *vertex, 0, 0, 0, 0, 100, int(masked))
    data += pack('<I24HI11fBBI20s', 24, *INDICES, 1, *SURFACE, 0, 1, 24, b'w.tga')
    data += pack('<H20sHHBH3fHH', 1, b'root', 65535, 65535, 0, 0, 0, 0, 0, 0, 0)
    return list(data)


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
                                 args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.set_content('<canvas style="width:640px;height:360px"></canvas>')
    for name in ('core', 'skinning', 'skeleton', 'physics-data', 'mmd-core', 'mmd-surface',
                 'mmd-compat', 'stage-path', 'scene-resources', 'stage-framing',
                   'rig-map', 'camera-bounds', 'director-core', 'stage'):
        page.add_script_tag(path=ROOT / 'src' / (name+'.js'))
    result = page.evaluate('''async models => {
        const s = new PulseStage.Stage(document.querySelector('canvas'));
        if (!s.available) throw Error(s.initError);
        const gl = s.gl;
        s.environment.hidden = true;
        s.lights = false;
        s.cameraMode = 'front';
        const white = new Uint8Array([0,0,2,0,0,0,0,0,0,0,0,0,1,0,1,0,24,32,255,255,255]);
        const texture = {name:'w.tga', blob:new Blob([white])};
        const load = bytes => s.loadMMD(new Uint8Array(bytes).buffer, [], null, [texture]);
        function sample(morphs=[]) {
            const m = s.custom;
            m.morphTracks = new Map(morphs.map(name => [name,[{frame:0,weight:1}]]));
            s.render(0);
            const {width:w, height:h} = s.canvas, pixels = new Uint8Array(w*h*4);
            gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
            if (gl.getError() || gl.isEnabled(gl.CULL_FACE) || !gl.getParameter(gl.DEPTH_WRITEMASK) ||
                gl.getUniform(s.program,s.u.Outline)[2] || s.paletteUploads!==1)
                throw Error('WebGL state or palette regression');
            let red=0, green=0, black=0, left=0, right=0, peak=0, rows=0;
            for (let y=0;y<h;y++) {
                let hits=0;
                for(let x=0;x<w;x++){
                    const i=(y*w+x)*4, r=pixels[i], g=pixels[i+1], b=pixels[i+2];
                    if (r>g+50 && r>b+50) {red++;hits++; if(x<w/2)left++;else right++;peak=Math.max(peak,r);}
                    if (g>r+50 && g>b+50) green++;
                    // PMD black edges may be subpixel. Count only pixels darker than the clear colour.
                    if (r<4 && g<6 && b<10) black++;
                }
                if (hits) rows++;
            }
            const center = 4*((h>>1)*w+(w>>1));
            return {red,green,black,left,right,peak,avgWidth:rows?red/rows:0,draws:s.edgeDraws,
                center:[...pixels.slice(center,center+3)],shadows:s.shadowDraws,
                edge:m.parts[0].surface.edge,mask:[...m.pmx.edgeScales]};
        }
        await load(models.pmx);
        const out = {base:sample(),grow:sample(['Grow']),hush:sample(['Hush']),
            both:sample(['Hush','Grow']),reset:sample()};
        s.lights = true; out.lit=sample(); s.lights = false;
        s.cinematicLighting = false; out.classic=sample(); s.cinematicLighting=true;
        s.quality = 1; out.low=sample(); s.quality=2;
        s.cameraMode='wide'; out.far=sample();
        s.canvas.style.cssText='width:960px;height:540px'; out.large=sample();
        s.cameraMode='close'; out.near=sample();
        s.cameraMode='front';
        for(const key of ['disabled','transparent','mask','limit','pmd','pmdMask']) {
            await load(models[key]); out[key]=sample();
        }
        for(const key of ['badScale','badSize']) {
            let error;
            try { await load(models[key]); } catch(e) { error = e; }
            if (!error || !error.message.includes('fini')) throw Error('Expected non-finite '+key+' refusal');
        }
        // Track the custom models only, after the stage and shadow resources have warmed up.
        s.clearCustom();
        const handles = {VertexArray:[], Buffer:[], Texture:[]};
        for (const [type, list] of Object.entries(handles)) {
            const create = gl['create'+type].bind(gl);
            gl['create'+type] = () => { const object=create(); list.push(object); return object; };
        }
        const live = () => Object.entries(handles).map(([type,list]) =>
            list.filter(object=>gl['is'+type](object)).length);
        out.live = {};
        for (let pass=0; pass<3; pass++) {
            for (const key of ['pmx','pmd','pmx']) {
                await load(models[key]);
                s.render(0);
                const counts = live();
                if (gl.getError() || !counts.every(Boolean) || s.custom.textures.length!==1)
                    throw Error('Missing model resources for '+key);
                out.live[key] ??= counts;
                if (String(counts)!==String(out.live[key])) throw Error('Resource growth for '+key);
            }
            s.clearCustom();
            if (live().some(Boolean)) throw Error('Resources retained after clearCustom');
        }
        for (const type of Object.keys(handles)) delete gl['create'+type];
        s.canvas.style.cssText='width:640px;height:360px';
        await load(models.pmx);
        const loss = gl.getExtension('WEBGL_lose_context');
        await new Promise((resolve,reject) => {
            const timer = setTimeout(()=>reject(Error('WebGL did not restore')),10000);
            s.canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>loss.restoreContext(),50),{once:true});
            s.canvas.addEventListener('webglcontextrestored',()=>{clearTimeout(timer);resolve();},{once:true});
            loss.loseContext();
        });
        if (!s.available || s.custom) throw Error('Stale model on context restoration');
        s.environment.hidden = true;
        await load(models.pmx);
        if (!gl.isTexture(s.custom.textures[0])) throw Error('Missing restored PMX texture');
        out.recovered = sample();
        return out;
    }''', dict(pmx=pmx(), transparent=pmx(alpha=.5), badSize=pmx(size=float('nan')),
               badScale=pmx(scales=(float('inf'),)*6), disabled=pmx(flags=0), mask=pmx(scales=(0, 1, 1, 1, 1, 1)),
               limit=pmx(size=1e30), pmd=pmd(False), pmdMask=pmd(True)))
    browser.close()

for name, row in result.items():
    print(name, row)
base = result['base']
assert base['red'] > 500 and base['draws'] == 1 and base['green'] == 0
assert result['grow']['green'] > base['red']*1.5 and result['grow']['red'] == 0
assert result['grow']['center'] == result['hush']['center'] == base['center']
assert result['lit']['draws'] == result['lit']['shadows'] == 1
assert 80 < result['hush']['peak'] < 190 and 0 < result['hush']['red'] < base['red']
assert result['both']['edge'] == dict(size=3, color=[0, 1, 0, .5])
assert result['reset'] == result['recovered'] == base
for name in ['disabled', 'transparent', 'classic', 'low']:
    assert result[name]['draws'] == result[name]['red'] == 0
assert result['mask']['right'] < result['mask']['left']*.7
assert result['limit']['avgWidth'] < 13
assert result['near']['avgWidth'] > result['far']['avgWidth'] > 1
assert abs(result['far']['avgWidth'] - result['large']['avgWidth']) < .5
assert result['pmd']['mask'] == [1]*6 and result['pmd']['black'] > 100
assert result['pmdMask']['mask'] == [0]*6 and result['pmdMask']['black'] == 0
print('PASS PMX/PMD edge flags, masks, colour, width, morphs, distance, resolution and GL state')
print('PASS replacement and clearing, live VAO/buffer/texture counts and native context recovery')
