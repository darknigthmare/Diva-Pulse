"""Optional offline Three.js backend: real UI, MMD GPU skinning and native recovery.

Uses the shipped CC0 Lumi and torsion fixtures on a disposable HTTP origin.
No external model, music, network service or persistent browser profile is used.
"""
import base64
import hashlib
import json
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import TimeoutError as PlaywrightTimeoutError
from model_corpus import IMPORT, sources
from project_http import OUT, READY, ROOT, check, project
sys.path.insert(0,str(ROOT/'tools'))
from torsion import ROWS, SECTORS


SETUP = r"""async()=>{
    const a=window.threeApp=PulseApp,s=window.threeStage=a.stage;
    await a.showView('settings');
    if(!s.available||!PulseThreeStage?.Renderer)throw Error('Three.js/WebGL2 integration missing');
    window.threeCanvas=s.canvas;window.threeGL=s.gl;window.threeGeneration=s.contextGeneration;
    window.threeSnapshot=async()=>JSON.stringify({song:a.song,chart:PulseCore.chartSignature(a.chart),
        songs:await a.store.all('songs'),assets:(await a.store.all('assets')).map(x=>[x.id,x.kind,x.blob?.size])});
    window.threeConfigure=()=>{
        s.autoShowPlan=null;s.events=[];s.cameraMode='front';s.dance='wave';
        s.quality=1.5;s.cinematicLighting=true;s.concertDetails=false;s.adaptiveRendering=false;
        s.reduceMotion=false;s.reducedEffects=false;s.touchDisplay=false;s.previewLimit=[640,360];
        s.secondarySettings=PulseSecondaryPhysics.normalize({enabled:false});
        s.venue={look:'local',crowd:'off',props:false,seed:37};
    };
    window.threeRender=time=>s.render(time,120,{preview:true,opening:{width:640,height:360,tier:0}});
    window.threeCapture=time=>{
        threeRender(time);
        const roots=s.director?.models?.map(m=>m.root)||(s.custom?[s.custom.root]:s.rigs),pose=[];
        const visit=n=>{pose.push(...n.world);n.children.forEach(visit);};roots.forEach(visit);
        let texturedMeshes=0,gpuSkinnedMeshes=0;
        s.threeRenderer?.scene.traverse(n=>{
            if(!n.isMesh||!n.visible)return;
            const materials=Array.isArray(n.material)?n.material:[n.material];
            if(materials.some(m=>m.map))texturedMeshes++;
            if(n.geometry?.getAttribute('joints'))gpuSkinnedMeshes++;
        });
        const actors=s.director?.models||(s.custom?[s.custom]:[]);
        const activeMorphs=actors.reduce((sum,m)=>sum+(m.activeExpressions||0),0);
        const morphDelta=actors.reduce((sum,m)=>sum+(m.vertexMorphed?
            m.vertexScratch.reduce((n,v,i)=>n+Math.abs(v-m.pmx.positions[i]),0):0),0);
        return {image:s.screenshot(),pose:JSON.stringify(pose),eye:Array.from(s.eye),target:Array.from(s.target),
            diagnostics:s.diagnostics(),texturedMeshes,gpuSkinnedMeshes,activeMorphs,morphDelta,
            sameContext:s.gl===threeGL&&s.canvas===threeCanvas&&s.canvas.getContext('webgl2')===threeGL,
            programNative:s.gl.getParameter(s.gl.CURRENT_PROGRAM)===s.program,
            framebufferDefault:s.gl.getParameter(s.gl.FRAMEBUFFER_BINDING)===null,glError:s.gl.getError()};
    };
    threeConfigure();s.setStage('foundry');
    s.setCast([PulseStage.defaultAvatar,PulseStage.AVATARS.find(a=>a.id==='len')?.id||PulseStage.AVATARS[1].id]);
    return {scene:a.song.scene,defaultEngine:s.diagnostics().requestedEngine};
}"""


