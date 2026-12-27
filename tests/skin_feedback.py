"""Read the actual stage shader output. Both probes share its setup and teardown."""

SETUP = """
    const a=PulseApp;
    if(!window.probe){
        await a.showView('settings');
        const canvas=document.createElement('canvas');
        Object.assign(canvas.style,{position:'fixed',width:'520px',height:'390px',left:'0',top:'0'});
        document.body.append(canvas);
        const stage=new PulseStage.Stage(canvas);
        stage.quality=2;stage.cinematicLighting=true;stage.lights=true;stage.cameraMode='front';
        const g=stage.gl,program=g.createProgram();
        const shaders=g.getAttachedShaders(stage.program);
        for(const shader of shaders)g.attachShader(program,shader);
        g.transformFeedbackVaryings(program,['vWorld','vNormal'],g.INTERLEAVED_ATTRIBS);
        g.linkProgram(program);
        if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
        window.probe={stage,g,program,buffer:g.createBuffer()};
    }
    const {stage,g,program,buffer}=probe;
"""

READ = """
    const pixels=stage.canvas.toDataURL(),skin=model.parts[0].skin;
    g.useProgram(program);
    const u=name=>g.getUniformLocation(program,'u'+name);
    g.uniform1i(u('Bones'),1);
    g.uniform1i(u('Skinned'),1);
    g.uniform1i(u('RigidPalette'),skin.rigid);
    for(const key of ['Model','MVP'])g.uniformMatrix4fv(u(key),false,PulseStage.math.I());
    // An active shadow sampler must not alias a sampler of another type.
    g.activeTexture(g.TEXTURE1);g.bindTexture(g.TEXTURE_2D,stage.boneTex);
    const count=model.pmx.vertexCount,read=new Float32Array(count*6),tf=g.TRANSFORM_FEEDBACK_BUFFER;
    g.bindVertexArray(model.geos[0].vao);
    g.bindBuffer(tf,buffer);g.bufferData(tf,read.byteLength,g.STREAM_READ);
    g.bindBufferBase(tf,0,buffer);
    g.enable(g.RASTERIZER_DISCARD);g.beginTransformFeedback(g.POINTS);
    g.drawArrays(g.POINTS,0,count);
    g.endTransformFeedback();g.disable(g.RASTERIZER_DISCARD);
    g.getBufferSubData(tf,0,read);
    g.bindBufferBase(tf,0,null);g.bindVertexArray(null);g.useProgram(stage.program);
    const error=g.getError();if(error)throw Error('WebGL '+error);
"""
