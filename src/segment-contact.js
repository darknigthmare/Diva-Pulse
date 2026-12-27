/* Closest points and continuous contact of moving, capped line segments.
 * Coordinates are model local. Corrections respect the four inverse masses. */
(function(root){
    'use strict';
    const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
    const mul=(a,t)=>[a[0]*t,a[1]*t,a[2]*t];
    const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const clamp=x=>Math.max(0,Math.min(x,1));
    const lerp=(a,b,t)=>add(a,mul(sub(b,a),t));
    const epsilon=1e-12;
    const budgets={pairs:12288,tests:2048,sweeps:256};
    function nearest(a,b,c,d){
        const u=sub(b,a),v=sub(d,c),w=sub(a,c);
        const uu=dot(u,u),uv=dot(u,v),vv=dot(v,v),uw=dot(u,w),vw=dot(v,w);
        const det=uu*vv-uv*uv;
        let s=0;
        if(det>epsilon*uu*vv)s=clamp((uv*vw-vv*uw)/det);
        else if(uu>epsilon){
            // Pick the middle of the overlap for parallel edges instead of
            // concentrating all pressure at the first coinciding endpoint.
            const p=clamp(-uw/uu),q=clamp((uv-uw)/uu);
            s=(p+q)*.5;
        }
        const t=vv>epsilon?clamp((uv*s+vw)/vv):0;
        if(uu>epsilon)s=clamp((uv*t-uw)/uu);
        const delta=sub(add(w,mul(u,s)),mul(v,t));
        return {s,t,delta,distance:Math.hypot(...delta)};
    }
    function hit(points,sample,gap,time,last){
        const [a,b,c,d]=points,{s,t,delta,distance}=sample;
        let normal=distance>1e-9?mul(delta,1/distance):last;
        const old=sub(lerp(a.old,b.old,s),lerp(c.old,d.old,t));
        if(!normal){
            normal=cross(sub(b.p,a.p),sub(d.p,c.p));
            let norm=Math.hypot(...normal);
            if(norm<1e-9){
                // Coincident edges have no unique normal. Choose a stable
                // perpendicular along the least-aligned coordinate axis.
                const u=sub(b.p,a.p),v=sub(d.p,c.p);
                const axis=dot(u,u)>dot(v,v)?u:v,abs=axis.map(Math.abs);
                const tangent=[0,0,0];tangent[abs.indexOf(Math.min(...abs))]=1;
                normal=cross(axis,tangent);norm=Math.hypot(...normal);
            }
            normal=norm>1e-9?mul(normal,1/norm):[0,1,0];
        }
        if(time===0&&dot(normal,old)<0)normal=mul(normal,-1);
        const end=sub(lerp(a.p,b.p,s),lerp(c.p,d.p,t));
        const depth=gap-dot(normal,end);
        return depth>1e-8?{s,t,time,normal,depth}:null;
    }
    // A separating plane at the nearest points bounds closing speed for
    // both whole segments. This also handles a capsule crossing a sphere.
    // Trajectories are linear within the 1/60 s step.
    function contact(a,b,c,d,gap,stats){
        if(stats.edgeTests>=budgets.tests){stats.edgeBudgetReached=true;return null;}
        stats.edgeTests++;
        const points=[a,b,c,d];
        const speeds=points.map(v=>sub(v.p,v.old));
        const moving=(v,w)=>{
            const delta=sub(v,w);return dot(delta,delta)>gap*gap*.0625;
        };
        const fast=moving(speeds[0],speeds[2])||moving(speeds[0],speeds[3])||
            moving(speeds[1],speeds[2])||moving(speeds[1],speeds[3]);
        if(fast){
            // Cull separated edges on their own separating plane. Axis-aligned
            // swept boxes overlap often near a moving, diagonally pleated hem.
            // Reserve iterative work only if the plane can close in this step.
            let sample=nearest(a.old,b.old,c.old,d.old),time=0,last=null;
            for(let step=0;step<16;step++){
                if(sample.distance<=gap+1e-8)return hit(points,sample,gap,time,last);
                const n=last=mul(sample.delta,1/sample.distance);
                const closing=Math.max(dot(n,speeds[2]),dot(n,speeds[3]))-
                    Math.min(dot(n,speeds[0]),dot(n,speeds[1]));
                if(closing<=1e-10)return null;
                time+=(sample.distance-gap)/closing;
                if(time>1+1e-9)return null;
                if(!step){
                    if(stats.edgeSweeps>=budgets.sweeps){stats.edgeSweepBudgetReached=true;break;}
                    stats.edgeSweeps++;
                }
                if(step===15)break;
                sample=nearest(...points.map((p,i)=>add(p.old,mul(speeds[i],time))));
            }
        }
        const end=nearest(a.p,b.p,c.p,d.p);
        if(end.distance>=gap)return null;
        const before=sub(lerp(a.old,b.old,end.s),lerp(c.old,d.old,end.t));
        const length=Math.hypot(...before);
        return hit(points,end,gap,1,length>1e-9?mul(before,1/length):null);
    }

    function project(a,b,c,d,result,support){
        const {s,t,normal,depth}=result;
        const weights=[1-s,s,t-1,-t],points=[a,b,c,d];
        // A vertex already seated on this collider is a temporary anchor.
        // Resolve pressure on the remaining freedom instead of moving it twice.
        if(support)for(let i=0;i<4;i++)if(points[i].support===support)weights[i]=0;
        let total=0,max=0;
        for(let i=0;i<4;i++){
            const influence=points[i].weight*weights[i];
            total+=influence*weights[i];max=Math.max(max,Math.abs(influence));
        }
        if(total<1e-10)return false;
        const correction=mul(normal,Math.min(depth/total,1/max));
        for(let i=0;i<4;i++){
            const p=points[i];
            if(p.weight)p.p=add(p.p,mul(correction,p.weight*weights[i]));
        }
        return true;
    }
    function extent(edge){
        const {a,b,margin}=edge;
        for(let j=0;j<3;j++){
            edge.lo[j]=Math.min(a.old[j],b.old[j],a.p[j],b.p[j])-margin;
            edge.hi[j]=Math.max(a.old[j],b.old[j],a.p[j],b.p[j])+margin;
        }
    }
    function edge(a,b,layer,margin=layer.data.margin){
        return {a,b,layer,margin,lo:[0,0,0],hi:[0,0,0]};
    }
    // Keep an active set per edge as packed words. At a lower endpoint
    // remove intervals that already ended. At the upper endpoint remove
    // intervals that have not yet started. Only pairs overlapping on all
    // three axes consume the per-step collision budget.
    function workspace(n){
        const words=Math.ceil(n/32);
        const events=Array.from({length:3},()=>Array.from({length:n*2},(_,i)=>i));
        return {words,events,coords:new Float64Array(n*2),pairs:new Uint32Array(words*n),
            opened:new Uint32Array(words),closed:new Uint32Array(words)};
    }
    function candidates(edges,work){
        const {words,events,coords,opened,closed,pairs}=work;
        for(const e of edges)extent(e);
        pairs.fill(-1);
        for(let k=0;k<3;k++){
            opened.fill(0);closed.fill(0);
            for(let i=0;i<edges.length;i++){
                coords[i*2]=edges[i].lo[k];coords[i*2+1]=edges[i].hi[k];
            }
            // Touching intervals count. Open first on exact ties.
            events[k].sort((a,b)=>coords[a]-coords[b]||(a&1)-(b&1));
            for(const event of events[k]){
                const i=event>>>1,offset=i*words,word=i>>>5,bit=1<<(i&31);
                if(event&1){
                    closed[word]|=bit;
                    for(let w=word;w<words;w++)pairs[offset+w]&=opened[w];
                }else{
                    opened[word]|=bit;
                    for(let w=word;w<words;w++)pairs[offset+w]&=~closed[w];
                }
            }
        }
        return pairs;
    }
    function cloth(edges,stats,allowed,work=workspace(edges.length)){
        const {words}=work,pairs=candidates(edges,work);
        for(let i=0;i<edges.length;i++){
            const x=edges[i],{a,b}=x;
            for(let w=i>>>5;w<words;w++){
                let bits=pairs[i*words+w];
                if(w===(i>>>5))bits&=~(0xffffffff>>>(31-(i&31)));
                while(bits){
                    const j=32*w+31-Math.clz32(bits&-bits),y=edges[j];
                    bits&=bits-1;
                    if(stats.edgePairs>=budgets.pairs||stats.edgeBudgetReached){
                        stats.edgeBudgetReached=true;return;
                    }
                    stats.edgePairs++;
                    const {a:c,b:d}=y,self=x.layer===y.layer;
                    if(!allowed(x.layer.data,y.layer.data)||!(a.weight||b.weight||c.weight||d.weight))continue;
                    if(self&&(a.adjacent.has(c.index)||a.adjacent.has(d.index)||b.adjacent.has(c.index)||b.adjacent.has(d.index)))continue;
                    const gap=Math.max(1e-6,x.margin+y.margin);
                    const result=contact(a,b,c,d,gap,stats);
                    if(!result)continue;
                    // Vertex-face and vertex-body constraints already handle
                    // contacts whose closest point is at a cloth endpoint.
                    if(!x.body&&Math.min(result.s,1-result.s)<.00001||
                        !y.body&&Math.min(result.t,1-result.t)<.00001)continue;
                    if(!project(a,b,c,d,result,x.body?x.layer.data:y.body?y.layer.data:null))continue;
                    stats.contacts++;stats.edgeContacts++;
                    if(x.body||y.body)stats.edgeBodyContacts++;
                    else if(self)stats.selfContacts++;else stats.layerContacts++;
                    if(result.time>0&&result.time<1){stats.sweptContacts++;stats.edgeImpacts++;}
                }
            }
        }
    }
    function reset(stats){
        stats.edgeTests=stats.edgePairs=stats.edgeSweeps=stats.edgeContacts=stats.edgeImpacts=stats.edgeBodyContacts=0;
        stats.edgeBudgetReached=stats.edgeSweepBudgetReached=false;
    }
    const api={edge,nearest,contact,project,workspace,candidates,cloth,reset,budgets};
    root.PulseSegmentContact=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
