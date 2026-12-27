/* Shared motion math, independent of the renderer and of the music clock. */
(function(root){
    'use strict';
    const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
    function cubic(x1,y1,x2,y2,t){
        x1=clamp(x1,0,1);y1=clamp(y1,0,1);x2=clamp(x2,0,1);y2=clamp(y2,0,1);
        if(t<=0||t>=1||(x1===y1&&x2===y2))return clamp(t,0,1);
        // Safeguarded Newton. Vertical and stationary tangents stay bracketed.
        let lo=0,hi=1,u=t;
        for(let i=0;i<28;i++){
            const v=1-u,x=3*v*v*u*x1+3*v*u*u*x2+u*u*u;
            if(Math.abs(x-t)<1e-13)break;
            if(x<t)lo=u;else hi=u;
            const slope=3*v*v*x1+6*v*u*(x2-x1)+3*u*u*(1-x2);
            const next=slope>1e-10?u-(x-t)/slope:NaN;
            u=next>lo&&next<hi?next:(lo+hi)*.5;
        }
        const v=1-u;
        return 3*v*v*u*y1+3*v*u*u*y2+u*u*u;
    }

    function curve(value){
        if(value===undefined)return {version:1,points:[.3,.05,.7,.95]};
        if(value?.version!==1||!Array.isArray(value.points)||value.points.length!==4||
            !value.points.every(x=>Number.isFinite(x)&&x>=0&&x<=1))throw Error('Courbe de transition invalide. Quatre tangentes entre 0 et 1 attendues.');
        return {version:1,points:value.points.slice()};
    }
    function paths(value,count){
        if(!value||value.version!==1||!Array.isArray(value.offsets)||value.offsets.length>4)
            throw Error('Trajectoires de formation invalides.');
        for(const v of value.offsets)if(!Array.isArray(v)||v.length!==3||!v.every(x=>Number.isFinite(x)&&Math.abs(x)<=8))
            throw Error('Décalage de trajectoire hors limites.');
        return {version:1,offsets:Array.from({length:count},(_,i)=>value.offsets[i]?.slice()||[0,0,0])};
    }
    // A formation owns the incoming path. Zero tangential velocity at both
    // endpoints comes from the time easing, not from the spatial control point.
    function at(a,b,i,t,offset=b.path?.offsets?.[i]){
        const p=a.positions[i]||[0,0,0],q=b.positions[i]||p;
        return p.map((v,j)=>v+(q[j]-v)*t+4*t*(1-t)*(offset?.[j]||0));
    }
    function visible(key,i){return key.visible?.[i]!==false;}
    // Sweep each pair of ground footprints between consecutive curve samples.
    // The test is continuous for straight segments, independent of frame rate.
    function clearance(a,b,i,j,oi,oj){
        const steps=oi||oj||b.path?40:1;
        let lastX=0,lastZ=0,closest=Infinity,fraction=0;
        for(let k=0;k<=steps;k++){
            const p=at(a,b,i,k/steps,oi),q=at(a,b,j,k/steps,oj);
            const x=p[0]-q[0],z=p[2]-q[2];
            if(k){
                const dx=x-lastX,dz=z-lastZ;
                const f=clamp(-(lastX*dx+lastZ*dz)/(dx*dx+dz*dz||1),0,1);
                const d=Math.hypot(lastX+dx*f,lastZ+dz*f);
                if(d<closest){closest=d;fraction=(k-1+f)/steps;}
            }
            lastX=x;lastZ=z;
        }
        return {i,j,distance:closest,fraction};
    }
    function crossings(a,b,gap=1.02){
        const alerts=[];
        for(let i=0;i<b.positions.length;i++)for(let j=0;j<i;j++){
            const both=visible(a,i)&&visible(a,j);
            if(!both&&(!visible(b,i)||!visible(b,j)))continue;
            const hit=both?clearance(a,b,j,i):clearance(b,b,j,i,[0,0,0],[0,0,0]);
            if(hit.distance<gap)alerts.push(hit);
        }
        return alerts.sort((u,v)=>u.distance-v.distance);
    }
    function avoid(a,b,gap=1.02){
        const count=b.positions.length,zero=[0,0,0];
        if(count>4||!count||a.positions.length!==count)throw Error('Distribution de formation invalide.');
        const clean={...b,path:undefined};
        if(crossings({...a,path:undefined},{...a,path:undefined},gap).length||crossings(clean,clean,gap).length)
            throw Error('Écarte d’abord les positions de départ et d’arrivée.');
        const result=Array.from({length:count},()=>zero);
        // Prefer a straight path and then progressively wider arcs. Protect
        // earlier paths, try permutations if a soloist is boxed in.
        const offsets=[zero];
        for(const step of [.65,1.15,1.65,2.25,3,4]){
            for(const [x,z] of [[0,1],[0,-1],[1,0],[-1,0],[.7,.7],[-.7,-.7],[.7,-.7],[-.7,.7]])
                offsets.push([x*step,0,z*step]);
        }
        const ids=Array.from({length:count},(_,i)=>i);
        const valid=(i,v,j)=>!visible(a,i)||!visible(a,j)||
            clearance(a,clean,i,j,v,result[j]).distance>=gap+.01;
        for(let n=0;n<count;n++){
            let ok=true;const done=[];
            for(const i of ids){
                const v=offsets.find(v=>done.every(j=>valid(i,v,j)));
                if(!v){ok=false;break;}
                result[i]=v;done.push(i);
            }
            if(ok)return paths({version:1,offsets:result},count);
            ids.push(ids.shift());
        }
        throw Error('Aucun trajet libre dans cette zone. Ajoute une formation intermédiaire.');
    }

    const api={cubic,curve,paths,at,clearance,crossings,avoid};
    root.PulsePath=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
