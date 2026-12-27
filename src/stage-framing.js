/* Blocking and projection for generated shows only. All distances in stage units.
 * The saved keys are the source of truth. No dependence on previous frames. */
(function(root){
    'use strict';
    const Path=root.PulsePath||(typeof require==='function'&&require('./stage-path.js'));
    const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
    const gap=1.09;
    const inset=.06;
    const dot=(v,w)=>v[0]*w[0]+v[1]*w[1]+v[2]*w[2];
    // Move the next lead to the centre, preserving each wing's order where
    // possible. A third dancer may shift by one place during a wide swap.
    function formation(previous,{kind,count,lead,visible,energy=.5,mirror=false}){
        if(count===1)return {positions:[[0,0,0]]};
        const space=kind==='diamond'?1.32:kind==='duo-front'?1.28:kind==='arc'?1.38:1.42;
        const depth=kind==='diamond' ? .84 : kind==='arc' ? .62 : kind==='duo-front' ? .38 : kind==='solo' ? .75 : .05;
        const side=mirror?-1:1;
        const marks=[[0,0,depth*.7],[-space*side,0,-depth*.38],[space*side,0,-depth*.38],
            [space*1.98*side,0,-depth*.9-.06*energy]];
        const order=previous?previous.positions.map((_,i)=>i).sort((a,b)=>Math.abs(previous.positions[a][0])-Math.abs(previous.positions[b][0])||
            (previous.positions[a][0]-previous.positions[b][0])*side):Array.from({length:count},(_,i)=>i);
        const slot=order.indexOf(lead);
        // For the outer wing, advance the adjacent dancer one place.
        // This leaves a single passing lane and avoids circling a stationary body.
        if(slot===3)[order[0],order[2],order[3]]=[order[3],order[0],order[2]];
        else [order[0],order[slot]]=[order[slot],order[0]];
        const positions=Array(count);
        order.forEach((id,i)=>positions[id]=marks[i]);
        const key={positions,visible};
        if(!previous||!Path.crossings(previous,key,gap).length)return {positions};
        // Most exchanges can use a short arc in front and behind the group.
        // Test the entire route, including the stationary dancers between them.
        for(const z of [1.18,1.52,1.85,1.99,2.08])for(const direction of [1,-1]){
            const offsets=positions.map((_,i)=>[0,0,i===lead?direction*z:i===order[Math.min(slot,2)]?-direction*z*(slot===3 ? .6 : 1):0]);
            const path={version:1,offsets};
            if(!Path.crossings(previous,{...key,path},gap+.01).length)return {positions,path};
        }
        return {positions,path:Path.avoid(previous,key,gap)};
    }

    // Half-space inequalities of the perspective frustum. For each envelope
    // corner, move the eye along its viewing axis until both inequalities hold.
    function fit(key,subjects,aspect,calm=false){
        if(!key)return null;
        const target=key.target.slice();
        const yaw=(calm?0:clamp(key.yaw,-24,24))*Math.PI/180;
        const pitch=(calm?10:clamp(key.pitch,6,26))*Math.PI/180;
        const sn=Math.sin(yaw),cs=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
        const right=[cs,0,-sn],up=[-sn*sp,cp,-cs*sp],back=[sn*cp,sp,cs*cp];
        const tanV=Math.tan(key.fov*Math.PI/360)*(1-inset);
        const tanH=tanV*Math.max(.1,aspect);
        let distance=key.distance;
        // Stationary scenery in all four venues is outside the open front
        // half-space. Keep the entire camera trajectory above and in front of it.
        target[1]=Math.max(.35,target[1]);
        distance=Math.max(distance,(4-target[2])/back[2],(1.25-target[1])/back[1]);
        for(const {point,scale=1} of subjects){
            for(const x of [-.99,.99])for(const y of [-.12,3.54])for(const z of [-.52,.52]){
                const v=[point[0]+x*scale-target[0],point[1]+y*scale-target[1],point[2]+z*scale-target[2]];
                const front=dot(v,back);
                distance=Math.max(distance,front+Math.abs(dot(v,right))/tanH,front+Math.abs(dot(v,up))/tanV);
            }
        }
        return {eye:target.map((v,i)=>v+back[i]*distance),target,fov:key.fov*Math.PI/180};
    }
    function bounds(forms,include){
        for(let i=0;i<forms.length;i++){
            const b=forms[i],a=forms[i-1];
            for(let j=0;j<b.positions.length;j++){
                include(b.positions[j],j);
                const offset=b.path?.offsets[j],p=a?.positions[j],q=b.positions[j];
                if(!offset||!p)continue;
                // Exact extrema of the curve, including paths that rise or
                // swing outside both endpoint rectangles, for a stable calm view.
                for(let k=0;k<3;k++){
                    if(!offset[k])continue;
                    const t=.5+(q[k]-p[k])/(8*offset[k]);
                    if(t>0&&t<1)include(Path.at(a,b,j,t),j);
                }
            }
        }
    }

    // The active key keeps its authored lead and visibility. During a swap,
    // a different visible performer may already be nearer the centre line.
    function centre(positions,form){
        let selected=-1,nearest=Infinity;
        for(const [i,p] of positions.entries()){
            if(form?.visible?.[i]===false)continue;
            const x=Math.abs(p[0]);
            if(x<nearest-1e-8||Math.abs(x-nearest)<=1e-8&&i===form?.lead){
                selected=i;nearest=x;
            }
        }
        return selected;
    }

    const api={formation,fit,bounds,gap,centre};
    root.PulseFraming=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
