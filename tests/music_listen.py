"""Listen to two real local imports side by side, including manual confirmation."""
from project_http import project, check, ROOT, READY, OUT


def load(page, filename):
    count=page.evaluate("PulseApp.songs.length")
    page.locator('#audioInput').set_input_files(ROOT/'examples'/'v26'/filename)
    page.wait_for_function('!PulseApp.busy && PulseApp.songs.length>'+str(count))
    if page.locator('#modal').evaluate("e=>e.open"):
        page.locator('#closeModal').click()


with project(390,844,is_mobile=True,has_touch=True) as p:
    p.evaluate("window.a=PulseApp;a.settings.graphicsQuality=0")
    load(p,'ECHOS_ORIGINAL.wav')
    p.evaluate("""window.oldSong=a.song;window.before=JSON.stringify(oldSong.charts);
        window.lengthA=oldSong.duration;delete oldSong.acoustic26.chroma;
        a.buffers.delete(oldSong.id);""")
    p.evaluate("a.indexAcousticSong(oldSong).then(()=>true)")
    check('Explicit reindex upgrades old V26 without touching its notes',
          p.evaluate("oldSong.acoustic26.chroma.version===1&&JSON.stringify(oldSong.charts)===before"))
    load(p,'ECHOS_DECALE_500MS.wav')
    p.evaluate("""window.nextSong=a.song;window.keep=JSON.stringify(nextSong.charts);
        window.played=[];const normal=a.audio.play.bind(a.audio);
        a.audio.play=(buffer,from,rate,...args)=>{
            played.push({duration:buffer.duration,from,rate});
            return normal(buffer,from,rate,...args);
        };void 0;""")
    p.locator('#audioReview26').click()
    check('The comparison offers pitches but no automatic chart selection',
          '2 s' in p.locator('[data-melody-check]').inner_text()
          and p.locator('[data-chart]:checked').count()==0)
    check('Initial five levels and correct sign of the half-second shift',
          float(p.locator('[data-match-offset]').input_value())==.5
          and p.evaluate('nextSong.charts.length===5&&nextSong.duration>lengthA+.48'))
    p.locator('[data-chart]').first.check()
    p.locator('[data-listen-start]').fill('5')
    p.locator('[data-match-reference]').click()
    p.wait_for_function('!a.busy && a.mappingListening && a.audio.playing')
    check('The source plays from 4.5 s without changing selection',
          p.evaluate("a.song===nextSong && Math.abs(played[0].duration-lengthA)<.001 && played[0].from===4.5"))
    p.locator('[data-match-listen]').click()
    p.wait_for_function('!a.busy && a.mappingListening && played.length===2')
    check('The target plays from 5 s with the same musical beat',
          p.evaluate("played[1].from===5 && Math.abs(played[1].duration-nextSong.duration)<.001 && a.bufferId===nextSong.id"))
    p.locator('[data-match-stop]').click()
    check('No transport or click persists and the layout fits a phone',
          p.evaluate("""!a.audio.playing && !a.mappingListening && !a.mappingOscillators.length &&
            document.getElementById('modal').scrollWidth<=window.innerWidth"""))
    p.locator('[data-match-confirm]').check()
    p.locator('[data-match-offset]').fill('0.504')
    check('Changing the offset invalidates prior confirmation',
          not p.locator('[data-match-confirm]').is_checked())
    p.locator('[data-match-copy]').click()
    p.wait_for_function('!a.busy')
    check('Unconfirmed copy preserves both collections',
          p.evaluate("JSON.stringify(oldSong.charts)===before&&JSON.stringify(nextSong.charts)===keep"))
    p.screenshot(path=OUT/'music-compare.png')
    p.locator('[data-match-confirm]').check()
    p.locator('[data-match-copy]').click()
    p.wait_for_function('!a.busy && nextSong.charts.length===6')
    row=p.evaluate("""async()=>{
        const s=await a.store.get('songs',nextSong.id);
        return {sources:JSON.stringify(s.charts.slice(0,5))===keep&&JSON.stringify(oldSong.charts)===before,
            id:s.id,proof:s.charts.at(-1).provenance};
    }""")
    check('The copy keeps the two offsets separate and does not claim identity',
          row['sources'] and row['proof']['measuredOffset']==.5 and
          row['proof']['acceptedOffset']==.504 and row['proof']['identityVerified'] is False)
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    check('Persisted after reload with its local index',
          p.evaluate("""id=>{const s=PulseApp.songs.find(s=>s.id===id);
              return s.charts.length===6 && s.charts.at(-1).provenance.acceptedOffset===.504
                 && s.acoustic26.chroma.version===1}""",row['id']))
