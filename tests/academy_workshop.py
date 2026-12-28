"""A successful download is not sufficient. Reopen the current complete backup from disk."""
from project_http import project,check,OUT

with project(390,844,has_touch=True,is_mobile=True) as p:
    p.set_default_timeout(18000)
    p.evaluate("PulseApp.settings.graphicsQuality=0")
    p.locator('#academyButton').click()
    p.locator('.academy-help summary').click()
    tip=p.locator('#academyClockHint')
    p.locator('[data-answer="early"]').click()
    check('Explication du signe de la compensation','ajouterait' in tip.inner_text())
    p.locator('[data-answer="visual"]').click()
    check('Explication du décalage graphique','aucun jugement' in tip.inner_text())
    p.locator('[data-answer="late"]').click()
    check('Le bon réglage est appris sans modifier les préférences',
          tip.get_attribute('data-correct')=='true' and p.evaluate('PulseApp.settings.inputOffset===0'))
    initial=p.evaluate("""async()=>JSON.stringify([PulseApp.songs.map(s=>s.id),
        (await PulseApp.store.all('assets')).map(a=>a.id),(await PulseApp.store.all('scores')).map(s=>s.id)])""")
    with p.expect_download() as save:
        p.locator('#academyExport').click()
    copy=save.value.path()
    proof=p.locator('#academyProof')
    proof.wait_for()
    check('Téléchargement distinct du contrôle de la copie',proof.get_attribute('data-step')=='choose')
    p.locator('#academyArchiveFile').set_input_files(
        dict(name='incomplet.pulsebundle',mimeType='application/octet-stream',buffer=copy.read_bytes()[:120]))
    p.wait_for_selector('#academyProof[data-step=failed]')
    check('Une copie tronquée est refusée sans valider le rappel',
          'non validée' in proof.inner_text() and
          p.evaluate("PulseApp.store.get('settings','backup-reminder').then(s=>!s.checked)"))
    with p.expect_download() as second:
        p.locator('#academyNewCopy').click()
    p.wait_for_selector('#academyProof[data-step=choose]')
    p.locator('#academyArchiveFile').set_input_files(str(copy))
    p.wait_for_selector('#academyProof[data-step=different]')
    check('Une ancienne copie intacte ne valide pas le dernier export',
          'différente' in proof.inner_text() and
          p.evaluate("PulseApp.store.get('settings','backup-reminder').then(s=>!s.checked)"))
    with p.expect_file_chooser() as picker:
        p.locator('#academyRead').click()
    picker.value.set_files(str(second.value.path()))
    p.wait_for_selector('#academyProof[data-step=passed]')
    check('Copie téléchargée puis relue et vérifiée avec le sélecteur de fichiers',
          'Copie intègre' in proof.inner_text() and
          p.evaluate("PulseApp.store.get('settings','backup-reminder').then(s=>s.checked>=s.exported)"))
    p.screenshot(path=OUT/'academy-proof.png')
    p.locator('#academyReturn').click()
    check('Retour aux leçons et aux commandes avec le focus clavier',
          p.evaluate("document.activeElement.id==='academyCheck'") and p.locator('[data-lesson]').count()==6)
    final=p.evaluate("""async()=>JSON.stringify([PulseApp.songs.map(s=>s.id),
        (await PulseApp.store.all('assets')).map(a=>a.id),(await PulseApp.store.all('scores')).map(s=>s.id)])""")
    check('Ni restauration ni duplication',initial==final)
