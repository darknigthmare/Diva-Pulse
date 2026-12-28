/* PMX and PMD, Z reflected. The solver runs in model coordinates. A
 * formation, a camera or a model's presentation scale never enters IK. */
(function(root){'use strict';
const ident=()=>[0,0,0,1], clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function normal(q){const l=Math.hypot(...q);if(!Number.isFinite(l)||l<1e-9)throw Error('Quaternion de squelette invalide.');return q.map(x=>x/l);}
function multiply(a,b){return normal([a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]]);}
function power(q,t){q=normal(q);if(q[3]<0)q=q.map(x=>-x);const a=Math.acos(clamp(q[3],-1,1)),s=Math.sin(a);if(Math.abs(s)<1e-8)return ident();return normal([...q.slice(0,3).map(x=>x/s*Math.sin(a*t)),Math.cos(a*t)]);}
function fromEuler([x,y,z]){const a=Math.cos(x/2),b=Math.cos(y/2),c=Math.cos(z/2),u=Math.sin(x/2),v=Math.sin(y/2),w=Math.sin(z/2);return [u*b*c+a*v*w,a*v*c-u*b*w,a*b*w+u*v*c,a*b*c-u*v*w];}
function toEuler(q){
    const [x,y,z,w]=normal(q),sin=2*(x*z+y*w),m23=2*(y*z-x*w),m33=1-2*(x*x+y*y);
    const m12=2*(x*y-z*w),m11=1-2*(y*y+z*z),cos=Math.hypot(m11,m12);
    const pitch=Math.atan2(sin,cos);
    if(cos>1e-5)return [Math.atan2(-m23,m33),pitch,Math.atan2(-m12,m11)];
    // Near a pole the outer angles are ill-conditioned individually. Their
    // sum (positive pole) or difference (negative pole) is still well defined.
    const sign=sin<0?-1:1;
    const pair=2*Math.atan2(x+sign*z,w+sign*y);
    const roll=cos>1e-12?Math.atan2(-m12,m11):0;
    const first=pair-sign*roll;
    return [Math.atan2(Math.sin(first),Math.cos(first)),pitch,roll];
}
function limits(min,max){if(!Array.isArray(min)||!Array.isArray(max)||min.length!==3||max.length!==3||[...min,...max].some(x=>!Number.isFinite(x))||min.some((v,i)=>v>max[i]))throw Error('Limites IK invalides.');return {min:[...min],max:[...max]};}
function reflectLimits(min,max){limits(min,max);return {min:[-max[0],-max[1],min[2]],max:[-min[0],-min[1],max[2]]};}
const turn=2*Math.PI;
function nearest(x,a,b){
    if(x>=a&&x<=b)return x;
    return clamp(x+turn*Math.round(((a+b)*.5-x)/turn),a,b);
}
function constrain(q,min,max){
    limits(min,max);
    const [x,y,z]=toEuler(q),[a,b,c]=min,[u,v,w]=max;
    if(x>=a&&x<=u&&y>=b&&y<=v&&z>=c&&z<=w)return normal(q);
    const project=(i,j,k)=>fromEuler([nearest(i,a,u),nearest(j,b,v),nearest(k,c,w)]);
    const fit=r=>Math.abs(r[0]*q[0]+r[1]*q[1]+r[2]*q[2]+r[3]*q[3]);
    // The alternate XYZ branch is needed for constraints crossing ±90°.
    const left=project(x,y,z),right=project(x+Math.PI,Math.PI-y,z+Math.PI);
    let best=fit(left)>=fit(right)?left:right;
    if(Math.abs(Math.abs(y)-Math.PI/2)<1e-10){
        // At the pole there is a continuum of valid representations.
        // Intersect x + sign(y) * z with the allowed rectangle, modulo 2π.
        const sign=y<0?-1:1,lo=sign<0?-w:c,hi=sign<0?-c:w;
        const t=nearest(x+sign*z,a+lo,u+hi);
        const first=clamp(x,Math.max(a,t-hi),Math.min(u,t-lo));
        const singular=project(first,y,sign*(t-first));
        if(fit(singular)>fit(best))best=singular;
    }
    return normal(best);
}
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const scale=(v,s)=>v.map(x=>x*s);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const inverse=q=>[-q[0],-q[1],-q[2],q[3]];
const axisAngle=(axis,t)=>[...scale(axis,Math.sin(t/2)),Math.cos(t/2)];
const unit=v=>{
    if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))throw Error('Axe PMX invalide.');
    const length=Math.hypot(...v);
    return length<1e-8?null:scale(v,1/length);
};
function rotate(q,v){
    const t=cross(q,v),s=cross(q,t);
    return v.map((x,i)=>x+2*(q[3]*t[i]+s[i]));
}
function align(a,b){
    const d=clamp(dot(a,b),-1,1);
    if(d>1-1e-11)return ident();
    if(d< -1+1e-10)return [...unit(cross(a,Math.abs(a[0])<.9?[1,0,0]:[0,1,0])),0];
    return normal([...cross(a,b),1+d]);
}
function axes({x,z}){
    x=unit(x);z=unit(z);
    if(!x||!z)return null;
    const y=unit(cross(z,x));
    if(!y)return null;
    const q=align([1,0,0],x);
    const v=rotate(q,[0,1,0]);
    const angle=Math.atan2(dot(cross(v,y),x),dot(v,y));
    return multiply(axisAngle(x,angle),q);
}
// Extract the twist, preserving sign and treating an orthogonal half-turn
// as zero twist. This is stable even when Euler Y is singular.
function twist(q,axis){
    const v=dot(q,axis),length=Math.hypot(v,q[3]);
    return length<1e-9?ident():[...scale(axis,v/length),q[3]/length];
}
function hinge(link,basis){
    if(!link.limited)return null;
    const indices=[0,1,2].filter(i=>link.min[i]!==0||link.max[i]!==0);
    if(indices.length!==1)return null;
    const i=indices[0],axis=[0,0,0];axis[i]=1;
    return {axis:basis?rotate(basis,axis):axis,min:link.min[i],max:link.max[i]};
}
// Intersect a fixed-axis circle with the XYZ box once, at import time.
// Rodrigues' matrix entries are c + a*cos(t) + b*sin(t). Every boundary
// has at most two roots around a full turn, including isolated legal angles.
function fixedRanges(frame,link){
    const axis=frame.fixed;
    const local=frame.basis?rotate(inverse(frame.basis),axis):axis;
    const [x,y,z]=local,points=[-Math.PI,0,Math.PI];
    function roots(c,a,b){
        const radius=Math.hypot(a,b);
        if(radius<1e-12||Math.abs(c)>radius+1e-12)return;
        const center=Math.atan2(b,a),delta=Math.acos(clamp(-c/radius,-1,1));
        for(const t of [center-delta,center+delta])points.push(Math.atan2(Math.sin(t),Math.cos(t)));
    }
    for(const [u,v,w] of [link.min,link.max]){
        const left=Math.cos(u),right=Math.sin(u);
        roots(-y*z*left-z*z*right,y*z*left-(1-z*z)*right,x*left);
        roots(x*z-Math.sin(v),-x*z,y);
        const a=Math.cos(w),b=Math.sin(w);
        roots(-x*y*a-x*x*b,x*y*a-(1-x*x)*b,z*a);
    }
    for(const pole of [-1,1])roots(x*z-pole,-x*z,y);
    function valid(t){
        const q=axisAngle(local,t),r=constrain(q,link.min,link.max);
        const sign=dot(r,q)+r[3]*q[3]<0?-1:1;
        return q.every((v,i)=>Math.abs(v-sign*r[i])<1e-8);
    }
    const ranges=[];
    function append(min,max){
        const previous=ranges.at(-1);
        if(previous&&previous.max>=min-1e-10)previous.max=max;
        else ranges.push({min,max});
    }
    points.sort((a,b)=>a-b);
    for(let i=0;i<points.length;i++){
        const a=points[i],b=points[i+1];
        if(valid(a))append(a,a);
        if(b>a+1e-10&&valid((a+b)*.5))append(a,b);
    }
    return ranges;
}
function bounded(q,limit,frame){
    if(limit.ranges){
        const t=twist(q,frame.fixed),angle=2*Math.atan2(dot(t,frame.fixed),t[3]);
        let best=0,score=-Infinity;
        for(const {min,max} of limit.ranges){
            const r=nearest(angle,min,max),s=Math.cos(r-angle);
            if(s>score){best=r;score=s;}
        }
        return axisAngle(frame.fixed,best);
    }
    if(limit.hinge){
        q=axisAngle(limit.hinge.axis,hingeAngle(q,limit.hinge));
    }else if(limit.limited){
        const basis=frame?.basis;
        if(basis)q=multiply(inverse(basis),multiply(q,basis));
        q=constrain(q,limit.min,limit.max);
        if(basis)q=multiply(basis,multiply(q,inverse(basis)));
    }
    return frame?.fixed?twist(q,frame.fixed):q;
}
function compile(bones){
    if(!Array.isArray(bones)||bones.length>1024)throw Error('Squelette hors limite.');
    const size=bones.length,order=[],warnings=[];
    const parents=bones.map(b=>{
        const i=b.parent??-1;
        if(!Number.isInteger(i)||i< -1||i>=size)throw Error('Parent MMD absent · '+b.name);
        return i;
    });
    const checked=new Uint8Array(size);
    for(let i=0;i<size;i++){
        let p=i;
        while(p>=0&&!checked[p]){checked[p]=1;p=parents[p];}
        if(p>=0&&checked[p]===1)throw Error('Cycle dans le squelette MMD.');
        for(p=i;p>=0&&checked[p]===1;p=parents[p])checked[p]=2;
    }
    const frames=bones.map(b=>{
        const fixed=b.fixedAxis&&unit(b.fixedAxis),basis=b.localAxes&&axes(b.localAxes);
        if(b.fixedAxis&&!fixed)warnings.push('Axe fixe nul, rotation libre · '+b.name);
        if(b.localAxes&&!basis)warnings.push('Axes locaux dégénérés, repère standard · '+b.name);
        if(b.externalParentKey!==undefined)warnings.push('Parent externe au modèle indisponible · '+b.name);
        return {fixed,basis};
    });
    let count=0;
    const jobs=bones.map((b,i)=>{
        const g=b.grant,ik=b.ik;
        if(g&&(!Number.isInteger(g.parent)||g.parent<0||g.parent>=bones.length||
                g.parent===i||!Number.isFinite(g.ratio)||Math.abs(g.ratio)>100))
            throw Error('Héritage MMD invalide · '+b.name);
        // Legacy descriptors sometimes carried bit 7 without either append
        // channel. Preserve the old fallback for those incomplete descriptors.
        const local=!!(b.flags&0x80);
        const invalid=!!g&&local&&!(b.flags&0x300);
        if(invalid)warnings.push('Héritage local sans canal PMX ignoré · '+b.name);
        const job={id:i,late:!!(b.flags&0x1000),local,grant:invalid?null:g,fixed:frames[i].fixed};
        if(!ik)return job;
        if(!Number.isInteger(ik.target)||ik.target<0||ik.target>=bones.length||
            !Number.isInteger(ik.loops)||ik.loops<0||ik.loops>10000||!Number.isFinite(ik.limit)||
            ik.limit<0||!Array.isArray(ik.links)||ik.links.length>1024||(count+=ik.links.length)>4096)
            throw Error('Chaîne IK invalide ou trop complexe · '+b.name);
        const links=ik.links.map(l=>{
            if(!Number.isInteger(l.bone)||l.bone<0||l.bone>=bones.length)throw Error('Lien IK absent.');
            if(l.limited)limits(l.min,l.max);
            if(!l.limited&&b.pmdType!==undefined&&/(ひざ|膝|knee)/i.test(bones[l.bone].name))
                l={...l,limited:true,min:[0,0,0],max:[Math.PI-.0001,0,0]};
            const frame=frames[l.bone],h=hinge(l,frame.basis);
            if(l.limited&&frame.fixed&&(!h||Math.abs(dot(h.axis,frame.fixed))<1-1e-12))
                return {...l,hinge:null,ranges:fixedRanges(frame,l)};
            return {...l,hinge:h};
        });
        const conflict=links.find(l=>l.ranges&&!l.ranges.length);
        if(conflict){
            warnings.push('Axe fixe et limites incompatibles, chaîne IK désactivée · '+b.name+' / '+bones[conflict.bone].name);
            return job;
        }
        const hasBend=!!(links.length===2&&links[0].hinge&&!links[1].limited&&
            !frames[links[0].bone].fixed&&!frames[links[1].bone].fixed&&
            bones[ik.target].parent===links[0].bone&&bones[links[0].bone].parent===links[1].bone);
        job.ik={...ik,links,hasBend};
        return job;
    });
    // Each bone exposes two dependencies. Its offset depends on its grant,
    // its world transform on that offset and the parent's world transform.
    // Keep them separate: inheriting a descendant's raw offset is legitimate.
    const state=new Uint8Array(2*size),late=new Uint8Array(2*size);
    function visit(key){
        if(state[key]===2)return late[key];
        if(state[key]===1)throw Error('Cycle dans les héritages MMD.');
        state[key]=1;
        if(key>=size){
            const i=key-size,p=parents[i];
            if(p>=0)late[key]=visit(p+size);
            late[key]|=visit(i);
        }else{
            const job=jobs[key],g=job.grant;
            if(g&&visit(g.parent+(job.local?size:0)))job.late=true;
            late[key]=+job.late;
            order.push(key);
        }
        state[key]=2;
        return late[key];
    }
    [...bones.keys()].sort((a,b)=>(bones[a].layer||0)-(bones[b].layer||0)||a-b).forEach(visit);
    const tasks=order.map(i=>jobs[i]).filter(j=>j.ik||j.fixed||j.grant);
    return {order,frames,warnings,before:tasks.filter(j=>!j.late),after:tasks.filter(j=>j.late)};
}

