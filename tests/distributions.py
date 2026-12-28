"""PUB-05/09. Strict media and distribution audits, recovery across installer versions."""
import json
import os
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
from tools.pack_desktop import pack


def check(label, result):
    if not result:
        raise AssertionError(label)
    print('PASS', label)


def invoke(source, path, action):
    command=[sys.executable,'installer.py',action,'--dossier',str(path)]
    return subprocess.run(command,cwd=source,check=True,capture_output=True,text=True,timeout=20)


def legacy(path, source):
    supplied = os.getenv('PULSE_LEGACY_PACKAGE')
    if supplied:
        raw = Path(supplied).read_bytes()
        if manager.checksum(raw)!='a857ebcf03b1c9478647336a3669809e69c2762a21de60f8010d116b66bd8c7f':
            raise ValueError('Paquet historique non identifié.')
        with zipfile.ZipFile(supplied) as stream:
            stream.extractall(path)
        print('Previous publisher package',manager.checksum(raw))
        return path/'Diva-Pulse'
    # CI has no binary archive dependency. Exercise the exact V1 manifest
    # shape and an older updater while preserving the launcher's behaviour.
    files={}
    for name in manager.FILES_V1:
        data=(source/name).read_bytes()
        if name=='installer.py':
            data+=b'\n# fixture for the earlier installed updater\n'
        manager.write_file(path/name,data)
        files[name]=manager.checksum(data)
    descriptor=dict(schema=1,format='DIVA-PULSE-DESKTOP',version='37.0.0',files=files)
    manager.write_file(path/manager.MANIFEST,manager.encode(descriptor))
    return path


def test():
    media=verify()
    check('All supplied artifacts and the marked guide extension retain their previous bytes',
          len(historical(ROOT))==96 and len(media['files'])==122 and len(media['members'])==30)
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
        cases=[dict(schema=3),dict(schema=True),dict(edition='future'),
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
        previous=legacy(temp/'original',source)
        old_id,old_files=manager.release(previous)
        check('Earlier receipt has the exact legacy file set',set(old_files)==set(manager.FILES_V1))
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