# Read the actual compiled Three vertex shader, rather than a replacement renderer.
# Its view-space varying is negated under an identity view to match native vWorld.
GPU_PROBE = r"""()=>{
    const s=threeStage,g=s.gl,model=s.director?.models[0]||s.custom,n=model.parts[0],bridge=s.threeRenderer;
    if(!bridge||s.diagnostics().renderEngine!=='three')throw Error('Three backend is not drawing');
    const shaderSource=program=>{
        const vertex=g.getAttachedShaders(program).find(sh=>g.getShaderParameter(sh,g.SHADER_TYPE)===g.VERTEX_SHADER);
        return vertex&&g.getShaderSource(vertex);
    };
    const threeSource=bridge.renderer.info.programs.map(p=>shaderSource(p.program)).find(source=>
        source?.includes('advancedSkin(pulseP,pulseN)')&&source.includes('vViewPosition')&&source.includes('vNormal'));
    if(!threeSource)throw Error('Actual Three GPU skinning shader missing');
    const nativeSource=shaderSource(s.program),geo=n.geo,count=model.pmx.vertexCount;
    const palette=PulseThreeStage.buildPalette(n),nativePalette=n.skin._palette;
    if(!nativePalette)throw Error('Native reference palette not sampled before the backend switch');
    const created={shaders:[],programs:[],buffers:[],vaos:[],textures:[],feedback:[]};
    function shader(type,source){
        const value=g.createShader(type);created.shaders.push(value);g.shaderSource(value,source);g.compileShader(value);
        if(!g.getShaderParameter(value,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(value));return value;
    }
    function read(source,three){
        const program=g.createProgram();created.programs.push(program);
        g.attachShader(program,shader(g.VERTEX_SHADER,source));
        g.attachShader(program,shader(g.FRAGMENT_SHADER,'#version 300 es\nprecision highp float;out vec4 color;void main(){color=vec4(0.);}'));
        g.transformFeedbackVaryings(program,three?['vViewPosition','vNormal']:['vWorld','vNormal'],g.INTERLEAVED_ATTRIBS);
        g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
        g.useProgram(program);
        const loc=name=>g.getUniformLocation(program,name),I=PulseStage.math.I();
        for(const name of ['modelMatrix','modelViewMatrix','projectionMatrix','viewMatrix','uModel','uMVP','uView']){
            const at=loc(name);if(at!==null)g.uniformMatrix4fv(at,false,I);
        }
        if(loc('normalMatrix')!==null)g.uniformMatrix3fv(loc('normalMatrix'),false,[1,0,0,0,1,0,0,0,1]);
        for(const [name,value] of [['uSkinned',1],['uInstanced',0],['uRigidPalette',+palette.rigid],['isOrthographic',0]])
            if(loc(name)!==null)g.uniform1i(loc(name),value);
        const texture=g.createTexture();created.textures.push(texture);g.activeTexture(g.TEXTURE0);g.bindTexture(g.TEXTURE_2D,texture);
        g.texImage2D(g.TEXTURE_2D,0,g.RGBA32F,4,n.skin.joints.length,0,g.RGBA,g.FLOAT,three?palette.data:nativePalette);
        g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.NEAREST);g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.NEAREST);
        g.uniform1i(loc(three?'uPulseBones':'uBones'),0);
        const vao=g.createVertexArray();created.vaos.push(vao);g.bindVertexArray(vao);
        for(const [name,key,size] of [['position','positions',3],['normal','normals',3],['uv','uv',2],
            ['joints','joints',4],['weights','weights',4],['skinType','skinTypes',1],
            ['sdefC','sdefC',3],['sdefR0','sdefR0',3],['sdefR1','sdefR1',3]]){
            const at=g.getAttribLocation(program,name);if(at<0)continue;
            const buffer=g.createBuffer();created.buffers.push(buffer);g.bindBuffer(g.ARRAY_BUFFER,buffer);
            g.bufferData(g.ARRAY_BUFFER,geo[key]||new Float32Array(count*size),g.STATIC_DRAW);
            g.enableVertexAttribArray(at);g.vertexAttribPointer(at,size,g.FLOAT,false,0,0);
        }
        const output=new Float32Array(count*6),buffer=g.createBuffer(),feedback=g.createTransformFeedback();
        created.buffers.push(buffer);created.feedback.push(feedback);g.bindTransformFeedback(g.TRANSFORM_FEEDBACK,feedback);
        g.bindBuffer(g.TRANSFORM_FEEDBACK_BUFFER,buffer);g.bufferData(g.TRANSFORM_FEEDBACK_BUFFER,output.byteLength,g.STREAM_READ);
        g.bindBufferBase(g.TRANSFORM_FEEDBACK_BUFFER,0,buffer);g.enable(g.RASTERIZER_DISCARD);
        g.beginTransformFeedback(g.POINTS);g.drawArrays(g.POINTS,0,count);g.endTransformFeedback();g.disable(g.RASTERIZER_DISCARD);
        g.getBufferSubData(g.TRANSFORM_FEEDBACK_BUFFER,0,output);g.bindBufferBase(g.TRANSFORM_FEEDBACK_BUFFER,0,null);
        g.bindTransformFeedback(g.TRANSFORM_FEEDBACK,null);g.bindVertexArray(null);return output;
    }
    try{
        const native=read(nativeSource,false),actual=read(threeSource,true);let position=0,normal=0;
        for(let i=0;i<actual.length;i++){
            if(!Number.isFinite(actual[i])||!Number.isFinite(native[i]))throw Error('Non-finite GPU position or normal');
            if(i%6<3)position=Math.max(position,Math.abs(actual[i]+native[i]));
            else normal=Math.max(normal,Math.abs(actual[i]-native[i]));
        }
        return {vertices:count,positionError:position,normalError:normal,
            sdefVertices:model.pmx.weightTypes.filter(t=>t===3).length,
            qdefVertices:model.pmx.weightTypes.filter(t=>t===4).length,glError:g.getError()};
    }finally{
        g.disable(g.RASTERIZER_DISCARD);g.bindTransformFeedback(g.TRANSFORM_FEEDBACK,null);g.bindVertexArray(null);
        for(const item of created.feedback)g.deleteTransformFeedback(item);
        for(const item of created.vaos)g.deleteVertexArray(item);
        for(const item of created.buffers)g.deleteBuffer(item);
        for(const item of created.textures)g.deleteTexture(item);
        for(const item of created.programs)g.deleteProgram(item);
        for(const item of created.shaders)g.deleteShader(item);
        s.restoreNativeState();
    }
}"""


