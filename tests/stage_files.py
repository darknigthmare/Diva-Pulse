"""V37 local scene files, optical effects, memory and rollback under WebGL 2."""
import base64
import json
import os
from pathlib import Path
import struct
import subprocess
from playwright.sync_api import sync_playwright
from scene_http import serve_build


ROOT = Path(__file__).resolve().parents[1]
OUT = Path(os.environ.get('PULSE_QA_DIR', ROOT/'qa/v37/scene'))
OUT.mkdir(exist_ok=True,parents=True)


def textured_glb(invalid=False):
    data = (ROOT/'examples/MANNEQUIN_QA_ANIME.glb').read_bytes()
    end = 20 + struct.unpack_from('<I',data,12)[0]
    doc = json.loads(data[20:end])
    binary = data[end+8:]
    # Two texture descriptors point to the same image, including on the failure path.
    image = (ROOT/'icons/icon-192.png').read_bytes()
    doc['images'] = [dict(mimeType="image/png",bufferView=len(doc['bufferViews']))]
    doc['textures'] = [dict(source=0),dict(source=0)]
    doc['bufferViews'].append(dict(buffer=0,byteOffset=len(binary),byteLength=len(image)))
    binary += image
    doc['buffers'][0]['byteLength'] = len(binary)
    doc['materials'][0]['pbrMetallicRoughness'].update(
        metallicFactor=1,roughnessFactor=-1 if invalid else .95,
        metallicRoughnessTexture=dict(index=1))
    header = json.dumps(doc).encode()
    header += b' '*(-len(header)%4)
    binary += b'\0'*(-len(binary)%4)
    data = (struct.pack('<4sIIII',b'glTF',2,28+len(header)+len(binary),len(header),0x4e4f534a)
            + header + struct.pack('<II',len(binary),0x004e4942) + binary)
    return base64.b64encode(data).decode()


