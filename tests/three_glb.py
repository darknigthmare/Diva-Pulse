"""Three GLB alpha and normal maps on an entirely local generated PNG quad.

Read the material that draws the imported primitive and its final framebuffer.
No third-party model, network asset or persistent library entry is required.
"""
import base64
from hashlib import sha256
import json

from project_http import OUT, READY, ROOT, check, project


SETUP = r"""async () => {
    await PulseApp.showView('settings');
    window.glbLibrary = async () => JSON.stringify({song:PulseApp.song,
        chart:PulseCore.chartSignature(PulseApp.chart),songs:await PulseApp.store.all('songs'),
        assets:(await PulseApp.store.all('assets')).map(a=>[a.id,a.kind,a.blob?.size])});
    const canvas=document.createElement('canvas');
    canvas.style='width:480px;height:360px;position:fixed;left:-2000px';
    document.body.append(canvas);
    const s=window.glbStage=new PulseStage.Stage(canvas);
    if(!s.available)throw Error(s.initError||'WebGL2 required');
    Object.assign(s,{quality:1.5,cinematicLighting:true,touchDisplay:false,forcedTier:0,
        adaptiveRendering:false,hdrLighting:false,concertDetails:false,lights:false,
        reducedEffects:false,cameraMode:'front',dance:'pose',previewLimit:[480,360]});
    s.autoShowPlan=null;s.events=[];
    s.venue={look:'local',crowd:'off',props:false,seed:37};
    s.setRenderEngine('three');
    const g=window.glbGL=s.gl;
    const hash=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)))
        .map(n=>n.toString(16).padStart(2,'0')).join('');
    window.glbHash=hash;
    const png=async normal=>{
        const c=document.createElement('canvas');c.width=96;c.height=64;
        const p=c.getContext('2d');
        if(normal){p.fillStyle='rgb(205,128,225)';p.fillRect(0,0,96,64);}
        else [0.08,0.65,1].forEach((alpha,i)=>{
            p.fillStyle=`rgba(225,130,45,${alpha})`;p.fillRect(i*32,0,32,64);
        });
        return new Uint8Array(await (await new Promise(resolve=>c.toBlob(resolve,'image/png'))).arrayBuffer());
    };
    const base=await png(false),normal=await png(true);
    const chunks=[new Float32Array([-1.5,0,0,1.5,0,0,1.5,3,0,-1.5,3,0]),
        new Float32Array([0,0,1,0,0,1,0,0,1,0,0,1]),
        new Float32Array([0,1,1,1,1,0,0,0]),new Float32Array([1,1,0,1,0,0,1,0]),
        new Uint16Array([0,1,2,0,2,3]),base,normal];
    let byteLength=0;
    const views=chunks.map(chunk=>{const view={buffer:0,byteOffset:byteLength,byteLength:chunk.byteLength};
        byteLength+=Math.ceil(chunk.byteLength/4)*4;return view;});
    const binary=new Uint8Array(byteLength);
    chunks.forEach((chunk,i)=>binary.set(new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength),views[i].byteOffset));
    window.glbFixtures={};
    window.glbBuild=(mode,cutoff=.43,texCoord=0)=>{
        const document={asset:{version:'2.0',generator:'Diva Pulse generated alpha/normal fixture'},
            scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
            meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2,TEXCOORD_1:3},indices:4,material:0}]}],
            materials:[{doubleSided:true,alphaMode:mode,alphaCutoff:cutoff,
                pbrMetallicRoughness:{baseColorFactor:[.7,.45,.2,.75],baseColorTexture:{index:0},
                    roughnessFactor:.37,metallicFactor:.23},normalTexture:{index:1,texCoord,scale:.6}}],
            images:[{bufferView:5,mimeType:'image/png'},{bufferView:6,mimeType:'image/png'}],
            textures:[{source:0},{source:1}],buffers:[{byteLength}],bufferViews:views,
            accessors:[{bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-1.5,0,0],max:[1.5,3,0]},
                {bufferView:1,componentType:5126,count:4,type:'VEC3'},
                {bufferView:2,componentType:5126,count:4,type:'VEC2'},
                {bufferView:3,componentType:5126,count:4,type:'VEC2'},
                {bufferView:4,componentType:5123,count:6,type:'SCALAR'}]};
        const json=new TextEncoder().encode(JSON.stringify(document)),length=Math.ceil(json.length/4)*4;
        const bytes=new Uint8Array(28+length+binary.length),h=new DataView(bytes.buffer);
        h.setUint32(0,0x46546c67,true);h.setUint32(4,2,true);h.setUint32(8,bytes.length,true);
        h.setUint32(12,length,true);h.setUint32(16,0x4e4f534a,true);
        bytes.fill(32,20,20+length);bytes.set(json,20);
        h.setUint32(20+length,binary.length,true);h.setUint32(24+length,0x004e4942,true);
        bytes.set(binary,28+length);return bytes.buffer;
    };
    window.glbRender=()=>s.render(2.2,120,{preview:true,opening:{width:480,height:360,tier:0}});
    window.glbLoad=async ({label,mode,cutoff=.43,texCoord=0})=>{
        const bytes=glbBuild(mode,cutoff,texCoord);glbFixtures[label]={bytes,sha:await hash(bytes)};
        await s.loadGLB(bytes,'Generated '+label);
        const parts=[];const visit=n=>{if(n.geo&&n.material===3)parts.push(n);n.children.forEach(visit);};
        visit(s.custom.root);if(parts.length!==1)throw Error('One GLB primitive required');
        window.glbPart=parts[0];glbRender();
    };
    window.glbReady=()=>{
        glbRender();const d=s.diagnostics(),m=s.threeRenderer?.meshes.get(glbPart)?.material;
        return d.renderEngine==='three'&&!d.threeError&&d.three.pendingTextures===0&&!!m?.map&&
            (!glbPart.normalMap||!!m.normalMap);
    };
    window.glbPixels={};
    window.glbCapture=async label=>{
        glbRender();const bridge=s.threeRenderer,part=glbPart,m=bridge.meshes.get(part).material;
        const program=bridge.renderer.properties.get(m).currentProgram?.program;
        const pixels=new Uint8Array(canvas.width*canvas.height*4);
        g.readPixels(0,0,canvas.width,canvas.height,g.RGBA,g.UNSIGNED_BYTE,pixels);
        glbPixels[label]=pixels;
        return {image:s.screenshot(),pixelSHA256:await hash(pixels),fixtureSHA256:glbFixtures[label].sha,
            native:{alphaMode:part.alphaMode,alphaCutoff:part.alphaCutoff,color:part.color,pbr:part.pbr,
                normal:!!part.normalMap,normalScale:part.normalScale},
            material:{color:m.color.toArray(),opacity:m.opacity,alphaTest:m.alphaTest,
                transparent:m.transparent,depthWrite:m.depthWrite,roughness:m.roughness,metalness:m.metalness,
                normal:!!m.normalMap,normalScale:m.normalScale.toArray(),mapSpace:m.map.colorSpace,
                normalSpace:m.normalMap?.colorSpace??null,
                compiledNormal:!!program&&g.getUniformLocation(program,'normalMap')!==null},
            engine:s.diagnostics().renderEngine,three:bridge.diagnostics(),
            programs:bridge.renderer.info.programs.length,sameContext:canvas.getContext('webgl2')===g,
            framebufferDefault:g.getParameter(g.FRAMEBUFFER_BINDING)===null,glError:g.getError()};
    };
    window.glbDifference=([a,b])=>{
        let changed=0,peak=0,total=0;const x=glbPixels[a],y=glbPixels[b];
        if(x.length!==y.length)throw Error('Capture dimensions changed');
        for(let i=0;i<x.length;i+=4){let delta=0;
            for(let c=0;c<3;c++){const d=Math.abs(x[i+c]-y[i+c]);delta=Math.max(delta,d);total+=d;}
            peak=Math.max(peak,delta);if(delta>3)changed++;
        }return {changed,peak,total};
    };
    window.glbSourcesStable=async()=>{
        for(const fixture of Object.values(glbFixtures))if(await hash(fixture.bytes)!==fixture.sha)return false;
        return true;
    };
    return {basePNG:await hash(base),normalPNG:await hash(normal),width:480,height:360};
}"""


