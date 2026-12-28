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
    // The relative position of two performers is a quadratic vector in XZ.
    // Split the derivative of its squared length into monotone intervals at
    // the roots of its own derivative. Check every extremum and both ends.
    function clearance(a,b,i,j,oi=b.path?.offsets?.[i],oj=b.path?.offsets?.[j]){
        const vector=axis=>{
            const p=a.positions[i][axis]-a.positions[j][axis];
            const q=b.positions[i][axis]-b.positions[j][axis];
            const bend=4*((oi?.[axis]||0)-(oj?.[axis]||0));
            return [p,q-p+bend,-bend];
        };
        const [x,u,m]=vector(0),[z,v,n]=vector(2);
        let closest=Infinity,fraction=0;
        function visit(t){
            const d=Math.hypot((m*t+u)*t+x,(n*t+v)*t+z);
            if(d<closest||d===closest&&t<fraction){closest=d;fraction=t;}
        }
        const aa=2*(m*m+n*n),bb=3*(m*u+n*v),cc=u*u+v*v+2*(m*x+n*z),dd=u*x+v*z;
        const slope=t=>((aa*t+bb)*t+cc)*t+dd;
        visit(0);visit(1);
        if(aa===0){
            if(cc>0)visit(clamp(-dd/cc,0,1));
        }else{
            const intervals=[0,1];
            const disc=bb*bb-3*aa*cc;
            if(disc>=0){
                const q=-bb-(bb<0?-1:1)*Math.sqrt(disc);
                for(const t of [q/(3*aa),q?cc/q:0])if(t>0&&t<1)intervals.push(t);
                intervals.sort((a,b)=>a-b);
            }
            for(let k=1;k<intervals.length;k++){
                let lo=intervals[k-1],hi=intervals[k],lower=slope(lo);
                visit(lo);
                if(lower*slope(hi)>=0)continue;
                for(let r=0;r<48;r++){
                    const mid=(lo+hi)/2,f=slope(mid);
                    if(f===0){lo=hi=mid;break;}
                    if(f*lower>0)lo=mid;else hi=mid;
                }
                visit((lo+hi)/2);
            }
        }
        return {i,j,distance:closest,fraction};
    }
    function encounters(a,b){
        const pairs=[];
        for(let i=0;i<b.positions.length;i++)for(let j=0;j<i;j++){
            if(visible(a,i)&&visible(a,j)){
                pairs.push(clearance(a,b,j,i));
            }else if(visible(b,i)&&visible(b,j)){
                // An incoming actor becomes visible only at the destination.
                const p=b.positions[i],q=b.positions[j];
                pairs.push({i:j,j:i,distance:Math.hypot(p[0]-q[0],p[2]-q[2]),fraction:1});
            }
        }
        return pairs.sort((u,v)=>u.distance-v.distance||u.fraction-v.fraction);
    }
    function crossings(a,b,gap=1.02){
        return encounters(a,b).filter(hit=>hit.distance<gap);
    }
    // FormationAt eases time with smoothstep before traversing the path.
    // This inverse lets an editor jump to the actual instant of closest approach.
    function timeFraction(fraction){
        if(fraction<=0||fraction>=1)return clamp(fraction,0,1);
        return .5+Math.sin(Math.asin(2*fraction-1)/3);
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

    const api={cubic,curve,paths,at,clearance,encounters,crossings,timeFraction,avoid};
    root.PulsePath=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