files = json.loads(subprocess.check_output(['node','tests/mmd_tracks.cjs','--fixtures'],cwd=ROOT))
files.update(glb=textured_glb(), bad=textured_glb(True))
with serve_build() as url, sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
        args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport=dict(width=800,height=600))
    page.goto(url)
    page.wait_for_function('window.PulseApp && document.documentElement.dataset.live34Ready==="true" && !PulseApp.busy')
    page.evaluate("PulseApp.showView('settings')")
    data=page.evaluate("""async f=>{
        const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0)).buffer;
        const c=document.createElement('canvas');
        c.style='width:640px;height:360px;position:fixed;left:-2000px';
        document.body.append(c);
        const s=new PulseStage.Stage(c);
        if(!s.available)throw Error(s.initError);
        const g=s.gl;
        s.setStage('arena');s.cameraMode='front';s.dance='pose';s.quality=2;s.lights=true;
        const read=()=>{
            const pixels=new Uint8Array(g.drawingBufferWidth*g.drawingBufferHeight*4);
            g.readPixels(0,0,g.drawingBufferWidth,g.drawingBufferHeight,g.RGBA,g.UNSIGNED_BYTE,pixels);
            if(g.getError())throw Error('WebGL');
            return pixels;
        };
        const delta=(a,b)=>{let n=0;for(let i=0;i<a.length;i+=4){
            if(a[i+3]!==b[i+3])throw Error('alpha');
            if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>3)n++;
        }return n;};
        const draw=(t=0)=>{s.render(t,120,{preview:true});return read()};
        await s.loadMMD(bytes(f.model),[bytes(f.motion)],f.pose);
        const start=draw(),m=s.custom;
        if(!m.vertexMorphed||Math.abs(m.bones[0].p[0]-.1)>1e-5||s.shadow||m.root.hidden)
            throw Error('VPD group or VMD root/visibility/shadow');
        const robot=s.screenshot();
        draw(.5);
        if(!m.root.hidden||[...g.getUniform(s.program,s.u.LightColor)].some(x=>x!==.5))throw Error('hidden or light');
        draw(1);
        if(m.root.hidden||!s.shadow||g.getUniform(s.program,s.u.Key)[0]<.5)throw Error('light/visibility restore');
        if(delta(start,draw()))throw Error('backward seek');
        s.reduceMotion=true;draw(1);
        if(s.shadow||g.getUniform(s.program,s.u.LightColor)[0]!==.75)throw Error('calm lighting');
        s.reduceMotion=false;
        const steps=[];
        s.onTextureProgress=(i,total)=>steps.push(i+'/'+total);
        await s.loadGLB(bytes(f.glb));
        if(steps.join()!=='1/2,2/2')throw Error('texture progress');
        const active=s.custom,tex=active.textures[0],mesh=active.nodes.flatMap(x=>x.children).find(x=>x.pbr);
        const mem=s.diagnostics().textureBytes;
        if(active.textures.length!==1||mesh.metalMap!==tex)throw Error('image deduplication');
        // Cinema uploads all eight RGBA mip levels, retaining one shared image.
        const expectedBytes=4*[192,96,48,24,12,6,3,1].reduce((sum,size)=>sum+size*size,0);
        g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,tex);
        if(mem!==expectedBytes||g.getTexParameter(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER)!==g.LINEAR_MIPMAP_LINEAR)
            throw Error('Shared mipmap memory or filter');
        const mapped=draw();mesh.metalMap=null;
        const metallic=draw();
        mesh.pbr=[.95,0];const matte=draw();
        mesh.pbr=[.22,0];const smooth=draw();
        s.cinematicLighting=false;
        const old=draw();mesh.pbr=[1,1];
        if(delta(old,draw()))throw Error('classic GLB changed');
        s.cinematicLighting=true;
        const counts=[delta(mapped,metallic),delta(metallic,matte),delta(matte,smooth)];
        if(counts.some(x=>x<20))throw Error('PBR '+counts);
        const deleted=[],originalDelete=g.deleteTexture.bind(g);
        g.deleteTexture=t=>{deleted.push(t);originalDelete(t)};
        let rejected=false;
        try{await s.loadGLB(bytes(f.bad))}catch(e){if(!/PBR/.test(e.message))throw e;rejected=true}
        if(!rejected||s.custom!==active||!g.isTexture(tex)||deleted.length!==1||g.isTexture(deleted[0]))
            throw Error('GLB rollback');
        s.clearCustom();
        if(g.isTexture(tex)||s.diagnostics().textureBytes)throw Error('Texture retained');
        const limits=s.resourceLimits.bind(s);
        s.resourceLimits=()=>({...limits(),size:96});
        try{
            await s.loadGLB(bytes(f.glb));draw(0);
            const tiny=s.diagnostics();
            const reducedBytes=4*[96,48,24,12,6,3,1].reduce((sum,size)=>sum+size*size,0);
            if(tiny.textureBytes!==reducedBytes||tiny.resources.textureReductions!==1)
                throw Error('Texture downscale or cache accounting');
        }finally{s.resourceLimits=limits;s.clearCustom()}
        s.concertDetails=true;draw(2.2);
        let params;const compose=s.post.compose.bind(s.post);
        s.post.compose=(...args)=>{params=args;compose(...args)};
        draw(2.2);
        const concert=s.screenshot();
        const sample=flags=>{compose(...params,[0,0,0],flags);return read()};
        const neutral=sample([false,false]);
        const optics=[delta(neutral,sample([true,false])),delta(neutral,sample([false,true]))];
        if(optics.some(x=>x<50))throw Error('optics '+optics);
        return {counts,optics,mem,robot,concert};
    }""",files)
    for name in ('robot','concert'):
        (OUT/f'files-{name}.png').write_bytes(base64.b64decode(data.pop(name).split(',')[1]))
    print('PASS VMD1 + PMX + VPD group morph, visibility, lights, shadow toggle, backward seek and calm lighting')
    print('PASS GLB map, metal and roughness changed pixels',data['counts'])
    print('PASS Shared texture bytes, rollback and release',data['mem'])
    print('PASS Edge filter and camera depth changed pixels',data['optics'])
    browser.close()
