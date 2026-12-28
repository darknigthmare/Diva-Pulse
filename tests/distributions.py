"""PUB-05/09. Strict media and distribution audits, recovery across installer versions."""
import json
import os
import posixpath
import re
from urllib.parse import unquote
from pathlib import Path
import subprocess
import sys
import tempfile
from unittest.mock import patch
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
import installer as manager
from tools.media_inventory import REPORT, historical, verify
from tools.pack_desktop import SOURCE, guide, pack


def check(label, result):
    if not result:
        raise AssertionError(label)
    print('PASS', label)


def invoke(source, path, action):
    command=[sys.executable,'installer.py',action,'--dossier',str(path)]
    return subprocess.run(command,cwd=source,check=True,capture_output=True,text=True,timeout=20)


def legacy(path, source, schema):
    supplied = os.getenv('PULSE_LEGACY_PACKAGE' if schema==1 else 'PULSE_PREVIOUS_PACKAGE')
    if supplied:
        raw = Path(supplied).read_bytes()
        recorded = {
            1: {'a857ebcf03b1c9478647336a3669809e69c2762a21de60f8010d116b66bd8c7f'},
            2: {'6f94d78e4819a787c7b9e049e75cb011ac50444d60d03a90342856ff95cf75b2',
                '14571f80aaeabbb0fee02c51f3fb0a34c7530e5c5ddb155a964377a3e13ae333'},
        }
        if manager.checksum(raw) not in recorded[schema]:
            raise ValueError('Paquet historique non identifié.')
        with zipfile.ZipFile(supplied) as stream:
            stream.extractall(path)
        print('Previous publisher package',manager.checksum(raw))
        return path/'Diva-Pulse'
    # CI has no binary archive dependency. Exercise the previous manifest
    # shape and an older updater while preserving the launcher's behaviour.
    files={}
    for name in manager.FILE_SETS[schema]:
        data=(source/name).read_bytes()
        if name=='installer.py':
            data+=b'\n# fixture for the earlier installed updater\n'
        manager.write_file(path/name,data)
        files[name]=manager.checksum(data)
    descriptor=dict(schema=schema,format='DIVA-PULSE-DESKTOP',version='37.0.0',files=files)
    if schema>=2:
        descriptor['edition']='creations'
    manager.write_file(path/manager.MANIFEST,manager.encode(descriptor))
    return path


