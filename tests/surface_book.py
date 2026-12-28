"""MMD-08. Read actual PMX/PMD shader output on original two-triangle panels."""
from base64 import b64encode, b64decode
import json
from struct import pack
from project_http import OUT, check, project


CORNERS = [(-1, 0), (1, 0), (-1, 2), (1, 2)]
TRIANGLES = [0, 2, 1, 1, 2, 3]


def text(s):
    data = s.encode()
    return pack('<i', len(data))+data


def slab(flags=13, sphere=0, texture=False, toon=None, uv=True, opacity=1):
    pmx = pack('<4sf9B', b'PMX ', 2., 8, 1, uv, 1, 1, 1, 1, 1, 1)
    pmx += text('Émail') + text('')*3 + pack('<i', len(CORNERS))
    for x, y in CORNERS:
        pmx += pack('<8f', x, y, 0., 0., 0., -1., .5, .25)
        if uv:
            pmx += pack('<4f', .25, .5, 0, 0)
        pmx += pack('<BBf', 0, 0, 1)
    pmx += pack('<i6Bi', 6, *TRIANGLES, 3) + text('base.tga') + text('iris.tga') + text('ombre.tga')
    pmx += pack('<i', 1) + text('Gris') + text('')
    pmx += pack('<11fB5f', .58, .58, .58, opacity, 0., 0., 0., 4, 0, 0, 0, flags, 0, 0, 0, 1, 1)
    pmx += pack('<bbBBB', 0 if texture else -1, 1 if sphere else -1, sphere, int(toon == 'shared'),
                0 if toon == 'shared' else 2 if toon else 255) + text('') + pack('<i', 6)
    pmx += pack('<i', 1) + text('root') + text('') + pack('<3fbih3f', 0, 0, 0, -1, 0, 0, 0, 1, 0)
    # Material deltas use all-material and per-material channels.
    pmx += pack('<i', 6 if uv else 4)
    for name, mode, values in [('Glint', 1, {4: .85}), ('Ambient', 1, {10: .78}),
                                ('Toner', 0, {24: 0}), ('Dim', 0, {20: .2})]:
        fields = [values.get(i, 1-mode) for i in range(28)]
        pmx += text(name) + text('') + pack('<BBibB28f', 4, 8, 1, -mode, mode, *fields)
    if uv:
        for name, kind, u, v in [('Down', 3, 0, .5), ('Right', 4, .5, 0)]:
            pmx += text(name) + text('') + pack('<BBi', 4, kind, 4)
            for i in range(4):
                pmx += pack('<B4f', i, u, v, 0, 0)
    return pmx + pack('<3i', 0, 0, 0)


def old_panel():
    pmd = pack('<3sf20s256si', b'Pmd', 1., b'Panel', b'', 4)
    for x, y in CORNERS:
        pmd += pack('<8fHHBB', x, y, 0., 0., 0., -1., .5, .25, 0, 0, 100, 1)
    pmd += pack('<I6HI11fBBI20s', 6, *TRIANGLES, 1, .58, .58, .58, 1, 4, 0, 0, 0, 0, 0, 0,
                2, 0, 6, b'')
    pmd += pack('<H20sHHBH3fHH', 1, b'root', 65535, 65535, 0, 0, 0, 0, 0, 0, 0)
    return pmd + pack('<BBIB', 0, 0, 0, 0) + bytes(200) + b'ombre.tga'.ljust(800, b'\0')


MODELS = {'neutral': slab(), 'glaze': slab(sphere=1), 'add': slab(sphere=2),
          'uv1': slab(sphere=3), 'uv0': slab(texture=True), 'absent': slab(sphere=3, uv=False),
          'front': slab(flags=12), 'ramp': slab(toon=True), 'shared': slab(toon='shared'),
          'translucent': slab(opacity=.44), 'receive': slab(flags=9),
          'cast': slab(flags=5), 'old': old_panel(), 'unknown': slab(flags=0xe1, sphere=7)}


