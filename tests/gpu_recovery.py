"""MMD-15. Real WebGL objects, out-of-order imports, context loss in a running take."""
from hashlib import sha256
import json
from project_http import OUT, ROOT, READY, check, project
from model_corpus import IMPORT

# Observe all allocations on the main stage, including the first compilation.
# Context loss invalidates its objects without a corresponding delete call.
TRACK = """(()=>{
    const api=WebGL2RenderingContext.prototype, live=new Map(), types=new Map();
    const counts=window.gpuCounts={created:0,deleted:0,lost:0,errors:0,events:0};
    const contexts=new WeakSet();
    for(const kind of ['Buffer','Texture','VertexArray','Shader','Program','Framebuffer','Renderbuffer',
                       'Sampler','TransformFeedback','Sync','Query']){
        const create=kind==='Sync'?'fenceSync':'create'+kind,dispose='delete'+kind;
        const make=api[create],remove=api[dispose];
        api[create]=function(...args){
            const item=make.apply(this,args);
            if(!item||this.canvas.id!=='stage')return item;
            counts.created++;live.set(item,kind);
            if(!contexts.has(this)){
                contexts.add(this);
                this.canvas.addEventListener('webglcontextlost',()=>{
                    counts.events++;
                    counts.lost+=live.size;
                    live.clear();
                });
            }
            return item;
        };
        api[dispose]=function(item){
            if(item&&this.canvas.id==='stage'&&!this.isContextLost()){
                if(live.delete(item))counts.deleted++;
                else counts.errors++;
            }
            return remove.call(this,item);
        };
        types.set(kind,0);
    }
    window.objects=()=>{
        const result=Object.fromEntries(types);
        for(const key of live.values())result[key]++;
        if(counts.created!==counts.deleted+counts.lost+live.size)throw Error('Missing receipt');
        return result;
    };
})()"""

SETUP = """async()=>{
    const a=window.a=PulseApp;
    await a.showView('settings');
    const s=window.s=a.stage;
    s.previewLimit=[440,220];s.quality=1;s.adaptiveRendering=false;
    const g=window.g=s.gl;
    window.saved={base:a.song.scene};
    window.switchPack=async key=>{
        if(!saved[key])throw Error('Unknown scene '+key);
        a.song.scene=saved[key];await a.applyScene();
    };
    window.readScene=(draw=false)=>{
        if(draw){
            s.directorPreview=.5;
            try{s.render(.5,120,{preview:true})}finally{delete s.directorPreview}
            g.finish();
        }
        const actors=s.director?.models||[s.custom].filter(Boolean);
        const members=[...actors,...s.director?.accessories||[]];
        const geometry=members.flatMap(m=>m.geos);
        const textures=members.flatMap(m=>m.textures);
        const valid=geometry.every(v=>g.isVertexArray(v.vao)&&v.buffers.every(b=>g.isBuffer(b)))&&
            textures.every(t=>g.isTexture(t));
        return {names:actors.map(m=>m.name),pack:members.every(m=>m.packId===a.song.scene.mmd?.id),
            props:s.director?.accessories?.length||0,objects:objects(),valid,errors:g.getError(),
            stale:gpuCounts.errors,ready:s.available,loaded:!!a.modelLoaded};
    };
    window.holdModel=async (callback,method='loadMMD')=>{
        const load=s[method];
        let signal,release;
        const waiting=new Promise(r=>signal=r),gate=new Promise(r=>release=r);
        s[method]=async function(...args){
            s[method]=load;
            const info=await load.apply(this,args);
            signal();await gate;
            return info;
        };
        let failure;
        window.pending=callback().catch(err=>failure=err.message);
        await Promise.race([waiting,pending.then(()=>{throw Error(failure||'No model staged')})]);
        window.release=async()=>{release();await pending;if(failure)throw Error(failure);};
    };
    window.lose=()=>{
        window.loss=g.getExtension('WEBGL_lose_context');
        if(!loss)throw Error('WEBGL_lose_context unavailable');
        loss.loseContext();
    };
}"""


def valid(row):
    return row['pack'] and row['valid'] and row['ready'] and not row['errors'] and not row['stale']


