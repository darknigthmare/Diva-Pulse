"""MMD-05/06. Independent PMX vertices and 3D hierarchy vs WebGL and JS.

Vela and Aube are the two original articulated PMX leads of Relais. The
reference starts from each solved joint's local position, quaternion and
scale. It never uses the JavaScript palette, matrix decomposition or skinning
to calculate its expected pose. No image library or external assets needed.
"""
import base64
import hashlib
import json
import math
import struct
from collections import Counter

from project_http import OUT, ROOT, check, project
from skin_feedback import SETUP, READ

ACTORS = ('orbite/Vela.pmx', 'relais/Aube.pmx')
TRACK = 'relais/Relais.vmd'
TOLERANCE = 3e-5


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read_vertices(data, stress):
    """Read the three weight types used by the original PMX 2.1 files.

    Optionally vary weights and centers *in a private copy*. Keep bind
    geometry, hierarchy, motion, morphs and every section offset intact.
    """
    assert data[:4] == b'PMX ' and data[8:17] == bytes([8,1,0,4,2,2,2,2,2])
    u32 = lambda i: struct.unpack_from('<I', data, i)[0]
    offset = 17
    for _ in range(4):
        offset += 4 + u32(offset)
    count = u32(offset)
    offset += 4
    vertices = {}
    for i in range(count):
        fields = struct.unpack_from('<8fB', data, offset)
        kind = fields[-1]
        offset += 33
        p = fields[0], fields[1], -fields[2]
        n = fields[3], fields[4], -fields[5]
        if kind == 0:
            joint, = struct.unpack_from('<h',data,offset)
            if i%19==0 and joint in (7,8,11,17,20,22):
                vertices[i] = kind,p,n,[(joint,1.)],[]
            offset += 6
            continue
        if kind == 3:
            if stress:
                weight = (0, 1, .000001, .999999, .1625, .7441, .337)[i % 7]
                struct.pack_into('<f', data, offset+4, weight)
                struct.pack_into('<6f', data, offset+20, .09, .27, -.12, -.18, .2, .13)
            a,b,w,*xyz = struct.unpack_from('<hh10f', data, offset)
            coords = [tuple([x,y,-z]) for x,y,z in zip(*[iter(xyz)]*3)]
            joints, weights = [a,b], [w,1-w]
            offset += 44
        else:
            assert kind == 4
            if stress:
                weights = [(1,0,0,0),(0,0,.4,.6),(.2,.3,.1,.4),
                           (.00001,.00001,.00001,.99997),(.45,.5,.05,0)][i % 5]
                struct.pack_into('<2h4f', data, offset+4, 3, 1, *weights)
            values = struct.unpack_from('<4h4f', data, offset)
            joints, weights = values[:4], values[4:]
            coords = []
            offset += 24
        vertices[i] = kind, p, n, [(j,w) for j,w in zip(joints,weights) if w], coords
        offset += 4
    assert u32(offset) % 3 == 0
    return vertices


def add(a,b):
    return tuple(x+y for x,y in zip(a,b))


def sub(a,b):
    return tuple(x-y for x,y in zip(a,b))


def scale(a,s):
    return tuple(x*s for x in a)


def unit(a):
    return scale(a,1/math.hypot(*a))


def dot(a,b):
    return sum(x*y for x,y in zip(a,b))


def total(items):
    return tuple(map(sum,zip(*items)))


def product(a,b):
    # Scalar-first quaternion multiplication via the left representation.
    w,x,y,z = a
    return tuple(dot(row,b) for row in [
        (w,-x,-y,-z), (x,w,-z,y), (y,z,w,-x), (z,-y,x,w)])


def reverse(q):
    return (q[0],-q[1],-q[2],-q[3])


def rotate(q,v):
    return product(product(q,(0,*v)),reverse(q))[1:]


def mv(columns,vec):
    return total(scale(c,s) for c,s in zip(columns,vec))


def solve_transpose(cols,n):
    # Gaussian elimination on the transposed linear map. A singular result
    # only has to stay finite as it no longer has a unique transformed normal.
    rows = [[*c,y] for c,y in zip(cols,n)]
    for i in range(3):
        j = max(range(i,3), key=lambda k: abs(rows[k][i]))
        rows[i],rows[j] = rows[j],rows[i]
        if abs(rows[i][i]) < 1e-8:
            return None
        rows[i] = scale(rows[i],1/rows[i][i])
        for k in range(3):
            if k != i:
                rows[k] = sub(rows[k],scale(rows[i],rows[k][i]))
    return unit(tuple(row[-1] for row in rows))


