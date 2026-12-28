"""GAME-04 / PER-01. Real Web Audio contexts, optional buffering and calibration profiles."""
from project_http import OUT, READY, check, project


def settings(p):
    p.wait_for_function(READY)
    p.evaluate("""async() => {
        const a = window.a = PulseApp;
        a.settings.graphicsQuality = 0;
        await a.showView('settings');
        await a.audio.init();
        a.renderSettings();
        window.ctx = a.audio.ctx;
    }""")


def capture(p, name, delta):
    p.locator('#calibrateButton').click()
    p.wait_for_function('a.calibration && !a.busy')
    p.evaluate("""() => {
        window.originalClock = a.audio.contextAt;
        a.audio.contextAt = () => a.calibration.start + window.at;
    }""")
    for beat in range(2, 10):
        p.evaluate('time => window.at = time', beat*.5 + delta/1000)
        p.keyboard.press('Space')
    p.locator('#calName').fill(name)
    p.locator('#calSave').click()
    p.wait_for_function('!a.busy && !a.calibration')
    p.evaluate('() => {a.audio.contextAt = originalClock;}')


with project(390, 844, is_mobile=True, has_touch=True) as p:
    settings(p)
    check('Réserve et synchronisation sont indépendantes et désactivées au départ',
          not p.locator('#steadyAudio').is_checked() and not p.locator('#outputClock').is_checked())
    capture(p, 'Filaire', 17)
    p.locator('#steadyAudio').check()
    p.wait_for_function('a.settings.steadyAudio && a.audio.buffering().pending')
    check('Aucun remplacement en cours de session ni déplacement du calibrage',
          p.evaluate('ctx === a.audio.ctx && !a.settings.outputClock && a.settings.inputOffset === 17') and
          'prochaine ouverture' in p.locator('#audioBufferInfo').inner_text())
    p.locator('#outputClock').check()
    p.wait_for_function('!a.busy && a.settings.outputClock')
    p.reload(wait_until='domcontentloaded')
    settings(p)
    viewport = p.evaluate('a.audio.buffering()')
    check(f'Contexte créé avec le choix enregistré et valeur native {viewport}',
          viewport['active'] and not viewport['pending'] and not viewport['fallback'] and
          p.evaluate('a.audio.buffering().baseMs === Math.round(ctx.baseLatency*10000)/10'))
    check('Le profil enregistré sur un autre tampon est distingué',
          'autre réserve' in p.locator('#latencyDetail').inner_text())
    capture(p, 'Scène', -9)
    p.locator('#latencyProfile').select_option('Scène')
    check('Le profil retient les deux options réellement employées',
          p.evaluate("""() => {
            const profile=a.settings.calibrations.items[1];
            return profile.steadyAudio && profile.outputClock && profile.offset===-9;
          }""") and 'appliqué' in p.locator('#latencyDetail').inner_text())
    for w,h in ((320,568),(390,844),(844,390),(1120,750)):
        p.set_viewport_size(dict(width=w,height=h))
        p.locator('#steadyAudio').scroll_into_view_if_needed()
        check(f'Réglage lisible à {w} × {h}',p.locator('#audioBufferInfo').evaluate(
            'el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth'))
        if w==390:
            p.locator('#steadyAudio').evaluate("e => e.scrollIntoView({block:'center'})")
            p.screenshot(path=OUT/'buffer-phone.png')
    p.locator('#latencyProfile').select_option('Filaire')
    p.locator('#recallLatency').click()
    p.wait_for_function('!a.busy && !a.settings.steadyAudio')
    check('Ancien profil sans option explicite, contexte toujours intact',
          p.evaluate('a.audio.ctx===ctx && a.audio.buffering().pending && !a.settings.outputClock && a.settings.inputOffset===17'))
    p.reload(wait_until='domcontentloaded')
    settings(p)
    check('Retour au réglage initial après réouverture',
          not p.locator('#steadyAudio').is_checked() and
          p.evaluate('!a.audio.buffering().active && !a.audio.buffering().pending && a.settings.inputOffset===17'))
    p.locator('#latencyProfile').select_option('Scène')
    p.locator('#recallLatency').click()
    p.wait_for_function('!a.busy && a.settings.steadyAudio')
    check('Le rappel du second profil préserve le premier',
          p.evaluate('a.audio.buffering().pending && a.settings.outputClock && a.settings.inputOffset===-9 && a.settings.calibrations.items.length===2'))