def select_engine(page, mode):
    page.select_option('#renderEngine',mode)
    try:
        page.wait_for_function("mode=>threeApp.settings.renderEngine===mode&&threeStage.renderEngine===mode",arg=mode,timeout=10000)
    except PlaywrightTimeoutError as error:
        state=page.evaluate("""async()=>({selected:renderEngine.value,settings:threeApp.settings.renderEngine,
            stage:threeStage.renderEngine,saved:(await threeApp.store.get('settings','preferences'))?.renderEngine,
            readOnly:threeApp.store.readOnly,busy:threeApp.busy,warning:document.getElementById('issueDetail')?.value})""")
        raise AssertionError('Engine UI did not commit: '+json.dumps(state)) from error
    saved=page.evaluate("async()=> (await threeApp.store.get('settings','preferences')).renderEngine")
    check('UI preference commits '+mode,saved==mode)
    page.evaluate('threeConfigure()')


def wait_three(page,time):
    try:
        page.wait_for_function("""time=>{
            threeRender(time);const d=threeStage.diagnostics();
            return d.renderEngine==='three'&&d.three?.pendingTextures===0&&!d.threeError;
        }""",arg=time,timeout=60000,polling=100)
    except PlaywrightTimeoutError as error:
        raise AssertionError('Three backend did not become ready: '+json.dumps(page.evaluate('threeStage.diagnostics()'))) from error


def capture(page,name,time,reports):
    value=page.evaluate('threeCapture',time)
    png=base64.b64decode(value.pop('image').split(',',1)[1]);pose=value.pop('pose')
    OUT.mkdir(parents=True,exist_ok=True);(OUT/('three-'+name+'.png')).write_bytes(png)
    value.update(name=name,image=hashlib.sha256(png).hexdigest(),pose=hashlib.sha256(pose.encode()).hexdigest())
    print('OBSERVED',json.dumps(value),flush=True)
    check(name+' keeps the canvas, context and native GL state',value['sameContext'] and value['programNative'] and value['framebufferDefault'] and value['glError']==0)
    reports.append(value);return value


