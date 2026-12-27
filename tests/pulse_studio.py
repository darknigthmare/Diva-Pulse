"""Beat corrections, editing restrictions, history and persistence on a narrow phone layout."""
from project_http import project,check,OUT,READY


with project(320,640,has_touch=True,is_mobile=True) as p:
    p.evaluate("""async()=>{
        window.a=PulseApp;window.C=PulseCore;await a.showView('editor');
        window.ed=a.editor;
        const tempoMap=[{time:0,bpm:120},{time:5,bpm:136},{time:8,bpm:108}];
        ed.load(C.validateChart({
           id:'pulse-test',title:'Atelier de pulsation',source:'manual',tempoMap,
           gridOffset:.15,offset:.06,bpm:120,notes:[
              {id:'control',time:4.15,lane:1,type:'hold',duration:.74,locked:true},
              {id:'after',time:11.2,lane:2,type:'tap'}
           ], generator:{timing:{version:1,method:'accents',swing:true,ambiguous:true,
                 alternatives:[60,120],segments:tempoMap.map(t=>({...t,confidence:.57}))}}
        }));
        window.initial=structuredClone(ed.chart);
    }""")
    p.locator('.tempo-panel > summary').click()
    p.locator('#pulseEditor summary').click()
    check('Swing, ambiguity and confidence are available alongside the grid',
          'Swing' in p.inner_text('#pulseAnalysis') and 'double' in p.inner_text('#pulseAnalysis')
          and all('57 %' in text for text in p.locator('#tempoList .tempo-row button:first-child').all_text_contents()))
    p.locator('#tempoHalf').tap()
    check('A half-time suggestion does not publish an edit',
          p.input_value('#tempoBpm')=='60' and p.evaluate('!ed.dirty && ed.chart.bpm===120'))
    p.locator('#tempoDouble').click()
    p.evaluate("""()=>{
        const taps=[0,502,1002,1501,2001];
        Object.defineProperty(performance,'now',{configurable:true,value:()=>taps.shift()});
        try{for(let i=0;i<5;i++)document.querySelector('#tempoTap').click();}
        finally{delete performance.now;}
    }""")
    check('The median of five controlled taps prepares a tempo without changing the map',
          p.input_value('#tempoBpm')=='120' and '120 BPM' in p.inner_text('#pulseFeedback')
          and p.evaluate('!ed.dirty'))
    p.locator('#tempoTime').fill('4.19')
    p.locator('#pulsePlace').tap()
    check('A time on either side keeps the same beat and locked notes keep their timestamps',
          p.evaluate("""()=>{const t=ed.chart,b=C.timeToBeat(initial,4.15);
               return ed.dirty && Math.abs(C.beatToTime(t,b)-4.19)<1e-6 &&
                 [2.4,6,9,15].every(x=>Math.abs(C.timeToBeat(t,x)-C.timeToBeat(initial,x))<1e-6) &&
                 JSON.stringify(t.notes)===JSON.stringify(initial.notes)
          }"""))
    p.locator('#pulseEarlier').focus()
    p.keyboard.press('Enter')
    check('Keyboard and touch both correct the same beat',
          abs(float(p.input_value('#tempoTime'))-4.18)<.00001)
    p.locator('#pulseLater').click()
    check('Correction UI fits a 320 px viewport',
          p.evaluate("""()=>[...document.querySelectorAll('.tempo-panel input,.tempo-panel select,.tempo-panel button')]
               .every(e=>{const b=e.getBoundingClientRect();return b.left>=-1 && b.right<=innerWidth+1})"""))
    p.locator('#pulseEditor').scroll_into_view_if_needed()
    p.screenshot(path=OUT/'pulse-editor.png')
    snapshot=p.evaluate("JSON.stringify(ed.chart.tempoMap)")
    for _ in range(3):
        p.locator('#undoButton').click()
    check('Three undo steps recover every original tempo event',
          p.evaluate("JSON.stringify(ed.chart.tempoMap)===JSON.stringify(initial.tempoMap)"))
    for _ in range(3):
        p.locator('#redoButton').click()
    check('Redo replays the exact changes',p.evaluate('JSON.stringify(ed.chart.tempoMap)')==snapshot)
    p.locator('#tempoTime').fill('0.15')
    p.locator('#pulseEarlier').tap()
    check('The origin cannot be displaced accidentally',
          'repère' in p.inner_text('#pulseFeedback') and p.evaluate('JSON.stringify(ed.chart.tempoMap)')==snapshot)
    p.locator('#editorTitle').fill('Essai contrôlé')
    p.locator('#editorTitle').blur()
    p.locator('#editorSave').click()
    p.wait_for_function('!a.busy && !ed.dirty')
    p.reload(wait_until='domcontentloaded')
    p.wait_for_function(READY)
    saved=p.evaluate("""()=>{const c=PulseApp.songs.flatMap(s=>s.charts).find(c=>c.title==='Essai contrôlé');
        return [JSON.stringify(c.tempoMap),c.notes[0].locked,c.notes[0].time,c.offset]}""")
    check('The local map survives a title change, commit and real reload',saved==[snapshot,True,4.15,.06])
