"""Independent binary VMD fixtures, de Casteljau bisection and quaternion powers."""
from base64 import b64encode
from bisect import bisect_right
from decimal import Decimal as D, getcontext
from functools import lru_cache
import hashlib
import json
from math import atan2, cos, dist, hypot, radians, sin, tan
import os
from pathlib import Path
from struct import pack, unpack
import subprocess


ROOT = Path(__file__).resolve().parents[1]
getcontext().prec = 36
CURVES = [
    (20, 20, 107, 107), (0, 127, 0, 127), (127, 0, 127, 0), (127, 0, 0, 127),
    (0, 56, 23, 32), (3, 125, 113, 15), (74, 61, 43, 111), (75, 4, 79, 10),
    (7, 120, 110, 125), (12, 86, 54, 2), (64, 0, 63, 127), (119, 124, 81, 67),
]
TIMES = [7 + 32*i for i in range(len(CURVES)+1)]
LEFT, RIGHT = '左足ＩＫ', '右足ＩＫ'


def floats(*values):
    fmt = '<%df' % len(values)
    return list(unpack(fmt, pack(fmt, *values)))


def name(value, n):
    return value.encode('cp932').ljust(n, b'\0')


def section(records):
    # Interleave the two halves. File order is deliberately not playback order.
    return pack('<I', len(records)) + b''.join(records[1::2] + records[::2])


def make_keys():
    for i, t in enumerate(TIMES):
        q = [sin(i*.18), .25*cos(i*.74), sin(i*.63), cos(i*.51)]
        if i in (4, 6):
            q = [-x for x in previous]
            if i == 6:
                q[0] += .008
        previous = q
        k = (.75 if i % 2 else 1.15)/hypot(*q)
        yield dict(time=t, curves=[CURVES[(i+j*5) % len(CURVES)] for j in range(10)],
                   p=floats(sin(i)*5, .1*i, cos(i)*2), q=floats(*(x*k for x in q)),
                   w=floats((i % 7)/6)[0], center=floats(i/7, 4-i*.2, 1-cos(i*.27)),
                   rot=floats(cos(i), 2*sin(i*.82), sin(i*.89)), d=floats(-24+i*.8)[0],
                   fov=20+(17*i) % 70, perspective=i % 2 == 0,
                   color=floats(.12+i*.07, abs(sin(i)), .3),
                   ray=floats(.5*sin(i), -1, .7*cos(i)), mode=(i+1) % 3,
                   shadow=floats(.002+.006*i)[0], visible=i % 4 != 0, ik=i % 3 == 1)


KEYS = list(make_keys())


def fixture(version):
    signature = 'Vocaloid Motion Data 0002' if version == 2 else 'Vocaloid Motion Data file'
    head = name(signature, 30) + name('振り子', 20 if version == 2 else 10)
    bones, morphs, cameras, lights, shadows, switches = [], [], [], [], [], []
    for i, k in enumerate(KEYS):
        t = k['time']
        rows = bytes(v for col in zip(*k['curves'][:4]) for v in col)
        tail = b''.join(rows[j:] + bytes(j) for j in range(4))
        bones.append(name('左腕', 15) + pack('<I7f', t, *k['p'], *k['q']) + tail)
        morphs.append(name('笑い', 15) + pack('<If', t, k['w']))
        camera = bytes(v for a, b, c, d in k['curves'][4:] for v in (a, c, b, d))
        cameras.append(pack('<I7f', t, k['d'], *k['center'], *k['rot']) + camera +
                       pack('<IB', k['fov'], not k['perspective']))
        lights.append(pack('<I6f', t, *k['color'], *k['ray']))
        shadows.append(pack('<IBf', t, k['mode'], k['shadow']))
        switches.append(pack('<IBI', t, k['visible'], 1) +
                        name(RIGHT if i % 2 else LEFT, 20) + pack('B', k['ik']))
    return head + b''.join(map(section, [bones, morphs, cameras, lights, shadows, switches]))


@lru_cache(maxsize=None)
def fraction(curve, x):
    if x == 0 or x == 1:
        return x
    # Invert x by bisection with decimal precision. Subdivide by interpolating
    # neighbouring points, without borrowing the runtime polynomial or slope.
    a, b, c, d = (D(i)/127 for i in curve)

    def evaluate(u, v, t):
        p, q, r = u*t, u+(v-u)*t, v+(1-v)*t
        s, w = p+(q-p)*t, q+(r-q)*t
        return s+(w-s)*t

    lo, hi, target = D(0), D(1), D(x)
    for _ in range(62):
        t = (lo+hi)/2
        value = evaluate(a, c, t)
        if value == target:
            break
        if value < target:
            lo = t
        else:
            hi = t
    return float(evaluate(b, d, t))


