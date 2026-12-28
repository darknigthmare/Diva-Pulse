#!/usr/bin/env python3
"""Author Lumi, an expressive PMX performer and a short silent acting study."""
from pathlib import Path
import argparse
import hashlib
import json
import math
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from orbit_pack import Robot, Data, ROOT, ZERO, LEFT_RIGHT, fabric


class Lumi(Robot):
    def shape(self, mat, bone, center, radii, tilt=0., feature='', blend=None, detail=1):
        first = len(self.vertices)
        super().shape(mat, bone, center, radii, tilt, feature, blend, detail)
        if not feature:
            return

        def move(label, a=0., b=0., c=0.):
            self.morphs[label].append((i,(a,b,c)))

        for i in range(first,len(self.vertices)):
            x,y,z = (v-origin for v,origin in zip(self.vertices[i][0],center))
            if feature=='mouth':
                move('ん',-.13*x,-.68*y)
                move('FV',.08*x,-.36*y-.055*abs(x),-.016)
                move('L',-.12*x,1.35*y-.08*abs(x))
                move('S',.36*x,-.16*y)
                move('CH',-.38*x,.78*y,-.065)
                continue
            sign = 1 if center[0]>0 else -1
            if feature=='eye':
                move('視線左',-.15,0,-.045*sign)
                move('視線右',.15,0,.045*sign)
                move('視線上',0,.1)
                move('視線下',0,-.1)
                move('真面目',0,-.08*y+sign*.23*x)
                move('穏やか',0,-.23*y-.13*abs(x))
                move('驚き',.12*x,.18*y+.025)
                move('悲しみ',0,-.15*y-.34*sign*x-.04)
                move('怒り',0,-.16*y+.58*sign*x)
            if feature=='brow':
                move('笑い',0,.15-.68*abs(x))
                move('真面目',0,sign*.46*x-.07)
                move('穏やか',0,-sign*.17*x+.01)
                move('驚き',0,.25-.37*abs(x),.09)
                move('悲しみ',0,-sign*.61*x+.055)
                move('怒り',0,sign*.78*x-.1)

    def build(self):
        super().build()
        self.name = 'Lumi'
        self.palette.update(shell='BCEECF', trim='FEAE64', joint='32234E', glass='28213B',
                            cloth='20798F', light='FFF29A', accent='EA5893')
        for side, sign in LEFT_RIGHT:
            self.shape('light','頭',(.82*sign,13.83,-2.015),(.31,.052,.082),
                       tilt=sign*.04,feature='brow')
            self.shape('accent','頭',(2.64*sign,13.11,-.06),(.38,.47,.47))
            for j in range(3):
                self.shape('accent','頭',((.97+j*.17)*sign,12.34,-1.94+j*.064),
                           (.034,.125,.043),tilt=-sign*.41,detail=.58)
            self.shape('trim','首',(.61*sign,10.96,-.66),(.64,.36,.38),tilt=sign*.46)
        self.shape('accent','首',(0,10.96,-.82),(.32,.43,.32))


def motion():
    out = Data()
    out.fixed('Vocaloid Motion Data 0002',30)
    out.fixed('Lumi')
    keys = []
    for frame in range(0,361,12):
        t = math.tau*frame/120
        keys.extend([('頭',frame,2,.095*math.sin(t)),
                     ('上半身',frame,1,.15*math.sin(t)),
                     ('首',frame,0,.086*math.sin(3*t))])
        for side,sign in LEFT_RIGHT:
            keys.append((side+'腕',frame,2,sign*(.32+.25*math.sin(sign*t))))
            keys.append((side+'ひじ',frame,0,.83+.4*math.cos(2*t)))
    out.pack('I',len(keys))
    for name,frame,axis,angle in keys:
        q=[0.,0.,0.,math.cos(angle*.5)]
        q[axis]=math.sin(angle*.5)
        out.fixed(name,15)
        out.pack('I7f',frame,*ZERO,*q)
        control=bytes([20]*8+[107]*8)
        for j in range(4):
            out.extend(control[j:]+bytes(j))
    out.pack('5I',0,0,0,0,0)
    return bytes(out)


def study(dest):
    # Original spoken sentence. No voice recording or song is included.
    # "Mila filme une chouette au soleil."
    groups = [
        (.18, 'm i l a', [9,16,6,16]),
        (.72, 'f i l m', [9,13,7,10]),
        (1.13, 'y n', [12,7]),
        (1.35, 'ʃ w ɛ t', [12,7,17,7]),
        (1.82, 'o', [13]),
        (2., 's ɔ l ɛ j', [11,14,7,16,7]),
    ]
    mapping = {'m':'MBP','i':'I','l':'L','a':'A','f':'FV','y':'U','n':'L',
               'ʃ':'CH','w':'U','ɛ':'E','t':'L','o':'O','s':'S','ɔ':'O','j':'I'}
    cues,lines = [],[]
    for start,sequence,durations in groups:
        for phone,cs in zip(sequence.split(),durations):
            end=round(start+cs/100,2)
            lines.append(f'{start:.2f}\t{end:.2f}\t{phone}')
            cues.append({'from':start,'to':end,'vowel':mapping[phone],'weight':1})
            start=end
    keys = [(0,'neutral',0,0,0),(.38,'gentle',.65,-.52,.04),(.9,'focus',.6,.18,-.46),
            (1.54,'surprise',.86,.6,.35),(2.18,'joy',.55,.65,.31),(2.65,'joy',.92,0,.07),
            (3.4,'neutral',0,0,0)]
    track = dict(version=28,mode='viseme',duration=4,blink=True,sourceKind='manual',
                 sourceName='Mila filme une chouette au soleil.',visemes=cues,
                 acting=dict(auto=False,intensity=1,rate=.8,keys=[
                     dict(time=t,emotion=mood,amount=a,x=x,y=y) for t,mood,a,x,y in keys]))
    document = dict(format='DIVA-PULSE-FACE',version=28,track=track)
    (dest/'Mila.txt').write_text('\n'.join(lines)+'\n',encoding='utf-8')
    (dest/'Mila.pulseface.json').write_text(json.dumps(document,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')


def build(dest):
    dest.mkdir(parents=True,exist_ok=True)
    actor=Lumi()
    files={'Lumi.pmx':actor.model(),'Lumi.vmd':motion(),'TISSU.tga':fabric()}
    meta=dict(title='Lumi',producer='Diva Pulse',generator='tools/lumi.py',
              origin='Géométrie, réplique, mouvement et textures originaux sans média externe.',
              license='CC0-1.0',licenseURL='https://creativecommons.org/publicdomain/zero/1.0/',
              vertices=len(actor.vertices),morphs=len(actor.morphs),
              files={k:dict(bytes=len(v),sha256=hashlib.sha256(v).hexdigest()) for k,v in files.items()})
    files['ORIGINE.json']=(json.dumps(meta,indent=2)+'\n').encode()
    with ZipFile(dest/'Lumi.zip','w') as archive:
        for name,blob in files.items():
            entry=ZipInfo('Lumi/'+name,(2026,1,1,0,0,0))
            archive.writestr(entry,blob,compress_type=ZIP_DEFLATED,compresslevel=9)
    study(dest)
    return meta


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dest',type=Path,default=ROOT/'examples'/'lumi')
    print(json.dumps(build(parser.parse_args().dest),indent=2,ensure_ascii=False))
