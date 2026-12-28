/* Voluntary foot planting in model space. MMD source frames at 30 Hz.
 * The copy always stays editable as ordinary native bone keys. */
(function(root){
    'use strict';
    const S=root.PulseSkeleton||(typeof require==='function'&&require('./skeleton.js'));
    const M=root.PulseMMD||(typeof require==='function'&&require('./mmd-core.js'));
    const R=root.PulseRigMap||(typeof require==='function'&&require('./rig-map.js'));
    const Surface=root.PulseMMDSurface||(typeof require==='function'&&require('./mmd-surface.js'));
    const Codec=root.PulseMotionCodec||(typeof require==='function'&&require('./motion-codec.js'));
    const E=root.PulseMotionEdit||(typeof require==='function'&&require('./motion-edit.js'));
    const id=[0,0,0,1],zero=[0,0,0];
    const add=(a,b)=>a.map((v,i)=>v+b[i]);
    const sub=(a,b)=>a.map((v,i)=>v-b[i]);
    const dist=(a,b)=>Math.hypot(...sub(a,b));
    const inv=q=>[-q[0],-q[1],-q[2],q[3]];
    const mul=S.multiply;
    const turn=(q,r)=>{
        const delta=mul(inv(q),r);
        return 2*Math.atan2(Math.hypot(...delta.slice(0,3)),Math.abs(delta[3]));
    };
    const role=b=>R.role(b.name)||R.role(b.nameEn);
    const isFoot=b=>!!b.ik&&role(b)?.endsWith('footIK');
    const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
    const active=(motion,b,frame)=>M.keyAt(motion.ikTracks.get(b.name),frame)?.enabled!==false;

    function curves(key,f,tail){
        const reverse=([x,y,u,v])=>[127-u,127-v,127-x,127-y];
        const rows=[0,1,2,3].map(channel=>{
            const c=Codec.curve(key,channel);
            return tail?reverse(E.prefixCurve(reverse(c),1-f)):E.prefixCurve(c,f);
        });
        return Codec.boneBytes(rows);
    }
    // Guard the source on the adjacent frames. When either boundary falls
    // inside a curve, split its handles without moving an existing key.
    function protect(track,from,to,sampler,edits,last){
        for(const [frame,tail] of [[from-1,false],[to+1,true]]){
            if(frame<0||frame>last||track.some(k=>k.frame===frame))continue;
            const key=sampler._mmdSample(track,frame,'bone')||{pos:zero,rot:id};
            const guard={frame,pos:key.pos,rot:key.rot};
            const j=track.findIndex(k=>k.frame>frame);
            if(j>0){
                const a=track[j-1],b=track[j];
                if(b.interp){
                    const interp=curves(b,(frame-a.frame)/(b.frame-a.frame),tail);
                    if(tail)edits.set(b.frame,{...b,interp});
                    else guard.interp=interp;
                }
            }
            edits.set(frame,guard);
        }
    }

    // Intersect the interval of possible pelvis translations with the sphere
    // of reachable lengths, excluding the minimum bend radius around the hip.
    function levels(low,high,hip,target,{min,max}){
        const dx=target[0]-hip[0],dz=target[2]-hip[2],h=target[1]-hip[1];
        const radius2=dx*dx+dz*dz;
        if(radius2>max*max+1e-8)return [];
        const outer=Math.sqrt(Math.max(0,max*max-radius2)),inner=Math.sqrt(Math.max(0,min*min-radius2));
        return [[h-outer,h-inner],[h+inner,h+outer]].map(([a,b])=>[Math.max(a,low),Math.min(b,high)])
            .filter(([a,b])=>a<=b+1e-9);
    }
    function vertical(legs,selected,cap){
        let permitted=[[-cap,cap]];
        // An unselected foot only narrows the solution if its own target
        // is reachable too. The explicit selection always takes precedence.
        for(const leg of legs){
            const next=permitted.flatMap(([low,high])=>levels(low,high,leg.hip,leg.target,leg.span));
            if(next.length)permitted=next;
            else if(selected.has(leg.index)){
                const {hip,target}=leg;
                const aim=target[1]-hip[1];
                const horizontal=Math.hypot(hip[0]-target[0],hip[2]-target[2]);
                const best=clamp(Math.hypot(horizontal,aim),leg.span.min,leg.span.max);
                const offset=aim-Math.sign(aim||-1)*Math.sqrt(Math.max(0,best*best-horizontal*horizontal));
                const choices=permitted.map(([a,b])=>clamp(offset,a,b));
                return choices.sort((a,b)=>Math.abs(a-offset)-Math.abs(b-offset))[0];
            }
        }
        return permitted.map(([a,b])=>clamp(0,a,b)).sort((a,b)=>Math.abs(a)-Math.abs(b))[0];
    }
    function instrument(model,session,sampler,span){
        const {bones}=model;
        const motion=M.compileMotions([session]);
        const adapter={
            pmx:model,
            morphByName:new Map((model.morphs||[]).map(m=>[m.name,m])),
            bones:bones.map(b=>({name:b.name,baseP:sub(b.pos,bones[b.parent]?.pos||zero),baseQ:id}))
        };
        const plan=S.compile(bones);
        const jobs=new Map([...plan.before,...plan.after].map(j=>[j.id,j]));
        const work=[...jobs.values()].reduce((s,j)=>s+(j.ik?Math.min(j.ik.loops,64)*j.ik.links.length:0),0);
        const morphWork=(model.morphs||[]).reduce((s,m)=>s+1+([0,2].includes(m.type)?m.items.length:0),0);
        if((bones.length+work+morphWork+motion.boneTracks.size+motion.morphTracks.size)*span>450000)
            throw Error('Trop de transformations. Réduis la durée de l’appui ou simplifie le squelette.');
        function poseAt(frame){
            const pose=sampler._mmdPose(adapter,motion,frame),base=pose.transforms;
            const nodes=base.map((t,i)=>({...t,baseP:adapter.bones[i].baseP}));
            for(const [m,w] of Surface.expand(adapter,pose.morphs)){
                if(m.type!==2)continue;
                for(const it of m.items){
                    const b=nodes[it.index];
                    b.p=b.p.map((v,i)=>v+w*it.translation[i]);
                    b.q=mul(b.q,root.PulseStage.math.slerp(id,it.rotation,w));
                }
            }
            function solve(){
                const current=nodes.map(n=>({...n}));
                const enabled=i=>active(motion,bones[i],frame);
                const stats=S.solve(bones,current,plan,{enabled});
                S.solve(bones,current,plan,{enabled,after:true,stats});
                if(stats.limited)throw Error('Budget IK atteint à l’image '+frame+'. Raccourcis la chaîne du modèle.');
                return S.poseReader(bones,current,{transforms:0}).get;
            }
            function key(i){
                const pos=sub(base[i].p,adapter.bones[i].baseP);
                return {name:bones[i].name,frame,pos,rot:base[i].q};
            }
            function move(i,delta){
                base[i].p=add(base[i].p,delta);
                nodes[i].p=add(nodes[i].p,delta);
            }
            function rotate(i,target){
                const q=mul(target,inv(nodes[i].q));
                base[i].q=mul(q,base[i].q);
                nodes[i].q=target;
            }
            return {key,move,rotate,solve,nodes};
        }
        return {jobs,poseAt,motion};
    }

    const parent=(pose,b)=>b.parent>=0?pose(b.parent).q:id;
    function descends(bones,index,anc){
        for(let i=0;index>=0&&i<bones.length;i++){
            if(index===anc)return true;
            index=bones[index].parent;
        }
        return false;
    }
    function plant(state,model,sampler,{name,from,to,both=false,pelvis=true,sole=true}){
        const span=to-from+1;
        if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to>216000||span<=1)
            throw Error('Indique deux images croissantes de 0 à 216 000.');
        if(span>450)throw Error('Choisis au plus 450 images par appui.');
        const {bones}=model;
        const {jobs,poseAt,motion}=instrument(model,state,sampler,span);
        const feet=[...bones.keys()].filter(i=>isFoot(bones[i]));
        const index=feet.find(i=>bones[i].name===name);
        if(feet.length>8)throw Error('Trop de contrôleurs IK de pieds dans ce modèle.');
        if(index==null||!motion.boneTracks.has(name))
            throw Error('Aucun contrôleur IK correspondant. Recible la motion sur ce modèle ou choisis la piste locale.');
        const selected=new Set([index]);
        if(both){
            const other=feet.filter(i=>role(bones[i])!==role(bones[index]));
            if(other.length!==1)throw Error('Il faut deux pieds IK distincts pour un double appui.');
            selected.add(other[0]);
        }
        const guard=new Map(),output=new Map(),samples=[];
        let last=to;
        for(const channel of ['bones','morphs','displays'])
            for(const k of state[channel])last=Math.max(last,k.frame);
        function prepare(i){
            const b=bones[i];
            if(bones.filter(t=>t.name===b.name).length!==1)
                throw Error('Nom d’os ambigu sur ce squelette · '+b.name);
            if(!b.name||Codec.sjis(b.name).length>15)throw Error('Le nom de l’os dépasse le format VMD · '+b.name);
            const track=motion.boneTracks.get(b.name)||[];
            const edits=new Map();
            protect(track,from,to,sampler,edits,last);
            guard.set(b.name,edits);
            output.set(i,[]);
        }
        for(const i of selected){
            prepare(i);
            if(sole)prepare(bones[i].ik.target);
        }
        const center=pelvis?bones.findIndex((b,i)=>role(b)==='center'&&
            [...selected].every(f=>descends(bones,bones[f].ik.target,i))):-1;
        if(center>=0)prepare(center);
        const anchors=new Map();
        const report={from,to,feet:[],frames:span,corrections:0,maxPelvis:0,before:0,after:0,
            degrees:0,unreached:0,firstMiss:null,center:center<0?null:bones[center].name};
        const legs=[...selected,...feet.filter(i=>!selected.has(i))];
        for(let frame=from;frame<=to;frame++){
            for(const i of selected)if(!active(motion,bones[i],frame))
                throw Error('IK désactivée à l’image '+frame+' pour '+bones[i].name+'. Choisis une autre plage ou active la piste IK.');
            const pose=poseAt(frame),original=pose.solve();
            const sample={frame,before:0,after:0,offset:0,angle:0,missed:false};
            for(const i of selected){
                const tip=bones[i].ik.target;
                if(!anchors.has(i)){
                    anchors.set(i,{point:original(i).p,q:original(tip).q});
                    report.feet.push({name:bones[i].name,point:[...original(i).p]});
                }
                sample.before=Math.max(sample.before,dist(original(tip).p,anchors.get(i).point));
                report.before=Math.max(report.before,sample.before);
            }
            if(center>=0){
                const limits=[];
                for(const i of legs){
                    const ik=jobs.get(i)?.ik;
                    if(!ik?.hasBend||!active(motion,bones[i],frame))continue;
                    const hip=ik.links[1].bone;
                    if(!descends(bones,hip,center)||(!selected.has(i)&&descends(bones,i,center)))continue;
                    const reach=S.limbSpan(ik,pose.nodes);
                    if(reach)limits.push({hip:original(hip).p,target:anchors.get(i)?.point||original(i).p,span:reach,index:i});
                }
                const offset=vertical(limits,selected,.35);
                if(Math.abs(offset)>1e-7){
                    pose.move(center,S.rotate(inv(parent(original,bones[center])),[0,offset,0]));
                    sample.offset=offset;
                    report.corrections++;
                    report.maxPelvis=Math.max(report.maxPelvis,Math.abs(offset));
                }
            }
            const raised=center>=0&&[...selected].some(i=>descends(bones,i,center))?pose.solve():original;
            for(const i of selected){
                const local=S.rotate(inv(parent(raised,bones[i])),sub(anchors.get(i).point,raised(i).p));
                pose.move(i,local);
            }
            const pinned=pose.solve();
            if(sole)for(const i of selected){
                const tip=bones[i].ik.target;
                const change=mul(inv(parent(pinned,bones[tip])),anchors.get(i).q);
                // Subtract the post-rotation (a possible bone morph) before
                // writing the ankle's local quaternion into the source track.
                const post=mul(inv(pose.nodes[tip].q),mul(inv(parent(pinned,bones[tip])),pinned(tip).q));
                pose.rotate(tip,mul(change,inv(post)));
            }
            const final=sole?pose.solve():pinned;
            let missed=false;
            for(const i of selected){
                const ankle=final(bones[i].ik.target),anchor=anchors.get(i);
                const gap=dist(ankle.p,anchor.point),angle=turn(ankle.q,anchor.q)*180/Math.PI;
                sample.angle=Math.max(sample.angle,angle);
                sample.after=Math.max(sample.after,gap);
                report.after=Math.max(report.after,gap);
                report.degrees=Math.max(report.degrees,angle);
                if(gap>.00011||sole&&angle>.01)missed=true;
            }
            if(missed){report.unreached++;report.firstMiss??=frame;}
            sample.missed=missed;
            samples.push(sample);
            for(const [i,rows] of output)rows.push(pose.key(i));
        }
        if(center>=0&&!report.corrections){
            output.delete(center);
            guard.delete(bones[center].name);
        }
        const rows=state.bones.filter(k=>{
            const edits=guard.get(k.name);
            return !edits||!edits.has(k.frame)&&(k.frame<from||k.frame>to);
        });
        for(const [i,keys] of output){
            const name=bones[i].name;
            for(const key of guard.get(name).values())keys.push({...key,name});
            for(const k of keys){
                if(![...k.pos,...k.rot].every(v=>Number.isFinite(v)&&Math.abs(v)<100000))
                    throw Error('L’appui dépasse les limites de la motion.');
                rows.push(k);
            }
        }
        if(rows.length>250000)throw Error('Le fichier dépasserait 250 000 clés. Raccourcis l’appui.');
        return {state:{...state,bones:rows},report,samples};
    }
    // VMD has no annotation section. Optional contact ranges are kept in
    // the local pack manifest; they describe intent, never a measured result.
    function ranges(data){
        if(data===undefined)return [];
        if(!data||data.version!==1||!Array.isArray(data.ranges)||data.ranges.length>128)
            throw Error('Repères d’appui non reconnus ou plus de 128 repères.');
        const used=new Set();
        return data.ranges.map(r=>{
            if(!r||!Number.isInteger(r.from)||!Number.isInteger(r.to)||r.from<0||
               r.to>216000||r.from>=r.to||r.to-r.from>=450||
               typeof r.name!=='string'||!r.name.trim()||r.name.length>128||
               typeof r.label!=='string'||r.label.length>48||/[\0-\x1f\x7f]/.test(r.name+r.label)||
               [r.sole,r.both,r.pelvis].some(v=>typeof v!=='boolean'))
                throw Error('Repère d’appui incorrect. Vérifie le pied et la plage de 2 à 450 images.');
            const key=[r.from,r.to,r.both?'both':r.name].join('\0');
            if(used.has(key))throw Error('Cet appui existe déjà. Sélectionne son repère pour le modifier.');
            used.add(key);
            return {name:r.name,label:r.label.trim(),from:r.from,to:r.to,both:r.both,pelvis:r.pelvis,sole:r.sole};
        });
    }
    function annotate(state,range,index=-1){
        const list=(state.stance||[]).slice();
        if(!Number.isInteger(index)||index < -1||index>=list.length||!range&&index===-1)
            throw Error('Choisis un repère existant.');
        if(index<0)list.push(range);
        else if(range)list[index]=range;
        else list.splice(index,1);
        return {...state,stance:ranges({version:1,ranges:list})};
    }
    const api={plant,isFoot,ranges,annotate};
    root.PulseFootPlant=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