def multiply(q, r):
    # Quaternion product by vector dot and cross product.
    return [q[3]*r[i]+r[3]*q[i]+q[(i+1) % 3]*r[(i+2) % 3]-q[(i+2) % 3]*r[(i+1) % 3]
            for i in range(3)] + [q[3]*r[3]-sum(x*y for x, y in zip(q[:3], r[:3]))]


def interpolate(a, b, t):
    qa, qb = ([x/hypot(*q) for x in q] for q in (a, b))
    rel = multiply(qb, [-x for x in qa[:3]] + qa[3:])
    if rel[-1] < 0:
        rel = [-x for x in rel]
    size = hypot(*rel[:3])
    if size < 1e-14:
        return qa
    half = t*atan2(size, rel[-1])
    return multiply([x*sin(half)/size for x in rel[:3]]+[cos(half)], qa)


def camera_vector(rot, v):
    # Compose three plane rotations in the authored order, including roll.
    v = list(v)
    for axis in (2, 0, 1):
        a, b, angle = (axis+1) % 3, (axis+2) % 3, rot[axis]
        v[a], v[b] = v[a]*cos(angle)-v[b]*sin(angle), v[a]*sin(angle)+v[b]*cos(angle)
    return v


def expected(time):
    j = bisect_right(TIMES, time)-1
    i = max(0, j)
    a, b = KEYS[i], KEYS[min(i+1, len(KEYS)-1)]
    t = max(0, min(1, (time-a['time'])/32))
    times = [fraction(curve, t) for curve in b['curves']]

    def mix(key, f):
        return (1-f)*a[key]+f*b[key]

    def vector(key, factors, signs=(1, 1, 1)):
        return [s*((1-f)*x+f*y) for f, x, y, s in zip(factors, a[key], b[key], signs)]

    xyz = (1, 1, -1)
    target = vector('center', times[4:7], xyz)
    rot = vector('rot', [times[7]]*3, (-1, -1, 1))
    q = interpolate(a['q'], b['q'], times[3])
    distance, angle = mix('d', times[8]), mix('fov', times[9])
    eye = [v+delta for v, delta in zip(target, camera_vector(rot, [0, 0, -distance]))]
    span = 0 if a['perspective'] else tan(radians(angle)/2)*abs(distance)
    ik = [True, True]
    for k in range(j+1):
        ik[k % 2] = KEYS[k]['ik']
    return dict(bone=vector('p', times, xyz), rotation=[-q[0], -q[1], q[2], q[3]],
                morph=[mix('w', t)], target=target, euler=rot, camera=[distance, angle],
                eye=eye, up=camera_vector(rot, [0, 1, 0]), projection=[span, radians(angle)],
                light=vector('color', [t]*3), direction=vector('ray', [t]*3, xyz),
                shadow=[mix('shadow', t)], switches=[a['perspective'], a['mode'], j < 0 or a['visible'], *ik])


def measure():
    fractions = [0, 2**-23, .003, .13, .25, .495, .5-2**-24, .5, .5+2**-24, .56, .8, .97, 1-2**-23]
    frames = [-1, 0] + [t+32*f for t in TIMES[:-1] for f in fractions] + [TIMES[-1], 600]
    frames += frames[::-1]
    reference = [expected(t) for t in frames]
    maxima, hashes = {}, {}
    samples = 0
    for version in (1, 2):
        data = fixture(version)
        if folder := os.environ.get('PULSE_VMD_SAMPLES'):
            (Path(folder)/f'pendulum-{version}.vmd').write_bytes(data)
        hashes[version] = hashlib.sha256(data).hexdigest()
        payload = json.dumps(dict(motion=b64encode(data).decode('ascii'), frames=frames))
        response = subprocess.run(['node', 'tests/vmd_sample.cjs'], cwd=ROOT, input=payload,
                                  stdout=subprocess.PIPE, text=True, check=True)
        result = json.loads(response.stdout)
        assert version == result['version'] and len(frames) == len(result['rows'])
        for time, ref, row in zip(frames, reference, result['rows']):
            assert row.keys() == ref.keys()
            samples += 1
            for key, values in ref.items():
                if key == 'switches':
                    assert values == row[key], (time, key, values, row[key])
                    continue
                error = dist(values, row[key])
                if key == 'rotation':
                    error = min(error, dist([-x for x in values], row[key]))
                assert error < 1e-6, (version, time, key, error, values, row[key])
                maxima[key] = max(error, maxima.get(key, 0))
    return dict(samples=samples, curves=len(CURVES), versions=hashes, tolerance=1e-6,
                maximalErrors=maxima, discreteSwitches=5*samples)


if __name__ == '__main__':
    report = measure()
    print(json.dumps(report, indent=2))
    if path := os.environ.get('PULSE_QA_DIR'):
        (Path(path)/'vmd-trajectory.json').write_text(json.dumps(report, indent=2)+'\n')
