#!/usr/bin/env python3
"""Build original Orbit robot performers, motion, PMM stage and hand prop.

No external geometry, recordings, textures or runtime dependency. The pack
is also the public, reproducible corpus for ART-01, ART-03 and MMD-14.
"""
from collections import defaultdict
from pathlib import Path
import argparse
import hashlib
import json
import math
import struct
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]
TAU = math.tau
LEFT_RIGHT = (('左', 1), ('右', -1))
ZERO = (0., 0., 0.)


class Data(bytearray):
    def pack(self, fmt, *values):
        self.extend(struct.pack('<' + fmt, *values))

    def fixed(self, value, n=20):
        raw = value.encode('cp932')
        if len(raw) > n:
            raise ValueError(value)
        self.extend(raw.ljust(n, b'\0'))

    def text(self, value, small=False):
        raw = value.encode('cp932' if small else 'utf8')
        self.pack('B' if small else 'I', len(raw))
        self.extend(raw)

    def zeros(self, size):
        self.extend(bytes(size))


def rotate_z(v, angle):
    x, y, z = v
    c, s = math.cos(angle), math.sin(angle)
    return (c*x-s*y, s*x+c*y, z)


def plus(a, b):
    return tuple(x+y for x, y in zip(a, b))


def rgba(color):
    return tuple(int(color[i:i+2], 16)/255 for i in (0, 2, 4))+(1.,)