def transforms(pose):
    # Differentiate the hierarchy from the mesh's world placement. Each
    # vertex starts in the common bind pose, before the first local transform.
    axes = [(1,0,0),(0,1,0),(0,0,1)]
    nodes = []
    for parent,bind,p,xyzw,s in pose:
        local = unit((xyzw[3],*xyzw[:3]))
        columns = [rotate(local,scale(e,k)) for e,k in zip(axes,s)]
        q,position,affine = local,p,s!=[1,1,1]
        if parent >= 0:
            _,prev,base,pos,inherited = nodes[parent]
            columns = [mv(base,c) for c in columns]
            position = add(pos,mv(base,p))
            q = unit(product(prev,local))
            affine |= inherited
        translation = sub(position,mv(columns,bind))
        nodes.append((translation,q,columns,position,affine))
    return nodes


def expected(vertex,nodes):
    kind,p,n,influences,coords = vertex
    links = [(w,*nodes[j]) for j,w in influences]
    if any(link[-1] for link in links):
        columns = [total(scale(v[3][k],v[0]) for v in links) for k in range(3)]
        pos = total(scale(add(t,mv(m,p)),w) for w,t,q,m,_,_ in links)
        return pos,solve_transpose(columns,n),True
    if len(links) == 1:
        _,t,q,*_ = links[0]
        return add(t,rotate(q,p)),unit(rotate(q,n)),False
    if kind == 3:
        (a,ta,qa,*_),(b,tb,qb,*_) = links
        # Rotate the first frame along the joint's relative axis; never
        # interpolate matrix columns or use the library's quaternion mix.
        delta = product(reverse(qa),qb)
        if delta[0] < 0:
            delta = scale(delta,-1)
        v = delta[1:]
        angle = math.atan2(math.hypot(*v),delta[0])*b
        q = product(qa,(math.cos(angle),*scale(unit(v),math.sin(angle)))) if angle else qa
        c,c0,c1 = coords
        center = add(scale(add(ta,rotate(qa,c)),a),scale(add(tb,rotate(qb,c)),b))
        r = sub(c0,c1)
        correction = scale(sub(rotate(qa,r),rotate(qb,r)),.5*a*b)
        pos = add(add(rotate(q,sub(p,c)),center),correction)
    else:
        # Expand the pairwise translation of the blended screw without
        # constructing or orthogonalizing a dual part.
        anchor = links[0][2]
        rows = [(scale(q,-w if dot(q,anchor)<0 else w),t) for w,t,q,*_ in links]
        blend = total(k for k,t in rows)
        q = unit(blend)
        shift = total(product((0,*t),product(k,reverse(blend)))[1:] for k,t in rows)
        pos = add(rotate(q,p),scale(shift,1/dot(blend,blend)))
    return pos,unit(rotate(q,n)),False


SNAP = """async ({source,time,stretch})=>{
""" + SETUP + """
    if(source){
        const bin=async name=>(await fetch('examples/'+name)).arrayBuffer();
        const file=new File([await bin('orbite/Tissu.tga')],'Tissu.tga');
        const pmx=Uint8Array.from(atob(source),v=>v.charCodeAt(0));
        await stage.loadMMD(pmx.buffer,[await bin('relais/Relais.vmd')],null,[file]);
    }
    const model=stage.custom;
    for(const [i,t] of model.bones.entries())t.s=stretch[i]||[1,1,1];
    stage.render(time,120,{preview:true});
""" + READ + """
    const pmx=model.pmx, palette=skin.joints.map((_,j)=>Array.from(skin._palette.slice(j*16,j*16+16)));
    const sample=[],cpu=[];
    let fallback=0;
    for(const [i,type] of pmx.weightTypes.entries()){
        if(type<3&&(i%19!==0||![7,8,11,17,20,22].includes(pmx.joints[i*4])))continue;
        const three=field=>Array.from(pmx[field].slice(i*3,i*3+3));
        const four=field=>Array.from(pmx[field].slice(i*4,i*4+4));
        const result=PulseSkinning.deform({type,position:three('positions'),normal:three('normals'),
            matrices:four('joints').map(j=>palette[j]),weights:four('weights'),
            c:three('sdefC'),r0:three('sdefR0'),r1:three('sdefR1')});
        fallback+=+(result.fallback==='affine');
        sample.push(...read.slice(i*6,i*6+6));
        cpu.push(...result.position,...result.normal);
    }
    const joints=model.bones.map((b,i)=>[pmx.bones[i].parent,pmx.bones[i].pos,b.p,b.q,b.s]);
    const report=PulseMMDInspection.describe(model,stage,1,false);
    return {sample,cpu,fallback,joints,pixels,ik:model.ikStats.chains.length,
        palettes:stage.diagnostics().nonRigidPalettes,rigid:report.rigid,
        singular:report.singularBones,warnings:report.warnings};
}"""


