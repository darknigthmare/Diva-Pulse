/* Fresh, local profiles only. WebDriver BiDi uses the socket built into Node 22. */
'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {execFileSync}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');
const {PULSE_ENGINE:engine,PULSE_URL:url,PULSE_PORT:port,WEBKIT_MINIBROWSER:binary}=process.env;
const dir=process.env.PULSE_QA_DIR||'qa/v37/project';
const addr='127.0.0.1:'+port;
const root=path.resolve(__dirname,'..');
const fingerprint=raw=>createHash('sha256').update(raw).digest('hex');
async function until(fn,ms=20000){
    const limit=Date.now()+ms;
    let message='Timeout';
    do{
        try{const r=await fn();if(r)return r}
        catch(error){message=error.message}
        await delay(120);
    }while(Date.now()<limit);
    throw Error(message);
}
async function firefox(){
    const socket=await until(()=>new Promise((resolve,reject)=>{
        const s=new WebSocket('ws://'+addr+'/session');
        s.addEventListener('open',()=>resolve(s),{once:true});
        s.addEventListener('error',()=>reject(Error('Firefox WebDriver BiDi unavailable')),{once:true});
    }));
    let id=0;
    async function send(method,params={}){
        const ref=++id;
        return new Promise((resolve,reject)=>{
            function listen(e){
                const m=JSON.parse(e.data);
                if(m.id!==ref)return;
                socket.removeEventListener('message',listen);
                if(m.type==='error')reject(Error(m.message));
                else resolve(m.result);
            }
            socket.addEventListener('message',listen);
            socket.send(JSON.stringify({id:ref,method,params}));
        });
    }
    const {capabilities}=await send('session.new',{capabilities:{alwaysMatch:{}}});
    const {context}=(await send('browsingContext.getTree')).contexts[0];
    return {version:capabilities.browserVersion,
        navigate:(dest=url)=>send('browsingContext.navigate',{context,url:dest,wait:'complete'}),
        async evaluate(code){
            const r=await send('script.evaluate',{target:{context},expression:code,awaitPromise:true});
            if(r.type==='exception')throw Error(r.exceptionDetails.text);
            return r.result.value;
        },
        async close(){try{await send('session.end')}finally{socket.close()}}};
}
async function webkit(){
    const options={args:['--automation']};
    if(binary)options.binary=binary;
    async function command(endpoint,body,method='POST'){
        const r=await fetch('http://'+addr+endpoint,{method,headers:{'Content-Type':'application/json'},
            body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(endpoint==='/session'?22000:95000)});
        const data=(await r.json()).value;
        if(data?.error)throw Error(data.message||data.error);
        return data;
    }
    await until(()=>command('/status',null,'GET'));
    const {sessionId,capabilities}=await command('/session',{capabilities:{alwaysMatch:{
        browserName:'MiniBrowser','webkitgtk:browserOptions':options}}});
    const session='/session/'+sessionId;
    await command(session+'/timeouts',{script:90000,pageLoad:60000});
    return {version:capabilities.browserVersion,
        navigate:(dest=url)=>command(session+'/url',{url:dest}),
        evaluate:code=>command(session+'/execute/async',{
            script:'const done=arguments[0];Promise.resolve('+code+').then(done,e=>done({error:String(e)}))',
            args:[]}).then(v=>{if(v?.error)throw Error(v.error);return v}),
        close:()=>command(session,null,'DELETE')};
}
async function check(client){
    const buildSha256=fingerprint(await fs.readFile(path.join(root,'index.html')));
    const ready="!!(window.PulseApp && document.documentElement.dataset.live34Ready==='true' && !PulseApp.busy)";
    await client.navigate();
    await until(()=>client.evaluate(ready),40000);
    const run=fn=>client.evaluate('('+fn.toString()+')()').then(JSON.parse);
    const data=await run(async()=>{
        const a=PulseApp;
        a.showView('settings');
        const stage=a.stage;
        await a.savePreferences({haloIntensity:1.55});
        a.applySettings();
        const stored=await a.store.get('settings','preferences');
        const offline=new OfflineAudioContext(1,2048,44100);
        const samples=offline.createBuffer(1,2048,44100);
        samples.getChannelData(0)[200]=.5;
        const source=offline.createBufferSource();
        source.buffer=samples;source.connect(offline.destination);source.start(0);
        const pcm=(await offline.startRendering()).getChannelData(0);
        return JSON.stringify({userAgent:navigator.userAgent,loaded:a.songs.length,stored:stored.haloIntensity,
            audio:pcm[200],webgl:stage.available,error:stage.initError||'',worker:typeof Worker==='function'});
    });
    console.log(engine,client.version,data);
    assert.ok(data.loaded>=1&&data.stored===1.55&&Math.abs(data.audio-.5)<1e-5);
    const render=async()=>{
        const a=PulseApp,s=a.stage;
        await a.showView('settings');
        if(!a.song.scene.mmd){
            const r=await fetch('examples/orbite/Orbite.zip');
            if(!r.ok)throw Error('Missing local Orbite pack');
            const plan=await a.prepareMMDImport([new File([await r.blob()],'Orbite.zip')]);
            await a.commitMMDImport(plan);
        }
        const chart=a.song.charts[0];
        const e=new PulseCore.JudgeEngine(chart,{noFail:true});
        e.reset(0,Infinity);
        for(let i=0;i<Math.ceil((a.song.duration+3)*60);i++)e.update(i/60,true);
        const game=e.result();
        s.setStage(a.song.scene.stage);
        s.quality=2;s.adaptiveRendering=false;s.concertDetails=true;
        const out={score:game.score,notes:e.total,hits:game.counts.COOL,
            slots:a.song.scene.mmdDirector?.slots.length,pmm:a.song.scene.mmd.compatibilityReport.project?.pmm};
        if(!s.available)return JSON.stringify(out);
        if(!s.director)throw Error('Missing scene '+a.lastMMDDiagnostic);
        const g=s.gl;
        function frame(time){
            s.directorPreview=time;
            s.previewLimit=[560,315];s.render(time,120,{preview:true});
            const data=new Uint8Array(s.canvas.width*s.canvas.height*4);
            g.readPixels(0,0,s.canvas.width,s.canvas.height,g.RGBA,g.UNSIGNED_BYTE,data);
            const err=g.getError();if(err)throw Error('WebGL '+err);
            return data;
        }
        const first=frame(1.25),next=frame(3.75),back=frame(1.25);
        let move=0,repeat=0;
        for(let i=0;i<first.length;i+=4){
            if(first[i]!==next[i]||first[i+1]!==next[i+1])move++;
            if(first[i]!==back[i]||first[i+1]!==back[i+1])repeat++;
        }
        const diagnostics=s.diagnostics();
        return JSON.stringify({...out,image:s.canvas.toDataURL(),actors:s.director.models.length,props:s.director.accessories.length,
            views:[s.canvas.width,s.canvas.height],move,repeat,hdr:diagnostics.hdr,
            fallback:diagnostics.hdrFallback||s.postError||'',shadows:diagnostics.shadowSize});
    };
    data.scene=await run(render);
    async function dump(r,name){
        if(!r.image)return;
        const {image}=r;delete r.image;
        await fs.writeFile(path.join(dir,engine+'-'+name+'.png'),Buffer.from(image.split(',')[1],'base64'));
    }
    await dump(data.scene,'first');
    console.log(engine,'game and orbit',data.scene);
    const ok=r=>r.notes>0&&r.hits===r.notes&&r.score>0&&r.pmm===2&&r.slots===2&&
        (!data.webgl||r.actors===2&&r.props===1&&r.move>1000&&r.repeat===0&&r.shadows>0);
    assert.ok(ok(data.scene));
    await client.navigate();
    await until(()=>client.evaluate(ready),40000);
    assert.ok(await client.evaluate("PulseApp.settings.haloIntensity===1.55 && !!PulseApp.song.scene.mmd"));
    const again=await run(render);
    await dump(again,'again');
    assert.ok(ok(again));
    assert.deepEqual(again,data.scene);
    data.reload=true;
    console.log('PASS',engine,'storage, audio, score, MMD, lighting, seek and recovery');
    const {pathToFileURL}=require('node:url');
    const build=path.resolve(__dirname,'..','DIVA_PULSE_JOUER.html');
    await client.navigate(pathToFileURL(build).href);
    try{
        await until(()=>client.evaluate(ready),20000);
    }catch(error){
        console.error('Standalone boot',await client.evaluate(`JSON.stringify({
            protocol:location.protocol,title:document.title,state:document.readyState,
            startup:document.documentElement.dataset,app:!!window.PulseApp,
            store:window.PulseApp?.store?.reason,error:document.querySelector('[role=alert]')?.innerText,
            text:document.body?.innerText.slice(-450)
        })`));
        throw error;
    }
    data.file=await run(async()=>{
        const a=PulseApp;
        const initial=JSON.stringify(a.song.scene);
        const panel=document.querySelector('#mmdPanel');
        if(modal.open)modal.close();
        await a.showView('wardrobe');
        panel.open=true;
        const relay=document.querySelector('#miRelay');
        if(!relay?.getClientRects().length)throw Error('Missing Relais control');
        relay.click();
        const limit=Date.now()+32000;
        while(a.busy||!document.querySelector('#miTogether')){
            if(Date.now()>limit)throw Error('Cannot open Relais '+document.querySelector('#modal')?.innerText);
            await new Promise(r=>setTimeout(r,200));
        }
        const actors=a.lastMMDPreview?.members.length;
        const rendered=!!a.lastMMDPreview?.rendered;
        const message=document.querySelector('#miMessage')?.innerText;
        document.querySelector('#miCancel').click();
        const requests=performance.getEntriesByType('resource').filter(e=>/^https?:/.test(e.name)).length;
        return JSON.stringify({protocol:location.protocol,actors,rendered,message,requests,
            unchanged:JSON.stringify(a.song.scene)===initial});
    });
    console.log(engine,'local HTML',data.file);
    assert.ok(data.file.protocol==='file:'&&data.file.unchanged&&!data.file.requests);
    if(data.webgl)assert.ok(data.file.rendered&&data.file.actors===2);
    console.log('PASS',engine,'standalone HTML file, preview and cancel');
    assert.equal(fingerprint(await fs.readFile(path.join(root,'index.html'))),buildSha256,'Build changed during browser qualification');
    assert.equal(fingerprint(await fs.readFile(path.join(root,'DIVA_PULSE_JOUER.html'))),buildSha256,'Standalone editions differ');
    await fs.writeFile(path.join(dir,engine+'.json'),JSON.stringify({engine,version:client.version,
        buildSha256,codeSha:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
        workingTreeDirty:!!execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim(),
        automation:engine==='firefox'?'WebDriver BiDi':'WebKitGTK WebDriver',
        physicalDevice:false,safariTested:false,screenReaderTested:false,keyboardTested:false,...data},null,2));
}
(async()=>{
    const client=await (engine==='firefox'?firefox():webkit());
    try{await check(client)}finally{await client.close()}
})().catch(error=>{console.error(error);process.exit(1)});
