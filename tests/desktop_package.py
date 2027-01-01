"""PUB-09. Reproducible distribution, real launcher, rollback and export-preserving removal."""
from contextlib import contextmanager
import json
from pathlib import Path
import os
import shutil
import socket
import subprocess
import sys
import tempfile
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import zipfile
from playwright.sync_api import sync_playwright
from project_http import ROOT, OUT, ARGS, READY, check

sys.path.insert(0,str(ROOT))
from installer import FILES, RECEIPT, MANIFEST, checksum
from tools.pack_desktop import pack


@contextmanager
def serve(path,port):
    cmd=[sys.executable,'lancer.py','--no-browser','--port',str(port)]
    proc=subprocess.Popen(cmd,text=True,cwd=path,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
    url=f'http://127.0.0.1:{port}/'
    try:
        # The launcher emits its URL only after binding the listening socket.
        for _ in range(6):
            line=proc.stdout.readline()
            if url in line:
                break
            if not line:
                raise RuntimeError('Launcher stopped')
        else:
            raise RuntimeError('Missing launcher URL')
        with urlopen(url+'pulse-health',timeout=6) as result:
            identity=json.load(result)
        yield url,identity['build']
    finally:
        proc.terminate();proc.wait(timeout=10)
        proc.stdout.close()


def command(source,path,action='installer',expected=0):
    proc=subprocess.run([sys.executable,'installer.py',action,'--dossier',str(path)],cwd=source,
                        capture_output=True,text=True,timeout=20)
    assert proc.returncode==expected,(proc.stdout,proc.stderr)
    return (proc.stdout or proc.stderr).strip()


def extract(folder,archive):
    with zipfile.ZipFile(archive) as stream:
        assert set(stream.namelist())=={'Diva-Pulse/'+name for name in (*FILES,MANIFEST)}
        assert stream.getinfo('Diva-Pulse/LANCER_MAC_LINUX.command').external_attr>>16&0o100
        stream.extractall(folder)
    return folder/'Diva-Pulse'


def active(path):
    info=json.loads((path/RECEIPT).read_text())
    return path/'versions'/info['active']


with tempfile.TemporaryDirectory(prefix='diva-paquet-') as tmp,sync_playwright() as pw:
    temp=Path(tmp)
    first,second,copy=temp/'distribution-A.zip',temp/'distribution-B.zip',temp/'copie.zip'
    a=pack(first)
    check('Two deterministic ZIPs are byte-identical with a fixed set of release files',
          pack(copy)==a and first.read_bytes()==copy.read_bytes())
    original=extract(temp/'first',first)
    path=temp/'Installation avec espaces'
    command(original,path)
    check('First installation and full hash verification',
          active(path).name==a['distribution'] and '1 distribution' in command(path,path,'verifier'))
    outside=temp/'dossier personnel'
    outside.mkdir();(outside/'untouched.txt').write_text('private')
    check('An unmanaged directory is never used as an installation',
          'dossier vide' in command(original,outside,expected=2) and (outside/'untouched.txt').read_text()=='private')
    second_source=temp/'source'
    shutil.copytree(original,second_source)
    shutil.copytree(ROOT/'src',second_source/'src')
    shutil.copytree(ROOT/'vendor',second_source/'vendor')
    shutil.copyfile(ROOT/'build.py',second_source/'build.py')
    (second_source/'examples/relais').mkdir(parents=True,exist_ok=True)
    shutil.copyfile(ROOT/'examples/relais/Relais.zip',second_source/'examples/relais/Relais.zip')
    shutil.copyfile(ROOT/'docs/INSTALLATION.md',second_source/'docs/INSTALLATION.md')
    template=second_source/'src/template.html'
    template.write_text(template.read_text().replace('<head>','<head><meta name="desktop-qa" content="2">',1))
    (second_source/'never-upload.pulsebundle').write_bytes(b'private')
    subprocess.run([sys.executable,'build.py'],cwd=second_source,check=True)
    b=pack(second,second_source)
    update=extract(temp/'second',second)
    check('No private sibling file is included in a new distribution',
          b['files']==a['files'] and not (update/'never-upload.pulsebundle').exists())
    with socket.socket() as test_socket:
        test_socket.bind(('127.0.0.1',0))
        port=test_socket.getsockname()[1]
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=ARGS)
    context=browser.new_context()
    errors=[]
    context.on('page',lambda p:p.on('pageerror',lambda e: errors.append(str(e))))
    try:
        backup=path/'bibliothèque.pulsebundle'
        with serve(path,port) as (url,build):
            check('Installed launcher serves the original build',build==a['build'])
            p=context.new_page()
            p.goto(url,wait_until='domcontentloaded');p.wait_for_function(READY)
            p.evaluate("""async()=>{
                PulseApp.showView('settings');
                await PulseApp.savePreferences({hudSkin:'lagoon'});
            }""")
            with p.expect_download() as save:
                p.evaluate("async()=>{await PulseApp.exportBundle(PulseApp.song)}")
            save.value.save_as(backup)
            packed=backup.read_bytes()
            check('A real binary export is available outside managed files',packed.startswith(b'PULSEB25'))
            personal=active(path)/'sauvegarde.pulsebundle'
            personal.write_bytes(packed)
            for verb in ['HEAD','GET']:
                for name in ['sauvegarde.pulsebundle','DISTRIBUTION.json','icons/']:
                    try:
                        urlopen(Request(url+name,method=verb),timeout=5).close()
                        raise AssertionError('Should not be public: '+name)
                    except HTTPError as err:
                        assert err.code==404
            check('Launcher excludes neighbouring exports and directory listings',True)
            clean=(update/'sw.js').read_bytes()
            (update/'sw.js').write_bytes(b'incomplete')
            message=command(update,path,expected=2)
            check('Tampered update refused before switching release',active(path).name==a['distribution'] and 'sw.js' in message)
            (update/'sw.js').write_bytes(clean)
            command(update,path)
            check('An update does not replace the build currently being served',
                active(path).name==b['distribution'] and
                checksum(urlopen(url,timeout=5).read())==a['build'] and not p.locator('[name=desktop-qa]').count())
            p.close()
        with serve(path,port) as (new_url,build):
            p=context.new_page()
            p.goto(new_url,wait_until='domcontentloaded');p.wait_for_function(READY)
            check('Next launch uses the new distribution and retains settings on the same origin',
                  build==b['build'] and new_url==url and p.locator('[name=desktop-qa]').count()==1 and
                  p.evaluate("PulseApp.settings.hudSkin==='lagoon'"))
            p.evaluate("PulseApp.showView('settings')")
            p.close()
        command(path,path,'precedente')
        with serve(path,port) as (restored,build):
            check('Rollback activates exactly the original standalone build',restored==url and build==a['build'])
        managed=active(path)/'icons/icon-192.png'
        original_icon=managed.read_bytes()
        managed.write_bytes(b'changed')
        command(path,path,'retirer',expected=2)
        check('Modified managed file blocks removal before any deletion',managed.read_bytes()==b'changed' and
              all((active(path)/name).is_file() for name in FILES))
        managed.write_bytes(original_icon)
        command(path,path,'retirer')
        check('Removal leaves both real personal exports byte-identical',
              backup.read_bytes()==personal.read_bytes()==packed and not (path/RECEIPT).exists()
              and not (path/'lancer.py').exists())
        check('No browser error through installation, update and removal',not errors)
    finally:
        context.close();browser.close()
    OUT.mkdir(exist_ok=True,parents=True)
    (OUT/'desktop-package.json').write_text(json.dumps({'first':a,'second':b,'export':checksum(packed),
                                                        'platform':sys.platform},indent=2))
