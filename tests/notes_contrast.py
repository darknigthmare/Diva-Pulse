"""Luminance at the actual symbol pixels, over a white flash and an illuminated PMM."""
import base64

from project_http import project, check, ROOT, OUT


RENDER = """size=>{
    const a=PulseApp,s=a.stage,canvas=document.getElementById('notesCanvas');
    Object.assign(a.settings,{cinematicLighting:true,concertDetails:true,hdrLighting:true,
        visualOffset:0,inputOffset:0,concertBursts:true,noteScale:size,showTouch:false,
        approachSpeed:1,reducedEffects:false});
    a.showView('game');a.mode='play';a.paused=true;a.bursts=[];
    const width=canvas.clientWidth,height=canvas.clientHeight,rect=a.rect(width,height);
    const notes=Array.from({length:6},(_,lane)=>({
        id:'l'+lane,time:1+lane*.015,lane,x:[.19,.5,.81][lane%3],y:lane<3?.25:.75,
        type:lane===0?'hold':lane===4?'chain':lane===5?'slide':'tap',duration:.4
    }));
    a.gameChart=PulseCore.validateChart({id:'contrast',offset:0,notes});
    a.engine=new PulseCore.JudgeEngine(a.gameChart,{noFail:true});
    const before=JSON.stringify([a.gameChart,a.engine.result()]);
    s.directorPreview=3.1;s.render(3.1,120,{preview:true});delete s.directorPreview;
    const c=document.createElement('canvas');
    c.width=width;c.height=height;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    const linear=n=>n<=10?n/3294.6:((n/255+.055)/1.055)**2.4;
    function measure(x,y,r){
        const d=Math.floor(r*.72),b=ctx.getImageData(Math.round(x)-d,Math.round(y)-d,2*d,2*d).data;
        const values=[];
        for(let i=0;i<b.length;i+=4){
            if(Math.hypot((i/4)%(2*d)-d,Math.floor(i/(8*d))-d)>d)continue;
            values.push(.2126*linear(b[i])+.7152*linear(b[i+1])+.0722*linear(b[i+2]));
        }
        values.sort((a,b)=>a-b);
        const lum=p=>values[Math.floor(values.length*p)]+.05;
        // A whole stroke must be present. Isolated white glints cannot validate a label.
        return +(lum(.94)/lum(.25)).toFixed(2);
    }
    function sample(contrastNotes,background){
        a.settings.contrastNotes=contrastNotes;a.applySettings();
        a.drawGame(1.09,7800);
        ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
        if(background==='stage')ctx.drawImage(s.canvas,0,0,width,height);
        ctx.drawImage(canvas,0,0,width,height);
        const r=Math.max(16,Math.min(28,rect.width*.023))*size;
        return notes.map(n=>measure(rect.x+n.x*rect.width,rect.y+n.y*rect.height,r));
    }
    const light=sample(false,'white'),white=sample(true,'white'),stage=sample(true,'stage');
    const data={light,white,stage,drawn:s.director?.models?.length===2&&s.gl.getError()===0,
        unchanged:before===JSON.stringify([a.gameChart,a.engine.result()])};
    if(width===800&&size===1)data.image=c.toDataURL();
    a.showView('settings');
    return data;
}"""


with project(800, 520, device_scale_factor=1) as p:
    p.evaluate("PulseApp.showView('settings')")
    p.set_input_files('#mmdZipInput',str(ROOT/'examples/orbite/Orbite.zip'))
    p.locator('#miCommit').click()
    p.wait_for_function("!PulseApp.busy && PulseApp.stage.director?.models?.length===2")
    for width,height in [(800,520),(320,568),(390,844),(1280,720)]:
        p.set_viewport_size(dict(width=width,height=height))
        for size in [1,.8,1.5]:
            data=p.evaluate(RENDER,size)
            if 'image' in data:
                (OUT/'notes-contrast.png').write_bytes(base64.b64decode(data.pop('image').split(',')[1]))
            print(width,height,size,data)
            check('Visible strokes on white and PMM at %.2f scale'%size,
                  data['drawn'] and data['unchanged'] and min(data['white'] + data['stage'])>=4.5
                  and min(data['white'])>max(data['light']))
