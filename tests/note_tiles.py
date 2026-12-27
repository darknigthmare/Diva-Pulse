"""PER-01. Real tile pixels, reuse, resize invalidation and V37 opt-out."""
from project_http import project, check

with project(880, 610, device_scale_factor=1.5) as p:
    p.evaluate("window.a=PulseApp;a.showView('settings')")
    pixels = p.evaluate("""()=>{
        const colors=['#83f4b9','#dda7ff','#86c3ff','#ff9abc','#ffdf80','#ffdf80'];
        const sources=new Set();
        let checked=0,maxLoss=0,maxAlphaDiff=0,maxBytes=0;
        function canvas(){
            const c=document.createElement('canvas');
            c.width=c.height=256;
            return c.getContext('2d',{willReadFrequently:true});
        }
        const direct=canvas(),copy=canvas();
        for(const ratio of [1,1.5,2])for(const radius of [12.8,21.725,42])for(const contrast of [false,true]){
            const atlas=PulseNoteTiles.atlas(a,radius,ratio,contrast,colors);
            sources.add(atlas.image);
            maxBytes=Math.max(maxBytes,atlas.image.width*atlas.image.height*4);
            for(const lane of [0,1,2,3,4,5])for(const row of [0,1,2]){
                const x=128/ratio;
                for(const c of [direct,copy]){
                    c.setTransform(ratio,0,0,ratio,0,0);
                    c.clearRect(0,0,256,256);
                }
                const alpha=row===0?(contrast?1:.5):row===1?1:.15;
                a.drawGlyph(direct,lane,x,x,radius,colors[lane],alpha,contrast);
                if(contrast&&!row){
                    direct.strokeStyle='#071323';direct.lineWidth=5;
                    direct.beginPath();direct.arc(x,x,radius+7,0,Math.PI*2);direct.stroke();
                }
                atlas.draw(copy,lane,x,x,row);
                const one=direct.getImageData(0,0,256,256).data;
                const two=copy.getImageData(0,0,256,256).data;
                let err=0,norm=0,part=0;
                for(let i=0;i<one.length;i+=4){
                    const a=one[i+3],b=two[i+3];
                    part+=Math.abs(a-b);
                    for(let k=0;k<3;k++){
                        err+=Math.abs(a*one[i+k]-b*two[i+k]);
                    }
                    norm+=a;
                }
                if(norm<9000)throw Error('Missing source symbol');
                maxAlphaDiff=Math.max(maxAlphaDiff,part/norm);
                maxLoss=Math.max(maxLoss,err/(3*255*norm));
                checked++;
            }
        }
        return {checked,maxLoss,maxAlphaDiff,maxBytes,sources:sources.size};
    }""")
    print(pixels)
    check('All 324 glyphs and outlines retain their ink and colour',
          pixels['checked'] == 324 and max(pixels['maxLoss'], pixels['maxAlphaDiff']) < .005)
    check('One reusable bitmap, within the allocation bound at maximum size',
          pixels['sources'] == 1 and pixels['maxBytes'] < 4*1024*1024)
    state = p.evaluate("""()=>{
        Object.assign(a.settings,{graphicsQuality:1.5,cinematicLighting:true,adaptiveRendering:true,
            reducedEffects:false,contrastNotes:true,visualOffset:0});
        a.applySettings();
        a.stage.budget.level=2;
        a.showView('game');
        a.paused=true;a.mode='play';a.bursts=[];
        a.gameChart=PulseCore.validateChart({id:'legend',offset:0,notes:
            Array.from({length:6},(_,lane)=>({id:'l'+lane,time:1+lane*.005,lane,
                approach:1.2,x:[.19,.5,.81][lane%3],y:lane<3?.25:.75}))});
        a.engine=new PulseCore.JudgeEngine(a.gameChart,{noFail:true});
        a.noteAtlas=null;
        const draw=a.drawGlyph;
        let vectors=0;
        a.drawGlyph=function(...args){vectors++;draw.apply(this,args)};
        const frame=()=>{
            const count=vectors;
            a.drawGame(.75,1500);
            return vectors-count;
        };
        const first=frame(),cached=frame();
        a.settings.noteScale=1.3;
        const resize=frame(),reused=frame();
        a.settings.hudSkin='v37';a.applySettings();
        const reference=frame();
        a.settings.hudSkin='copper';a.settings.adaptiveRendering=false;
        a.applySettings();
        const manual=frame();
        a.drawGlyph=draw;
        return {first,cached,resize,reused,reference,manual,processed:a.engine.processed};
    }""")
    print(state)
    check('Cached glyphs are redrawn once on resizing and skipped across stable frames',
          state['first'] == state['resize'] == 18 and state['cached'] == state['reused'] == 0)
    check('V37 and fixed quality draw all twelve live vectors without judging notes',
          state['reference'] == state['manual'] == 12 and not state['processed'])