def test():
    media=verify()
    check('All supplied artifacts and the marked guide extension retain their previous bytes',
          len(historical(ROOT))==96 and len(media['files'])==124 and len(media['members'])==30)
    for record in [*media['files'].values(), *media['members'].values(), *media['generators']]:
        assert all(record[name] for name in ('author','source','license','use'))
        if 'items' in record:
            assert record['items'] and all(len(s['sha256'])==64 for s in record['source'])
        else:
            assert record['bytes']>=0 and len(record['sha256'])==64
    with tempfile.TemporaryDirectory() as tmp:
        temp=Path(tmp)
        raw=temp/'creations.zip'
        result=pack(raw,creations=True)
        copy=temp/'copy.zip'
        check('Two original-edition downloads are byte-identical',
              pack(copy,creations=True)==result and raw.read_bytes()==copy.read_bytes())
        with zipfile.ZipFile(raw) as stream:
            stream.extractall(temp/'extracted')
        source=temp/'extracted'/'Diva-Pulse'
        key,files=manager.release(source)
        proof=json.loads((source/REPORT).read_bytes())
        check('Only shipped items are credited in the edition-specific proof',
              proof['edition']==result['edition']=='creations' and proof['standalone']==result['build']
              and len(proof['generators'])==10
              and sum('AN4' in generator['license'] for generator in proof['generators'])==1
              and set(proof['files'])=={n for n in files if n.startswith(('icons/','examples/'))}
              and all(info['sha256']==files[n] for n,info in proof['files'].items())
              and all(k.partition('!')[0] in files for k in proof['members']))
        check('No historical icons or undocumented icon designers in the independent shell',
              all(p['author']=='Diva Pulse' and p['source']=='tools/creation_icon.cjs' and
                  p['editions']==['creations'] and p['destination']==n and
                  p['sha256']!=media['files'][n]['sha256']
                  for n,p in proof['files'].items() if n.startswith('icons/')))
        check('Six documented original characters with tested rig, textures and animation',
              set(proof['characters'])=={'solea','onde','corail','ambra','prisme','silex'}
              and all(record['author']=='Diva Pulse' and record['license'] and record['use']
                  and set(record['source'])=={'model','albedo','rig','animation','choreography','fallback'}
                  and all(manager.checksum((ROOT/s['path']).read_bytes())==s['sha256']
                          for s in record['source'].values())
                  and len(record['checks'])>=3 for record in proof['characters'].values()))
        relative=[]
        for name in files:
            if not name.endswith('.md'):
                continue
            content = (source/name).read_text('utf-8')
            for link in re.findall(r'\]\(([^)]*)\)', content):
                if link.startswith(('https://','http://','#')):
                    continue
                target=posixpath.normpath(posixpath.join(posixpath.dirname(name),unquote(link.partition('#')[0])))
                assert target in files or any(f.startswith(target+'/') for f in files), (name,link)
                relative.append(target)
        check('All player documentation and supporting local reports work after extraction',
              len(relative)>=45 and set(relative) >= {'examples/orbite/Vela.pmx','examples/relais/Aube.pmx',
              'docs/validation/voix.json','docs/validation/parole.json','docs/validation/reserve.json'})
        ref='551c212a97b65ed620f19b43274392465bd9358d'
        check('Optional developer links can point at the exact source revision',
              guide(b'[code](../src/core.js#L1)','docs/CARTES_DE_NUIT.md',ref)==
              f'[code]({SOURCE}/blob/{ref}/src/core.js#L1)'.encode())
        demo=source/'examples/relais/Relais.zip'
        payload=demo.read_bytes()
        demo.write_bytes(b'changed')
        try:
            manager.release(source)
        except ValueError as error:
            check('Modified media are refused before installation','Relais.zip' in str(error))
        else:
            raise AssertionError('Modified Relais accepted')
        demo.write_bytes(payload)
        manifest=source/manager.MANIFEST
        original=manifest.read_bytes()
        cases=[dict(schema=4),dict(schema=True),dict(schema=2),dict(edition='future'),
               dict(edition='studio'),dict(version='1000'),
               dict(files={**files,'../other':manager.checksum(b'x')}),
               dict(files={n:v for n,v in files.items() if n!='examples/relais/Relais.zip'})]
        for case in cases:
            manifest.write_bytes(manager.encode({**json.loads(original), **case}))
            try:
                manager.release(source)
            except ValueError:
                continue
            raise AssertionError(case)
        manifest.write_bytes(original)
        check('Unknown versions, editions, omissions and extra paths are refused',manager.release(source)[0]==key)
        for schema in (1, 2):
            migration(temp/('V'+str(schema)), source, key, schema)


def migration(temp, source, key, schema):
    previous=legacy(temp/'original',source,schema)
    old_id,old_files=manager.release(previous)
    check('Earlier receipt has the exact legacy file set',set(old_files)==set(manager.FILE_SETS[schema]))
    for crash in ('before-updater','after-updater','normal'):
        target=temp/crash
        invoke(previous,target,'installer')
        personal=target/'keep.pulsebundle'
        personal.write_bytes(b'user export')
        if crash!='normal':
            atomic=manager.write_file
            def simulate(path,data):
                if path==target/'installer.py':
                    if crash=='after-updater':
                        atomic(path,data)
                    raise InterruptedError(crash)
                atomic(path,data)
            try:
                with patch.object(manager,'write_file',simulate):
                    manager.install(source,target)
            except InterruptedError:
                pass
            else:
                raise AssertionError('Crash point not reached')
            current=manager.read_receipt(target)
            check(crash+' leaves the verified version active and the new one retriable',
                  current['active']==old_id and key in current['versions'])
        invoke(source,target,'installer')
        current=manager.read_receipt(target)
        check(crash+' restarts with a verified updated manager',
              current['active']==key and len(current['versions'])==2 and
              (target/'installer.py').read_bytes()==(source/'installer.py').read_bytes())
        invoke(target,target,'precedente')
        check(crash+' can roll back to the exact earlier receipt',
              manager.read_receipt(target)['active']==old_id and
              manager.checksum((target/'versions'/old_id/'index.html').read_bytes())==old_files['index.html'])
        invoke(target,target,'retirer')
        check(crash+' removes only the managed files',
              set(target.iterdir())=={personal} and personal.read_bytes()==b'user export')


if __name__=='__main__':
    test()
