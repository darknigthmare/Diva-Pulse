"""Read back the stage vertex shader and compare against an independent screw motion.

Circular cross sections use complex numbers in the XZ plane. Four rigid bones
share a vertical axis. This reference neither reads the bone matrices from JS
nor uses the CPU skinning implementation.
"""
from cmath import exp
import base64
import math
import sys
from project_http import project,check,ROOT,OUT

sys.path.insert(0,str(ROOT/'tools'))
from torsion import samples, SECTORS, ROWS


def expected(kind,vertex,angle,scale=None):
    i,j = divmod(vertex,SECTORS)
    u=i/ROWS
    f=.00001 if i==1 else .99999 if i==ROWS-1 else u
    t=math.tau*j/SECTORS
    r=(.52+.21*math.cos(2*math.pi*u)+.12*math.sin(5*math.pi*u))*(1+.12*math.cos(6*t))
    xz=r*exp(1j*t)
    ny=(.42*math.pi*math.sin(math.tau*u)-.6*math.pi*math.cos(5*math.pi*u))/4
    mag=math.hypot(ny,1)
    normal=exp(1j*t)/mag
    height=4*u
    if kind=='SDEF':
        lo=min(2,int(3*f))
        wb=3*f-lo
        weights=[0.]*4
        weights[lo]=1-wb
        weights[lo+1]=wb
    else:
        weights=[(1-f)**3,3*f*(1-f)**2,3*f*f*(1-f),f**3]
    rotations=[angle*k/3 for k in range(4)]
    if scale and weights[3]>.0000001:
        # Explicit matrix fallback. Each axis is transformed first, then
        # interpolated. The dual-quaternion rotation shortcut cannot preserve scale.
        def affine(v):
            a,b,c=scale
            stretched=v.real*a+1j*v.imag*c
            return sum(w*(stretched if k==3 else v)*exp(-1j*rotations[k]) for k,w in enumerate(weights))
        full=weights[3]
        pos=affine(xz)
        y=height+full*(height-4)*(scale[1]-1)+sum(w*.12*a for w,a in zip(weights,rotations))
        dx,dz=affine(1+0j),affine(1j)
        determinant=dx.real*dz.imag-dz.real*dx.imag
        if abs(determinant)<1e-8:
            return [pos.real,y,pos.imag],None
        nx=(normal.real*dz.imag-normal.imag*dx.imag)/determinant
        nz=(normal.imag*dx.real-normal.real*dz.real)/determinant
        nn=[nx,(ny/mag)/(1+full*(scale[1]-1)),nz]
        return [pos.real,y,pos.imag],[a/math.hypot(*nn) for a in nn]
    if kind=='SDEF':
        center=.1+.04j
        delta=.45+.21j
        az,bz=exp(-1j*rotations[lo]),exp(-1j*rotations[lo+1])
        turn=exp(-1j*f*angle)
        pos=(xz-center)*turn+center*((1-wb)*az+wb*bz)+.5*wb*(1-wb)*delta*(az-bz)
        y=height+.12*f*angle
    else:
        # Along a shared screw axis, normalized dual quaternions reduce to
        # a complex half-angle sum and its translation derivative.
        z=[w*exp(.5j*a) for w,a in zip(weights,rotations)]
        rotation=sum(z)
        turn=rotation.conjugate()/rotation
        pos=xz*turn
        y=height+(sum(c*.12*a for c,a in zip(z,rotations))/rotation).real
    n=normal*turn
    return [pos.real,y,pos.imag],[n.real,ny/mag,n.imag]


capture="""async ({kind,time,scale})=>{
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
    if(kind!==probe.loaded){
        const bin=async name=>(await fetch('examples/torsion/'+name)).arrayBuffer();
        await stage.loadMMD(await bin('Verriere-'+kind+'.pmx'),[await bin('Torsion.vmd')]);
        probe.loaded=kind;
    }
    const model=stage.custom;
    model.bones[1].s=scale||[1,1,1];
    stage.render(time,120,{preview:true});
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
    return {read:[...read],fallback:stage.diagnostics().nonRigidPalettes,pixels};
}"""
for name,data in samples().items():
    assert (ROOT/'examples/torsion'/name).read_bytes()==data
with project(680,510) as page:
    for kind in ['SDEF','QDEF']:
        shapes={}
        for time,angle,scale in [(2,2.6,None),(0,0,None),(4,-2.6,None),(2,2.6,None),
                                 (1,1.3,[1.52,.68,.43]),(1,1.3,[-1.,1.,1.])]:
            frame=page.evaluate(capture,dict(kind=kind,time=time,scale=scale))
            assert frame['fallback']==int(bool(scale))
            raw=frame['read']
            assert len(raw)==(ROWS+1)*SECTORS*6 and all(math.isfinite(x) for x in raw)
            pmax,nmax=0,0
            for index in range(len(raw)//6):
                pos,n=expected(kind,index,angle,scale)
                pmax=max(pmax,math.dist(pos,raw[index*6:index*6+3]))
                if n:nmax=max(nmax,math.dist(n,raw[index*6+3:index*6+6]))
            print(kind,time,scale,'max position',pmax,'max normal',nmax)
            assert pmax<2e-5 and nmax<2e-5
            if not scale:
                if time in shapes:assert shapes[time]==frame['pixels']
                shapes[time]=frame['pixels']
                (OUT/f'torsion-{kind}-{time}.png').write_bytes(base64.b64decode(frame['pixels'].split(',')[1]))
        check(kind+' three different poses, exact rewind and bounded position and normal errors',len(set(shapes.values()))==3)