def main():
    sources('lumi/Lumi.zip');sources('torsion')
    reports=[];probes=[]
    build=hashlib.sha256((ROOT/'index.html').read_bytes()).hexdigest()
    with project(1100,760) as page:
        page.set_default_timeout(60000)
        setup=page.evaluate(SETUP)
        page.locator('#adaptiveRendering').uncheck()
        page.wait_for_function('!threeApp.settings.adaptiveRendering&&!threeStage.adaptiveRendering')
        page.evaluate('threeConfigure()')
        check('Classic rendering remains the default',setup['defaultEngine']=='webgl2')
        source=page.evaluate('threeSnapshot()')
        baseline=capture(page,'procedural-webgl2',2.2,reports)
        select_engine(page,'three');wait_three(page,2.2)
        detailed=capture(page,'procedural-three',2.2,reports)
        check('Three draws the procedural ensemble with its actual offline renderer',
              detailed['diagnostics']['renderEngine']=='three' and detailed['diagnostics']['three']['drawCalls']>0 and
              detailed['diagnostics']['three']['triangles']>0 and detailed['image']!=baseline['image'] and detailed['pose']==baseline['pose'])
        page.select_option('#graphicsQuality','1')
        page.wait_for_function('threeApp.settings.graphicsQuality===1&&threeStage.quality===1&&!graphicsQuality.disabled')
        economy=capture(page,'procedural-three-economy',2.2,reports)
        hint=page.locator('#renderReport').inner_text()
        check('Economy quality preserves the Three preference and explicitly explains the active classic fallback',
              economy['diagnostics']['requestedEngine']=='three' and economy['diagnostics']['renderEngine']=='webgl2' and
              'Three.js en attente' in hint and 'Rendu classique actif' in hint and
              page.evaluate("async()=> (await threeApp.store.get('settings','preferences')).graphicsQuality") == 1)
        page.select_option('#graphicsQuality','1.5')
        page.wait_for_function('threeApp.settings.graphicsQuality===1.5&&threeStage.quality===1.5&&!graphicsQuality.disabled')
        page.evaluate('threeConfigure()');wait_three(page,2.2)
        balanced=capture(page,'procedural-three-balanced',2.2,reports)
        check('Balanced quality reactivates Three after a committed UI quality change',
              balanced['diagnostics']['renderEngine']=='three' and balanced['diagnostics']['requestedEngine']=='three' and
              balanced['pose']==detailed['pose'] and
              page.evaluate("async()=> (await threeApp.store.get('settings','preferences')).graphicsQuality") == 1.5)
        select_engine(page,'webgl2')
        restored=capture(page,'procedural-restored',2.2,reports)
        check('Returning to classic restores the exact frame after Three state changes',restored['image']==baseline['image'])
        check('Rendering preferences leave the scene, chart and library unchanged',page.evaluate('threeSnapshot()')==source)

        page.evaluate(IMPORT,'lumi/Lumi.zip');page.evaluate('threeConfigure()')
        source=page.evaluate('threeSnapshot()')
        page.evaluate("threeStage.faceTrack=PulseFace.validate({mode:'manual',duration:16,respectVmd:false,keys:[{time:0,open:0},{time:16,open:0}]})")
        lumi_native=capture(page,'lumi-webgl2',1.25,reports)
        select_engine(page,'three');wait_three(page,1.25)
        lumi=capture(page,'lumi-three-neutral',1.25,reports)
        check('Lumi uses real textures and GPU-skinned material meshes in Three',
              lumi['texturedMeshes']>0 and lumi['gpuSkinnedMeshes']>0 and lumi['diagnostics']['three']['textureBytes']>0 and
              lumi['diagnostics']['three']['gpuSkinning'] and not lumi['diagnostics']['three']['cpuSkinning'] and lumi['pose']==lumi_native['pose'])
        page.evaluate("threeStage.faceTrack=PulseFace.validate({mode:'manual',duration:16,respectVmd:false,keys:[{time:0,open:.8},{time:16,open:.8}]})")
        opened=capture(page,'lumi-three-open',1.25,reports)
        check('Lumi expressions deform the displayed textured surface at the same pose',
              opened['activeMorphs']>0 and opened['morphDelta']>0 and opened['image']!=lumi['image'])
        later=capture(page,'lumi-three-later',2.25,reports)
        rewind=capture(page,'lumi-three-rewind',1.25,reports)
        check('Lumi animation and backward seek remain deterministic',later['pose']!=opened['pose'] and rewind['image']==opened['image'] and rewind['pose']==opened['pose'])
        select_engine(page,'webgl2');page.evaluate("threeStage.faceTrack=PulseFace.validate({mode:'off',duration:16})")
        native_before_error=capture(page,'lumi-before-backend-error',1.25,reports)
        select_engine(page,'three');wait_three(page,1.25)
        page.evaluate("()=>{threeStage.threeRenderer.render=()=>{throw Error('Controlled Three renderer failure')};return true;}")
        fallback=capture(page,'lumi-error-fallback',1.25,reports)
        check('A backend exception falls back to the exact native frame without replacing the context',
              fallback['diagnostics']['renderEngine']=='webgl2' and fallback['diagnostics']['requestedEngine']=='three' and
              'Controlled Three renderer failure' in fallback['diagnostics']['threeError'] and fallback['image']==native_before_error['image'])
        check('Lumi display, expressions and fallback preserve its committed source and library',page.evaluate('threeSnapshot()')==source)

        for kind,weight in [('SDEF',3),('QDEF',4)]:
            select_engine(page,'webgl2');page.evaluate(IMPORT,'torsion/Verriere-'+kind+'.pmx');page.evaluate('threeConfigure()')
            page.evaluate("threeStage.faceTrack=PulseFace.validate({mode:'off',duration:16})")
            source=page.evaluate('threeSnapshot()')
            native=capture(page,kind.lower()+'-webgl2',2,reports)
            select_engine(page,'three');wait_three(page,2)
            actual=capture(page,kind.lower()+'-three',2,reports)
            probe=page.evaluate(GPU_PROBE);probe['kind']=kind;probes.append(probe)
            print('OBSERVED GPU',json.dumps(probe),flush=True)
            check(kind+' actual Three GPU vertices and normals match the native shader',
                  probe['vertices']==(ROWS+1)*SECTORS and probe['sdefVertices' if weight==3 else 'qdefVertices']==(ROWS+1)*SECTORS and
                  probe['positionError']<2e-5 and probe['normalError']<2e-5 and probe['glError']==0 and actual['pose']==native['pose'])
            check(kind+' renderer leaves source records unchanged',page.evaluate('threeSnapshot()')==source)

        before=capture(page,'before-context-loss',2,reports)
        generation=page.evaluate('threeStage.contextGeneration')
        page.evaluate("""()=>new Promise(resolve=>{
            const extension=threeGL.getExtension('WEBGL_lose_context');if(!extension)throw Error('Context loss extension missing');
            threeCanvas.addEventListener('webglcontextlost',()=>{setTimeout(()=>extension.restoreContext(),50);resolve();},{once:true});
            extension.loseContext();
        })""")
        page.wait_for_function('threeStage.available&&!threeApp.sceneRestoring&&(threeStage.director||threeStage.custom)')
        page.evaluate('threeConfigure()');wait_three(page,2)
        recovered=capture(page,'after-context-loss',2,reports)
        check('Three and native resources rebuild after real context loss on the same canvas and context',
              page.evaluate('threeStage.contextGeneration')>generation and recovered['sameContext'] and recovered['pose']==before['pose'] and
              recovered['diagnostics']['three']['pendingTextures']==0 and recovered['diagnostics']['renderEngine']=='three')
        check('Context recovery preserves the committed scene, assets and chart',page.evaluate('threeSnapshot()')==source)
    (OUT/'three-stage.json').write_text(json.dumps(dict(build=build,
        codeSha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
        dirty=bool(subprocess.check_output(['git','status','--porcelain'],cwd=ROOT,text=True).strip()),
        renderer='Chromium WebGL2 ANGLE SwiftShader',captures=reports,gpu=probes),indent=2))


if __name__=='__main__':
    main()