def restore(page):
    page.wait_for_function('!s.available && g.isContextLost()')
    page.evaluate('loss.restoreContext()')
    page.wait_for_function('s.available&&!g.isContextLost()&&!!a.modelLoaded&&!a.sceneRestoring')
    return page.evaluate('readScene(true)')


if __name__=='__main__':
    data=dict(buildSha256=sha256((ROOT/'index.html').read_bytes()).hexdigest(),
              test='tests/gpu_recovery.py',rotations=8,states={})
    with project(910,600) as p:
        p.set_default_timeout(45000)
        p.add_init_script(TRACK)
        p.reload(wait_until='domcontentloaded')
        p.wait_for_function(READY)
        p.evaluate(SETUP)
        for key,name in (('duo','orbite/Orbite.zip'),('dress','couture/Defile.zip'),('face','lumi/Lumi.zip')):
            p.evaluate(IMPORT,name)
            p.evaluate('key=>saved[key]=a.song.scene',key)
        cycle=['duo','dress','face','base']
        # One warm-up accounts for finite caches of stage meshes and light passes.
        for key in cycle:
            p.evaluate('switchPack',key)
            p.evaluate('readScene(true)')
        for k in range(data['rotations']):
            for key in cycle:
                p.evaluate('switchPack',key)
                state=p.evaluate('readScene('+('true' if k in (0,data['rotations']-1) else 'false')+')')
                if k==0:
                    data['states'][key]=state
                    print(key,state,flush=True)
                assert valid(state) and state==data['states'][key],(key,state)
        check('32 live scene changes keep the same resource count and all buffers usable',True)
        data['cycles']=p.evaluate('gpuCounts')
        check('Swaps delete buffers and textures rather than losing contexts',
              data['cycles']['deleted']>128 and data['cycles']['lost']==data['cycles']['errors']==0)

        p.evaluate("""async()=>{
            saved.solo=structuredClone(saved.dress);
            delete saved.solo.mmdDirector;
            saved.solo.autoShow.mode='off';
            const name='MANNEQUIN_QA_ANIME.glb',blob=await (await fetch('examples/'+name)).blob();
            saved.glb=structuredClone(saved.base);
            saved.glb.modelAsset=PulseCore.uid();
            await a.store.put('assets',{id:saved.glb.modelAsset,name,blob,kind:'model'});
        }""")
        for key in ('solo','glb'):
            p.evaluate('switchPack',key)
            check(f'{key} is a single-model scene outside of Director',
                  p.evaluate('!!s.custom&&!s.director'))
        for current,delayed in [('duo','dress'),('dress','duo'),('face','dress'),
                                ('face','solo'),('duo','glb'),('base','solo'),('base','glb')]:
            p.evaluate('switchPack',current)
            p.evaluate("key=>holdModel(()=>switchPack(key),key==='glb'?'loadGLB':'loadMMD')",delayed)
            p.evaluate('switchPack',current)
            p.evaluate("release()")
            state=p.evaluate('readScene(true)')
            if not valid(state) or state!=data['states'][current]:
                print('After late load',state)
            check(f'Late {delayed} model cannot replace the selected {current} scene',
                  valid(state) and state==data['states'][current])

        p.evaluate("switchPack('duo')")
        p.evaluate("holdModel(()=>switchPack('dress'))")
        p.evaluate('lose()')
        p.wait_for_function('!s.available&&g.isContextLost()')
        check('Loss in settings shows an explicit fallback without pausing a non-existent take',
              p.evaluate("!no3d.hidden&&!modal.open&&!a.audio.playing"))
        state=restore(p)
        p.evaluate("release()")
        after=p.evaluate('readScene(true)')
        print('restored',state,after)
        check('The selected garment keeps valid buffers when the stale load returns',
              valid(after) and state==after and len(after['names'])==1 and after['names'][0].endswith('Parade.pmx'))

        p.evaluate("""async()=>{
            await switchPack('duo');
            a.settings.graphicsQuality=0;
            a.settings.hitSound=false;
            await a.startGame('practice',{from:1,to:30,rate:1,loop:false,countClicks:false});
        }""")
        p.wait_for_function("a.view==='game'&&!a.paused&&a.audio.playing&&a.audio.time>1")
        p.evaluate("window.beforeLoss=JSON.stringify(a.song);window.oldEngine=a.engine;lose()")
        p.wait_for_function('a.paused&&!s.available&&modal.open')
        paused=p.evaluate("[a.audio.time,a.engine.processed,a.engine.result().score]")
        check('The pause identifies the 3D interruption and offers explicit resumption',
              p.is_visible('#resumeGame') and '3D' in p.inner_text('#modal') and
              p.evaluate('!a.audio.playing&&!no3d.hidden'))
        p.screenshot(path=str(OUT/'gpu-paused.png'))
        state=restore(p)
        check('Both actors and the attached prop return without starting the transport',valid(state)
              and len(state['names'])==2 and state['props']==1 and p.evaluate("""()=>{
                  return no3d.hidden&&a.paused&&!a.audio.playing&&modal.open&&a.engine===oldEngine&&
                    JSON.stringify(a.song)===beforeLoss;
              }"""))
        check('Time, judgment count and score are unchanged',
              paused==p.evaluate("[a.audio.time,a.engine.processed,a.engine.result().score]"))
        p.click('#resumeGame')
        p.wait_for_function('t=>!a.paused&&a.audio.playing&&a.audio.time>t',arg=paused[0])
        check('The same take runs after explicit resumption',p.evaluate("a.engine===oldEngine&&!a.frameError"))

        p.evaluate('lose()')
        p.wait_for_function('a.paused&&!s.available&&modal.open')
        p.click('#resumeGame')
        start=p.evaluate('a.audio.time')
        p.wait_for_function('t=>!s.available&&!a.paused&&a.audio.time>t+.2',arg=start)
        check('The HUD remains available for play without WebGL',
              p.evaluate('a.audio.playing&&a.engine===oldEngine&&!a.frameError&&!modal.open&&document.querySelector("#notesCanvas").clientWidth>0'))
        check('No grey canvas covers the fallback when the context is lost',
              not p.is_visible('#stage') and p.evaluate('!no3d.hidden'))
        p.wait_for_function("""()=>{
            const clock=a.audio.timeAt(performance.now());
            const next=a.engine.notes.find(n=>n.state==='pending'&&n.type==='tap'&&
                Math.abs(n.time+a.gameChart.offset-clock)<.025);
            if(!next)return false;
            a.pressSource('loss-check',next.lane,performance.now());
            a.releaseSource('loss-check',performance.now());
            window.lostNote=next;
            return true;
        }""")
        check('A note can still be scored on the fallback HUD',
            p.evaluate("!s.available&&['COOL','FINE'].includes(lostNote.state)&&a.engine.result().score>0"))
        p.screenshot(path=str(OUT/'gpu-fallback.png'))
        state=restore(p)
        check('Graphics return to a live take with no new pause',valid(state) and
              p.evaluate("!a.paused&&a.audio.playing&&!modal.open&&a.engine===oldEngine"))
        p.evaluate("""async()=>{
            await a.showView('settings');
            await switchPack('glb');
            const source=await a.store.get('assets',saved.glb.modelAsset);
            const atomic=a.store.atomic;
            let stored,release;
            const committed=new Promise(r=>stored=r),gate=new Promise(r=>release=r);
            a.store.atomic=async function(...args){
                a.store.atomic=atomic;
                await atomic.apply(this,args);
                stored();await gate;
            };
            const importing=a.importModel(new File([source.blob],'Replace.glb'));
            await Promise.race([importing.then(()=>{throw Error('Missing GLB commit')}),committed]);
            window.resumeImport=async()=>{release();await importing};
            lose();
        }""")
        restore(p)
        p.evaluate("resumeImport()")
        applied=p.evaluate('readScene(true)')
        print('GLB',applied)
        check('A GLB transaction completing after restoration uses freshly uploaded handles',
              valid(applied) and applied['names']==['Replace.glb'] and p.evaluate("""async()=>{
                 const owner=await a.store.get('songs',a.song.id);
                 return saved.glb.modelAsset!==owner.scene.modelAsset&&owner.scene.modelAsset===a.modelLoaded&&
                     a.modelLoaded===a.song.scene.modelAsset&&s.custom.generation===s.contextGeneration;
              }"""))
        data['losses']=p.evaluate("gpuCounts")
        print(data['losses'])
        check('Four genuine loss events release old objects with no stale deletions',
              data['losses']['events']==4 and not data['losses']['errors'])
        (OUT/'gpu-recovery.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
