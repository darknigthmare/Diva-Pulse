/* A seekable stage chart. Edits live only in the open Auto Show form. */
(function(root){
    'use strict';
    const A=root.PulseAutoShow,Path=root.PulsePath;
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
            '<label>Instant de la transition<input type="range" id="asTravel" min="0" max="100" step="1" value="100"></label>'+
            '<output id="asPosition" aria-live="polite"></output><div class="auto-show-options">'+
            '<label>Soliste<select id="asLead"></select></label>'+
            '<label>Interprète<select id="asDancer"></select></label>'+
            '<label>Geste<select id="asStyle"></select></label></div>'+
            '<p class="muted" id="asPhraseNote"></p>';
        document.querySelector('#modal .auto-show-summary').before(panel);
        const phrase=byId('asPhrase'),travel=byId('asTravel'),lead=byId('asLead'),dancer=byId('asDancer'),style=byId('asStyle');
        const ctx=byId('asFloor').getContext('2d');
        for(const [i,key] of plan.formations.entries()){
            const name=plan.sections[i]?.label||('Phrase '+(i+1));
            phrase.append(new Option(key.time.toFixed(2)+' s · '+name,i));
        }
        for(let i=0;i<plan.count;i++){
            lead.append(new Option('D'+(i+1),i));
            dancer.append(new Option('D'+(i+1),i));
        }
        const hasManual=protection.overrides.formations;
        const forms=()=>hasManual&&manual?.formations?.length?manual.formations:draft.formations;
        const index=()=>Number(phrase.value);
        const pose=()=>{
            const f=draft.formations[index()];
            return A.at(forms(),f.time)||f;
        };
        function draw(){
            const f=pose(),previous=forms()[forms().indexOf(f)-1],u=previous?Number(travel.value)/100:1;
            const t=u*u*(3-2*u);
            const sx=Math.max(3.9,...f.positions.map(p=>Math.abs(p[0])+.7)),sz=Math.max(2.6,...f.positions.map(p=>Math.abs(p[2])+.6));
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
                if(i===active.lead){
                    ctx.strokeStyle='#ffffff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(x,y,24,0,2*Math.PI);ctx.stroke();
                }
            }
            travel.disabled=!previous;
            const text=names.length?'D'+(active.lead+1)+' en tête · '+names.join(', '):'Plateau vide';
            byId('asPosition').textContent=text+(Number.isFinite(min)?' · écart entre centres '+min.toFixed(2):'')+
                (previous&&Path.crossings(previous,f).length?' · croisement à vérifier':'');
        }
        function fields(){
            const i=index(),j=Number(dancer.value),f=pose();
            lead.value=f.lead;lead.disabled=!!hasManual||plan.count<2;
            const clip=draft.director?.slots[j]?.clips[i],gesture=draft.danceTracks[j]?.[i];
            const fixed=protection.overrides.choreography||manual||clip?.motionAssetId||!gesture;
            style.disabled=!!fixed;style.replaceChildren();
            if(fixed)style.append(new Option(clip?.motionAssetId?'Motion VMD':'Piste manuelle',''));
            else for(const key of A.STYLES)style.append(new Option(actions[key],key,false,key===gesture.style));
            byId('asPhraseNote').textContent=(hasManual?'Formations manuelles prioritaires. ':'')+
                (fixed?'Pour modifier la motion, utilise Director. ':'')+
                'Un changement protège la piste concernée. Utilise « Enregistrer » pour le conserver.';
            draw();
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
        dancer.onchange=fields;
        phrase.onchange=()=>{travel.value=100;fields();};
        travel.oninput=draw;
        panel.ontoggle=()=>{if(panel.open)fields();};
        fields();
        return ()=>draft;
    }
    root.PulseRehearsal={mount};
})(globalThis);
