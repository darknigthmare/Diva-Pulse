"""Optional Linux accessibility check. Use only a fresh, private Orca --debug-file.
Run in the same disposable X11/AT-SPI session. No speech or user profile is uploaded.
"""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import time
from playwright.sync_api import sync_playwright
from project_http import READY,ARGS,OUT,ROOT,check
from scene_http import serve_build

log=Path(os.environ['PULSE_ORCA_LOG'])
OUT.mkdir(exist_ok=True,parents=True)
report={'build':sha256((ROOT/'index.html').read_bytes()).hexdigest(),
        'capture':'Orca via AT-SPI · text sent to speech output · no audible evaluation',
        'reader':os.environ.get('PULSE_ORCA_VERSION','Orca'),'steps':[]}


def read_from(start):
    with log.open('rb') as f:
        f.seek(start)
        lines=f.read().decode('utf-8','replace').splitlines()
    result=[]
    for line in lines:
        if "SPEECH OUTPUT: '" in line:
            result.append(line.split("SPEECH OUTPUT: '",1)[1].rsplit("' {",1)[0].removesuffix("' None"))
    return result


def observe(name,action,expected,timeout=10):
    mark=log.stat().st_size
    action()
    end=time.monotonic()+timeout
    while True:
        spoken=read_from(mark)
        match=next((line for line in spoken if expected.casefold() in line.casefold()),None)
        if match or time.monotonic()>=end:break
        p.wait_for_timeout(100)
    check(name+' · '+expected,match is not None)
    # Keep only application output in the report, never a full screen-reader log.
    report['steps'].append({'action':name,'heard':expected,'length':len(match)})


with serve_build() as url,sync_playwright() as pw:
    browser=pw.chromium.launch(headless=False,executable_path=os.getenv('CHROMIUM_PATH','/usr/bin/chromium'),
        args=['--disable-dev-shm-usage','--disable-features=Translate,TranslateUI,TranslateSubFrames,LanguageDetectionAPI',
              '--lang=fr-FR','--force-renderer-accessibility=complete',*ARGS])
    report['browser']='Chromium '+browser.version
    p=browser.new_page(viewport=dict(width=1210,height=740),reduced_motion='reduce')
    p.set_default_timeout(25000)
    p.goto(url)
    p.wait_for_function(READY)
    p.bring_to_front()
    p.evaluate("PulseApp.settings.graphicsQuality=0;PulseApp.applySettings()")
    p.locator('#searchSongs').click()
    p.wait_for_timeout(1800)
    tab=lambda:p.keyboard.press('Tab')
    enter=lambda:p.keyboard.press('Enter')
    space=lambda:p.keyboard.press('Space')
    observe('Favoris',tab,'Afficher les favoris')
    observe('Importer',tab,'Importer une musique')
    p.locator('.nav[data-view=wardrobe]').focus()
    observe('Navigation',tab,'Studio')
    observe('Titre du studio',enter,'Écris le rythme')
    observe('Créer',tab,'Nouvelle partition')
    observe('Sauvegarder',tab,'Enregistrer')
    observe('Exporter',tab,'Exporter JSON')
    p.evaluate("""async()=>{
        const a=PulseApp;
        await a.showView('settings');
        const zip=new File([await (await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip');
        await a.importMMDFiles([zip]);
    }""")
    observe('Director',lambda:p.evaluate('PulseApp.openMMDDirector()'),'Monte ton spectacle')
    observe('Distribution',lambda:p.locator('#dCount').focus(),'Danseurs')
    observe('Montage',lambda:p.locator('#dSelectAll').focus(),'Tout sélectionner')
    observe('Sélection',space,'éléments sélectionnés')
    check('La sélection ne démarre aucune écoute',p.locator('#dPlay').get_attribute('aria-pressed')=='false')
    observe('Désélection',tab,'Désélectionner')
    observe('Aucune sélection',enter,'0 éléments sélectionnés')
    observe('Projet',lambda:p.locator('#dExport').focus(),'Exporter le Director JSON')
    observe('Lecture',lambda:p.locator('#dPlay').focus(),'Écouter le brouillon')
    mark=log.stat().st_size
    observe('Retour de lecture',enter,'Lecture du brouillon',22)
    p.wait_for_function('+document.querySelector("#dTime").value>0')
    before=p.locator('#dTime').input_value()
    p.wait_for_timeout(2250)
    after=p.locator('#dTime').input_value()
    times=[s for s in read_from(mark) if re.search(r'Curseur.*\d|\d+\.\d+ s\b',s)]
    check('Le curseur avance en silence',float(after)>float(before) and not times)
    report.update(clockReadouts=len(times),clockMoved=True)
    observe('Arrêt',lambda:p.locator('#dStop').click(),'Arrêt')
    p.locator('details[data-panel="formations"] summary').click()
    observe('Position',lambda:p.locator('.path-formation .path-handle').first.focus(),'Formation 1 · danseur 1')
    observe('Un pas vers la droite',lambda:p.keyboard.press('ArrowRight'),'0.05, 0, 0')
    observe('Caméra',lambda:p.locator('#dCamera').focus(),'Caméra VMD')
    observe('Basculer',space,'Caméra VMD')
    check('Focus après reconstruction',p.evaluate("document.activeElement.id==='dCamera'"))
    (OUT/'orca.json').write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
    browser.close()
