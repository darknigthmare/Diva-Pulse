/* World envelopes for automatic shots. Bounds are prepared once in the
 * rest skeleton and transformed after all bone, attachment and IK updates. */
(function(root){
    'use strict';
    const Framing=root.PulseFraming||(typeof require==='function'&&require('./stage-framing.js'));
    const Rig=root.PulseRigMap||(typeof require==='function'&&require('./rig-map.js'));
    const zero=[0,0,0];
    const limits=()=>({lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity]});
    const centred=({lo,hi})=>({centre:lo.map((x,i)=>(x+hi[i])/2),half:lo.map((x,i)=>(hi[i]-x)/2)});
    function extend(box,axis,low,high=low){
        box.lo[axis]=Math.min(box.lo[axis],low);
        box.hi[axis]=Math.max(box.hi[axis],high);
    }
    function bind(mesh,{ignoreMaterials=[]}={}){
        if(!Array.isArray(ignoreMaterials)||ignoreMaterials.length>32||ignoreMaterials.some(n=>typeof n!=='string'))
            throw Error('Surfaces exclues du cadrage invalides.');
        // Exporters can retain unreferenced vertices far outside the drawn
        // actor. They affect neither the rest envelope nor its animated bones.
        let included=mesh.indices?.length?new Set(mesh.indices):null;
        if(ignoreMaterials.length){
            included=new Set();
            for(const material of mesh.materials){
                const start=material.indexStart,count=material.indexCount;
                if(!Number.isSafeInteger(start)||!Number.isSafeInteger(count)||start<0||count<0||start+count>mesh.indices.length)
                    throw Error('Plage de matériau invalide pour le cadrage.');
                if(!ignoreMaterials.includes(material.name))
                    for(let i=start;i<start+count;i++)included.add(mesh.indices[i]);
            }
            if(!included.size)throw Error('Aucune surface restante pour le cadrage.');
        }
        const {positions,joints,weights,bones}=mesh,regions=bones.map(limits);
        const rest=limits();
        for(let v=0;v<positions.length/3;v++){
            if(included&&!included.has(v))continue;
            for(let k=0;k<3;k++)extend(rest,k,positions[3*v+k]);
            for(let d=4*v;d<4*v+4;d++){
                if(weights[d]<=0)continue;
                const index=joints[d],b=regions[index];
                if(!b)continue;
                const origin=bones[index].pos;
                for(let k=0;k<3;k++)extend(b,k,positions[3*v+k]-origin[k]);
            }
        }
        const used=[];
        for(const [index,b] of regions.entries())if(Number.isFinite(b.lo[0]))
            used.push({...centred(b),index});
        return {rest,used};
    }
    function transform(box,{centre,half},matrix){
        for(let i=0;i<3;i++){
            const x=matrix[i],y=matrix[i+4],z=matrix[i+8];
            const c=matrix[i+12]+x*centre[0]+y*centre[1]+z*centre[2];
            const r=Math.abs(x)*half[0]+Math.abs(y)*half[1]+Math.abs(z)*half[2];
            extend(box,i,c-r,c+r);
        }
    }
    function worldBox(model){
        const shape=model.cameraBounds;
        if(!shape||model.root.hidden)return null;
        if(model.visibleRoot===model.root.world&&model.visibleBox)return model.visibleBox;
        const box=limits();
        for(const joint of shape.used)transform(box,joint,model.bones[joint.index].world);
        if(!shape.used.length)transform(box,centred(shape.rest),model.root.world);
        if(!box.lo.every(Number.isFinite)||!box.hi.every(Number.isFinite))return null;
        const result=centred(box);
        // Vertex morphs run before skinning. We accumulate the largest net
        // offset in model units when the CPU applies the expressions.
        const margin=(model.morphReach||0)*Math.abs(model.root.s[0])+.024;
        for(let i=0;i<3;i++)result.half[i]+=margin;
        model.visibleRoot=model.root.world;model.visibleBox=result;
        return result;
    }
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const difference=(a,b)=>a.map((x,i)=>x-b[i]);
    const normalize=v=>{const d=Math.hypot(...v)||1;return v.map(n=>n/d);};
    const radius=(a,b)=>Math.abs(a[0])*b[0]+Math.abs(a[1])*b[1]+Math.abs(a[2])*b[2];
    function basis(camera){
        const back=normalize(difference(camera.eye,camera.target));
        const reference=camera.up||[0,1,0];
        let right=[reference[1]*back[2]-reference[2]*back[1],reference[2]*back[0]-reference[0]*back[2],reference[0]*back[1]-reference[1]*back[0]];
        if(Math.hypot(...right)<1e-8)right=Math.abs(back[1])>.9?[1,0,0]:[back[2],0,-back[0]];
        right=normalize(right);
        return {back,right,up:[back[1]*right[2]-back[2]*right[1],back[2]*right[0]-back[0]*right[2],back[0]*right[1]-back[1]*right[0]]};
    }
    function orthographic(camera,actors,props,aspect){
        const {back,right,up}=basis(camera),span={lo:[Infinity,Infinity],hi:[-Infinity,-Infinity]};
        let distance=Math.hypot(...difference(camera.eye,camera.target)),deep=0;
        for(const actor of actors){
            const offset=difference(actor.centre,camera.target);
            for(const [k,axis] of [right,up].entries()){
                const centre=dot(axis,offset),reach=radius(axis,actor.half);
                span.lo[k]=Math.min(span.lo[k],centre-reach);span.hi[k]=Math.max(span.hi[k],centre+reach);
            }
            const z=dot(back,offset),reach=radius(back,actor.half);
            distance=Math.max(distance,z+reach+.25);deep=Math.max(deep,reach-z);
        }
        if(!actors.length)return camera;
        const ratio=Math.max(.1,aspect);
        const half=Math.max(camera.orthographic,(span.hi[0]-span.lo[0])/(1.88*ratio),(span.hi[1]-span.lo[1])/1.88)+1e-8;
        const shift=(k,extent)=>Math.max(span.hi[k]-extent,Math.min(span.lo[k]+extent,0));
        const x=shift(0,.94*half*ratio),y=shift(1,.94*half);
        const target=camera.target.map((n,k)=>n+x*right[k]+y*up[k]);
        for(const prop of props){
            const offset=difference(prop.centre,target);
            if(Math.abs(dot(right,offset))<=radius(right,prop.half)+.45&&Math.abs(dot(up,offset))<=radius(up,prop.half)+.45)
                distance=Math.max(distance,dot(back,offset)+radius(back,prop.half)+.35);
        }
        return {...camera,target,eye:target.map((n,k)=>n+back[k]*distance),orthographic:half,far:Math.max(camera.far||150,distance+deep+1)};
    }
    // Each screen axis has two inequalities on the camera distance and one
    // freely adjustable shift perpendicular to the lens. Centre a moving
    // ensemble only as far as necessary, without changing its viewing angle.
    function fit(camera,actors,props,aspect){
        if(camera.orthographic)return orthographic(camera,actors,props,aspect);
        const {eye,target,fov}=camera;
        const delta=difference(eye,target),back=normalize(delta);
        const axes=camera.up?basis(camera):null;
        const right=axes?.right||normalize([back[2],0,-back[0]]);
        const up=axes?.up||[back[1]*right[2],back[2]*right[0]-back[0]*right[2],-back[1]*right[0]];
        const tanV=.94*Math.tan(fov/2),tanH=tanV*Math.max(.1,aspect);
        const planes=[];
        for(const [axis,slope] of [[right,tanH],[up,tanV]])for(const sign of [-1,1])
            planes.push(back.map((v,i)=>v+sign*axis[i]/slope));
        const start=Math.hypot(...delta);
        const needs=planes.map(()=>-Infinity);
        let distance=start,deep=0;
        for(const {centre,half} of actors){
            const offset=difference(centre,target);
            for(const [i,p] of planes.entries())needs[i]=Math.max(needs[i],dot(p,offset)+radius(p,half));
            const depth=dot(back,offset),span=radius(back,half);
            distance=Math.max(distance,depth+span+.25);
            deep=Math.max(deep,span-depth);
        }
        distance=Math.max(distance,(needs[0]+needs[1])/2,(needs[2]+needs[3])/2);
        // Keep the intended framing whenever possible. A one-way translation
        // does not need a large zoom-out through an otherwise empty stage.
        const shift=(i,tan)=>tan*(Math.max(0,needs[i+1]-distance)-Math.max(0,needs[i]-distance));
        const x=shift(0,tanH);
        const y=Math.max(shift(2,tanV),up[1]>1e-8?(.35-target[1])/up[1]:-Infinity);
        const aim=target.map((v,i)=>v+x*right[i]+y*up[i]);
        distance=Math.max(distance,needs[2]+y/tanV,needs[3]-y/tanV);
        if(back[2]>1e-8)distance=Math.max(distance,(4-aim[2])/back[2]);
        if(back[1]>1e-8)distance=Math.max(distance,(1.25-aim[1])/back[1]);
        // Keep the near plane ahead of accessories. A large object on the
        // wings may stay offscreen without forcing an excessively wide shot.
        for(const {centre,half} of props){
            const offset=difference(centre,aim);
            const reach=dot(back,offset)+radius(back,half)+.35;
            if(reach>distance&&Math.abs(dot(right,offset))<=radius(right,half)+.45&&
                Math.abs(dot(up,offset))<=radius(up,half)+.45)distance=reach;
        }
        const far=Math.max(camera.far||150,distance+deep+1);
        if(!Number.isFinite(distance)||!Number.isFinite(far))return camera;
        if(!x&&!y&&distance<=start+1e-8&&far===(camera.far||150))return camera;
        return {...camera,target:aim,eye:aim.map((n,k)=>n+back[k]*distance),far};
    }
    function follow(camera,actors,accessories,aspect){
        return fit(camera,actors.map(worldBox).filter(Boolean),(accessories||[]).map(worldBox).filter(Boolean),aspect);
    }
    // A reduced-motion camera may only use the authored domain, never a
    // running maximum of observed poses. Include the translations of root,
    // centre and groove once each, even if clips share the same source.
    function travel(model,placement=model.directorTransform){
        const bounds=limits();
        const scale=Math.abs(model.baseScale?.[0]||1)*Math.abs(placement?.scale||1);
        const angle=(placement?.rotationY||0)*Math.PI/180;
        const co=Math.cos(angle),si=Math.sin(angle);
        const tracks=new Set((model.directorClips||[]).map(c=>c.motion?.boneTracks));
        if(model.boneTracks)tracks.add(model.boneTracks);
        const bones=model.pmx.bones;
        const names=new Map(bones.filter(b=>b.parent<0||
            ['center','groove','pelvis'].includes(Rig.role(b.name)||Rig.role(b.nameEn))).map(b=>[b.name,b]));
        for(let k=0;k<3;k++)extend(bounds,k,0);
        for(const motion of tracks){
            if(!motion)continue;
            const sum={lo:[...zero],hi:[...zero]};
            const orient=new Map();
            function rotation(index){
                if(index<0)return 0;
                if(orient.has(index))return orient.get(index);
                const chain=[];
                let rotations=0;
                while(index>=0&&bones[index]&&!orient.has(index)&&chain.length<bones.length){
                    const b=bones[index];
                    chain.push(index);
                    index=b.parent;
                }
                rotations=orient.get(index)||0;
                while(chain.length){
                    const i=chain.pop();
                    for(const k of motion.get(bones[i].name)||[]){
                        if(Math.abs(k.rot[0])+Math.abs(k.rot[2])>1e-7){rotations=2;break;}
                        if(Math.abs(k.rot[1])>1e-7)rotations=Math.max(rotations,1);
                    }
                    orient.set(i,rotations);
                }
                return rotations;
            }
            for(const [name,keys] of motion){
                if(!names.has(name))continue;
                const ranges={lo:[...zero],hi:[...zero]};
                for(const {pos} of keys)for(let k=0;k<3;k++)extend(ranges,k,pos[k]*scale);
                const turn=rotation(names.get(name).parent);
                if(turn){
                    const axes=turn===1?[0,2]:[0,1,2];
                    const reach=Math.hypot(...axes.map(k=>Math.max(-ranges.lo[k],ranges.hi[k])));
                    for(const k of axes)extend(ranges,k,-reach,reach);
                }
                for(let k=0;k<3;k++){
                    sum.lo[k]+=ranges.lo[k];
                    sum.hi[k]+=ranges.hi[k];
                }
            }
            // Component interpolation is bounded by the neighbouring VMD
            // keys. Rotate the whole box, including mixed horizontal extrema.
            for(const x of [sum.lo[0],sum.hi[0]])for(const z of [sum.lo[2],sum.hi[2]]){
                extend(bounds,0,co*x+si*z);
                extend(bounds,2,-si*x+co*z);
            }
            extend(bounds,1,sum.lo[1],sum.hi[1]);
        }
        return bounds;
    }
    function still(camera,director,aspect){
        if(!director?.models?.some(m=>m.cameraBounds))return camera;
        const {models,config}=director;
        const previous=models.map(m=>m.cameraBounds?travel(m):null);
        const boxes=models.map(limits);
        function include(p,index){
            const m=models[index],offset=previous[index];
            if(!offset||!m.cameraBounds)return;
            const scale=Math.abs(m.directorTransform?.scale||1);
            const shape=m.cameraBounds.rest;
            const span=.5*Math.hypot(shape.hi[0]-shape.lo[0],shape.hi[2]-shape.lo[2])*m.baseScale[0];
            const width=scale*Math.max(1.05,span);
            for(const k of [0,2])extend(boxes[index],k,p[k]+offset.lo[k]-width,p[k]+offset.hi[k]+width);
            extend(boxes[index],1,p[1]+offset.lo[1]-.2*scale,p[1]+offset.hi[1]+3.6*scale);
        }
        if(config.formations?.length)Framing.bounds(config.formations,include);
        else models.forEach((m,index)=>{
            const t=m.directorTransform||{};
            include([t.x||0,t.y||0,t.z||0],index);
        });
        const valid=b=>b?.hi.every(Number.isFinite)&&b.lo.every(Number.isFinite);
        const accessories=[];
        for(const prop of director.accessories||[]){
            if(!prop.cameraBounds)continue;
            const {lo,hi}=prop.cameraBounds.rest;
            const r=Math.hypot(...lo.map((x,k)=>Math.max(Math.abs(x),Math.abs(hi[k]))));
            const offsets=new Map();
            for(const k of prop.attachment||[]){
                const index=Math.max(0,k.slot);
                const extent=Math.hypot(...k.pos)+Math.abs(k.scale)*r;
                offsets.set(index,Math.max(offsets.get(index)||0,extent));
            }
            for(const [index,extent] of offsets)if(valid(boxes[index])){
                const actor=models[index],box=centred(boxes[index]);
                const d=extent*actor.baseScale[0]*Math.abs(actor.directorTransform?.scale||1);
                accessories.push({centre:box.centre,half:box.half.map(v=>v+d)});
            }
        }
        return fit(camera,boxes.filter(valid).map(centred),accessories,aspect);
    }
    const api={bind,worldBox,fit,follow,travel,still};
    root.PulseCameraBounds=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
