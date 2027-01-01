"""Real local source integrity and deterministic catalogue assembly."""
import base64
from contextlib import redirect_stdout
import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import installer
from tools.build_studio_pack import catalogue
from tools.pack_desktop import pack

class Pack(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.root=Path(self.temp.name)
        folder=self.root/'author';folder.mkdir()
        self.folder=folder
        self.info=dict(id='miku',name='Actor',author='Creator',notice='readme.txt',terms='Test only',
                       source='https://example.org/actor',revision='fixture',variant='Test fixture',files=[])
        for name,data in [('actor.pmx',b'PMX fixture'),('readme.txt',b'Creator conditions')]:
            (folder/name).write_bytes(data)
            self.info['files'].append(dict(name=name,bytes=len(data),sha256=hashlib.sha256(data).hexdigest()))
        self.write()
    def tearDown(self):self.temp.cleanup()
    def write(self):(self.folder/'SOURCE.json').write_text(json.dumps(self.info))
    def test_exact_and_deterministic(self):
        a=catalogue(self.root);self.assertEqual(a,catalogue(self.root))
        self.assertEqual(base64.b64decode(a['models'][0]['files'][0]['data']),b'PMX fixture')
    def test_modified_bytes_rejected(self):
        (self.folder/'actor.pmx').write_bytes(b'changed')
        with self.assertRaisesRegex(ValueError,'modifiée'):catalogue(self.root)
    def test_traversal_and_music_rejected(self):
        for name in ['../actor.pmx','song.mp3','song.wav','/actor.pmx',
                     './actor.pmx','sub//actor.pmx','sub/../actor.pmx','sub\\actor.pmx']:
            with self.subTest(name=name):
                self.info['files'][0]['name']=name;self.write()
                with self.assertRaisesRegex(ValueError,'invalide'):catalogue(self.root)
    def test_notice_required(self):
        for notice in ['missing.txt','README.txt']:
            with self.subTest(notice=notice):
                self.info['notice']=notice;self.write()
                with self.assertRaisesRegex(ValueError,'notice'):catalogue(self.root)
    def test_character_variants_and_private_model_scope(self):
        self.info.update(id='gumi-stage',character='gumi',accent='#73bb4c',redistributionProhibited=True);self.write()
        value=catalogue(self.root)['models'][0]
        self.assertEqual(value['character'],'gumi')
        self.assertTrue(value['redistributionProhibited'])
        output=self.root/'forbidden.zip'
        with self.assertRaisesRegex(ValueError,'redistribution est interdite'):
            pack(output,studio_models=self.root)
        self.assertFalse(output.exists())
        self.info['character']='unknown';self.write()
        with self.assertRaisesRegex(ValueError,'Identité'):catalogue(self.root)
    def test_authored_release_install_and_rollback(self):
        previous=self.root/'previous.zip'
        authored=self.root/'authored.zip'
        pack(previous)
        result=pack(authored,studio_models=self.root)
        with zipfile.ZipFile(previous) as archive:
            archive.extractall(self.root/'previous')
        with zipfile.ZipFile(authored) as archive:
            archive.extractall(self.root/'authored')
            self.assertEqual({name for name in archive.namelist() if not name.startswith('Diva-Pulse/')},
                             {'Notices-modeles/SOURCES.json','Notices-modeles/miku/readme.txt'})
        source=self.root/'authored'/'Diva-Pulse'
        key,files=installer.release(source)
        self.assertEqual(key,result['distribution'])
        self.assertEqual(set(files),set(installer.FILE_SETS[installer.SCHEMA]))
        notices=self.root/'authored'/'Notices-modeles'
        self.assertEqual((notices/'miku'/'readme.txt').read_bytes(),b'Creator conditions')
        sources=json.loads((notices/'SOURCES.json').read_bytes())
        self.assertEqual(sources['revision'],catalogue(self.root)['revision'])
        self.assertEqual(sources['models'][0]['files'],self.info['files'])
        inventory=json.loads((source/'docs/validation/medias.json').read_bytes())
        self.assertEqual(inventory['authorModels'],sources)
        self.assertIn('Repli procédural',inventory['charactersRole'])
        target=self.root/'installed'
        previous_source=self.root/'previous'/'Diva-Pulse'
        previous_key,_=installer.release(previous_source)
        self.assertNotEqual(previous_key,key)
        with redirect_stdout(io.StringIO()):
            installer.install(previous_source,target)
            installer.install(source,target)
            self.assertEqual(installer.main(['verifier','--dossier',str(target)]),0)
        receipt=installer.read_receipt(target)
        self.assertEqual(receipt['active'],key)
        installed=target/'versions'/key
        self.assertEqual(installer.release(installed,key)[1],files)
        html=(installed/'index.html').read_text()
        embedded=json.JSONDecoder().raw_decode(html.split('root.PulseStudioModelData = ',1)[1])[0]
        self.assertEqual(embedded,catalogue(self.root))
        notice=next(f for f in embedded['models'][0]['files'] if f['name']=='readme.txt')
        self.assertEqual(base64.b64decode(notice['data']),b'Creator conditions')
        with redirect_stdout(io.StringIO()):
            self.assertEqual(installer.main(['precedente','--dossier',str(target)]),0)
            self.assertEqual(installer.main(['verifier','--dossier',str(target)]),0)
        self.assertEqual(installer.read_receipt(target)['active'],previous_key)

if __name__=='__main__':unittest.main()
