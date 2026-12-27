/* Actor travel in model units. All samples are indexed by native 30 Hz
 * motion frames, independently of the song, camera and Director formation. */
(function(root){
    'use strict';
    const R=root.PulseRigMap||(typeof require==='function'&&require('./rig-map.js'));
    const M=root.PulseMMD||(typeof require==='function'&&require('./mmd-core.js'));
    const S=root.PulseSkeleton||(typeof require==='function'&&require('./skeleton.js'));
    const C=root.PulseMotionCodec||(typeof require==='function'&&require('./motion-codec.js'));
    const zero=[0,0,0],rest={pos:zero,rot:[0,0,0,1]};
    const roles=['center','groove','root','pelvis'];
    const role=b=>R.role(b.name)||R.role(b.nameEn);
    const validEnd=n=>Number.isSafeInteger(n)&&n>=1&&n<=216000;
    const validPair=p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&Math.abs(x)<100000);
    const pairDistance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    const round=n=>Math.round(n*1e8)/1e8;
    const title='Diva Pulse / trajectory';
    const add=(a,b)=>a.map((v,i)=>v+b[i]);
    const sub=(a,b)=>a.map((v,i)=>v-b[i]);
    function validate(value){
        const {format,version,space,fps,anchor,frames,points}=value||{};
        if(format!==title||version!==1||fps!==30||space!=='model-xz'||
            typeof anchor!=='string'||!anchor.trim()||anchor.length>128||!validEnd(frames)||
            !Array.isArray(points)||points.length!==frames+1||!points.every(validPair)||
            points[0][0]!==0||points[0][1]!==0)
            throw Error('Trajectoire invalide. Choisis un export compatible à 30 images/s.');
        return {format,version,space,fps,anchor,frames,points};
    }
    function anchors(model){
        const list=model.bones.filter(b=>roles.includes(role(b)));
        list.sort((a,b)=>roles.indexOf(role(a))-roles.indexOf(role(b)));
        return list.length?list:model.bones.filter(b=>b.parent<0);
    }
    function chain(bones,index){
        const ids=[];
        while(index>=0){
            if(ids.length>=bones.length||!bones[index])throw Error('Hiérarchie de la racine invalide.');
            ids.push(index);
            index=bones[index].parent;
        }
        return ids.reverse();
    }
    function timeline(motion){
        let end=motion.displayTracks.at(-1)?.frame||0;
        for(const group of [motion.boneTracks,motion.morphTracks])
            for(const keys of group.values())end=Math.max(end,keys.at(-1)?.frame||0);
        if(!validEnd(end))throw Error('Choisis une danse de 1 à 216 000 images.');
        return end;
    }
    function receiver(model,anchor,motion,frames,sampler){
        const {bones}=model;
        const id=bones.indexOf(anchor),path=chain(bones,id);
        const affected=new Set(path);
        if(path.length*(frames+1)>1500000)
            throw Error('La chaîne de déplacement est trop longue pour cette durée.');
        const segments=path.map(i=>{
            const b=bones[i];
            if(b.grant||b.fixedAxis||b.externalParentKey!=null)
                throw Error('La trajectoire de cet os dépend d’un héritage, d’un axe fixe ou d’un parent externe.');
            if(motion.boneTracks.has(b.name)&&bones.some(t=>t!==b&&t.name===b.name))
                throw Error('Plusieurs os portent le nom '+b.name+'. Précise le squelette source.');
            return {base:sub(b.pos,bones[b.parent]?.pos||zero),keys:motion.boneTracks.get(b.name)};
        });
        if(bones.some(b=>b.ik?.links.some(k=>affected.has(k.bone)))||
           (model.morphs||[]).some(m=>m.type===2&&m.items.some(t=>affected.has(t.index))))
            throw Error('Cet ancrage dépend d’une chaîne IK ou d’un morph d’os. Choisis sa racine.');
        if(!segments.some(s=>s.keys?.length)&&[...motion.boneTracks.keys()].some(n=>
            roles.includes(R.role(n))&&!bones.some(b=>b.name===n)))
            throw Error('Recible le VMD sur les os du modèle avant de mesurer sa trajectoire.');
        return frame=>{
            let p=zero,q=rest.rot;
            for(const {base,keys} of segments){
                const k=keys?sampler._mmdSample(keys,frame,'bone'):rest;
                p=add(p,S.rotate(q,add(base,k.pos)));
                q=S.multiply(q,k.rot);
            }
            return p;
        };
    }
    function measure(state,model,sampler,name){
        const choices=anchors(model);
        const anchor=name?choices.find(b=>b.name===name):choices[0];
        if(!anchor||!anchor.name||choices.some(b=>b!==anchor&&b.name===anchor.name))
            throw Error('Choisis un centre ou une racine sans homonyme.');
        const motion=M.compileMotions([state]),frames=timeline(motion);
        const read=receiver(model,anchor,motion,frames,sampler);
        const points=[],p0=read(0);
        for(let i=0;i<=frames;i++){
            const p=read(i);
            points.push([round(p[0]-p0[0]),round(p[2]-p0[2])]);
        }
        return validate({format:title,version:1,space:'model-xz',fps:30,anchor:anchor.name,frames,points});
    }
    function summary(route){
        const {points}=validate(route);
        let distance=0;
        for(let i=1;i<points.length;i++)distance+=pairDistance(points[i],points[i-1]);
        return {distance,gap:pairDistance(points[0],points.at(-1))};
    }
    function target(source,mode,other){
        const {frames,points}=validate(source);
        const [dx,dz]=points[frames];
        if(mode==='restore'){
            const replacement=validate(other);
            if(frames!==replacement.frames||source.anchor!==replacement.anchor)
                throw Error('La durée et l’os de référence doivent correspondre à la trajectoire importée.');
            return replacement;
        }
        if(!['stationary','loop'].includes(mode))throw Error('Mode de déplacement inconnu.');
        return {...source,points:points.map(([x,z],i)=>{
            if(mode==='stationary'||i===frames)return [0,0];
            return [round(x-dx*i/frames),round(z-dz*i/frames)];
        })};
    }

    // Move the highest common model roots just once. A foot IK parented to
    // the centre follows it, while a separate IK tree needs the same offset.
    function controllers(model,anchorName){
        const {bones}=model;
        const ids=new Set();
        for(const [i,b] of bones.entries()){
            if(b.name===anchorName||/\.(footIK|toeIK)$/.test(role(b)||''))ids.add(chain(bones,i)[0]);
        }
        const names=[];
        if(ids.size>32)throw Error('Trop de racines IK distinctes pour cette danse.');
        for(const id of ids){
            const b=bones[id];
            if(!b.name||bones.some(t=>t!==b&&t.name===b.name)||b.grant||b.externalParentKey!=null)
                throw Error('Racine ambiguë ou liée à un parent externe.');
            if(model.kind==='pmx'&&!(b.flags&4))throw Error('Le PMX interdit la translation de '+b.name+'.');
            if(C.sjis(b.name).length>15)throw Error('Nom de racine trop long pour une piste VMD · '+b.name);
            names.push(b.name);
        }
        return names;
    }
    function apply(state,model,sampler,mode,{anchor,route}={}){
        const source=measure(state,model,sampler,anchor);
        const desired=target(source,mode,route);
        const names=controllers(model,source.anchor),chosen=new Set(names);
        const bones=state.bones.filter(k=>!chosen.has(k.name));
        const count=source.frames+1;
        if(!names.length||bones.length+names.length*count>250000)
            throw Error('La correction dépasserait 250 000 clés. Raccourcis la danse.');
        const tracks=M.compileMotions([state]).boneTracks;
        let change=0;
        for(const name of names){
            const keys=tracks.get(name);
            let segment=1;
            for(let frame=0;frame<count;frame++){
                const ref=keys?sampler._mmdSample(keys,frame,'bone'):rest;
                const from=source.points[frame],to=desired.points[frame];
                const pos=[ref.pos[0]+to[0]-from[0],ref.pos[1],ref.pos[2]+to[1]-from[1]];
                if(!pos.every(n=>Number.isFinite(n)&&Math.abs(n)<100000))
                    throw Error('Déplacement VMD hors limites à l’image '+frame+'.');
                change=Math.max(change,pairDistance(from,to));
                const k={name,frame,pos,rot:ref.rot.slice()};
                // The horizontal channels contain the new path. Keep the
                // original timing of the vertical and rotational channels.
                if(keys&&frame>keys[0].frame){
                    while(segment<keys.length&&keys[segment].frame<frame)segment++;
                    const a=keys[segment-1],b=keys[segment];
                    if(b?.interp){
                        const len=b.frame-a.frame,offset=frame-a.frame;
                        const part=i=>C.curveSection(C.curve(b,i),(offset-1)/len,offset/len);
                        const y=part(1),r=part(3),linear=[20,20,107,107];
                        if(y[0]!==y[1]||y[2]!==y[3]||r[0]!==r[1]||r[2]!==r[3])
                            k.interp=C.boneBytes([linear,y,linear,r]);
                    }
                }
                bones.push(k);
            }
        }
        if(change<1e-7)return state;
        return {...state,bones};
    }
    function switchGap(state){
        const motion=M.compileMotions([state]),end=timeline(motion);
        const mismatch=(keys,key)=>{
            const on=f=>M.keyAt(keys,f)?.[key]!==false;
            // A looping player wraps at end. A one-shot player shows end too.
            return on(0)!==on(end-1)||on(0)!==on(end);
        };
        const altered=[...motion.ikTracks].filter(([,keys])=>mismatch(keys,'enabled')).map(([name])=>name);
        return {visibility:mismatch(motion.displayTracks,'visible'),altered};
    }
    const api={validate,anchors,measure,summary,apply,switchGap};
    root.PulseMotionRoute=api;
    if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
