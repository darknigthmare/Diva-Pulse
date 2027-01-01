"""Verify the actual hit target after native scrolling, on a private HTTP origin.

The optional PULSE_AXE_SCRIPT points to axe-core 4.11.0 from npm, outside the
game. No third-party code or network call is needed to play Diva-Pulse.
"""
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
from project_http import project,check,OUT,ROOT

FORMATS=[(390,844),(800,520),(320,568),(844,390),(1280,800)]
axe=os.getenv('PULSE_AXE_SCRIPT')
if axe:
    assert sha256(Path(axe).read_bytes()).hexdigest()=='e9e5863c33a874f09bc01acd9234b7e3c871479f5eef8802fa582544465e6d01'
    license_path=Path(axe).with_name('LICENSE')
    assert license_path.is_file() and 'Mozilla Public License, version 2.0' in license_path.read_text()
build=sha256((ROOT/'index.html').read_bytes()).hexdigest()
scan="""()=>{
    const modal=document.querySelector('dialog[open]');
    const root=modal||document.querySelector('.view.active');
    const scope=modal||document.getElementById('app');
    const issues=[];
    let controls=0;
    for(const el of scope.querySelectorAll('button,a[href],summary,input:not([type=hidden]),textarea,select,[tabindex="0"]')){
        if(!el.getClientRects().length || !el.checkVisibility({visibilityProperty:true})||el.disabled)continue;
        el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
        const r=el.getBoundingClientRect();
        const id=el.id||el.getAttribute('aria-label')||el.getAttribute('title')||el.textContent.trim().slice(0,40)||el.tagName;
        const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
        controls++;
        if(!hit||!el.contains(hit))issues.push([id,'blocked by',hit?.id||hit?.className||hit?.tagName]);
        if(r.left< -2||r.right>innerWidth+2||r.top< -2||r.bottom>innerHeight+2)issues.push([id,'viewport']);
        if(el.matches('button,summary')&&el.clientWidth>0&&
          (el.scrollWidth>el.clientWidth+2||el.scrollHeight>el.clientHeight+2))
            issues.push([id,'label clipped',el.scrollWidth-el.clientWidth,el.scrollHeight-el.clientHeight]);
    }
    if(root.scrollWidth>root.clientWidth+2||document.documentElement.scrollWidth>innerWidth+2)issues.push(['horizontal scroll']);
    return {issues,controls};
}"""
access="""async()=>{
    const {violations,incomplete,passes,inapplicable}=await axe.run(document.querySelector('dialog[open]')||document,{
        runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']},
        resultTypes:['violations','incomplete','passes','inapplicable']});
    const rows=list=>list.map(v=>[v.id,v.nodes.map(n=>n.target.join(','))]);
    const incompleteDetails=incomplete.map(v=>({id:v.id,help:v.help,helpUrl:v.helpUrl,
        nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary,
            checks:[...n.any,...n.all,...n.none].map(c=>({id:c.id,message:c.message}))}))}));
    return {violations:rows(violations),incomplete:rows(incomplete),incompleteDetails,
        passes:passes.length,inapplicable:inapplicable.length};
}"""
results={}
with project(390,844,is_mobile=True,has_touch=True,reduced_motion='reduce') as p:
    if axe:p.add_script_tag(path=axe)
    p.evaluate("""()=>{
        const a=window.a=PulseApp;
        a.settings.graphicsQuality=0;a.settings.reduceMotion=true;a.applySettings();
    }""")
    def inspect(name,formats=FORMATS):
        p.evaluate("""()=>{
            const root=document.querySelector('dialog[open]')||document.querySelector('.view.active');
            for(const d of root.querySelectorAll('details'))d.open=true;
        }""")
        for w,h in formats:
            p.set_viewport_size(dict(width=w,height=h))
            p.evaluate("""()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))""")
            key=f'{name}-{w}'
            r=results[key]=p.evaluate(scan)
            if axe and w in [390,800]:
                audit=p.evaluate(access)
                r.update(axe=audit['violations'],axeIncomplete=audit['incomplete'],
                         axeIncompleteDetails=audit['incompleteDetails'],
                         axePassCount=audit['passes'],axeInapplicableCount=audit['inapplicable'])
            if r['issues'] or r.get('axe'):p.screenshot(path=OUT/(key+'-issue.png'))
            (OUT/'mobile-views.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
        failures={k:v for k,v in results.items() if k.startswith(name+'-') and
                  (not v['controls'] or v['issues'] or v.get('axe'))}
        print(name,len(formats),'formats',len(failures),'problem(s)',str(failures)[:350])
    for view in ['library','wardrobe','editor','settings']:
        p.evaluate("async v=>{await a.showView(v)}",view)
        inspect(view)
    p.evaluate("a.showView('library')")
    for dialog,name in [('academyDialog','academy'),('practiceDialog','practice'),
                        ('catalogDialog','catalog'),('setlistDialog','setlist')]:
        p.evaluate("async method=>{await a[method]()}",dialog)
        assert p.locator('#modal').evaluate('el=>el.open')
        if name=='academy':
            check('Academy exposes a named accessible group of all six configured keys',
                  p.get_by_role('group',name='Touches actuelles',exact=True).locator('kbd').count()==6)
        inspect(name,FORMATS if name in ['academy','setlist'] else FORMATS[:2])
        if name=='setlist':
            p.evaluate("""()=>{
                window.oldTitle=a.song.title;
                a.song.title='Concert '+ 'É'.repeat(78);
                document.getElementById('setlistTitle').value='Tournée '+ 'É'.repeat(64);
                document.getElementById('queueAdd').click();
                document.getElementById('queueAdd').click();
            }""")
            p.locator('#queueSave').click()
            p.wait_for_function('!a.busy && a.v3State.setlists.length===1')
            inspect('queue',FORMATS)
            p.evaluate('a.song.title=oldTitle')
        p.evaluate('a.closeModal()')
    p.evaluate("""async()=>{
        await a.showView('settings');
        const zip=new File([await (await fetch('examples/orbite/Orbite.zip')).blob()],'Orbite.zip');
        await a.importMMDFiles([zip]);
        await a.openMMDDirector();
    }""")
    inspect('director')
    (OUT/'accessibility.json').write_text(json.dumps(dict(buildSha256=build,
        codeSha=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),
        browser=p.context.browser.version,engine='Chromium',physicalDevice=False,screenReaderTested=False,keyboardTested=False,
        testedViewports=FORMATS,views=len(results),targets=sum(r['controls'] for r in results.values()),
        axe=dict(tested=bool(axe),version='4.11.0' if axe else None,
            source='https://registry.npmjs.org/axe-core/-/axe-core-4.11.0.tgz' if axe else None,
            scriptSha256=sha256(Path(axe).read_bytes()).hexdigest() if axe else None,
            license='MPL-2.0' if axe else None,licenseSha256=sha256(license_path.read_bytes()).hexdigest() if axe else None,
            scans=sum('axe' in r for r in results.values()),
            violations=sum(len(r.get('axe',[])) for r in results.values()),
            incomplete=sum(len(r.get('axeIncomplete',[])) for r in results.values())),
        scope='Automated DOM/hit-target and axe checks with emulated touch/viewports. Incomplete axe rules require human review; no screen-reader or physical-device certification.',
        observations=results),ensure_ascii=False,indent=2)+'\n')
    assert sha256((ROOT/'index.html').read_bytes()).hexdigest()==build,'Build changed during accessibility qualification'
    check('All buttons, fields and open summaries are visible and reachable',
          all(r['controls'] and not r['issues'] for r in results.values()))
    if axe:check('Optional axe-core 4.11.0 scans',not any(r.get('axe') for r in results.values()))
    print('PASS',len(results),'views and dimensions,',sum(r['controls'] for r in results.values()),'targets')
