/* Visual controls also have numeric and keyboard equivalents. The draft is
 * committed once, after pointerup, never on a cancelled or interrupted drag. */
(function(root){
    'use strict';
    const Path=root.PulsePath;
    const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
    const round=n=>Math.round(n*1000)/1000;
    const make=(tag,cls,label)=>{
        const el=document.createElement(tag);
        if(cls)el.className=cls;
        if(label)el.textContent=label;
        if(tag==='button')el.type='button';
        return el;
    };
    // A drag is a single transaction across the entire editor. Pointer
    // capture is advisory on some touch devices. Clean up from the window
    // even if the element disappears or a second contact begins.
    let pending=null;
    function gesture(el,start,{move,commit,reset}){
        if(pending||start.button!==0||!start.isPrimary)return;
        const id=start.pointerId;
        const controller=new AbortController(),options={capture:true,signal:controller.signal};
        const same=e=>e.pointerId===id;
        function end(apply){
            if(pending!==cancel)return;
            pending=null;
            controller.abort();
            if(el.hasPointerCapture(id))el.releasePointerCapture(id);
            if(apply&&el.isConnected&&!document.hidden)commit();
            else reset();
        }
        const cancel=()=>end(false);
        try{el.setPointerCapture(id);}catch{reset();return;}
        pending=cancel;
        window.addEventListener('pointerdown',e=>{
            if(!same(e)){cancel();e.stopImmediatePropagation();e.preventDefault();}
        },options);
        window.addEventListener('pointermove',e=>{if(same(e))move(e);},options);
        window.addEventListener('pointerup',e=>{if(same(e))end(true);},options);
        window.addEventListener('pointercancel',e=>{if(same(e))cancel();},options);
        el.addEventListener('lostpointercapture',e=>{if(same(e))cancel();},options);
        window.addEventListener('keydown',e=>{
            if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();}
        },options);
        window.addEventListener('blur',cancel,{signal:controller.signal});
        window.addEventListener('pagehide',cancel,options);
        document.addEventListener('visibilitychange',cancel,options);
        el.closest('dialog')?.addEventListener('close',cancel,options);
    }
    // Solve collisions only in the overlay. Never move a dancer or change a
    // Bézier tangent to make room for its label. Units here are CSS pixels.
    function separate(points,width,height){
        const anchors=[],gap=46,margin=Math.min(23,(width-gap)/2,(height-gap)/2);
        for(const [x,y] of points){
            const base=[clamp(x,margin,width-margin),clamp(y,margin,height-margin)];
            const open=([a,b])=>anchors.every(([u,v])=>Math.hypot(u-a,v-b)>=gap-.01);
            let best=base,distance=Infinity;
            if(!open(base)){
                // Include candidates on the safe borders for corner cases where
                // all four dancers have the exact same projected position.
                for(let radius=1;radius<=3;radius++){
                    for(let i=0;i<16;i++){
                        const theta=i*Math.PI/8;
                        const u=clamp(base[0]+radius*gap*Math.cos(theta),margin,width-margin);
                        const v=clamp(base[1]+radius*gap*Math.sin(theta),margin,height-margin);
                        const d=Math.hypot(u-x,v-y);
                        if(d<distance-.01&&open([u,v])){distance=d;best=[u,v];}
                    }
                }
            }
            if(!open(best)){
                // Degenerate projections can leave the fourth handle no legal
                // position. Fit a two-by-two grid, then assign at most 4! labels.
                const axis=(i,size)=>clamp(points.reduce((sum,p)=>sum+p[i],0)/points.length-gap/2,margin,size-margin-gap);
                const left=axis(0,width),top=axis(1,height);
                const grid=[[left,top],[left+gap,top],[left,top+gap],[left+gap,top+gap]];
                let cost=Infinity,chosen;
                const assign=(placed,available,total)=>{
                    if(total>=cost)return;
                    if(placed.length===points.length){
                        cost=total;chosen=placed;
                        return;
                    }
                    const [x,y]=points[placed.length];
                    for(const q of available)assign([...placed,q],available.filter(v=>v!==q),total+Math.hypot(q[0]-x,q[1]-y));
                };
                assign([],grid,0);
                return chosen;
            }
            anchors.push(best);
        }
        return anchors;
    }
    function plot(width,height,label){
        const host=make('div','path-plot'),canvas=make('canvas');
        host.style.aspectRatio=width+'/'+height;
        canvas.width=width*2;canvas.height=height*2;canvas.setAttribute('aria-hidden','true');
        host.append(canvas);host.setAttribute('role','group');host.setAttribute('aria-label',label);
        const ctx=canvas.getContext('2d');ctx.scale(2,2);
        const line=(a,b,color='#264451',size=1)=>{
            ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.strokeStyle=color;ctx.lineWidth=size;ctx.stroke();
        };
        function place(points,colors){
            const w=canvas.clientWidth||width,h=canvas.clientHeight||height;
            const pixels=points.map(([x,y])=>[x*w/width,y*h/height]);
            return separate(pixels,w,h).map(([x,y],i)=>{
                const shown=[x*width/w,y*height/h];
                if(Math.hypot(x-pixels[i][0],y-pixels[i][1])>1){
                    line(points[i],shown,colors[i],1.5);
                    ctx.beginPath();ctx.arc(...points[i],3,0,Math.PI*2);
                    ctx.fillStyle=colors[i];ctx.fill();
                }
                return shown;
            });
        }
        function observe(draw){
            if(typeof ResizeObserver==='undefined')return;
            const observer=new ResizeObserver(()=>{
                if(!host.isConnected)observer.disconnect();
                else if(canvas.clientWidth)draw();
            });
            observer.observe(host);
        }
        function handle(label,tag,color,move,commit,reset,nudge){
            const button=make('button','path-handle',tag);
            button.setAttribute('aria-label',label);button.style.setProperty('--line',color);
            host.append(button);
            let anchor;
            button.onpointerdown=e=>{
                const start=anchor;
                gesture(button,e,{
                    move(ev){
                        const r=canvas.getBoundingClientRect();
                        if(r.width&&r.height)move(
                            start[0]+(ev.clientX-e.clientX)*width/r.width,
                            start[1]+(ev.clientY-e.clientY)*height/r.height);
                    },
                    commit,reset
                });
            };
            button.setAttribute('aria-description','Flèches pour affiner la position. Maj et flèche pour un grand pas.');
            button.onkeydown=e=>{
                const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowRight:[1,0],ArrowLeft:[-1,0]}[e.key];
                if(!delta||pending)return;
                e.preventDefault();e.stopPropagation();
                nudge(...delta,e.shiftKey);commit();
            };
            return (x,y,description,point)=>{
                anchor=point;
                button.style.left=x/width*100+'%';button.style.top=y/height*100+'%';
                button.setAttribute('aria-label',label+' · '+description);
            };
        }
        return {host,ctx,line,handle,place,observe};
    }

    function curveEditor(parent,points,apply,label='Transition',{steps=1000}={}){
        if(!Number.isInteger(steps)||steps<1||steps>1000000)throw Error('Précision de courbe invalide.');
        const panel=make('div','path-curve'),fields=make('div','path-fields');
        const {host,ctx,line,handle,place,observe}=plot(310,180,label);
        const status=make('output');
        status.setAttribute('aria-live','off');
        const error=make('p','path-alert');error.setAttribute('role','status');error.hidden=true;
        const start=[26,154],end=[284,26];
        let values=points.slice(),source=points.slice(),accepting=false,revision=0;
        const quantize=n=>Math.round(clamp(n,0,1)*steps)/steps;
        const busy=state=>{
            accepting=state;panel.setAttribute('aria-busy',String(state));
            for(const control of panel.querySelectorAll('input,button'))control.disabled=state;
        };
        const commit=()=>{
            if(accepting||!values.some((v,i)=>v!==source[i]))return;
            const next=values.slice(),token=++revision;
            const settle=(accepted,reason)=>{
                if(token!==revision)return false;
                busy(false);
                if(accepted===false){
                    values=source.slice();draw();error.hidden=false;
                    error.textContent='Courbe non modifiée. '+(reason?.message||'L’édition a été refusée.');
                    return false;
                }
                source=next;values=next.slice();error.hidden=true;draw();return true;
            };
            try{
                const result=apply(next.slice());
                if(result&&typeof result.then==='function'){
                    busy(true);return Promise.resolve(result).then(value=>settle(value),reason=>settle(false,reason));
                }
                return settle(result);
            }catch(reason){return settle(false,reason);}
        };
        const reset=()=>{values=source.slice();draw();};
        const inputs=['X départ','Y départ','X arrivée','Y arrivée'].map((name,i)=>{
            const label=make('label','',name),input=make('input');
            input.type='number';input.min=0;input.max=1;input.step=1/steps;
            label.append(input);fields.append(label);
            input.onchange=()=>{
                const v=input.valueAsNumber;
                if(Number.isFinite(v)){values[i]=quantize(v);commit();}
                draw();
            };
            return input;
        });
        const colors=['#68e9d1','#feb982'];
        const handles=colors.map((color,i)=>{
            const j=i*2;
            function change(x,y){
                values[j]=quantize(x);values[j+1]=quantize(y);draw();
            }
            return handle(label+(i?' · tangente finale':' · tangente initiale'),i?'B':'A',color,
                (x,y)=>change((x-26)/258,(154-y)/128),commit,reset,
                (dx,dy,fast)=>change(values[j]+dx*(fast ? .1 : .01),values[j+1]-dy*(fast ? .1 : .01)));
        });
        function draw(syncFields=true){
            ctx.clearRect(0,0,310,180);
            for(let i=0;i<=4;i++){
                line([26+64.5*i,26],[26+64.5*i,154]);
                line([26,26+32*i],[284,26+32*i]);
            }
            const a=[26+258*values[0],154-128*values[1]],b=[26+258*values[2],154-128*values[3]];
            line(start,a,colors[0],1.6);line(end,b,colors[1],1.6);
            ctx.beginPath();ctx.moveTo(...start);ctx.bezierCurveTo(...a,...b,...end);
            ctx.lineWidth=2.8;ctx.strokeStyle='#f0fbff';ctx.stroke();
            const mid=Path.cubic(...values,.5);
            ctx.beginPath();ctx.arc(155,154-128*mid,4,0,Math.PI*2);ctx.fillStyle='#ffcb74';ctx.fill();
            const points=[a,b];
            place(points,colors).forEach((p,i)=>handles[i](...p,values[i*2]+' / '+values[i*2+1],points[i]));
            if(syncFields)inputs.forEach((v,i)=>v.value=values[i]);
            const samples=[.25,.5,.75].map(t=>Path.cubic(...values,t));
            status.dataset.samples=JSON.stringify(samples);
            status.dataset.steps=steps;
            const info='Progression à 25 / 50 / 75 % · '+samples.map(v=>(v*100).toFixed(1)+' %').join(' / ')+
                (steps===127?' · VMD : '+values.map(v=>Math.round(v*127)).join(', ')+' / 127':'');
            if(status.textContent!==info)status.textContent=info;
        }
        const presets=make('div','buttons');
        for(const [name,v] of [['Linéaire',[.25,.25,.75,.75]],['Doux',[.42,0,.58,1]],['Impulsion',[.17,.82,.22,1]]]){
            const b=make('button','',name);b.onclick=()=>{values=v.map(quantize);draw();commit();};
            presets.append(b);
        }
        fields.append(presets,status,error);
        panel.append(host,fields);parent.append(panel);draw();
        // Keyboard opening and layout can resize the plot before the field emits change.
        observe(()=>draw(false));
        return {read:()=>values.slice(),set:p=>{revision++;busy(false);source=p.slice();error.hidden=true;reset();}};
    }

    const colors=['#74ecdf','#ffc778','#c7acff','#ff91bc'];
    function formation(parent,previous,key,index,mutate,error,preview){
        const panel=make('div','path-formation');
        const {host,ctx,line,handle,place,observe}=plot(520,260,'Plateau · formation '+(index+1));
        const status=make('output');
        status.setAttribute('aria-live','off');
        const active=structuredClone(key);
        const focus=make('button','path-minimum','Voir la distance minimale');
        let closest=null;
        const mode=make('select'),label=make('label','','Plan de déplacement');
        mode.append(new Option('Largeur et profondeur · XZ','floor'),new Option('Largeur et hauteur · XY','vertical'));
        label.append(mode);mode.onchange=()=>{projectionMode=mode.value;draw();};
        mode.value=projectionMode;
        const axis=()=>mode.value==='floor'?2:1;
        const scale=Math.min(48,198/Math.max(1,...key.positions.map(p=>Math.abs(p[0]))),
            80/Math.max(1,...key.positions.flatMap(p=>p.slice(1).map(Math.abs))));
        const xy=p=>[260+(p[0]-.25*p[axis()])*scale,130-p[axis()]*scale*.74];
        const from=(x,y)=>{
            const z=(130-y)/(.74*scale);
            return [(x-260)/scale+.25*z,z];
        };
        const buttons=key.positions.map((p,i)=>{
            function update(x,y){
                active.positions[i][0]=round(clamp(x,-8,8));
                active.positions[i][axis()]=round(clamp(y,axis()===1?0:-4,4));draw();
            }
            return handle('Formation '+(index+1)+' · danseur '+(i+1),'D'+(i+1),colors[i],
                (x,y)=>update(...from(x,y)),
                ()=>mutate(d=>{d.formations[index].positions[i]=active.positions[i].slice();}),
                ()=>{active.positions[i]=p.slice();draw();},
                (dx,dy,fast)=>update(p[0]+dx*(fast ? .25 : .05),p[axis()]-dy*(fast ? .25 : .05)));
        });
        function draw(){
            ctx.clearRect(0,0,520,260);
            const grid=(x,y)=>xy([x,y,y]);
            for(let i=-9;i<=9;i++)line(grid(i,-5),grid(i,5),i?'#213849':'#466574');
            for(let i=-5;i<=5;i++)line(grid(-9,i),grid(9,i),i?'#213849':'#466574');
            const prior=previous||active;
            const pairs=Path.encounters(prior,active);
            const alerts=pairs.filter(candidate=>candidate.distance<1.02);
            closest=pairs[0];
            focus.disabled=!closest;
            if(closest&&previous){
                const {i,j,distance,fraction}=closest;
                const start=root.PulseV10Core.transitionStart(previous,active);
                const t=start+(active.time-start)*Path.timeFraction(fraction);
                focus.textContent='Voir D'+(i+1)+' et D'+(j+1)+' à '+t.toFixed(3)+' s · minimum '+distance.toFixed(4);
                focus.onclick=()=>preview(t);
            }
            const anchors=place(active.positions.map(xy),colors);
            buttons.forEach((set,i)=>{
                const pos=active.positions[i],p=xy(pos);
                const alert=alerts.some(c=>c.i===i||c.j===i);
                let last=xy(prior.positions[i]);
                if(previous)for(let k=1;k<=32;k++){
                    const next=xy(Path.at(prior,active,i,k/32));
                    line(last,next,alert?'#ff8b89':colors[i],2);last=next;
                }
                ctx.beginPath();ctx.ellipse(...p,scale*.54,scale*.4,0,0,2*Math.PI);
                ctx.strokeStyle=alert?'#ff8b89':colors[i];ctx.lineWidth=active.lead===i?4:1;ctx.stroke();
                const tag=(active.lead===i?'principal · ':'')+(active.visible[i]?'':'masqué · ');
                set(...anchors[i],tag+pos.join(', '),p);
                host.children[i+1].style.opacity=active.visible[i]?'1':'.48';
            });
            const info=alerts.length?'Proximité · '+alerts.map(v=>'D'+(v.i+1)+' et D'+(v.j+1)+' à '+v.distance.toFixed(4)).join(' · '):
                'Trajets libres à 1,02 unité au sol. Vérifier les gestes et déplacements du VMD dans l’aperçu.';
            if(status.textContent!==info)status.textContent=info;
            status.classList.toggle('path-alert',!!alerts.length);
        }
        const tools=make('div','path-tools');
        tools.append(label,status);
        if(previous){
            const avoid=make('button','','Éviter les croisements'),reset=make('button','','Trajets directs');
            avoid.onclick=()=>{
                try{
                    const path=Path.avoid(previous,key);
                    mutate(d=>d.formations[index].path=path);
                }catch(e){error(e);}
            };
            reset.onclick=()=>mutate(d=>delete d.formations[index].path);
            if(preview)tools.append(focus);
            tools.append(avoid,reset);
        }
        panel.append(host,tools);parent.append(panel);draw();observe(draw);
    }
    let projectionMode='floor';
    root.PulseHandles={curveEditor,formation,gesture,separate,cancel:()=>pending?.()};
})(globalThis);