// Resolve just the required chain. Invalidate after a joint changes, so a
// large cast does not rebuild every skinned mesh and every world matrix in CCD.
function poseReader(bones,nodes,stats){
    const matrices=Array(nodes.length),path=[],stamp=new Uint32Array(nodes.length);
    let revision=1;
    function get(i){
        let index=i;
        while(index>=0&&stamp[index]!==revision){
            if(path.length>=nodes.length||index>=nodes.length)throw Error('Cycle ou parent absent dans le squelette.');
            path.push(index);
            index=bones[index].parent??-1;
        }
        let base=index>=0?matrices[index]:null;
        stats.transforms+=path.length;
        while(path.length){
            const j=path.pop(),n=nodes[j];
            base=matrices[j]=base?{p:add(base.p,rotate(base.q,n.p)),q:multiply(base.q,n.q)}:{p:n.p,q:n.q};
            stamp[j]=revision;
        }
        return matrices[i];
    }
    return {get,changed(){revision++;}};
}
// A free upper joint plus a single-axis knee/elbow has a closed-form
// distance constraint. The bind vectors need not be collinear or perpendicular
// to the actual (possibly rotated) hinge. Solve for the closest legal bend
// before aiming the full limb. Rotations still consume the file's per-pass cap.
function hingeAngle(q,{axis,min,max}){
    const t=twist(q,axis);
    let angle=2*Math.atan2(dot(t,axis),t[3]);
    angle+=Math.round(((min+max)*.5-angle)/(2*Math.PI))*2*Math.PI;
    return clamp(angle,min,max);
}
function hingeProfile(ik,nodes){
    if(!ik.hasBend)return null;
    const lower=ik.links[0],{axis}=lower.hinge;
    const a=nodes[lower.bone].p,b=nodes[ik.target].p;
    // |a + R(axis,angle)b|² = base + 2(x cos(angle) + y sin(angle)).
    const axial=dot(a,axis)*dot(b,axis);
    const x=dot(a,b)-axial,y=dot(axis,cross(b,a)),length=Math.hypot(x,y);
    if(length<1e-10)return null;
    const base=dot(a,a)+dot(b,b)+2*axial;
    return {base,x,y,length,phase:Math.atan2(y,x)};
}
// Both endpoints and the two possible interior extrema bound the distance
// from hip to ankle. Editing uses this same arc instead of stretching a bone.
function limbSpan(ik,nodes){
    const p=hingeProfile(ik,nodes);
    if(!p)return null;
    const {phase,x,y,base}=p,{min,max}=ik.links[0].hinge;
    const positions=[min,max],turn=Math.PI*2;
    for(const angle of [phase,phase+Math.PI]){
        const first=angle+turn*Math.ceil((min-angle)/turn);
        if(first<=max)positions.push(first);
    }
    const radii=positions.map(t=>Math.sqrt(Math.max(0,base+2*(x*Math.cos(t)+y*Math.sin(t)))));
    return {min:Math.min(...radii),max:Math.max(...radii)};
}
function reach(ik,pose,nodes,goal){
    const p=hingeProfile(ik,nodes);
    if(!p)return null;
    const [lower,upper]=ik.links,{min,max}=lower.hinge;
    const d=Math.hypot(...sub(goal,pose.get(upper.bone).p));
    const {phase,x,y,base,length}=p,delta=Math.acos(clamp((d*d-base)/(2*length),-1,1));
    const current=hingeAngle(nodes[lower.bone].q,lower.hinge);
    const turn=Math.PI*2;
    let angle=current,residual=Infinity;
    function evaluate(t){
        const err=Math.abs(Math.sqrt(Math.max(0,base+2*(x*Math.cos(t)+y*Math.sin(t))))-d);
        if(err<residual-1e-10||(Math.abs(err-residual)<1e-10&&Math.abs(t-current)<Math.abs(angle-current))){
            angle=t;residual=err;
        }
    }
    evaluate(min);
    evaluate(max);
    for(const root of [phase+delta,phase-delta]){
        const left=Math.ceil((min-root)/turn),right=Math.floor((max-root)/turn);
        if(left<=right)evaluate(root+turn*clamp(Math.round((current-root)/turn),left,right));
    }
    return {angle,residual};
}
function solveIK(job,pose,nodes,frames,stats){
    const {ik,id}=job;
    const steps=Math.min(64,ik.loops),cap=Math.min(ik.limit,Math.PI);
    if(!steps||!ik.links.length||!cap)return;
    const goal=pose.get(id).p;
    const error=()=>Math.hypot(...sub(pose.get(ik.target).p,goal));
    // Include the starting pose in the search, after projecting it into the
    // legal region. An unreachable target must never undo a joint constraint.
    for(const l of ik.links)if(l.limited){
        const n=nodes[l.bone];
        n.q=bounded(n.q,l,frames[l.bone]);
    }
    pose.changed();
    const bend=reach(ik,pose,nodes,goal);
    const best=ik.links.map(l=>nodes[l.bone].q);
    let smallest=error(),stalls=0,passes=0;
    for(let pass=0;pass<steps&&smallest>1e-4;pass++){
        if(stats.steps>=4096||stats.transforms>32768){stats.limited=true;break;}
        passes++;
        let progress=false;
        for(const [j,l] of ik.links.entries()){
            if(stats.steps>=4096||stats.transforms>32768){stats.limited=true;break;}
            stats.steps++;
            const n=nodes[l.bone],pivot=pose.get(l.bone),end=pose.get(ik.target);
            const eff=sub(end.p,pivot.p),aim=sub(goal,pivot.p);
            if(Math.hypot(...sub(eff,aim))<1e-4)break;
            const inv=inverse(pivot.q),e=rotate(inv,eff),g=rotate(inv,aim);
            const axis=l.hinge?.axis||frames[l.bone].fixed;
            let turn;
            if(j===0&&bend){
                const angle=bend.angle-hingeAngle(n.q,l.hinge);
                if(Math.abs(angle)<1e-9)continue;
                turn=axisAngle(axis,clamp(angle,-cap,cap));
            }else if(axis){
                const x=dot(e,g)-dot(axis,e)*dot(axis,g),y=dot(axis,cross(e,g));
                let angle=Math.atan2(y,x);
                if(x<0&&Math.abs(y)<1e-10&&l.hinge?.max<=0)angle=-Math.PI;
                // A straight two-segment limb aimed directly inward has zero
                // CCD gradient. Start in the legal direction of flexion.
                if(pass===0&&j===0&&ik.links.length===2&&l.hinge&&Math.abs(y)<1e-8){
                    const base=pose.get(ik.links[1].bone).p;
                    const u=sub(pivot.p,base),a=Math.hypot(...u),b=Math.hypot(...eff),d=Math.hypot(...sub(goal,base));
                    if(a*b>1e-8&&dot(u,eff)>.99999*a*b&&d<a+b-1e-5){
                        angle=Math.acos(clamp((d*d-a*a-b*b)/(2*a*b),-1,1))*(l.hinge.max<=0?-1:1);
                    }
                }
                if(Math.abs(angle)<1e-9)continue;
                turn=axisAngle(axis,clamp(angle,-cap,cap));
            }else{
                const a=unit(e),b=unit(g);
                if(!a||!b)continue;
                const angle=Math.acos(clamp(dot(a,b),-1,1));
                if(angle<1e-8)continue;
                turn=power(align(a,b),Math.min(1,cap/angle));
            }
            n.q=bounded(multiply(n.q,turn),l,frames[l.bone]);
            pose.changed();
            const distance=error();
            if(distance<smallest-1e-9){
                progress=true;smallest=distance;
                for(let k=0;k<best.length;k++)best[k]=nodes[ik.links[k].bone].q;
            }
        }
        stalls=progress?0:stalls+1;
        if(bend&&smallest<=bend.residual+1e-7||stalls>=4)break;
    }
    ik.links.forEach((l,j)=>nodes[l.bone].q=best[j]);
    pose.changed();
    stats.chains.push({bone:id,after:job.late,passes,residual:smallest,converged:smallest<=1e-4,
        ...(bend?{minimum:bend.residual,outOfReach:bend.residual>1e-4}:{})});
}
function solve(bones,nodes,plan,{after=false,enabled=()=>true,stats}={}){
    const tasks=after?plan.after:plan.before;
    const result=stats||{steps:0,transforms:0,limited:false,chains:[]};
    if(!tasks.length)return result;
    const pose=poseReader(bones,nodes,result);
    for(const job of tasks){
        const {id,grant:g,fixed,ik,local}=job,n=nodes[id];
        if(g){
            // PMX 0x80 refers to a model-space displacement from the absolute
            // bind pose. Standard inheritance uses the source's local offset.
            const source=local?pose.get(g.parent):nodes[g.parent];
            const origin=local?bones[g.parent].pos:source.baseP;
            if(g.rotation)n.q=multiply(n.q,power(source.q,g.ratio));
            if(g.translation)n.p=add(n.p,scale(sub(source.p,origin),g.ratio));
        }
        if(fixed)n.q=twist(n.q,fixed);
        if(fixed||g)pose.changed();
        if(ik&&enabled(id))solveIK(job,pose,nodes,plan.frames,result);
    }
    return result;
}
function apply(bones,nodes,plan=compile(bones)){
    const enabled=()=>false;
    solve(bones,nodes,plan,{enabled});
    solve(bones,nodes,plan,{after:true,enabled});
}
root.PulseSkeleton={compile,apply,solve,poseReader,limbSpan,axes,twist,rotate,reflectLimits,constrain,fromEuler,toEuler,power,multiply,normal};
if(typeof module!=='undefined')module.exports=root.PulseSkeleton;
})(typeof window!=='undefined'?window:globalThis);
