"""Only the visible Director preview owns its frames, including in the wardrobe."""
from project_http import project,check
from model_corpus import IMPORT

with project(880,720) as p:
    p.set_default_timeout(45000)
    p.evaluate("""async()=>{
        window.a=PulseApp;window.s=a.stage;
        await a.showView('settings');
        s.previewLimit=[384,176];s.adaptiveRendering=false;
        window.pollFrames=async n=>{
            while(n-->0)await new Promise(r=>requestAnimationFrame(r));
        };
        window.trace=[];
        const original=s.render;
        s.render=function(...args){
            const audio=a.directorAudition,from=audio?.time;
            const out=original.apply(s,args);
            if(s.directorClock)trace.push([s.directorPreview,from,audio?.time]);
            return out;
        };
    }""")
    p.evaluate(IMPORT,'orbite/Orbite.zip')
    for view in ('settings','wardrobe'):
        p.evaluate("""async view=>{
            await a.showView(view);await a.openMMDDirector();
            dPreview.click();
        }""",view)
        p.wait_for_function('!a.busy&&!!s.directorClock&&!!s.director')
        paused=p.evaluate("""async()=>{
            trace.length=0;
            const image=dPreviewCanvas.toDataURL();
            await pollFrames(16);
            const idle=trace.length;
            trace.length=0;
            dTime.value='1.25';
            dTime.dispatchEvent(new Event('input'));
            const next=dPreviewCanvas.toDataURL();
            await pollFrames(6);
            return {idle,seek:trace.length,time:s.directorPreview,changed:image!==next};
        }""")
        print(view,paused)
        check('No repeated paused renders and one draw per seek from '+view,
              paused==dict(idle=0,seek=1,time=1.25,changed=True))
        p.evaluate('trace.length=0;window.still=dPreviewCanvas.toDataURL();dPlay.click()')
        p.wait_for_function('!a.busy&&a.directorAudition?.playing&&trace.length>=3')
        play=p.evaluate("""()=>{
            const ticks=trace.filter(x=>x[1]!==undefined&&x[1]!==null);
            const result={count:ticks.length,changed:still!==dPreviewCanvas.toDataURL(),
                clocks:ticks.every(([frame,start,end])=>frame>=start&&frame<=end),
                moving:ticks.at(-1)[0]>ticks[0][0]};
            dPlay.click();
            return result;
        }""")
        check('Motion and picture advance on the same live audio clock in '+view,
              play['count']>=3 and play['clocks'] and play['changed'] and play['moving'])
        check('Pause releases the preview loop in '+view,p.evaluate("""async()=>{
            await pollFrames(2);
            const pos=a.directorAudition.time,still=dPreviewCanvas.toDataURL();
            trace.length=0;
            await pollFrames(16);
            return !trace.length&&!a.directorAudition.playing&&pos===a.directorAudition.time
                &&pos===s.directorPreview&&still===dPreviewCanvas.toDataURL();
        }"""))
        p.evaluate('a.closeModal()')
        p.wait_for_function('!a.busy&&!modal.open&&!s.directorClock')
        check('Live stage returns to the application in '+view,p.evaluate("""async()=>{
            const previous=s.frame;
            await pollFrames(8);
            return !a.directorAudition&&s.directorPreview===undefined
                &&(a.view==='settings'||s.frame!==previous);
        }"""))
