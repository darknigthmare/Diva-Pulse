#!/usr/bin/env python3
"""Aube and Vela share a single original VMD on differently proportioned rigs."""
from pathlib import Path
import argparse
import hashlib
import json
import math
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from orbit_pack import Robot, Data, ROOT, ZERO, LEFT_RIGHT, fabric, plus

HEIGHT, REACH, YAW = .72, 1.03, math.radians(28)
COS, SIN = math.cos(YAW), math.sin(YAW)


def vector(point, scale=1.):
    x, y, z = point
    return ((COS*x-SIN*z)*scale, y*scale, (SIN*x+COS*z)*scale)


class Aube(Robot):
    def build(self):
        super().build()
        self.filename, self.name = 'Aube.pmx', 'Aube'
        self.palette.update(shell='FD9A86', trim='732639', light='FFFBD2', cloth='982D57',
                            glass='2F1635', joint='342047', gold='FFD070')
        # Layered shells on the head and articulated paired cuffs.
        for side, sign in LEFT_RIGHT:
            self.shape('gold', '頭', (sign*2.52,13.13,-.41),(.31,.43,.48))
            for j in range(4):
                x = 1.86+.44*j
                tilt = -sign*(.39+.29*j)
                y = 14.76-.34*j
                self.shape('gold', '頭', (sign*x,y,.54), (.51,1.42-.08*j,.22),tilt)
                self.shape('cloth' if j%2 else 'shell','頭',(sign*x,y,.39),
                           (.4,1.31-.08*j,.17),tilt)
            self.shape('gold','頭',(.65*sign,14.53,-1.23),(.82,.19,.3),sign*.33)
            for i in range(2):
                self.shape('gold',side+'ひじ',((2.83+i*.07)*sign,7.63-i*.28,-.225),
                           (.67,.14,.67),sign*.32)
            self.shape('gold',side+'足首',(.94*sign,.98,-1.59),(.57,.21,.49))
            self.shape('gold',side+'手首',(3.17*sign,6.76,-.62),(.33,.31,.32))
        self.shape('gold','頭',(0,14.48,-1.38),(.41,.44,.28))
        self.shape('light','頭',(0,14.46,-1.58),(.2,.19,.12))
        self.shape('gold','上半身',(0,10.26,-1.14),(.76,.69,.14))
        self.shape('light','上半身',(0,10.27,-1.28),(.44,.41,.13))
        # Change the neutral frame for every joint, but lengthen both arms
        # independently about their sockets. All shape deltas follow the rig.
        arm = {self.index[side+part]:self.bones[self.index[side+'腕']][2]
               for side,_ in LEFT_RIGHT for part in ('腕','ひじ','手首')}

        def position(p, i):
            q = vector(p, REACH if i in arm else HEIGHT)
            return plus(q, vector(arm[i], HEIGHT-REACH)) if i in arm else q

        self.vertices=[(position(p,i),vector(n),uv,i,blend) for p,n,uv,i,blend in self.vertices]
        for name, items in self.morphs.items():
            self.morphs[name]=[(v,vector(delta,HEIGHT)) for v,delta in items]
        aliases = {'全ての親':'Root','センター':'Hips','上半身':'Spine','下半身':'LowerBody',
                   '首':'Neck','頭':'Head'}
        for side, text in (('左','Left'),('右','Right')):
            for jp,en in [('肩','Shoulder'),('腕','Arm'),('ひじ','ForeArm'),('手首','Hand'),
                          ('足','UpLeg'),('ひざ','Knee'),('足首','Foot'),('つま先','Toe'),('足ＩＫ','FootIK')]:
                aliases[side+jp]=text+en
        self.bones=[(aliases.get(name,name),parent,position(p,i))
                    for i,(name,parent,p) in enumerate(self.bones)]
        self.aliases={en:jp for jp,en in aliases.items()}
        self.axes={name: (COS,0,SIN,-SIN,0,COS) for name,_,_ in self.bones}

    def physics(self, out):
        # This control for the two-link chain deliberately has no secondary
        # solver. The shoulder and wrist measurements include only bone motion.
        out.pack('3i',0,0,0)


def relay():
    out=Data()
    out.fixed('Vocaloid Motion Data 0002',30)
    out.fixed('Vela')
    keys=[]

    def add(name,axis,angle,pos=ZERO):
        q=[0.,0.,0.,math.cos(angle*.5)]
        q[axis]=math.sin(angle*.5)
        keys.append((name,f,pos,q))

    for f in range(0,241,5):
        phase=math.tau*f/60
        swing=math.sin(phase)
        dip=.5-.5*math.cos(2*phase)
        add('センター',2,.044*swing,(.39*swing,-.18-.27*dip,-.17*math.sin(2*phase)))
        add('上半身',1,.26*math.cos(phase))
        add('首',0,.085*math.cos(phase*2))
        add('頭',2,-.18*swing)
        for side,sign in LEFT_RIGHT:
            a=.5+.5*sign*swing
            add(side+'腕',2,sign*(.1+1.23*a))
            add(side+'ひじ',0,-.17-.61*a)
            add(side+'手首',1,.23*math.cos(phase+sign*.25))
            add(side+'足ＩＫ',0,0,(0,.42*(max(0,-sign*swing)**2),0))
    out.pack('I',len(keys))
    for name,f,pos,q in keys:
        out.fixed(name,15)
        out.pack('I7f',f,*pos,*q)
        row=bytes([20]*8+[107]*8)
        for j in range(4):
            out.extend(row[j:]+bytes(j))
    expressions=[('まばたき',f+i,w) for f in (60,175) for i,w in [(0,0.),(2,.97),(6,0.)]]
    expressions.extend(('笑い',f,.44*math.sin(math.pi*f/60)**2) for f in range(0,241,15))
    out.pack('I',len(expressions))
    for name,f,weight in expressions:
        out.fixed(name,15)
        out.pack('If',f,weight)
    out.pack('4I',0,0,0,1)
    out.pack('IBI',0,1,2)
    for side,_ in LEFT_RIGHT:
        out.fixed(side+'足ＩＫ')
        out.pack('B',1)
    return bytes(out)


def build(dest):
    dest.mkdir(parents=True,exist_ok=True)
    files={'Vela.pmx':Robot().model(), 'Aube.pmx':Aube(segments=15).model(),
           'Relais.vmd':relay(),'Tissu.tga':fabric()}
    meta=dict(title='Relais',producer='Diva Pulse',generator='tools/relay.py',
              origin='Géométries, textures et chorégraphie originales. Aucun fichier externe.',
              license='CC0-1.0',licenseURL='https://creativecommons.org/publicdomain/zero/1.0/',
              model='Vela',target='Aube',bodyScale=HEIGHT,armScale=REACH,yaw=28,
              fileFrames=240,cycleFrames=60,
              files={k:dict(bytes=len(v),sha256=hashlib.sha256(v).hexdigest()) for k,v in files.items()})
    files['ORIGINE.json']=(json.dumps(meta,indent=2,ensure_ascii=False)+'\n').encode()
    for name in ['Aube.pmx','Relais.vmd','ORIGINE.json']:
        dest.joinpath(name).write_bytes(files[name])
    with ZipFile(dest/'Relais.zip','w') as archive:
        for name,blob in files.items():
            entry=ZipInfo('Relais/'+name,(2026,1,1,0,0,0))
            archive.writestr(entry,blob,compress_type=ZIP_DEFLATED,compresslevel=9)
    return meta


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dest',type=Path,default=ROOT/'examples/relais')
    print(json.dumps(build(parser.parse_args().dest),ensure_ascii=False,indent=2))
