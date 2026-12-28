#!/usr/bin/env python3
"""Check all 1,080 real observations and make a portable camera/contrast summary."""
from argparse import ArgumentParser
from hashlib import sha256
import json
import math
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
LOOKS = ('lagune','braise','aurore')


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def read(path):
    raw = Path(path).read_bytes()
    source = json.loads(raw)
    require(source.get('step') == 1 and source.get('stage') == [480,270]
            and source.get('viewport') == [640,360], 'Mesure complète attendue à 480 × 270.')
    require(re.fullmatch('[a-f0-9]{64}',source.get('build',''))
            and source.get('engine') and source.get('renderer'), 'Version du jeu ou moteur absent.')
    rows = source['samples']
    require(len(rows) == 3*360, 'Le relevé doit décrire les trois révolutions.')
    proof = {key:source[key] for key in ('build','engine','renderer','step','stage','viewport')}
    proof.update(frames=len(rows),measurements=len(rows)*12,scene='arena',cast=['solea'],seed=49,
                 source='tests/venue_orbit.py',rawSHA256=sha256(raw).hexdigest(),
                 metric='opaque actor pixels with absolute delta above 24 in any colour channel',
                 notes='(p94 + 0.05) / (p25 + 0.05) of luminance inside each target')
    for i,look in enumerate(LOOKS):
        group = rows[360*i:360*(i+1)]
        for angle,r in enumerate(group):
            label = f'{look} · {angle}°'
            require(r['look'] == look and r['scene'] == 'arena' and type(r['angle']) is int
                    and r['angle'] == angle, 'Vue manquante ou répétée '+label)
            for k,low,high in [('area',1000,480*270),('covered',0,r['area']),('peak',0,255),
                               ('batches',1,7),('draws',1,359),('triangles',1,139999),
                               ('blocked',0,100),('guests',0,78),('props',0,8)]:
                require(type(r[k]) is int and low <= r[k] <= high, k+' hors budget '+label)
            require(r['covered']*100 < r['area'] and (r['covered']>0) == (r['peak']>24),
                    'Écart sur la silhouette '+label)
            require(len(r['ratios']) == 2, 'Deux modes de contraste attendus '+label)
            for mode,ratios in enumerate(r['ratios']):
                require(len(ratios)==6 and all(type(v) in (float,int) and math.isfinite(v)
                    and (4.5 if mode else 1) <= v <= 21 for v in ratios), 'Contraste des six symboles '+label)
        require(max(r['blocked'] for r in group)>0, 'Aucun retrait d’obstacle '+look)
        proof[look] = {
            'worst':worst(group),
            'minArea':min(r['area'] for r in group),
            'peak':{key:max(r[key] for r in group) for key in ('batches','draws','triangles','blocked','guests','props')},
            'minByLane':{name:[min(r['ratios'][mode][i] for r in group) for i in range(6)]
                         for mode,name in enumerate(('disabled','enabled'))},
            'arcs':[dict(start=i,end=i+29,**worst(group[i:i+30])) for i in range(0,360,30)]
        }
    return proof


def worst(group):
    row=max(group,key=lambda r:r['covered']/r['area'])
    return {'angle':row['angle'],'different':row['covered'],'opaque':row['area'],
            'fraction':round(row['covered']/row['area'],8),
            'minContrast':min(min(r['ratios'][1]) for r in group)}


if __name__ == '__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('file',type=Path,help='Relevé complet venue-orbit.json')
    choice=parser.add_mutually_exclusive_group()
    choice.add_argument('--check',action='store_true',help='Comparer au relevé conservé dans le dépôt')
    choice.add_argument('--write',action='store_true',help='Inscrire une mesure de la version courante du jeu')
    args=parser.parse_args()
    result=read(args.file)
    target=ROOT/'docs/validation/distribution.json'
    data=json.loads(target.read_bytes())
    if args.check:
        require(data.get('orbit')==result, 'Le relevé brut et la synthèse diffèrent.')
    if args.write:
        require(sha256((ROOT/'index.html').read_bytes()).hexdigest()==result['build'],
                'Le jeu mesuré est différent du jeu courant.')
        data['orbit']=result
        target.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    for look in LOOKS:
        print(look, result[look]['worst'],result[look]['peak'])