with project(740, 520) as page:
    page.evaluate("PulseApp.showView('settings')")
    data = page.evaluate("""async models=>{
        const c=document.createElement('canvas');
        c.style='width:320px;height:180px;position:fixed;left:-600px';
        document.body.append(c);
        const s=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError);
        const g=s.gl;
        s.environment.hidden=true;
        Object.assign(s,{lights:false,cameraMode:'front',cinematicLighting:true,quality:1.5});
        const red=[0,0,255],green=[0,255,0],yellow=[0,255,255],blue=[255,0,0];
        const tex=(name,...colors)=>({name,blob:new Blob([Uint8Array.of(
           0,0,2,0,0,0,0,0,0,0,0,0,2,0,2,0,24,32,...colors.flat())])});
        const files=[tex('base.tga',red,red,green,green),tex('iris.tga',red,green,red,green),
           tex('ombre.tga',yellow,yellow,blue,blue)];
        const out={colors:{},state:{},warnings:{},images:{}};
        const draw=(name,morph=null,yaw=0,light=false)=>{
            s.custom.morphTracks=new Map(morph?[[morph,[{frame:0,weight:1}]]]:[]);
            s.modelRotation=yaw;s.lights=light;
            s.render(0);
            const bytes=new Uint8Array(4),p=s.custom.parts[0];
            g.readPixels(s.canvas.width>>1,s.canvas.height>>1,1,1,g.RGBA,g.UNSIGNED_BYTE,bytes);
            if(g.getError()||g.isEnabled(g.CULL_FACE)||g.getParameter(g.CULL_FACE_MODE)!==g.BACK||
                !g.getParameter(g.DEPTH_WRITEMASK))throw Error('WebGL state '+name);
            out.colors[name]=[...bytes.slice(0,3)];
            out.state[name]={ramp:g.getUniform(s.program,s.u.Ramp),cast:s.shadowDraws,
                receives:!g.getUniform(s.program,s.u.NoReceive),mode:p.sphereMode};
            if(['uv0','uv1','right','back','ramp','tint','reflected','ambient'].includes(name))
                out.images[name]=s.canvas.toDataURL();
        };
        for(const [name,value] of Object.entries(models)){
            const bytes=Uint8Array.from(atob(value),v=>v.charCodeAt(0));
            const load=await s.loadMMD(bytes.buffer,[],null,files,name+(name==='old'?'.pmd':'.pmx'));
            out.warnings[name]=load.warnings;
            draw(name,null,0,['receive','cast','translucent'].includes(name));
            if(name==='neutral'){
                draw('reflected','Glint');draw('ambient','Ambient');draw('restored');draw('back',null,180);
            }
            if(name==='front')draw('culled',null,180);
            if(name==='uv0'){draw('down','Down');draw('resetUV0');}
            if(name==='uv1'){draw('right','Right');draw('resetUV1');draw('dim','Dim');}
            if(name==='ramp')draw('tint','Toner');
        }
        s.clearCustom();
        return out;
    }""", {name: b64encode(data).decode('ascii') for name, data in MODELS.items()})
    for name, url in data.pop('images').items():
        (OUT/f'panel-{name}.png').write_bytes(b64decode(url.split(',', 1)[1]))

colors, states = data['colors'], data['state']
print(colors)
r, g, b = colors['neutral']
check('Culling removes the PMX back only and restores GL for the next panel',
      min(colors['back']) > 40 and max(colors['culled']) < 30 and colors['front'] == colors['neutral'])
check('Ambient and specular morphs affect blue and red independently, then reset',
      colors['reflected'][0] > r+30 and colors['ambient'][2] > b+30 and
      colors['reflected'][1:] == [g, b] and colors['ambient'][:2] == [r, g] and
      colors['restored'] == colors['neutral'])
check('UV0 reads the top row first, y displacement selects the bottom row',
      colors['uv0'][0] > colors['uv0'][1]+50 and colors['down'][1] > colors['down'][0]+50 and
      colors['resetUV0'] == colors['uv0'])
check('Sphere multiplication attenuates and addition brightens',
      colors['glaze'][0] < r and colors['add'][1] > g and colors['glaze'][2] < b//3)
check('UV1 subtexture, independent morph, tint multiplication and reset',
      colors['uv1'][0] > colors['uv1'][1]+50 and colors['right'][1] > colors['right'][0]+50 and
      colors['resetUV1'] == colors['uv1'] and colors['dim'][0] < colors['uv1'][0]-30)
check('PMX and PMD local toon tables use the same gradient and its tint is animated',
      colors['old'] == colors['ramp'] and colors['ramp'][0] > colors['ramp'][2]+40 and
      colors['tint'][0] < colors['ramp'][0]-40 and states['ramp']['ramp'] == -1)
check('Shared gradient active without an external file', states['shared']['ramp'] == 1)
check('Independent cast and receive bits, no depth write from a translucent panel',
      states['receive']['cast'] == 0 and states['receive']['receives'] and
      states['cast']['cast'] == 1 and not states['cast']['receives'] and states['translucent']['cast'] == 0)
check('Missing UV1 keeps a visible base and an actionable warning',
      states['absent']['mode'] == 0 and colors['absent'] == colors['neutral'] and
      any('UV1' in w for w in data['warnings']['absent']))
check('Unsupported geometry, vertex colour and sphere modes each give a warning',
      all(any(text in w for w in data['warnings']['unknown']) for text in
          ('point et ligne', 'par sommet', 'sphère inconnu')))
(OUT/'mmd-materials.json').write_text(json.dumps(data, indent=2, ensure_ascii=False)+'\n')
