"""PER-02. Native WebGL anisotropy on original CC0 fixtures and a local checkerboard.

Read real texture parameters after both model loaders, budget changes and an actual
context restoration. Sampling changes must preserve source Blobs and decoded data.
"""
import base64
from hashlib import sha256
import json
from zipfile import ZipFile

from project_http import OUT, READY, ROOT, check, project


SETUP = r"""async input => {
    await PulseApp.showView('settings');
    const canvas = document.createElement('canvas');
    canvas.style = 'width:480px;height:320px;position:fixed;left:-2000px';
    document.body.append(canvas);
    const s = window.qualityStage = new PulseStage.Stage(canvas);
    if (!s.available) throw Error(s.initError || 'WebGL2 required');
    s.setRenderEngine('webgl2');
    Object.assign(s, {quality:2, cinematicLighting:true, touchDisplay:false, forcedTier:0,
        adaptiveRendering:false, hdrLighting:false, concertDetails:false, lights:false,
        cameraMode:'front', dance:'pose'});
    const g = window.qualityGL = s.gl;
    const Q = PulseTextureQuality;
    const capability = Q.capabilities(g);
    window.qualityCapability = {supported:capability.supported, maximum:capability.maxAnisotropy,
        extension:capability.extensionName};
    const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0)).buffer;
    const hash = async data => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)))
        .map(n => n.toString(16).padStart(2,'0')).join('');
    window.qualityHash = hash;
    const model = bytes(input.model), material = bytes(input.texture);
    const textureBlob = new Blob([material], {type:'image/x-tga'});
    window.qualityMMD = {model, textureBlob};
    window.qualityLoadMMD = () => s.loadMMD(model, [], null,
        [{name:'Lumi/TISSU.tga', path:'Lumi/TISSU.tga', blob:textureBlob}], 'Lumi/Lumi.pmx');

    // Four quads of colour are generated locally. No remote model or media is used.
    const checker = document.createElement('canvas');
    checker.width = 128; checker.height = 64;
    const paint = checker.getContext('2d');
    for (let y=0;y<8;y++) for (let x=0;x<16;x++) {
        paint.fillStyle = (x+y)%2 ? '#f5b941' : '#173953';
        paint.fillRect(x*8,y*8,8,8);
    }
    const png = new Uint8Array(await (await new Promise(resolve => checker.toBlob(resolve,'image/png')))
        .arrayBuffer());
    const chunks = [
        new Float32Array([-1.5,0,0, 1.5,0,0, 1.5,3,0, -1.5,3,0]),
        new Float32Array([0,0,1, 0,0,1, 0,0,1, 0,0,1]),
        new Float32Array([0,1, 1,1, 1,0, 0,0]),
        new Uint16Array([0,1,2,0,2,3]), png,
    ];
    let byteLength=0;
    const views=chunks.map(chunk => {
        const view={buffer:0, byteOffset:byteLength, byteLength:chunk.byteLength};
        byteLength+=Math.ceil(chunk.byteLength/4)*4;
        return view;
    });
    const binary = new Uint8Array(byteLength);
    chunks.forEach((chunk,i) => binary.set(new Uint8Array(chunk.buffer,chunk.byteOffset,chunk.byteLength),
        views[i].byteOffset));
    const gltfDocument = {
        asset:{version:'2.0',generator:'Diva Pulse native texture quality test'},
        scene:0, scenes:[{nodes:[0]}], nodes:[{mesh:0}],
        meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},indices:3,material:0}]}],
        materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],
            baseColorTexture:{index:0},metallicFactor:0,roughnessFactor:1}}],
        images:[{bufferView:4,mimeType:'image/png'}], textures:[{source:0}],
        buffers:[{byteLength}], bufferViews:views,
        accessors:[
            {bufferView:0,componentType:5126,count:4,type:'VEC3',min:[-1.5,0,0],max:[1.5,3,0]},
            {bufferView:1,componentType:5126,count:4,type:'VEC3'},
            {bufferView:2,componentType:5126,count:4,type:'VEC2'},
            {bufferView:3,componentType:5123,count:6,type:'SCALAR'},
        ],
    };
    const json=new TextEncoder().encode(JSON.stringify(gltfDocument));
    const jsonLength=Math.ceil(json.length/4)*4;
    const glb=new Uint8Array(28+jsonLength+binary.length), header=new DataView(glb.buffer);
    header.setUint32(0,0x46546c67,true); header.setUint32(4,2,true);
    header.setUint32(8,glb.length,true); header.setUint32(12,jsonLength,true);
    header.setUint32(16,0x4e4f534a,true); glb.fill(32,20,20+jsonLength); glb.set(json,20);
    header.setUint32(20+jsonLength,binary.length,true);
    header.setUint32(24+jsonLength,0x004e4942,true); glb.set(binary,28+jsonLength);
    window.qualityGLB = glb.buffer;
    window.qualityLoadGLB = () => s.loadGLB(glb.buffer,'CC0 texture checker');
    window.qualityExpectedPNG = await hash(png);

    window.qualityRead = async () => {
        const cap=Q.capabilities(g), previous=g.getParameter(g.TEXTURE_BINDING_2D);
        const unit=g.getParameter(g.ACTIVE_TEXTURE), textures=[...new Set(s.custom.textures)];
        const rows=[];
        try {
            for (const texture of textures) {
                if (!g.isTexture(texture)) throw Error('Stale GPU texture');
                const source=s.textureSources.get(texture);
                if (!source?.blob) throw Error('Source texture metadata missing');
                g.bindTexture(g.TEXTURE_2D,texture);
                const anisotropy=cap.supported ? g.getTexParameter(g.TEXTURE_2D,
                    cap.extension.TEXTURE_MAX_ANISOTROPY_EXT) : 1;
                rows.push({anisotropy,minFilter:g.getTexParameter(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER),
                    width:source.width,height:source.height,blobBytes:source.blob.size,
                    blobSHA256:await hash(await source.blob.arrayBuffer()),
                    decodedSHA256:source.data ? await hash(source.data) : null});
            }
        } finally { g.bindTexture(g.TEXTURE_2D,previous); }
        if (g.getParameter(g.ACTIVE_TEXTURE)!==unit) throw Error('Readback changed texture unit');
        const error=g.getError();
        if (error) throw Error('WebGL error '+error);
        return {textures:rows,bytes:s.custom.textureBytes,reductions:s.custom.textureReductions||0,
            maximum:cap.maxAnisotropy,supported:cap.supported,engine:s.renderEngine};
    };
    window.qualityCheckProfile = async options => {
        Object.assign(s,options);
        const unit=g.getParameter(g.ACTIVE_TEXTURE), previous=g.getParameter(g.TEXTURE_BINDING_2D);
        g.activeTexture(g.TEXTURE0+3);
        const priorOnSentinelUnit=g.getParameter(g.TEXTURE_BINDING_2D), sentinel=g.createTexture();
        g.bindTexture(g.TEXTURE_2D,sentinel);
        g.texImage2D(g.TEXTURE_2D,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array([9,17,25,255]));
        let preserved;
        try {
            s.applyTextureQuality();
            preserved=g.getParameter(g.ACTIVE_TEXTURE)===g.TEXTURE0+3 &&
                g.getParameter(g.TEXTURE_BINDING_2D)===sentinel;
        } finally {
            g.bindTexture(g.TEXTURE_2D,priorOnSentinelUnit); g.deleteTexture(sentinel);
            g.activeTexture(unit); g.bindTexture(g.TEXTURE_2D,previous);
        }
        return {...await qualityRead(),preserved};
    };
    window.qualityBeginRenderChecks = () => {
        const original=s.applyTextureQuality;
        window.qualityRenderCalls=[];
        s.applyTextureQuality=function(...args) {
            qualityRenderCalls.push(args[0]);
            return original.apply(this,args);
        };
        window.qualityEndRenderChecks=()=>{s.applyTextureQuality=original;};
    };
    window.qualityRenderProfile = async options => {
        const {level=0,...settings}=options;
        Object.assign(s,settings,{adaptiveRendering:true});
        s.budget.level=level;
        const beforeFrame=s.frame, callsBefore=qualityRenderCalls.length;
        s.render(0,120,{preview:true});
        return {...await qualityRead(),rendered:s.frame>beforeFrame,
            applied:qualityRenderCalls.length-callsBefore,tiers:qualityRenderCalls.slice(callsBefore),
            cachedBudget:s.textureQualityBudget,budgetLevel:s.budget.level,forcedTier:s.forcedTier};
    };
    return {capability:qualityCapability,pngSHA256:qualityExpectedPNG,glbSHA256:await hash(glb),
        renderer:g.getParameter(g.RENDERER),version:g.getParameter(g.VERSION)};
} """


