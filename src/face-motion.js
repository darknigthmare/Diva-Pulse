/* Bake the editable face layer to a separate, sparse 30 fps VMD.
 * Nothing is read from the playback clock. Only the current actor is sampled.
 * A VMD-owned morph is omitted for the entire track, even across a crossfade. */
(function(root){
    'use strict';
    const F=root.PulseFace||(typeof require==='function'&&require('./face-core'));
    const codec=()=>root.PulseMotionCodec||(typeof require==='function'&&require('./motion-codec'));
    function append(track,frame,weight){
        const {name,keys}=track;
        const b=keys.at(-1),a=keys.at(-2);
        // Keep the frame immediately before an attack and the first frame
        // after a release. Exact linear sections need just two keys.
        if(a&&Math.abs((b.weight-a.weight)*(frame-b.frame)-(weight-b.weight)*(b.frame-a.frame))<1e-10)
            keys.pop();
        keys.push({name,frame,weight});
    }
    async function bake(model,raw,{slot=0,reduceMotion=false,onProgress}={}){
        const plan=F.validate(raw),total=Math.ceil(plan.duration*30);
        if(plan.mode==='off'||!model?.pmx?.morphs?.length)
            throw Error('Activer une piste visage et charger un modèle MMD avec des morphs.');
        if(plan.slot>=0&&plan.slot!==slot)throw Error('Choisir le danseur de la piste visage.');
        const actor={pmx:model.pmx,morphByName:model.morphByName||new Map(model.pmx.morphs.map(m=>[m.name,m]))};
        const motions=[model,...(model.directorClips||[]).map(clip=>clip.motion)];
        const owned=plan.respectVmd?F.ownership(actor,motions):new Set();
        const options={owned,slot,lead:slot,reduceMotion};
        const tracks=new Map(),ignored=new Set();
        let size=0;
        for(let frame=0;frame<=total;frame++){
            if(onProgress&&frame%450===0)await onProgress(frame,total);
            const pose={morphs:new Map()};
            F.apply(actor,pose,plan,frame/30,options);
            if(actor.faceDiagnostic?.blocked)ignored.add('bouche');
            for(const id of actor.faceDiagnostic?.actingBlocked||[])ignored.add(id);
            if(actor.faceDiagnostic?.missing)ignored.add('bouche absente');
            for(const id of actor.faceDiagnostic?.unmapped||[])ignored.add(id);
            for(const [name,value] of pose.morphs){
                if(value<=0||tracks.has(name))continue;
                const keys=[];
                if(frame>0)keys.push({name,frame:frame-1,weight:0});
                size+=keys.length;
                tracks.set(name,{name,keys});
            }
            for(const track of tracks.values()){
                const before=track.keys.length;
                append(track,frame,pose.morphs.get(track.name)||0);
                size+=track.keys.length-before;
                if(size>250000)throw Error('Piste trop dense pour l’export VMD. Maximum de 250 000 clés.');
            }
        }
        if(!tracks.size)throw Error('Aucun morph actif et libre à exporter. Vérifier la priorité VMD et les correspondances.');
        const morphs=[...tracks.values()].flatMap(t=>t.keys);
        const buffer=codec().writeVmd({model:model.pmx.name||'Diva Pulse',morphs});
        return {buffer,count:morphs.length,channels:[...tracks.keys()],skipped:[...ignored]};
    }
    const api={bake};
    root.PulseFaceMotion=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
