"""Independent planar rigid-body reference, using the distributed PMX/PMD files.

Freeze the parent of each hinge in turn to isolate its stiffness. Compare an
initial tangential push under gravity to an RK4 solution of the torque equation.
Integrate at 960 Hz, sample at the engine rate. No collision or global damping.
"""
import json
import math
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = r"""
const M=require('./src/mmd-core'),P=require('./src/secondary-physics'),fs=require('node:fs');
const samples=[];
for(const path of process.argv.slice(1)){
    const bytes=Uint8Array.from(fs.readFileSync(path)).buffer;
    const m=(path.endsWith('.pmx')?M.parsePmx:M.parsePmd)(bytes,{full:true});
    const {bodies,joints}=m.physics;
    for(const j of joints){
        const body={...bodies[j.b],bone:-1},pin={...bodies[j.a],bone:-1,mode:0};
        const pivot=j.position,offset=body.position.map((x,i)=>x-pivot[i]);
        const omega=body.shape===2?.52:body.position[1]>pivot[1]?.85:0;
        const data={bodies:[pin,body],joints:[{...j,a:0,b:1}]};
        const results=[];
        for(const fps of [15,30,60,120]){
            const w=new P.World(data,[],{enabled:true,gravity:9.8,damping:0,collisions:false});
            w.update(0,[]);
            const b=w.items[1];b.v=[-omega*offset[1],omega*offset[0],0];b.w=[0,0,omega];
            let angle=[],closure=0;
            for(let f=1;f<=fps*3;f++){
                w.update(f/fps,[]);
                if(fps===120&&f%2)continue;
                angle.push(2*Math.atan2(b.q[2],b.q[3]));
                const anchor=P.math.compose(b,w.joints[0].frameB).p;
                closure=Math.max(closure,Math.hypot(...anchor.map((v,k)=>v-pivot[k])));
            }
            results.push({fps,angle,closure,steps:w.stats.steps});
        }
        samples.push({model:require('node:path').basename(path),joint:j.name,body,offset,
            spring:j.springRotation[2],omega,results});
    }
}
console.log(JSON.stringify(samples));
"""


def integrate(sample):
    body = sample['body']
    mass = body['mass']
    radius, height, _ = body['size']
    x, y, z = sample['offset']
    assert abs(z)<1e-5 and body['shape'] in (0, 2)
    if body['shape']==0:
        inertia = mass*radius**2*2/5
    else:
        # Integrate the slices of a solid capsule. A disc has variance r²/4
        # on one in-plane axis, and its centre is at axial distance s.
        volume, polar = 0., 0.
        for i in range(4096):
            s = (height/2+radius)*(i+.5)/4096
            r2 = radius**2-max(0,s-height/2)**2
            volume += r2
            polar += r2*(s*s+r2/4)
        inertia = mass*polar/volume
    orbit = mass*(x*x+y*y)
    damping = (-inertia*math.log(1-body['angularDamping'])
               -orbit*math.log(1-body['linearDamping']))

    def rhs(theta, speed):
        gravity = -mass*9.8*(x*math.cos(theta)-y*math.sin(theta))
        torque = gravity-sample['spring']*theta-damping*speed
        return speed, torque/(inertia+orbit)

    def advance(state, k, dt):
        return [v+dt*w for v,w in zip(state,k)]

    dt = 1/960
    state = [0.,sample['omega']]
    samples = []
    for frame in range(180):
        for i in range(16):
            a = rhs(*state)
            b = rhs(*advance(state,a,dt/2))
            c = rhs(*advance(state,b,dt/2))
            d = rhs(*advance(state,c,dt))
            state = advance(state,[i+2*j+2*k+l for i,j,k,l in zip(a,b,c,d)],dt/6)
        samples.append(state[0])
    return samples


def measure(sample):
    reference = integrate(sample)
    runs = sample['results']
    assert all(r['steps']==180 for r in runs)
    canonical = runs[2]['angle']
    assert len(canonical)==180
    for run in runs:
        stride = max(1,60//run['fps'])
        assert canonical[stride-1::stride]==run['angle'], 'Frame rate dependence'
    diff = [math.degrees(x-y) for x,y in zip(canonical,reference)]
    rms = math.sqrt(sum(x*x for x in diff)/len(diff))
    peak = max(abs(x) for x in diff)
    closure = max(r['closure'] for r in runs)
    amplitude = max(abs(math.degrees(x)) for x in reference)
    print(f"{sample['model']} {sample['joint']} · excursion {amplitude:.3f}° · "
          f"RMS {rms:.4f}° · pic {peak:.4f}° · ancrage {closure:.7f}")
    return rms,peak,closure


with TemporaryDirectory() as folder:
    pmx = Path(folder)/'Parade.pmx'
    with ZipFile(ROOT/'examples/couture/Defile.zip') as archive:
        pmx.write_bytes(archive.read('Defile/Parade.pmx'))
    files = ['examples/v27/PENDULE.pmx','examples/v27/PHYSIQUE_PMD.pmd',
             'examples/orbite/Vela.pmx','examples/orbite/Kilo.pmd',str(pmx)]
    records = json.loads(subprocess.check_output(['node','-e',SCRIPT,*files],cwd=ROOT))
    assert len(records)==8
    results = [measure(x) for x in records]
    assert all(rms<.035 and peak<.055 and closure<1e-6 for rms,peak,closure in results)
    print('PASS 8 pivots at 4 frame rates, 180 steps per trial, independent 960 Hz torque reference')