def measure(page,name,stress):
    source = bytearray((ROOT/'examples'/name).read_bytes())
    vertices = read_vertices(source,stress)
    counts = Counter(v[0] for v in vertices.values())
    assert counts.keys()=={0,3,4}
    frames,shots = [],{}
    poses = [('up',1.25,{}),('down',4.237,{}),('turn',6.73,{}),('up',1.25,{}),
             ('unused',1.25,{6:[.7,.4,1.3]}), ('scale',4.237,{7:[1.1,.55,.88],20:[1.2,.9,1]}),
             ('mirror',6.73,{17:[-1,1,1],11:[-1,1,1]}),('flat',1.25,{8:[0,1,0],20:[0,0,0]})]
    for label,time,stretch in poses:
        result = page.evaluate(SNAP,dict(source=base64.b64encode(source).decode() if not frames else None,
                                         time=time,stretch={str(k):v for k,v in stretch.items()}))
        pixels = base64.b64decode(result['pixels'].split(',')[1])
        if label in shots:
            assert shots[label]==sha(pixels)
        shots[label]=sha(pixels)
        if not stress and not stretch:
            (OUT/f"skin-{name.split('/')[-1][:-4]}-{label}.png").write_bytes(pixels)
        nodes = transforms(result['joints'])
        assert len(nodes)==25 and result['ik']==2
        peaks,affine,singular = [0]*4,0,0
        assert result['palettes']==int(bool(stretch)) and result['rigid']==(not stretch)
        assert bool(result['singular'])==(label=='flat')
        assert any('aplatis' in s for s in result['warnings'])==(label=='flat')
        assert len(result['cpu'])==len(result['sample'])==len(vertices)*6
        for seq,vertex in enumerate(vertices.values()):
            point,normal,fallback = expected(vertex,nodes)
            affine += fallback
            singular += normal is None
            for j,backend in enumerate(('sample','cpu')):
                raw = result[backend][seq*6:seq*6+6]
                assert all(math.isfinite(x) for x in raw), (label,seq,backend,raw)
                errors = (math.dist(point,raw[:3]), math.dist(normal,unit(raw[3:])) if normal else 0)
                for k,err in enumerate(errors):
                    peaks[j*2+k]=max(peaks[j*2+k],err)
        print(name,stress,label,'affine',affine,'singular',singular,'max',*[f'{x:.2g}' for x in peaks])
        assert result['fallback']==affine
        assert max(peaks)<TOLERANCE
        frames.append(dict(label=label,t=time,affine=affine,singular=singular,maxima=peaks))
    assert len({shots[label] for label in ('up','down','turn')})==3
    return dict(model=name,sha256=sha(source),varied=stress,vertices=dict(counts),poses=frames)


if __name__=='__main__':
    with project(680,510) as page:
        models = [measure(page,name,mixed) for mixed in (False,True) for name in ACTORS]
    n = sum(sum(m['vertices'].values())*len(m['poses']) for m in models)
    check(f'{n} transformed positions, normals and per-vertex fallback decisions, with exact rewind', n>20352)
    report = dict(game=sha((ROOT/'index.html').read_bytes()),track=sha((ROOT/'examples'/TRACK).read_bytes()),
                  maximaOrder=['webglPosition','webglNormal','cpuPosition','cpuNormal'],
                  threshold=TOLERANCE,models=models)
    (OUT/'skin-ensemble.json').write_text(json.dumps(report,indent=2)+'\n')