def expected(maximum, ceiling):
    return next((value for value in (8, 4, 2, 1) if value <= min(maximum, ceiling)), 1)


def check_rows(label, row, desired):
    check(label, bool(row["textures"]) and row["engine"] == "webgl2"
          and all(item["anisotropy"] == desired for item in row["textures"]))


def fingerprint(row):
    return (row["bytes"], row["reductions"], [
        {key: value for key, value in item.items() if key != "anisotropy"}
        for item in row["textures"]])


with ZipFile(ROOT/"examples/lumi/Lumi.zip") as archive:
    origin = json.loads(archive.read("Lumi/ORIGINE.json"))
    assert origin["license"] == "CC0-1.0"
    model = archive.read("Lumi/Lumi.pmx")
    texture = archive.read("Lumi/TISSU.tga")

proof = dict(test="tests/texture_quality.py",
             fixture=dict(model="CC0 Lumi", modelSHA256=sha256(model).hexdigest(),
                          textureSHA256=sha256(texture).hexdigest()), states={})

with project(880, 620) as page:
    page.set_default_timeout(120_000)
    # The bundle may be regenerated while another development task is running.
    # Attribute measurements to the response actually evaluated by this document.
    response = page.reload(wait_until="domcontentloaded")
    page.wait_for_function(READY)
    served = response.body()
    helper_source = (ROOT/"src/texture-quality.js").read_bytes()
    check("The real HTTP document contains the helper under test",
          response.status == 200 and helper_source in served)
    proof["build"] = sha256(served).hexdigest()
    proof["helper"] = sha256(helper_source).hexdigest()
    proof["native"] = page.evaluate(SETUP, dict(model=base64.b64encode(model).decode(),
                                               texture=base64.b64encode(texture).decode()))
    proof["browser"] = page.context.browser.version
    capability = proof["native"]["capability"]
    maximum = capability["maximum"]
    high = expected(maximum, 8) if capability["supported"] else 1
    compact = expected(maximum, 4) if capability["supported"] else 1
    for kind in ("MMD", "GLB"):
        page.evaluate("async kind=>{const s=qualityStage;s.quality=2;s.touchDisplay=false;"
                      "s.forcedTier=0;s.cinematicLighting=true;await window['qualityLoad'+kind]();}", kind)
        imported = page.evaluate("qualityRead()")
        check_rows(kind+" loader sets the native GPU filter or declared driver fallback", imported, high)
        check(kind+" keeps its full small source texture", imported["reductions"] == 0)
        if kind == "MMD":
            check("MMD keeps the original TGA Blob and decoded pixel data",
                  all(row["blobSHA256"] == proof["fixture"]["textureSHA256"]
                      and row["decodedSHA256"] for row in imported["textures"]))
        else:
            check("GLB keeps the generated PNG bytes and dimensions",
                  all(row["blobSHA256"] == proof["native"]["pngSHA256"]
                      and row["width"] == 128 and row["height"] == 64 for row in imported["textures"]))
        states = dict(imported=imported)
        for name, options, value in (
            ("pressure", dict(forcedTier=2), 1),
            ("restored", dict(forcedTier=0), high),
            ("mobile", dict(touchDisplay=True), compact),
            ("classic", dict(cinematicLighting=False), 1),
            ("high", dict(touchDisplay=False, cinematicLighting=True), high),
        ):
            row = page.evaluate("qualityCheckProfile", options)
            check_rows(kind+" / "+name+" is reflected in actual texture parameters", row, value)
            check(kind+" / "+name+" preserves unit, binding and source data",
                  row["preserved"] and fingerprint(row) == fingerprint(imported))
            states[name] = row
        proof["states"][kind] = states
        # Simulate the detector's pressure level, then let render propagate it.
        # The test never invokes the quality helper or Stage method in this path.
        automatic = {}
        page.evaluate("qualityBeginRenderChecks()")
        for name, options, value, applications in (
            ("pressure", dict(level=2, touchDisplay=False, reducedEffects=False,
                              cinematicLighting=True, quality=2), 1, 1),
            ("pressure_unchanged", dict(level=2), 1, 0),
            ("recovery", dict(level=0), high, 1),
            ("mobile", dict(level=0, touchDisplay=True), compact, 1),
            ("reduced", dict(level=0, reducedEffects=True), 1, 1),
            ("high", dict(level=0, touchDisplay=False, reducedEffects=False), high, 1),
            ("classic", dict(level=0, cinematicLighting=False), 1, 1),
            ("high_again", dict(level=0, cinematicLighting=True), high, 1),
        ):
            row = page.evaluate("qualityRenderProfile", options)
            check_rows(kind+" / render / "+name+" automatically updates the GPU filter", row, value)
            check(kind+" / render / "+name+" preserves sources and avoids redundant reapplication",
                  row["rendered"] and row["applied"] == applications
                  and fingerprint(row) == fingerprint(imported))
            automatic[name] = row
        page.evaluate("qualityEndRenderChecks()")
        proof.setdefault("renderProfiles", {})[kind] = automatic

        # A newly loaded model can inherit a pressure filter while the old
        # owner's cached budget is already high. Its first frame must repair it.
        page.evaluate("""async kind=>{
            qualityStage.budget.level=2;
            await window['qualityLoad'+kind]();
            qualityBeginRenderChecks();
        }""", kind)
        replaced = page.evaluate("qualityRenderProfile", dict(level=0))
        check_rows(kind+" replacement receives the current budget on its first frame", replaced, high)
        check(kind+" replacement invalidates only the previous owner's sampler cache",
              replaced["applied"] == 1 and fingerprint(replaced) == fingerprint(imported))
        page.evaluate("qualityEndRenderChecks()")
        proof["renderProfiles"][kind]["replacement"] = replaced

    before = page.evaluate("qualityRead()")
    transition = page.evaluate("""()=>{
        const s=qualityStage,g=qualityGL;
        const extension=g.getExtension('WEBGL_lose_context');
        if (!extension) return {available:false};
        window.qualityLoss=extension;
        window.qualityOldTextures=[...s.custom.textures];
        window.qualityOldGeneration=s.contextGeneration;
        s.onRestored=async()=>{
            try {
                await qualityLoadGLB();
                window.qualityAfterRestore=await qualityRead();
                window.qualityOldHandlesRejected=qualityOldTextures.every(texture=>!g.isTexture(texture));
                window.qualityRestored=true;
            } catch(error) { window.qualityRestoreError=error.message; }
        };
        extension.loseContext();
        return {available:true};
    }""")
    if transition["available"]:
        page.wait_for_function("!qualityStage.available && qualityGL.isContextLost()")
        page.evaluate("qualityLoss.restoreContext()")
        page.wait_for_function("window.qualityRestored || window.qualityRestoreError")
        check("Context restoration reloads the original GLB without an exception",
              not page.evaluate("window.qualityRestoreError || ''"))
        after = page.evaluate("qualityAfterRestore")
        check_rows("Restored GPU texture receives the supported high-quality filter", after, high)
        check("Context restoration replaces GPU handles while retaining source bytes",
              page.evaluate("qualityOldHandlesRejected && qualityStage.contextGeneration>qualityOldGeneration")
              and fingerprint(after) == fingerprint(before))
        proof["contextRestoration"] = after
    else:
        proof["contextRestoration"] = dict(available=False, reason="WEBGL_lose_context unavailable")
        print("Context restoration unavailable on this driver", flush=True)
    check("The GLB input buffer stays unchanged",
          page.evaluate("qualityHash(qualityGLB)") == proof["native"]["glbSHA256"])
    check("The original MMD input buffer stays unchanged",
          page.evaluate("qualityHash(qualityMMD.model)") == proof["fixture"]["modelSHA256"])
    page.evaluate("qualityStage.render(0,120,{preview:true})")
    check("Native quality validation never activates the Three renderer",
          page.evaluate("qualityStage.renderEngine==='webgl2' && !qualityStage.threeActive"))

OUT.mkdir(parents=True, exist_ok=True)
(OUT/"texture-quality.json").write_text(json.dumps(proof, indent=2)+"\n")
print("Native anisotropy", capability, flush=True)
