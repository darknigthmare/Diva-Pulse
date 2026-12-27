"""Read the actual layout, with live holds, touch controls and a practice cue."""
from project_http import project,check,OUT,READY


def saved(p):
    p.wait_for_function('!PulseApp.preferenceWrite && !document.getElementById("hudSave").disabled')


def settings(p):
    p.evaluate("PulseApp.showView('settings')")
    p.get_by_role('button',name='HUD',exact=True).click()
    p.locator('#hudDesk summary').click()


def drag(p,source,target):
    left=p.locator(f'#hudRail [data-block={source}]')
    left.scroll_into_view_if_needed()
    a=left.bounding_box()
    b=p.locator(f'#hudRail [data-block={target}]').bounding_box()
    p.mouse.move(a['x']+a['width']/2,a['y']+a['height']/2)
    p.mouse.down()
    p.mouse.move(b['x']+b['width']/2,b['y']+b['height']/2,steps=8)
    p.mouse.up()


with project(960,720) as p:
    settings(p)
    p.locator('#hudSkin').select_option('lagoon')
    saved(p)
    drag(p,'S','T')
    check('Pointer moves the statistics to the left',
          p.locator('[data-block=S]').get_attribute('aria-label')=='Statistiques, position 1 sur 3')
    p.locator('[data-block=S]').press('ArrowRight')
    check('Arrow keys keep their focus on the same block',
          p.evaluate("document.activeElement.dataset.block==='S'") and p.locator('#hudSelected').inner_text()=='Statistiques · 2 / 3')
    p.locator('#hudMoveLeft').click()
    p.locator('#hudVerdict').select_option('right')
    p.locator('#hudScale').select_option('large')
    p.locator('#hudScoreOrder').select_option('score')
    p.locator('#hudCopy').click()
    p.locator('#hudOrientation').select_option('portrait')
    p.locator('#hudVerdict').select_option('left')
    p.locator('[data-block=C]').press('ArrowLeft')
    p.locator('#hudOrientation').select_option('landscape')
    p.locator('#hudDesk').screenshot(path=str(OUT/'hud-layout.png'))
    check('Both formats stay in a draft until the transaction commits',p.evaluate('!PulseApp.settings.hudViews'))
    p.evaluate("""()=>{
        const a=PulseApp,old=a.store.put;
        a.store.put=async function(...args){
            if(args[1]?.hudViews){a.store.put=old;throw Error('Storage unavailable')}
            return old.apply(this,args);
        }
    }""")
    p.locator('#hudSave').click()
    saved(p)
    check('Rejected commit preserves preview, last settings and Retry',
        'Réessaie' in p.locator('#hudLayoutStatus').inner_text() and
        p.locator('#hudSave').get_attribute('aria-disabled')=='false' and p.evaluate('!PulseApp.settings.hudViews'))
    p.locator('#hudSave').click()
    saved(p)
    p.reload()
    p.wait_for_function(READY)
    settings(p)
    check('Two independent arrangements survive a reload',p.evaluate("""()=>{
        const {landscape:l,portrait:v}=PulseApp.settings.hudViews;
        return l.order==='STC'&&v.order==='SCT'&&l.verdict==='right'&&v.verdict==='left'&&v.scoreFirst&&l.scale==='large';
    }"""))
    for w,h in [(320,568),(390,844),(568,320),(800,520),(1280,720)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_function('s=>document.getElementById("game").dataset.hudVerdict===s',arg='left' if w<h else 'right')
        assert p.locator('#hudDesk').evaluate("""el=>el.scrollWidth<=el.clientWidth+1 &&
            [...el.querySelectorAll('button,select')].every(b=>b.scrollWidth<=b.clientWidth+1)"""),(w,h)
        if w==320:
            p.locator('#hudDesk').screenshot(path=str(OUT/'hud-layout-small.png'))
    check('Changing the orientation updates the game without narrowing any editor control',True)
    p.locator('#hudSkin').select_option('v37')
    saved(p)
    check('Historical view temporarily suspends all custom positioning',
        p.locator('#hudDesk').is_hidden() and p.locator('#touchLayout').is_disabled() and
        p.evaluate("!document.getElementById('game').dataset.hudOrder && !!PulseApp.referenceHud.active"))
    p.locator('#hudSkin').select_option('copper')
    saved(p)
    check('Return to copper restores the meter, positions and same six inputs',p.evaluate("""()=>{
        const game=document.getElementById('game');
        return game.dataset.hudOrder==='STC' && game.querySelectorAll('#touchControls button').length===6 &&
           game.querySelector('#gameStats .hud-life .life-track').isConnected&&
           getComputedStyle(document.getElementById('gameAccuracy')).color==='rgb(255, 211, 158)';
    }"""))
    p.evaluate("""async()=>{
        const a=PulseApp,$=id=>document.getElementById(id);
        Object.assign(a.settings,{earlyLate:true,showTouch:true,reduceMotion:true,reducedEffects:true,
             hitSound:false,graphicsQuality:0,touchLayout:'split',holdGauge:true,hudDetails:true});
        a.applySettings();
        await a.startGame('practice',{from:0,to:10,rate:1,loop:false,countClicks:false});
        a.audio.pause();a.audio.pausedAt=1.8;
        a.gameChart=PulseCore.validateChart({id:'hud-layout',notes:[
            {id:'a',lane:0,time:1,type:'hold',duration:3,x:.2,y:.6},
            {id:'b',lane:1,time:1.5,type:'hold',duration:2,x:.4,y:.4},
            {id:'c',lane:2,time:2,x:.7,y:.55},{id:'d',lane:3,time:2.4,x:.4,y:.4}
        ]});
        a.engine=new PulseCore.JudgeEngine(a.gameChart);a.engine.press(0,1);a.engine.press(1,1.46);
        a.engine.update(1.8);a.lastJudgment={...a.engine.events.at(-1),when:performance.now()+60000};
        a.engine.events=[];a.drawLiveHud(performance.now());
        a.drawHoldGauges34(performance.now()+2000);
        window.signature=()=>JSON.stringify([a.engine.result(),a.gameChart,a.replayInputs]);
        window.frozen=signature();
        window.matrix=()=>{
            const nodes=[...document.querySelectorAll('#gameModeLabel,#gameTitle,#gameDifficulty,#gameScore,'+
                '#gameAccuracy,.hud-life,#pauseButton,#comboBox,#practiceProgress,#hitReadout,'+
                '.hold-cell34:not([hidden]),#touchControls button,.game-bottom')];
            const issue=new Set();
            let count=0;
            const game=$('game'),desk=PulseHudDesk;
            const name=el=>el.id||el.className||el.tagName;
            for(const order of ['CST','CTS','TCS','TSC','STC','SCT'])
              for(const verdict of ['left','center','right'])
              for(const scale of ['normal','large','compact'])
              for(const scoreFirst of [true,false]){
                desk.apply(game,{order,scale,verdict,scoreFirst});
                const rs=nodes.map(el=>el.getBoundingClientRect());
                for(const [i,r] of rs.entries()){
                    if(!r.width||!r.height||r.left<-.5||r.top<-.5||r.right>innerWidth+1||r.bottom>innerHeight+1)
                        issue.add(name(nodes[i])+' outside '+[r.x,r.y,r.width,r.height].map(Math.round));
                    for(let j=0;j<i;j++){
                        const b=rs[j];
                        if(r.left<b.right-.5&&r.right>b.left+.5&&r.top<b.bottom-.5&&r.bottom>b.top+.5)
                          issue.add(name(nodes[i])+' intersects '+name(nodes[j])+' at '+order+' '+scale);
                    }
                }
                count++;
              }
            desk.apply(game,a.settings.hudViews[innerWidth>innerHeight?'landscape':'portrait']);
            return {count,issues:[...issue],holds:document.querySelectorAll('.hold-cell34:not([hidden])').length};
        };
    }""")
    total=0
    failures=[]
    for w,h in [(320,568),(390,844),(568,320),(800,520),(1280,720),(2560,1080)]:
        p.set_viewport_size(dict(width=w,height=h))
        p.wait_for_function('document.querySelectorAll(".hold-cell34:not([hidden])").length===2')
        result=p.evaluate('matrix()')
        print(w,h,result['count'],result['issues'][:4])
        total+=result['count']
        if result['issues'] or result['holds']!=2:
            failures.append((w,h,result))
        p.screenshot(path=str(OUT/f'hud-custom-{w}.png'))
    assert not failures,failures
    check('648 live layouts with two simultaneous holds, tactile controls and a practice label',total==648)
    check('Layout and rotation leave inputs, chart and judgments unchanged',p.evaluate('signature()===frozen'))
    p.evaluate("PulseApp.showView('settings')")
    p.locator('#hudReset').click()
    saved(p)
    check('Reset discards drafts and both live overrides',
        p.evaluate("JSON.stringify(PulseApp.settings.hudViews)===JSON.stringify(PulseQuality.hudViews())") and
        p.locator('#game').get_attribute('data-hud-order') is None)
