#!/usr/bin/env python3
"""Original four-weight ribbon sculpture for independent PMX deformation checks."""
import hashlib
import json
import math
from orbit_pack import Data, ROOT, rgba

FOLDER = ROOT/'examples/torsion'
SECTORS = 24
ROWS = 36
BONES = ['Base', 'Torsion', 'Couronne', 'Pied']


def model(qdef):
    out = Data()
    out.extend(b'PMX ')
    out.pack('f9B', 2.1, 8, 1, 0, 2, 1, 1, 1, 1, 1)
    out.text('Verrière '+('QDEF' if qdef else 'SDEF'))
    out.text('Spindle')
    out.text('Diva Pulse — géométrie originale. Ouvrir avec Torsion.vmd.')
    out.text('')
    out.pack('I', (ROWS+1)*SECTORS)
    faces = [[], [], []]
    for i in range(ROWS+1):
        u = i/ROWS
        y = 4*u
        # Both endpoints and near-zero weights are included in each file.
        f = u if i not in (1, ROWS-1) else (.00001 if i == 1 else .99999)
        for j in range(SECTORS):
            t = math.tau*j/SECTORS
            r = (.52+.21*math.cos(2*math.pi*u)+.12*math.sin(5*math.pi*u))*(1+.12*math.cos(t*6))
            x, z = math.cos(t), math.sin(t)
            ny = (.42*math.pi*math.sin(math.tau*u)-.6*math.pi*math.cos(5*math.pi*u))/4
            mag = math.hypot(ny, 1)
            out.pack('8f', r*x, y, -r*z, x/mag, ny/mag, -z/mag, j/SECTORS, 1-u)
            if qdef:
                out.pack('B4B4f', 4, 0, 3, 2, 1, (1-f)**3, 3*f*(1-f)**2, 3*f*f*(1-f), f**3)
            else:
                lo = min(2, int(3*f))
                joints = [0,3,2,1]
                out.pack('3B10f', 3, joints[lo], joints[lo+1], lo+1-3*f,
                         .1,y,-.04, .26,y,-.08, -.19,y,.13)
            out.pack('f', 1.)
            if i<ROWS:
                a = i*SECTORS+j
                b = i*SECTORS+(j+1)%SECTORS
                index = 2 if i in (0,ROWS-1) else int(j%4==0)
                faces[index].extend([a,b,a+SECTORS,b,b+SECTORS,a+SECTORS])
    out.pack('I', sum(map(len,faces)))
    for face in faces:
        out.pack(str(len(face))+'H', *face)
    out.pack('II', 0, len(faces))
    for label, colour, face in zip(['Océan','Reflet','Or'],['52C9D0','9465FC','FFB158'],faces):
        out.text(label)
        out.text('')
        out.pack('11fB5f', *rgba(colour), .6,.7,.9,28., .1,.1,.1, 0x1f, 0.,.04,.1,1.,.55)
        out.pack('bbBBB', -1,-1,0,1,0)
        out.text('')
        out.pack('I', len(face))
    out.pack('I', len(BONES))
    for i,name in enumerate(BONES):
        out.text(name)
        out.text('')
        flags = [0x1e,0x1e,0xf9a,0x1f1a][i]
        out.pack('3fbiH3f', 0.,[0.,4.,8/3,4/3][i],0., -1 if i==0 else 0, i,flags, 0.,.3,0.)
        if i>=2:
            out.pack('bf9f', i-1,2/3 if i==2 else .5, 0.,1.,0., 1.,0.,0., 0.,0.,1.)
    out.pack('II', 0,2)
    for name in ['Root','表情']:
        out.text(name)
        out.text(name)
        out.pack('BI', 1, 1 if name=='Root' else 0)
        if name=='Root':
            out.pack('BB', 0,1)
    out.pack('III', 0,0,0)
    return bytes(out)


def motion():
    out = Data()
    out.fixed('Vocaloid Motion Data 0002',30)
    out.fixed('Spindle')
    angles = [0,1.3,2.6,-.4,-2.6,-1.3,0]
    out.pack('I',len(angles))
    for i,angle in enumerate(angles):
        out.fixed('Torsion',15)
        out.pack('I7f', i*30,0.,angle*.12,0.,0.,-math.sin(angle/2),0.,math.cos(angle/2))
        controls=bytes([20]*8+[107]*8)
        for row in range(4):
            out.extend(controls[row:]+bytes(row))
    out.pack('5I',0,0,0,0,0)
    return bytes(out)


def samples():
    return {'Verriere-SDEF.pmx':model(False),'Verriere-QDEF.pmx':model(True),'Torsion.vmd':motion()}


if __name__=='__main__':
    FOLDER.mkdir(parents=True,exist_ok=True)
    files=samples()
    for name,data in files.items():
        (FOLDER/name).write_bytes(data)
    note=dict(title="Verrière",producer="Diva Pulse",generator="tools/torsion.py",
              origin="Sculptures et étude de torsion originales construites par calcul.",
              license="CC0-1.0",licenseURL="https://creativecommons.org/publicdomain/zero/1.0/",
              files={k:dict(bytes=len(v),sha256=hashlib.sha256(v).hexdigest()) for k,v in files.items()})
    (FOLDER/'ORIGINE.json').write_text(json.dumps(note,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