def near(actual, expected):
    return len(actual) == len(expected) and all(abs(a-b) < 1e-6 for a, b in zip(actual, expected))


def main():
    proof = dict(test='tests/three_glb.py', fixture='locally generated PNG quad', states={})
    with project(880, 620) as page:
        page.set_default_timeout(60_000)
        response = page.reload(wait_until='domcontentloaded')
        page.wait_for_function(READY)
        served = response.body()
        source = (ROOT/'src/three-stage.js').read_bytes()
        if response.status != 200 or source not in served:
            raise AssertionError('The HTTP build must contain the current Three bridge')
        proof.update(build=sha256(served).hexdigest(), bridge=sha256(source).hexdigest(),
                     vendor=json.loads((ROOT/'vendor/three-source.json').read_text()),
                     browser=page.context.browser.version)
        proof['fixtureMetadata'] = page.evaluate(SETUP)
        library = page.evaluate('glbLibrary()')
        for label, mode, cutoff, texcoord in (
                ('opaque', 'OPAQUE', .43, 0), ('mask', 'MASK', .43, 0),
                ('blend', 'BLEND', .43, 0), ('mask-high', 'MASK', .7, 0),
                ('normal-uv1', 'OPAQUE', .43, 1)):
            page.evaluate('glbLoad', dict(label=label, mode=mode, cutoff=cutoff, texCoord=texcoord))
            page.wait_for_function('glbReady()', polling=100)
            state = page.evaluate('glbCapture', label)
            png = base64.b64decode(state.pop('image').split(',', 1)[1])
            (OUT/('three-glb-'+label+'.png')).write_bytes(png)
            proof['states'][label] = state
        states = proof['states']
        check('GLB preserves authored alpha modes, factors, cutoffs and PBR values', all(
            state['native']['alphaMode'] == mode and state['native']['alphaCutoff'] == cutoff
            and near(state['native']['color'], [.7, .45, .2, .75])
            and near(state['native']['pbr'], [.37, .23])
            and near(state['material']['color'], [.7, .45, .2])
            and abs(state['material']['roughness']-.37) < 1e-6
            and abs(state['material']['metalness']-.23) < 1e-6
            for label, mode, cutoff in [('opaque', 'OPAQUE', .43), ('mask', 'MASK', .43),
                                        ('blend', 'BLEND', .43), ('mask-high', 'MASK', .7)]
            for state in [states[label]]))
        check('Three applies OPAQUE, MASK and BLEND opacity and depth semantics', all(
            state['material']['transparent'] == transparent
            and state['material']['depthWrite'] == (not transparent)
            and abs(state['material']['opacity']-opacity) < 1e-6
            and abs(state['material']['alphaTest']-cutoff) < 1e-6
            for label, transparent, opacity, cutoff in [('opaque', False, 1, 0),
                ('mask', False, .75, .43), ('blend', True, .75, 0), ('mask-high', False, .75, .7)]
            for state in [states[label]]))
        check('The compiled offline Three renderer draws every fixture on the shared WebGL2 context', all(
            state['engine'] == 'three' and state['three']['drawCalls'] > 0 and state['programs'] > 0
            and state['sameContext'] and state['framebufferDefault'] and state['glError'] == 0
            for state in states.values()))
        pairs = [('opaque', 'mask'), ('opaque', 'blend'), ('mask', 'blend'),
                 ('mask', 'mask-high'), ('opaque', 'normal-uv1')]
        proof['differences'] = {' / '.join(pair): page.evaluate('glbDifference', pair) for pair in pairs}
        visible = lambda pair: proof['differences'][' / '.join(pair)]['changed'] > 100 and \
            proof['differences'][' / '.join(pair)]['peak'] > 8
        check('OPAQUE, MASK and BLEND produce distinct real framebuffer pixels',
              all(visible(pair) for pair in pairs[:3]))
        check('Increasing the authored MASK cutoff changes real visible coverage', visible(pairs[3]))
        check('UV0 normal mapping reaches the compiled material with its authored scale', all(
            states[label]['native']['normal'] and states[label]['material']['normal']
            and states[label]['material']['compiledNormal']
            and near(states[label]['material']['normalScale'], [.6, .6])
            and states[label]['material']['normalSpace'] == ''
            and states[label]['material']['mapSpace'] == 'srgb'
            for label in ('opaque', 'mask', 'blend')))
        uv1 = states['normal-uv1']
        check('A normal map on unsupported UV1 is ignored without rejecting the GLB',
              not uv1['native']['normal'] and not uv1['material']['normal']
              and not uv1['material']['compiledNormal'] and visible(pairs[4]))
        check('Generated source bytes and the song, chart and library remain unchanged',
              page.evaluate('glbSourcesStable()') and page.evaluate('glbLibrary()') == library)
        page.evaluate('glbStage.clearCustom();glbStage.disposeThree?.();glbStage.canvas.remove()')
    (OUT/'three-glb.json').write_text(json.dumps(proof, indent=2)+'\n')
    print('BUILD', proof['build'], flush=True)
    print('REPORT', OUT/'three-glb.json', flush=True)


if __name__ == '__main__':
    main()