class Robot:
    def __init__(self, modern=True, segments=None):
        self.modern = modern
        self.name = 'Vela' if modern else 'Kilo'
        self.filename = self.name + ('.pmx' if modern else '.pmd')
        self.texture = 'TISSU.tga' if modern else 'Tissu.tga'
        self.segments = segments or (18 if modern else 10)
        self.palette = dict(shell='EEF9FF' if modern else 'FFC861',
                            trim='66E2FF' if modern else 'FF7459', joint='283247',
                            glass='132038', light='67FFF5' if modern else 'FFF6B4',
                            cloth='556BDA' if modern else '823C83', white='FFFFFF')
        self.bones, self.index, self.vertices = [], {}, []
        self.faces, self.morphs, self.ik = defaultdict(list), defaultdict(list), {}
        self.build()

    def bone(self, name, parent, pos):
        self.index[name] = len(self.bones)
        self.bones.append((name, self.index.get(parent, -1), pos))

    def shape(self, mat, bone, center, radii, tilt=0., feature='', blend=None, detail=1):
        """Parametric ellipsoid in MMD coordinates, with UV seam duplication."""
        segments = max(6, round(self.segments*detail))
        rings = max(4, segments//2)
        start = len(self.vertices)
        for j in range(rings+1):
            t = math.pi*j/rings
            for i in range(segments+1):
                u = TAU*i/segments
                a = (math.sin(t)*math.cos(u), math.cos(t), math.sin(t)*math.sin(u))
                q = rotate_z(tuple(x*r for x, r in zip(a, radii)), tilt)
                n = rotate_z(tuple(x/r for x, r in zip(a, radii)), tilt)
                normal = tuple(x/math.hypot(*n) for x in n)
                v = len(self.vertices)
                self.vertices.append((plus(center, q), normal, (i/segments, j/rings),
                                      self.index[bone], blend))
                if feature == 'eye':
                    self.morphs['まばたき'].append((v, (0, -.92*q[1], 0)))
                    self.morphs['笑い'].append((v, (0, .13-.83*abs(q[0])-.42*q[1], 0)))
                if feature == 'mouth':
                    for vowel, w, h in [('あ', .8, 3.8), ('い', 1.4, .9), ('う', .5, 2.4),
                                        ('え', 1.2, 2.6), ('お', .61, 3.5)]:
                        self.morphs[vowel].append((v, (q[0]*(w-1), q[1]*(h-1), 0)))
                    self.morphs['笑い'].append((v, (0, .7*abs(q[0])-.06, 0)))
                if i and j:
                    p = start+(j-1)*(segments+1)+i-1
                    r = p+segments+1
                    if j > 1:
                        self.faces[mat].extend((p, p+1, r))
                    if j < rings:
                        self.faces[mat].extend((r, p+1, r+1))

    def build(self):
        main = self.modern
        height = 13.1 if main else 12.25
        self.bone('全ての親', None, ZERO)
        self.bone('センター', '全ての親', (0, 7, 0))
        self.bone('上半身', 'センター', (0, 7.7, 0))
        self.bone('下半身', 'センター', (0, 7.3, 0))
        self.bone('首', '上半身', (0, height-2.45, 0))
        self.bone('頭', '首', (0, height-1.6, 0))
        self.bone('リボン', '頭', (0, height+1.6, .5))
        s = self.shape
        # The two silhouettes have different crests, torso lengths and visors.
        s('shell', '頭', (0, height, 0), (2.32, 2.04 if main else 2.26, 1.88), detail=1.6)
        s('glass', '頭', (0, height-.16, -1.02), (2.04, 1.35, 1.13), detail=1.6)
        s('light', '頭', (0, height-.71, -2.078), (.29, .064, .052), feature='mouth')
        s('joint', '首', (0, height-2.1, 0), (.65, .71, .65))
        s('cloth', '上半身', (0, (height+6.6)/2, 0), (1.51, 1.96 if main else 1.64, 1.04))
        s('shell', '上半身', (0, height-2.87, -.15), (1.67, .99, 1.08))
        s('trim', '上半身', (0, height-2.9, -1.2), (.58, .54, .12))
        s('glass', '上半身', (0, height-2.9, -1.28), (.41, .38, .08))
        s('light', '上半身', (0, height-2.9, -1.35), (.22, .21, .08))
        s('joint', '上半身', (0, 7.94, 0), (.86, .59, .66))
        s('joint', '下半身', (0, 7.28, 0), (1.54, .87, .97))
        s('trim', '下半身', (0, 7.63, -.1), (1.68, .28, 1.04))
        s('joint', 'リボン', (0, height+2.18, .5), (.08, .95, .08))
        s('light', 'リボン', (0, height+3, .5), (.37, .37, .37))
        for side, sign in LEFT_RIGHT:
            def at(x, y, z=0.):
                return (x*sign, y, z)
            shoulder = height-2.75
            elbow, wrist = shoulder-1.61, shoulder-3.18
            arm, forearm, hand = side+'腕', side+'ひじ', side+'手首'
            leg, knee, foot = side+'足', side+'ひざ', side+'足首'
            self.bone(side+'肩', '上半身', at(1, shoulder))
            self.bone(arm, side+'肩', at(1.71, shoulder))
            self.bone(forearm, arm, at(2.42, elbow))
            self.bone(hand, forearm, at(2.94, wrist, -.28))
            self.bone(leg, '下半身', at(.78, 7.07))
            self.bone(knee, leg, at(.87, 4.12, -.3))
            self.bone(foot, knee, at(.94, 1.07))
            self.bone(side+'つま先', foot, at(.94, .36, -1.37))
            self.bone(side+'足ＩＫ', '全ての親', at(.94, 1.07))
            self.ik[self.index[side+'足ＩＫ']] = (self.index[foot], self.index[knee], self.index[leg])
            s('trim', '頭', at(2.13, height), (.47, .93, .97))
            s('joint', '頭', at(2.47, height), (.24, .71, .78))
            s('light', '頭', at(2.65, height), (.15, .41, .44))
            s('light', '頭', at(.8, height, -2.06), (.218 if main else .325, .49, .128), feature='eye')
            s('trim', '頭', at(1.22, height-.59, -1.89), (.3, .08, .055), .15*sign)
            if main:
                s('trim', '頭', at(1.5, height+1.59, .2), (.34, 1.21, .37), -.58*sign)
            else:
                s('cloth', '頭', at(1.63, height+1.49, .2), (.87, .74, .91))
                s('trim', '頭', at(1.67, height+1.61, -.25), (.55, .46, .54))
            s('trim', arm, at(1.69, shoulder), (.81, .77, .77))
            s('joint', arm, at(2.05, shoulder-.81), (.44, 1.17, .45), .42*sign)
            s('shell', arm, at(2, shoulder-.67), (.55, .86, .59), .42*sign)
            s('joint', forearm, at(2.42, elbow), (.48, .48, .48), blend=(arm, 3))
            s('shell', forearm, at(2.71, elbow-.77, -.16), (.56, .9, .55), .32*sign)
            s('trim', forearm, at(2.89, wrist+.21, -.29), (.57, .25, .58), .31*sign)
            s('joint', hand, at(3.01, wrist-.35, -.34), (.47, .58, .46))
            s('trim', hand, at(2.7, wrist-.37, -.58), (.18, .32, .21))
            s('shell', leg, at(.84, 5.79, -.13), (.68, 1.61, .68))
            s('joint', knee, at(.87, 4.12, -.3), (.61, .61, .65), blend=(leg, 4))
            s('trim', knee, at(.87, 4.12, -.85), (.4, .42, .17))
            s('cloth', knee, at(.92, 2.57, -.1), (.72, 1.61, .76))
            s('shell', knee, at(.92, 2.43, -.31), (.75, 1.28, .74))
            s('trim', knee, at(.94, 1.5, -.11), (.75, .32, .77))
            s('joint', foot, at(.94, .42, -.49), (.88, .42, 1.61))
            s('shell', foot, at(.94, .78, -.55), (.84, .64, 1.48))
            s('trim', foot, at(.94, .59, -1.7), (.63, .28, .46))
        self.palette = {k:v for k,v in self.palette.items() if self.faces[k]}

    def model(self):
        pmx = self.modern
        out = Data(b'PMX ' if pmx else b'Pmd')
        out.pack('f', 2.1 if pmx else 1.)
        if pmx:
            out.pack('9B', 8, 1, 0, 4, 2, 2, 2, 2, 2)
            for s in (self.name, self.name, 'Diva Pulse / Orbit', ''):
                out.text(s)
        else:
            out.fixed(self.name)
            out.fixed('Diva Pulse / Orbit', 256)
        out.pack('I', len(self.vertices))
        for p, n, uv, bone, blend in self.vertices:
            out.pack('8f', *p, *n, *uv)
            if pmx:
                if not blend:
                    out.pack('Bh', 0, bone)
                elif blend[1] == 3:
                    center = self.bones[bone][2]
                    out.pack('Bhh10f', 3, bone, self.index[blend[0]], .5, *center, *center, *center)
                else:
                    out.pack('B4h4f', 4, bone, self.index[blend[0]], -1, -1, .6, .4, 0, 0)
                out.pack('f', .78)
            else:
                out.pack('HHBB', bone, self.index[blend[0]] if blend else bone, 55 if blend else 100, 0)
        out.pack('I', sum(len(self.faces[k]) for k in self.palette))
        for k in self.palette:
            ids = self.faces[k]
            out.pack(str(len(ids))+('I' if pmx else 'H'), *ids)
        if pmx:
            out.pack('I', 1)
            out.text(self.texture)
        out.pack('I', len(self.palette))
        for k, color in self.palette.items():
            tint = rgba(color)
            spec = (.36, .44, .53) if k != 'cloth' else (.04,)*3
            ambient = tuple((.93 if k == 'light' else .39)*v for v in tint[:3])
            if pmx:
                out.text(k)
                out.text(k)
                out.pack('11fB', *tint, *spec, 26., *ambient, 15 if k == 'light' else 31)
                out.pack('5fhhBBB', .03, .04, .1, 1, .65, 0 if k == 'cloth' else -1, -1, 0, 1, 0)
                out.text('')
                out.pack('I', len(self.faces[k]))
            else:
                out.pack('11fBBI', *tint, 26., *spec, *ambient, 0, int(k != 'light'), len(self.faces[k]))
                out.fixed(self.texture if k == 'cloth' else '')
        out.pack('I' if pmx else 'H', len(self.bones))
        for i, (name, parent, p) in enumerate(self.bones):
            if pmx:
                out.text(name)
                out.text(getattr(self, 'aliases', {}).get(name, ''))
                local = getattr(self, 'axes', {}).get(name)
                flags = 0x1e if i in (0, 1) else 0x1a
                if local:
                    flags |= 0x800
                if i in self.ik:
                    flags |= 0x24
                out.pack('3fhiH3f', *p, parent, int(i in self.ik), flags, 0., .3, 0.)
                if local:
                    out.pack('6f', *local)
                if i in self.ik:
                    target, knee, thigh = self.ik[i]
                    out.pack('hifi', target, 12, .5, 2)
                    out.pack('hB6fhB', knee, 1, -2.65, 0, 0, -.01, 0, 0, thigh, 0)
            else:
                out.fixed(name)
                out.pack('hHBH3f', parent, 0, 2 if i in self.ik else int(i < 2), 0, *p)
        if not pmx:
            out.pack('H', len(self.ik))
            for i, (target, knee, thigh) in self.ik.items():
                out.pack('HHBHfHH', i, target, 2, 12, .35, knee, thigh)
            base = sorted({v for shape in self.morphs.values() for v, _ in shape})
            indices = {v:i for i, v in enumerate(base)}
            out.pack('H', len(self.morphs)+1)
            out.fixed('base')
            out.pack('IB', len(base), 0)
            for i in base:
                out.pack('I3f', i, *self.vertices[i][0])
        else:
            out.pack('I', len(self.morphs))
        for name, items in self.morphs.items():
            panel = 2 if name in ('まばたき', '笑い') else 3
            if pmx:
                out.text(name)
                out.text('')
                out.pack('BBI', panel, 1, len(items))
            else:
                out.fixed(name)
                out.pack('IB', len(items), panel)
            for v, offset in items:
                out.pack('I3f', v if pmx else indices[v], *offset)
        if pmx:
            out.pack('I', 2)
            for label, count in (('Root', len(self.bones)), ('表情', len(self.morphs))):
                out.text(label)
                out.text('')
                out.pack('BI', 1, count)
                for i in range(count):
                    out.pack('Bh', int(label != 'Root'), i)
        else:
            out.pack('B', len(self.morphs))
            for i in range(len(self.morphs)):
                out.pack('H', i+1)
            out.pack('B', 1)
            out.fixed('Orbit', 50)
            out.pack('I', len(self.bones))
            for i in range(len(self.bones)):
                out.pack('HB', i, 1)
            out.pack('B', 0)
            out.zeros(1000)
        self.physics(out)
        return out

    def physics(self, out):
        pmx = self.modern
        # A kinematic attachment and a movable aerial share a spring joint.
        out.pack('i', 2)
        for i, (name, offset) in enumerate((('頭', (0., 2.95, .5)), ('リボン', (0., .85, 0.)))):
            if pmx:
                out.text(name)
                out.text('')
            else:
                out.fixed(name)
            bone = self.index[name]
            p = plus(offset, self.bones[bone][2]) if pmx else offset
            out.pack('hBH B14fB', bone, 0, 1, 0, .35, 0., 0., *p, *ZERO, .15, .55, .58, 0., .3, i)
        out.pack('I', 1)
        if pmx:
            out.text('Antenne')
            out.text('')
            out.pack('Bhh', 0, 0, 1)
        else:
            out.fixed('Antenne')
            out.pack('II', 0, 1)
        out.pack('24f', *self.bones[self.index['リボン']][2], *ZERO, *ZERO, *ZERO,
                 -.4, -.4, -.4, .4, .4, .4, *ZERO, 12., 10., 12.)
        if pmx:
            out.pack('i', 0)


def project(performers, version=2, with_prop=True, corrupt=False):
    """Two linked key lists, a moving camera, animated light and attached mic."""
    data = Data()
    v2 = version == 2
    data.fixed(f'Polygon Movie maker {version:04}', 30)
    data.pack('3if', 1280, 720, 600, 38.)
    data.zeros(7 if v2 else 6)
    data.pack('BB', 0, len(performers))
    if not v2:
        for bot in performers:
            data.fixed(bot.name)

    curves = bytes((20, 32, 99, 108))*4

    def track(groups, emit):
        # The additional keys are stored in reverse temporal order, so a
        # reader must actually follow the previous link to recover a name.
        total = len(groups)
        extras = []
        for i, group in enumerate(groups):
            first = total+len(extras)+len(group)-2 if len(group) > 1 else 0
            data.pack('3i', 0, 0, first)
            emit(*group[0][1:])
            for k in range(len(group)-1, 0, -1):
                key = group[k]
                idx = total+len(extras)
                prev = i if k == 1 else idx+1
                nxt = idx-1 if k < len(group)-1 else 0
                extras.append((idx, key, idx if corrupt else prev, nxt))
        data.pack('i', len(extras))
        for idx, key, prev, nxt in extras:
            data.pack('4i', idx, key[0], prev, nxt)
            emit(*key[1:])

    def bone(p, angle):
        data.extend(curves)
        data.pack('7fB', *p, 0., 0., math.sin(angle/2), math.cos(angle/2), 0)
        if v2:
            data.pack('B', 0)

    for slot, bot in enumerate(performers):
        data.pack('B', slot)
        if v2:
            data.text(bot.name, True)
            data.text(bot.name, True)
        else:
            data.fixed(bot.name)
        data.fixed('UserFile\\Model\\'+bot.filename, 256)
        if v2:
            data.pack('Bi', 0, len(bot.bones))
            for name, _, _ in bot.bones:
                data.text(name, True)
            data.pack('i', len(bot.morphs))
            for name in bot.morphs:
                data.text(name, True)
            data.pack('i', len(bot.ik))
            for i in bot.ik:
                data.pack('i', i)
            data.pack('i', 0)
        data.pack('BB5iB2i', slot, 1, 0, 0, 0, 0, 0, 0, 0, 240)
        tracks = [[(0, ZERO, 0.)] for _ in bot.bones]
        center_x = (slot-(len(performers)-1)/2)*10.4
        for frame in range(0, 241, 15):
            phase = frame*TAU/120+slot*math.pi
            sway = math.sin(phase)
            bounce = .5-.5*math.cos(phase*4)
            tracks[bot.index['センター']].append((frame, (center_x+.52*sway, -.32*bounce, 0.), -.07*sway))
            tracks[bot.index['上半身']].append((frame, ZERO, .17*sway))
            tracks[bot.index['頭']].append((frame, ZERO, -.14*sway+.07*math.sin(2*phase)))
            for side, sign in LEFT_RIGHT:
                swing = .5+.5*sign*sway
                tracks[bot.index[side+'腕']].append((frame, ZERO, sign*(.12+1.4*swing)))
                tracks[bot.index[side+'ひじ']].append((frame, ZERO, sign*(.12+.69*bounce)))
                tracks[bot.index[side+'足ＩＫ']].append((frame, (center_x, max(0, .7*sign*sway), 0.), 0.))
        track([g[1:] if len(g) > 1 else g for g in tracks], bone)
        morphs = [] if v2 else [[(0, 0.)]]  # PMM v1 also stores the PMD base shape.
        for name in bot.morphs:
            if name == 'まばたき':
                keys = [(0, 0.), (55, 0.), (57, 1.), (61, 0.), (171, 0.), (173, 1.), (177, 0.)]
            elif name == '笑い':
                keys = [(0, 0.), (60, .4), (120, 0.), (180, .6), (240, 0.)]
            else:
                keys = [(0, 0.)]
            morphs.append(keys)
        track(morphs, lambda w: data.pack('fB', w, 0))
        track([[(0,)]], lambda: data.extend(bytes((1,))*(1+len(bot.ik))+b'\0'))
        for _ in bot.bones:
            data.pack('7f', *ZERO, *ZERO, 1.)
            data.zeros(3 if v2 else 6)
        data.zeros(4*len(morphs))
        data.extend(bytes((1,))*len(bot.ik))
        if v2:
            data.pack('BfBB', 0, 1., 1, slot)

    def camera(distance, yaw):
        data.pack('7f', distance, 0., 8., 0., .04, yaw, 0.)
        if v2:
            data.pack('ii', -1, -1)
        data.extend(bytes((20, 20, 107, 107))*6)
        data.pack('BiB', 0, 38, 0)
    track([[(0, -32., 0.), (120, -30., -.29), (240, -32., 0.)]], camera)
    data.zeros(37)
    track([[(0, (1., .86, .77)), (120, (.69, .93, 1.)), (240, (1., .86, .77))]],
          lambda c: data.pack('6fB', *c, -.45, -.72, .89, 0))
    data.zeros(24)
    data.pack('BiB', 0, 0, int(with_prop))
    if with_prop:
        data.fixed('Signal', 100)
        data.pack('B', 0)
        data.fixed('Signal', 100)
        data.fixed('UserFile\\Accessory\\Signal.x', 256)
        data.pack('B', 0)
        def prop(alpha, angle):
            data.pack('Bii7fBB', alpha, 0, performers[0].index['右手首'],
                      -.12, -.3, -.48, -.31, 0., angle, 1.48, 1, 0)
        track([[(0, 1, -.25), (120, 41, .15), (240, 1, -.25)]], prop)
        data.zeros(39 if v2 else 38)
    data.pack('4i4B2iB', 0, 0, 0, 0, 0, 1, 1, 1, 0, 240, 0)
    data.zeros(256+12+256+4+12+256+4)
    data.pack('fiif', 30., 0, 0, .5)
    if v2:
        data.pack('BBfi3fB', 0, 2, 9.8, 0, 0., -1., 0., 0)
        track([[(0,)]], lambda: data.pack('Bi4fB', 0, 0, 9.8, 0., -1., 0., 0))
        data.pack('Bf', 1, .005)
        track([[(0,)]], lambda: data.pack('BfB', 1, .005, 0))
        data.pack('3iBii', 0, 0, 0, 0, -1, -1)
        data.zeros(64+3+4)
        data.pack('B', 0)
    return data


def microphone():
    # DirectX text. Smooth ring normals, indexed quads, two surfaces.
    steps = 14
    rings = [(-.68,.04), (-.61,.14), (.44,.19), (.51,.24), (.58,.21),
             (.66,.31), (.88,.37), (1.1,.31), (1.22,.19), (1.26,.02)]
    coords, normals, faces, slots = [], [], [], []
    for j, (y, radius) in enumerate(rings):
        for i in range(steps):
            angle = TAU*i/steps
            c, s = math.cos(angle), math.sin(angle)
            coords.append(f'{c*radius:.6f};{y};{s*radius:.6f};')
            normals.append(f'{c:.6f};0;{s:.6f};')
            if j:
                a = steps*(j-1)+i
                b = steps*(j-1)+(i+1)%steps
                faces.append(f'4;{a},{b},{b+steps},{a+steps};')
                slots.append('1' if j in (3, 5, 6, 8, 9) else '0')
    def array(items):
        return str(len(items))+';\n'+',\n'.join(items)+';\n'
    return ('xof 0303txt 0032\nFrame Signal {\n'
            ' FrameTransformMatrix {1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1;;}\n'
            ' Mesh Mic {\n'+array(coords)+array(faces)+
            ' MeshNormals {\n'+array(normals)+array(faces)+'}\n'
            ' MeshMaterialList {2;'+str(len(slots))+';'+','.join(slots)+';;\n'
            ' Material Grip { .08;.12;.25;1;;22;.5;.5;.6;;0;0;0;; }\n'
            ' Material Glow { .28;1;.92;1;;19;1;1;1;;.22;.51;.48;; }\n'
            ' } } }\n').encode()


def fabric():
    # Procedural 3D material swatch, uncompressed TGA true-color.
    out = Data()
    out.pack('BBB9xHHBB', 0, 0, 2, 32, 32, 24, 32)
    for y in range(32):
        for x in range(32):
            shade = (255 if (x+y)%8 < 2 else 201) - 13*((x-y)%2)
            out.pack('BBB', shade, shade, shade)
    return out


def build(dest):
    dest.mkdir(parents=True, exist_ok=True)
    models = [Robot(), Robot(False)]
    files = {bot.filename:bot.model() for bot in models}
    files.update({'Orbite.pmm':project(models), 'Signal.x':microphone(), 'Tissu.tga':fabric(),
                  'Orbite.emm':b'[Effect]\nBloom=Bloom.fx\nSSAO=SSAO.fx\n'})
    meta = dict(title='Orbite', producer='Diva Pulse', generator='tools/orbit_pack.py',
                origin='Geometries, mouvements et materiaux proceduraux originaux. Aucun media externe.',
                license='CC0-1.0', licenseURL='https://creativecommons.org/publicdomain/zero/1.0/',
                files={k:dict(bytes=len(v), sha256=hashlib.sha256(v).hexdigest()) for k,v in files.items()})
    files['ORIGINE.json'] = (json.dumps(meta, indent=2)+'\n').encode()
    for name, blob in files.items():
        dest.joinpath(name).write_bytes(blob)
    with ZipFile(dest/'Orbite.zip', 'w') as archive:
        for name, blob in files.items():
            entry = ZipInfo('Orbite/'+name, (2026, 1, 1, 0, 0, 0))
            archive.writestr(entry, blob, compress_type=ZIP_DEFLATED, compresslevel=9)
    return meta


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dest', type=Path, default=ROOT/'examples'/'orbite')
    print(json.dumps(build(parser.parse_args().dest), indent=2))
