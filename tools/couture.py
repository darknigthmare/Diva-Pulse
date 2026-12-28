#!/usr/bin/env python3
"""Original Vela costume and motion for PMX 2.1 cloth and chains."""
import argparse
import hashlib
import json
import math
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from orbit_pack import Robot, Data, ROOT, ZERO, LEFT_RIGHT, fabric


class Costume(Robot):
    def build(self):
        super().build()
        self.name = 'Vela Parade'
        self.palette.update(trim='FFD496', light='FDACE1', cloth='AD448D',
                            ribbon='9B54EA', lining='FF9886', pleats='D33891')
        self.pins = {}
        for side, sign in LEFT_RIGHT:
            # Segmented plaits, each rooted on a separate side of the helmet.
            for i in range(2):
                name = side+'髪'+str(i)
                parent = side+'髪0' if i else '頭'
                x, y = 2.97*sign, 13.45-2.27*i
                self.bone(name, parent, (x, y, .63))
                self.shape('ribbon', name, (x, y-1.11, .63), (.55-.07*i, 1.31, .55-.08*i))
                self.shape('trim', name, (x, y-.3, .63), (.51-.08*i, .22, .52-.07*i))
                self.shape('light', name, (x, y-2.16, .63), (.30, .32, .32))

        # Two fluted, overlapping skirt panels attached only at the waistband.
        for side, material, sign in [('Inner', 'lining', -1), ('Outer', 'pleats', 1)]:
            start = len(self.vertices)
            width, rows = 9, 8
            self.pins[material] = list(range(start, start+width))
            for j in range(rows):
                v = j/(rows-1)
                for i in range(width):
                    u = i/(width-1)
                    angle = .62*math.pi*u - .125
                    pleat = .08*math.cos(u*math.tau*3)*v
                    x = (1.51+1.24*v+pleat)*math.sin(angle)
                    y = 7.59-(2.53+.68*u+.18*math.cos(math.tau*u))*v
                    z = -(1.15+.8*v+pleat)*math.cos(angle)-.115*sign
                    p = (sign*x, y, z)
                    normal = (sign*math.sin(angle), 0., -math.cos(angle))
                    self.vertices.append((p, normal, (u, v), self.index['下半身'], None))
                    if j and i:
                        a = start+(j-1)*width+i-1
                        b = a+width
                        tri = (a, a+1, b, b, a+1, b+1)
                        self.faces[material].extend(tri if sign==1 else tri[::-1])
        self.shape('glass', '下半身', (0.,7.6,-1.23), (.46,.46,.17))
        self.shape('light', '下半身', (0.,7.6,-1.34), (.29,.29,.12))

    def physics(self, out):
        # Bits 0-3 respectively select body, hair, inner and outer skirt.
        bodies = [('頭', 0, 0, 0, (1.85, 0., 0.), (0, 13.1, 0), 0)]
        links = []
        for side, sign in LEFT_RIGHT:
            for i in range(2):
                name = side+'髪'+str(i)
                x, y, z = self.bones[self.index[name]][2]
                links.append((name, len(bodies)-1 if i else 0, len(bodies), (x, y, z)))
                bodies.append((name, 1, 13, 2, (.39, 1.5, 0.), (x,y-1.135,z), 1))
            bodies.append((side+'足', 0, 14, 2, (.72, 1.87, 0.), (sign*.84, 5.79, -.13), 0))
            bodies.append((side+'腕', 0, 14, 0, (.78, 0., 0.), (sign*1.73, 10.36, 0.), 0))
        out.pack('I', len(bodies))
        for name, group, mask, shape, size, pos, mode in bodies:
            out.text(name)
            out.text('')
            out.pack('hBH B14fB', self.index[name], group, mask, shape, *size, *pos,
                     *ZERO, .27, .14, .25, 0., .2, mode)
        out.pack('I', len(links))
        for name, start, end, pos in links:
            out.text(name)
            out.text('')
            out.pack('Bhh24f', 0, start, end, *pos, *ZERO, *ZERO, *ZERO,
                     -.7, -.52, -.65, .7, .52, .65, *ZERO, 11., 6., 12.)
        out.pack('I', len(self.pins))
        for group, (material, pins) in enumerate(self.pins.items(), start=2):
            out.text(material)
            out.text('')
            out.pack('BhBHBii', 0, list(self.palette).index(material), group, 15, 1, group, 0)
            out.pack('2fi', .57, .058, 0)
            out.pack('18f', 1., .018, *([0.]*16))
            out.pack('4i', 4, 4, 3, 3)
            out.pack('3fI', .85, .12, .5, 0)
            out.pack('I', len(pins))
            for index in pins:
                out.pack('I', index)


def motion():
    out = Data()
    out.fixed('Vocaloid Motion Data 0002', 30)
    out.fixed('Vela Parade')
    keys = []
    expressions = []
    for frame in range(0, 241, 6):
        t = math.tau*frame/60
        sway, turn = math.sin(t), math.sin(t*.5)
        step = .5-.5*math.cos(2*t)
        keys.extend([
            ('センター', frame, (.97*sway, -.43*step, .26*turn), 1, .34*turn),
            ('上半身', frame, ZERO, 2, -.24*sway),
            ('頭', frame, ZERO, 1, -.47*turn),
        ])
        for side, sign in LEFT_RIGHT:
            keys.append((side+'腕', frame, ZERO, 2, sign*(.58+.52*math.cos(t)*sign)))
            keys.append((side+'ひじ', frame, ZERO, 0, .35+.34*math.sin(t*2)))
            keys.append((side+'足ＩＫ', frame, (.31*sway, max(0,sign*sway)*.55, .28*sway*sign), 1, 0))
        expressions.append(('笑い', frame, .5+.5*turn))
    out.pack('I', len(keys))
    for name, frame, translation, axis, angle in keys:
        out.fixed(name, 15)
        q = [0., 0., 0., math.cos(angle*.5)]
        q[axis] = math.sin(angle*.5)
        out.pack('I7f', frame, *translation, *q)
        controls = bytes([20]*8+[107]*8)
        for row in range(4):
            out.extend(controls[row:]+bytes(row))
    out.pack('I', len(expressions))
    for name, frame, value in expressions:
        out.fixed(name, 15)
        out.pack('If', frame, value)
    out.pack('4I', 0, 0, 0, 0)
    return bytes(out)


def build(dest):
    dest.mkdir(parents=True, exist_ok=True)
    files = {'Parade.pmx': Costume().model(), 'Parade.vmd': motion(), 'TISSU.tga': fabric()}
    meta = dict(title='Vela · Défilé', producer='Diva Pulse', generator='tools/couture.py',
                origin='Création procédurale originale sans média externe.',
                license='CC0-1.0', licenseURL='https://creativecommons.org/publicdomain/zero/1.0/',
                files={k:dict(bytes=len(v), sha256=hashlib.sha256(v).hexdigest()) for k,v in files.items()})
    files['ORIGINE.json'] = (json.dumps(meta, indent=2)+'\n').encode()
    with ZipFile(dest/'Defile.zip', 'w') as archive:
        for name, blob in files.items():
            entry = ZipInfo('Defile/'+name, (2026, 1, 1, 0, 0, 0))
            archive.writestr(entry, blob, compress_type=ZIP_DEFLATED, compresslevel=9)
    return meta


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dest', type=Path, default=ROOT/'examples'/'couture')
    print(json.dumps(build(parser.parse_args().dest), indent=2, ensure_ascii=False))
