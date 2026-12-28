"""Practice from a frozen take, CSV totals, timing advice and narrow results."""
import csv
from project_http import project,check,OUT

with project(1040,740) as p:
    reference=p.evaluate("""async()=>{
        const a=PulseApp;
        Object.assign(a.settings,{hitSound:false,hudDetails:true,graphicsQuality:0,
            reduceMotion:true,inputOffset:0,useVideo:false});
        a.applySettings();
        const chart=PulseCore.validateChart({id:'take',difficulty:'NORMAL',notes:[
            {id:'a',time:1,lane:1},{id:'b',time:2.4,lane:0,type:'hold',duration:1.75},
            {id:'c',time:4,lane:4,type:'slide'},{id:'d',time:4.25,lane:4,type:'chain',duration:.1},
            {id:'e',time:4.5,lane:4,type:'chain',duration:.1},{id:'f',time:10,lane:3},
            {id:'g',time:10.4,lane:2}
        ]});
        a.song.charts=[chart];a.selectedChartId=chart.id;a.difficulty=chart.difficulty;
        await a.startGame('play');a.audio.pause();
        for(const [lane,start,end] of [[2,.96,.97],[1,.98,1.05],[0,2.42,3.8],[4,4.03,4.7],[2,10.43,10.5]]){
            a.audio.pausedAt=start;a.pressSource('test',lane);
            a.audio.pausedAt=end;a.releaseSource('test');
        }
        a.audio.pausedAt=11;a.engine.update(11);
        const done=await a.finish();
        return {result:done.result,span:a.song.duration/8,stable:JSON.stringify(a.lastReplay)};
    }""")
    p.wait_for_selector('#takeReport')
    check('Summary has 7 judged notes and a separate WRONG',
          reference['result']['processed']==7 and reference['result']['counts']['WRONG']==1 and
          'WRONG) · 1' in p.locator('.take-notes').inner_text())
    check('Only the four measured attacks contribute to both timing displays',
          p.locator('#performanceStats>div strong').first.inner_text()=='25.0 ms' and
          '4 frappes mesurées' in p.locator('.take-timing').inner_text() and
          p.locator('#takeReport tr[data-gesture=chain] td').last.inner_text()=='—')
    check('Timing graph and spoken summary use only physical attacks',
          '15,0 ms sur 4 frappes' in p.locator('#timingSummary').inner_text() and
          '140 ms' in p.locator('#timingGraph').get_attribute('aria-label'))
    check('Each judgment profile sets its own COOL zone and outer limits',p.evaluate("""()=>{
        const a=PulseApp,cv=document.getElementById('timingGraph'),values=a.timingPlot.values;
        for(const [profile,outer,center] of [['accessible',180,45],['precision',100,25],['standard',140,33]]){
            a.drawTiming([],profile);
            if(!cv.hidden)return false;
            a.drawTiming(values,profile);
            const label=cv.getAttribute('aria-label');
            if(!label.includes(outer+' ms')||!label.includes(center+' ms'))return false;
        }
        return true;
    }"""))
    p.locator('#takeReport').screenshot(path=str(OUT/'take-full.png'))
    for width,height in [(320,568),(390,844),(568,320),(800,520),(1280,720)]:
        p.set_viewport_size(dict(width=width,height=height))
        p.wait_for_function("""()=>{
            const c=document.getElementById('timingGraph');
            return c.width===Math.round(c.clientWidth*devicePixelRatio)&&c.width>160;
        }""")
        if width==320:
            p.locator('#takeReport').screenshot(path=str(OUT/'take-small.png'))
            p.locator('.result-card').screenshot(path=str(OUT/'take-card.png'))
        assert p.locator('.result-card').evaluate("""el=>el.scrollWidth<=el.clientWidth+1&&
            [...el.querySelectorAll('button:not([hidden])')].filter(b=>b.offsetWidth).every(b=>{
                const r=b.getBoundingClientRect();
                return r.left>=0 &&r.right<=innerWidth+1&&r.width>=44&&r.height>=44;
            })"""),(width,height)
        assert p.locator('#takeReport').evaluate("""el=>el.scrollWidth<=el.clientWidth+1&&
            [...el.querySelectorAll('button:not([hidden])')].every(b=>{
                const r=b.getBoundingClientRect();
                return r.left>=0 &&r.right<=innerWidth+1&&r.width>=44&&r.height>=44;
            })"""),(width,height)
    check('All actions and timing tables fit on five formats',True)
    p.locator('.take-chart button').last.press('Enter')
    check('Empty passage never offers a practice launch',
        p.locator('#rehearsePassage').is_hidden() and p.locator('#takeReport table').is_hidden())
    p.locator('.take-chart button').nth(2).press('Enter')
    check('Selection updates only the current passage and keeps keyboard focus',
        'Passage 2' in p.locator('#passageTitle').inner_text() and
        p.locator('#takeReport tbody tr').count()==1 and p.locator('#takeReport td').first.inner_text()=='2' and
        p.evaluate("document.activeElement.textContent==='2'"))
    with p.expect_download() as file:
        p.locator('#takeCsv').click()
    dest=OUT/'take.csv'
    file.value.save_as(dest)
    with dest.open(encoding='utf-8',newline='') as stream:
        rows=list(csv.DictReader(stream))
    a=rows[0]
    segments=[r for r in rows if r['zone']!='prise' and r['geste']=='ensemble']
    check('CSV totals partition the original judgments, timings and WRONG exactly once',len(segments)==8 and
        all(int(a[key])==sum(int(r[key]) for r in segments) for key in
            ['notes','COOL','FINE','SAFE','SAD','MISS','WRONG','frappes_mesurees','avance','centre','retard']) and
        int(a['notes'])==7 and int(a['frappes_mesurees'])==4 and int(a['WRONG'])==1)
    check('Clicking the graph does not alter the replay or the score',
          p.evaluate('JSON.stringify(PulseApp.lastReplay)')==reference['stable'])
    p.evaluate("PulseApp.chart.notes[0].x+=.005")
    p.locator('#rehearsePassage').click()
    check('Modified chart cannot be launched against a stale report',p.evaluate("PulseApp.view==='results'&&!PulseApp.busy"))
    p.evaluate("PulseApp.chart.notes[0].x=PulseApp.lastReplay.chart.notes[0].x")
    p.locator('#rehearsePassage').click()
    p.wait_for_function("PulseApp.view==='game'&&!PulseApp.busy")
    check('Correct 75 % loop starts from the second segment',p.evaluate("""span=>{
        const a=PulseApp,t=a.practice;
        return a.mode==='practice'&&t.loop&&t.rate===.75&&t.from===span&&t.to===span*2&&
            a.engine.total===2&&a.engine.options.noFail;
    }""",reference['span']))
