"""Verify PMX fabric *after* BDEF skinning using WebGL2 transform feedback."""
import json
import os
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]
fixtures = json.loads(subprocess.check_output(
    ['node', 'tests/cloth_motion.cjs', '--fixtures'], cwd=ROOT))
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv('CHROMIUM_PATH', '/usr/bin/chromium'),
        args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    page = browser.new_page()
    page.set_content('<canvas style="width:480px;height:270px"></canvas>')
    for module in ('core', 'skinning', 'skeleton', 'physics-data', 'segment-contact', 'secondary-physics',
                   'mmd-core', 'mmd-compat', 'mmd-surface', 'stage-path', 'scene-resources', 'stage-framing',
                   'rig-map', 'camera-bounds', 'director-core', 'stage'):
        page.add_script_tag(path=ROOT / 'src' / (module + '.js'))
    result = page.evaluate('''async ([bdef2,bdef4,motion]) => {
        const decode = s => Uint8Array.from(atob(s),x=>x.charCodeAt(0)).buffer;
        const stage = new PulseStage.Stage(document.querySelector('canvas'));
        if(!stage.available)throw Error(stage.initError);
        stage.environment.hidden = true;
        stage.lights = false;
        const gl = stage.gl, program = gl.createProgram();
        function attach(type,source){
            const shader=gl.createShader(type);
            gl.shaderSource(shader,source);
            gl.compileShader(shader);
            if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
            gl.attachShader(program,shader);
            gl.deleteShader(shader);
        }
        attach(gl.VERTEX_SHADER,`#version 300 es
            precision highp float;
            layout(location=0) in vec3 position;
            layout(location=1) in vec3 normal;
            layout(location=3) in vec4 joints;
            layout(location=4) in vec4 weights;
            layout(location=5) in float skinType;
            layout(location=6) in vec3 sdefC;
            layout(location=7) in vec3 sdefR0;
            layout(location=8) in vec3 sdefR1;
            uniform highp sampler2D palette;
            out vec3 posed,rotated;
            mat4 bone(int i){
                return mat4(texelFetch(palette,ivec2(0,i),0),texelFetch(palette,ivec2(1,i),0),
                    texelFetch(palette,ivec2(2,i),0),texelFetch(palette,ivec2(3,i),0));
            }
            ${PulseSkinning.glsl}
            void main(){
                posed=position; rotated=normal; advancedSkin(posed,rotated);
                rotated=normalize(rotated); gl_Position=vec4(posed,1.);
            }`);
        attach(gl.FRAGMENT_SHADER,`#version 300 es
            precision highp float; out vec4 c; void main(){c=vec4(1.);}`);
        gl.transformFeedbackVaryings(program,['posed','rotated'],gl.INTERLEAVED_ATTRIBS);
        gl.linkProgram(program);
        if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
        const buffer=gl.createBuffer(), tf=gl.TRANSFORM_FEEDBACK_BUFFER;
        function capture(m){
            const data=new Float32Array(6*m.pmx.vertexCount);
            gl.useProgram(program);
            gl.uniform1i(gl.getUniformLocation(program,'palette'),1);
            gl.bindVertexArray(m.geos[0].vao);
            gl.bindBuffer(tf,buffer);
            gl.bufferData(tf,data.byteLength,gl.STREAM_READ);
            gl.bindBufferBase(tf,0,buffer);
            gl.enable(gl.RASTERIZER_DISCARD);
            gl.beginTransformFeedback(gl.POINTS);
            gl.drawArrays(gl.POINTS,0,m.pmx.vertexCount);
            gl.endTransformFeedback();
            gl.disable(gl.RASTERIZER_DISCARD);
            gl.getBufferSubData(tf,0,data);
            gl.bindBufferBase(tf,0,null);
            gl.bindVertexArray(null);
            gl.useProgram(stage.program);
            if(gl.getError() || !data.every(Number.isFinite))throw Error('Invalid feedback');
            return [...data];
        }
        const output=[];
        for(const encoded of [bdef2,bdef4]){
            await stage.loadMMD(decode(encoded),[decode(motion)]);
            const m=stage.custom;
            m.loop=false;
            stage.secondarySettings={enabled:true,gravity:5,collisions:false};
            stage.render(0);
            stage.render(.2);
            if(m.secondaryError)throw Error(m.secondaryError);
            const points=m.secondaryWorld.cloth.points.map(p=>p.p);
            const active=capture(m);
            stage.render(.2);
            const paused=capture(m);
            stage.secondarySettings={enabled:false};
            stage.render(.2);
            const animated=capture(m);
            output.push({active,paused,animated,points});
        }
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        return output;
    }''', fixtures)
    browser.close()

for count, item in zip((2, 4), result):
    output = item['active']
    assert output == item['paused']
    for i in range(3):
        assert output[6*i:6*i+3] == item['animated'][6*i:6*i+3]
    assert abs(output[1]) > .01, 'Pinned vertices must follow the VMD'
    assert abs(output[19] - item['animated'][19]) > .025, 'Free vertices must move'
    maximum = 0
    for i, point in enumerate(item['points']):
        pos = output[6*i:6*i+3]
        normal = output[6*i+3:6*i+6]
        maximum = max(maximum, *(abs(v-w) for v, w in zip(point, pos)))
        assert abs(sum(v*v for v in normal)-1) < 1e-5
    assert maximum < 1e-5, maximum
    print(f'PASS WebGL2 BDEF{count} fabric after VMD and skinning, max error {maximum:.2g}')
