/* A seekable stage chart. Edits live only in the open Auto Show form. */
(function(root){
    'use strict';
    const A=root.PulseAutoShow,Path=root.PulsePath,Framing=root.PulseFraming;
    const V=root.PulseV10Core;
    const byId=id=>document.getElementById(id);
    const colors=['#68ede0','#ffcb86','#c9afff','#ffa0bc'];
    const actions={step:'Pas',clap:'Frappé',reach:'Élan',wave:'Salut',pose:'Pose',idol:'Pop',spin:'Tour'};
    function mount(plan,protection,manual){
        if(!plan||plan.mode==='off'||!plan.formations.length)return ()=>plan;
        let draft=plan;
        const panel=document.createElement('details');
        panel.className='as-rehearsal';
        panel.innerHTML='<summary>Répétition · déplacements et soliste</summary>'+
            '<label>Phrase<select id="asPhrase"></select></label>'+
            '<canvas id="asFloor" width="720" height="266" aria-label="Vue du dessus, public en bas"></canvas>'+
            '<label>Instant de la transition<input type="range" id="asTravel" min="0" max="100" step="any" value="100"></label>'+
            '<output id="asPosition" aria-live="polite"></output>'+
            '<div id="asClearance" hidden><span id="asPair"></span><button id="asClosest">Voir le minimum</button></div>'+
            '<div class="auto-show-options">'+
            '<label>Soliste à l’arrivée<select id="asLead"></select></label>'+
            '<label>Interprète<select id="asDancer"></select></label>'+
            '<label>Geste<select id="asStyle"></select></label></div>'+
            '<div class="auto-show-options" id="asGestureControls">'+
            '<label>Intensité <output id="asAmount" for="asEnergy"></output><input id="asEnergy" type="range" min="0" max="100" step="1"></label>'+
            '<label>Retard en temps<input id="asDelay" type="number" step="0.25" min="-16" max="16" required aria-describedby="asCycle"></label></div>'+
            '<p id="asCycle"></p><button id="asGestureFile" type="button" hidden>Télécharger le geste VMD</button>'+
            '<p class="muted" id="asPhraseNote"></p>';
        document.querySelector('#modal .auto-show-summary').before(panel);
        const phrase=byId('asPhrase'),travel=byId('asTravel'),lead=byId('asLead'),dancer=byId('asDancer'),style=byId('asStyle');
        const energy=byId('asEnergy'),delay=byId('asDelay'),save=byId('asGestureFile');
        const status=byId('asMessage'),owner=root.PulseApp.song;
        const members=owner.scene.mmd?.files?.filter(f=>f.role==='model');
        if(!manual&&!plan.director&&members?.length&&!protection.overrides.choreography&&
            !owner.scene.mmd.files.some(f=>f.role==='motion'||f.role==='pose')){
            const wrap=document.createElement('div'),action=document.createElement('button');
            const desc=document.createElement('p');
            desc.textContent='Conserver les '+plan.count+' places du spectacle. '+
                (members.length<plan.count?'Les modèles sont réutilisés dans l’ordre du pack.':
                 members.length>plan.count?'Les modèles supplémentaires restent en réserve.':'Chaque modèle reprend une place.');
            action.type='button';action.id='asCastGestures';action.textContent='Confier les gestes aux modèles MMD';
            action.onclick=()=>{
                try{
                    draft=A.castGestures(owner,draft);
                    const lock=byId('asLock-choreography');lock.checked=true;lock.disabled=true;
                    status.textContent='Distribution en attente. Enregistre le spectacle pour la conserver.';
                    wrap.remove();fields();phrase.focus();
                }catch(e){status.textContent=e.message;}
            };
            wrap.append(desc,action);phrase.parentElement.before(wrap);
        }
        const ctx=byId('asFloor').getContext('2d');
        const hasManual=protection.overrides.formations;
        const useDirector=!!(hasManual&&manual?.formations?.length);
        const forms=()=>useDirector?manual.formations:draft.formations;
        const count=useDirector?manual.count:plan.count;
        if(useDirector)phrase.parentElement.firstChild.textContent='Formation Director';
        for(const [i,key] of forms().entries()){
            const name=useDirector?'Formation '+(i+1):plan.sections[i]?.label||('Phrase '+(i+1));
            phrase.append(new Option(key.time.toFixed(2)+' s · '+name,i));
        }
        for(let i=0;i<count;i++){
            lead.append(new Option('D'+(i+1),i));
            dancer.append(new Option('D'+(i+1),i));
        }
        const index=()=>Number(phrase.value);
        const pose=()=>forms()[index()];
        function draw(){
            const f=pose(),previous=forms()[forms().indexOf(f)-1],u=previous?Number(travel.value)/100:1;
            const t=u*u*(3-2*u);
            let sx=3.9,sz=2.6;
            Framing.bounds(previous?[previous,f]:[f],p=>{
                sx=Math.max(sx,Math.abs(p[0])+.7);
                sz=Math.max(sz,Math.abs(p[2])+.85);
            });
            const xy=([x,,z])=>[360+326*x/sx,124+102*z/sz];
            ctx.fillStyle='#081321';ctx.fillRect(0,0,720,266);
            const line=(a,b,color,width)=>{
                ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
                ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
            };
            for(let x=-3;x<=3;x++)line(xy([x,0,-sz]),xy([x,0,sz]),x?'#192c40':'#33596b',1.5);
            for(let z=-2;z<=2;z++)line(xy([-sx,0,z]),xy([sx,0,z]),'#192c40',1.5);
            const active=t===1?f:previous;
            const points=f.positions.map((p,i)=>{
                if(!previous)return p;
                for(let j=0;j<32;j++)
                    line(xy(Path.at(previous,f,i,j/32)),xy(Path.at(previous,f,i,(j+1)/32)),colors[i]+'99',3);
                return Path.at(previous,f,i,t);
            });
            const centre=Framing.centre(points,active);
            const first=hasManual&&active.visible[active.lead]!==false?active.lead:centre;
            const nearest=previous?Path.encounters(previous,f)[0]:null;
            const start=previous?V.transitionStart(previous,f):f.time;
            const elapsed=start+(f.time-start)*u;
            byId('asClearance').hidden=!nearest;
            if(nearest){
                const {i,j,distance,fraction}=nearest;
                const at=Path.timeFraction(fraction);
                const moment=start+at*(f.time-start);
                byId('asPair').textContent='D'+(i+1)+' et D'+(j+1)+' · minimum '+distance.toFixed(4)
                    +' à '+moment.toFixed(3)+' s';
                byId('asClearance').classList.toggle('path-alert',distance<1.02);
                byId('asClosest').onclick=()=>{travel.value=at*100;draw();};
                if(Math.abs(at-u)<1e-6)line(xy(points[i]),xy(points[j]),distance<1.02?'#ff8b89':'#f1f8ff',3);
            }
            ctx.textAlign='center';ctx.textBaseline='middle';
            ctx.font='bold 14px sans-serif';ctx.fillStyle='#abbed4';
            ctx.fillText('P U B L I C',360,249);
            let min=Infinity;
            const names=[];
            for(const [i,p] of points.entries()){
                if(active.visible[i]===false)continue;
                names.push('D'+(i+1));
                for(let j=0;j<i;j++)if(active.visible[j]!==false)
                    min=Math.min(min,Math.hypot(p[0]-points[j][0],p[2]-points[j][2]));
                const [x,y]=xy(p);
                ctx.beginPath();ctx.arc(x,y,19,0,2*Math.PI);
                ctx.fillStyle=colors[i];ctx.fill();
                ctx.fillStyle='#0a1a2a';ctx.font='bold 17px sans-serif';ctx.fillText('D'+(i+1),x,y);
                if(i===first){
                    ctx.strokeStyle='#ffffff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,24,0,2*Math.PI);ctx.stroke();
                }
            }
            travel.disabled=!previous;
            const text=names.length?'D'+(first+1)+' en tête · '+names.join(', '):'Plateau vide';
            travel.setAttribute('aria-valuetext',elapsed.toFixed(3)+' secondes');
            byId('asPosition').textContent=elapsed.toFixed(3)+' s · '+text+
                (centre>=0&&first!==centre?' · D'+(centre+1)+' au centre':'')+
                (Number.isFinite(min)?' · écart entre centres '+min.toFixed(4):'')+
                (nearest?.distance<1.02?' · croisement à vérifier':'');
        }
        const preview=root.PulseGesturePreview?.mount(panel,()=>{
            const slot=draft.director?.slots[Number(dancer.value)];
            return {slot,clip:style.disabled?null:slot?.clips[index()]};
        });
        function fields(){
            const i=index(),j=Number(dancer.value),f=pose();
            lead.value=f.lead;lead.disabled=!!hasManual||plan.count<2;
            const clip=draft.director?.slots[j]?.clips[i],gesture=draft.danceTracks[j]?.[i];
            const fixed=protection.overrides.choreography||manual||clip?.motionAssetId||!gesture;
            style.disabled=!!fixed;style.replaceChildren();
            if(fixed)style.append(new Option(clip?.motionAssetId?'Motion VMD':'Piste manuelle',''));
            else for(const key of A.STYLES)style.append(new Option(actions[key],key,false,key===gesture.style));
            byId('asGestureControls').hidden=!!fixed;
            save.hidden=!!fixed||!clip?.danceCycle;
            const cycle=byId('asCycle');
            cycle.hidden=!!fixed;
            if(!fixed){
                energy.value=Math.round(gesture.energy*100);delay.value=Number((-gesture.phase).toFixed(4));
                byId('asAmount').textContent=energy.value+' %';
                cycle.textContent='Un retard négatif avance le geste.'+(clip?.danceCycle?
                    ' Deux mesures de '+(clip.danceCycle.beats/2)+' temps'+
                    (clip.danceCycle.swing?' en swing':'')+'. Le VMD contient la boucle à 120 BPM, retard compris.':
                    clip?' Modifier le retard ou l’intensité active les nouveaux appuis sur cette phrase.':'');
            }
            byId('asPhraseNote').textContent=(hasManual?'Formations manuelles prioritaires. ':'')+
                (fixed?'Pour modifier la motion, utilise Director. ':'')+
                'Un changement protège la piste concernée. Utilise « Enregistrer » pour le conserver.';
            draw();
            preview?.();
        }
        function apply(track,change){
            try{
                draft=A.editPhrase(draft,index(),change);
                const lock=byId('asLock-'+track);
                lock.checked=true;lock.disabled=true;
                travel.value=100;
                byId('asMessage').textContent='Modifications en attente. Enregistre le spectacle pour les appliquer.';
            }catch(e){byId('asMessage').textContent=e.message;}
            fields();
        }
        lead.onchange=()=>apply('formations',{lead:Number(lead.value)});
        style.onchange=()=>apply('choreography',{style:style.value,dancer:Number(dancer.value)});
        energy.oninput=()=>{byId('asAmount').textContent=energy.value+' %';};
        energy.onchange=()=>apply('choreography',{energy:Number(energy.value)/100,dancer:Number(dancer.value)});
        delay.onchange=()=>{
            if(!delay.reportValidity())return;
            apply('choreography',{phase:-Number(delay.value),dancer:Number(dancer.value)});
        };
        save.onclick=async()=>{
            if(save.disabled||save.hidden)return;
            const app=root.PulseApp,snapshot=draft,j=Number(dancer.value),i=index();
            const slot=snapshot.director.slots[j],clip=slot.clips[i];
            save.disabled=true;
            try{
                const asset=await app.store.get('assets',slot.modelAssetId);
                if(!asset?.blob)throw Error('Modèle du geste introuvable.');
                const bytes=await asset.blob.arrayBuffer();
                if(!panel.isConnected||!panel.closest('dialog')?.open)return;
                if(app.song!==owner||snapshot!==draft||index()!==i||j!==Number(dancer.value))
                    throw Error('La sélection a changé. Relance le téléchargement.');
                const M=root.PulseMMD,pmx=new Uint8Array(bytes)[1]===77;
                const model=(pmx?M.parsePmx:M.parsePmd)(bytes,{full:true});
                const vmd=root.PulseDanceRoutine.exportMotion(model,clip);
                root.PulseServices.download(vmd,'Geste-D'+(j+1)+'-phrase-'+(i+1)+'.vmd','application/octet-stream');
                status.textContent='Geste exporté. Tu peux ajouter ce VMD au modèle et le modifier dans l’atelier de mouvement.';
            }catch(e){if(panel.isConnected)status.textContent=e.message;}
            finally{save.disabled=false;}
        };
        dancer.onchange=fields;
        phrase.onchange=()=>{travel.value=100;fields();};
        travel.oninput=draw;
        panel.ontoggle=()=>{if(panel.open)fields();};
        fields();
        return ()=>draft;
    }
    root.PulseRehearsal={mount};
})(globalThis);
