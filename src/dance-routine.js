/* Auto Show, cycle 1. Original steps in the performer's bind space.
 * A beat occupies 15 VMD frames. The transport selects the beat, while
 * this module only shapes the movement inside the loop. */
(function(root){
    'use strict';
    const S=root.PulseSkeleton||(typeof require==='function'&&require('./skeleton.js'));
    const R=root.PulseRigMap||(typeof require==='function'&&require('./rig-map.js'));
    const zero=[0,0,0],id=[0,0,0,1],pi=Math.PI;
    const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
    const add=(a,b)=>a.map((v,i)=>v+b[i]);
    const sub=(a,b)=>a.map((v,i)=>v-b[i]);
    const scale=(a,w)=>a.map(x=>x*w);
    const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
    const length=a=>Math.hypot(...a);
    const unit=a=>scale(a,1/(length(a)||1));
    const inv=q=>[-q[0],-q[1],-q[2],q[3]];
    const mul=S.multiply,rot=S.rotate;
    const wrap=(v,n)=>v-n*Math.floor(v/n);
    const smooth=x=>x*x*(3-2*x);

    // Time on the performance grid, including a negative canon offset.
    function local(clip,beat){
        const {beats,phase}=clip.danceCycle;
        return .5*wrap(beat+phase,beats);
    }
    function clock(t,cycle,style,energy){
        const triplet=cycle.beats===6,bar=cycle.beats/2;
        const f=t-Math.floor(t);
        // Smoothly place the offbeat at two thirds without a speed jump.
        if(cycle.swing)t-=2/9*Math.sin(pi*f)**2;
        const quiet=style==='pose',amplitude=quiet?.1:.34+.66*energy;
        const bounce=Math.sin(pi*t)**2;
        const sway=Math.cos(2*pi*t/(triplet?6:2));
        const accent=.5+.5*Math.cos(t*2*pi/bar);
        const breath=Math.sin(t*2*pi/cycle.beats);
        const turn=style==='spin'?2*pi*smooth(clamp((t/bar-.5),0,1)):0;
        return {t,bar,amplitude,bounce,sway,accent,breath,turn,quiet,triplet};
    }
    function support(c,style){
        const {amplitude:a,bounce,sway,breath,accent,triplet,quiet,t}=c;
        const shift=scale([-.053*sway,-.025-.055*(1-bounce)*(.7+.3*accent),.014*breath],a);
        const period=triplet?3:1;
        const phase=wrap(t,2*period);
        const f=phase%period,sign=phase<period?1:-1;
        const arc=quiet||f>=1?0:Math.sin(pi*f)**2;
        const power=style==='step'||style==='idol'?1:.59;
        return {shift,lift:sign*arc*power*a};
    }
    function blendSupport(old,next,t){
        // Mix a signed step, not two independent lifted feet. With opposing
        // steps the transfer through double support has zero vertical speed.
        const a=old.lift*(1-t),b=next.lift*t,total=Math.abs(a)+Math.abs(b);
        const lift=total?(a+b)*Math.abs(a+b)/total:0;
        return {shift:add(scale(old.shift,1-t),scale(next.shift,t)),lift};
    }
    function arms(upper,lower,tip,sign){
        if(!upper||!lower||!tip)return null;
        const u=sub(lower.pos,upper.pos),v=sub(tip.pos,lower.pos);
        const a=length(u),b=length(v),span=a+b;
        if(Math.min(a,b)<1e-5)return null;
        // Solve in the space of the shoulder. Keep an outward elbow pole
        // while the hand crosses in front of the chest.
        return (target,basis,crowd)=>{
            const direction=unit(rot(basis,target));
            const dist=clamp(length(target)*span,Math.abs(a-b)+1e-6,span*.987);
            const along=(a*a+dist*dist-b*b)/(2*dist);
            const pole=rot(basis,crowd?[sign*.26,-.9,-.47]:[sign*.92,-.71,-.28]);
            const normal=unit(sub(pole,scale(direction,dot(direction,pole))));
            const elbow=add(scale(direction,along),scale(normal,Math.sqrt(Math.max(0,a*a-along*along))));
            const shoulder=R.between(u,elbow);
            const wrist=sub(scale(direction,dist),elbow);
            const forearm=R.between(v,rot(inv(shoulder),wrist));
            return [shoulder,forearm];
        };
    }
    function hand(c,style,sign,inset,crowd){
        const {t,amplitude:a,bounce,sway,breath,accent,bar}=c;
        const side=.5+.5*sign*Math.cos(t*pi/bar);
        const beat=sign*Math.cos(t*pi),lift=.5+.5*beat;
        let x=.27,y=-.76,z=.42;
        switch(style){
        case 'clap':
            // Close on the beat. Retain the gap between the two palms.
            x=.203-inset+(.41+.25*a)*bounce;
            y=-.2+.085*breath;z=.69-.13*bounce;break;
        case 'wave':
            x=.33+.2*Math.sin(2*pi*t)*side;
            y=-.58+1.24*side;
            z=.49+.13*a*(1-side);break;
        case 'reach':
            x=.37+.13*side;y=-.52+1.23*side;
            z=.66-.42*side;break;
        case 'idol':
            x=.26+.12*sway*sign;y=-.51+.91*lift;
            z=.52+.19*(1-lift);break;
        case 'step':
            x=.23+.095*accent;y=-.76+.18*bounce;
            z=.22+.4*lift;break;
        case 'spin':
            x=.69-.45*(1-Math.cos(c.turn))*.5;
            y=.015+.22*sign*breath;z=.34+.34*accent;break;
        default:
            z=.19+.05*breath;y=-.91;x=.27;
        }
        // A compact group opens the arms toward the audience, keeping
        // side-by-side dancers clear without changing their stage positions.
        if(crowd&&x>.17){z+=.5*(x-.17);x=.17;}
        const strength=style==='clap'?1:.42+.58*a;
        return [sign*x,-.88+strength*(y+.88),.12+strength*(z-.12)];
    }

    // The local cast uses the same reach solver as imported rigs. Put the
    // target at the centre of a palm, 45 cm below each elbow at rest.
    const sleeves=[-1,1].map(side=>arms({pos:zero},{pos:[0,-.45,0]},{pos:[0,-.9,0]},side));
    function vocalist(beat,style,strength,crowd){
        const c=clock(beat,{beats:8},style,strength);
        return sleeves.map((solve,i)=>{
            const sign=i?1:-1;
            const target=hand(c,style,sign,.36/.9,crowd);
            if(style==='clap')target[0]-=sign*(.203-.076/.9)*(1-c.bounce);
            return solve(target,id,crowd);
        });
    }

    function leg(bones,upper,knee,ankle,ik){
        if(!upper||!knee||!ankle)return null;
        const a=sub(knee.pos,upper.pos),b=sub(ankle.pos,knee.pos);
        const span=length(a)+length(b);
        if(Math.min(length(a),length(b))<1e-5)return null;
        const source=ik?.ik;
        const named=i=>bones[i]?.name;
        const match=source?.links.length===2&&named(source.target)===ankle.name&&
            named(source.links[0].bone)===knee.name&&named(source.links[1].bone)===upper.name;
        // Prepare just this limb. No unrelated grant, secondary simulation,
        // external parent or facial controller may run during synthesis.
        const joint=bone=>({name:bone.name,fixedAxis:bone.fixedAxis,localAxes:bone.localAxes});
        const links=match?source.links.map((link,i)=>({...link,bone:1-i})):
            [{bone:1,limited:true,min:[0,0,0],max:[2.68,0,0]},{bone:0}];
        const limb=[joint(upper),{...joint(knee),parent:0},{name:ankle.name,parent:1},
            {name:'goal',pmdType:ik?.pmdType,ik:{target:2,loops:12,limit:Math.PI,links}}];
        const plan=S.compile(limb),reach=sub(ankle.pos,upper.pos);
        return {span,match,solve(shift,foot){
            const goal=add(reach,sub(foot,shift));
            const nodes=[zero,a,b,goal].map(p=>({p,q:id}));
            S.solve(limb,nodes,plan);
            const top=nodes[0].q,lower=nodes[1].q;
            return [top,lower,inv(mul(top,lower))];
        }};
    }
    function prepare(model){
        const bones=model.bones,profile=R.describe(R.profile(model));
        const lookup=new Map(bones.map(b=>[b.name,b]));
        const get=k=>lookup.get(profile.parts.get(k)?.name);
        const basis=profile.basis||id,undo=inv(basis);
        const orient=(x,y,z)=>mul(basis,mul(S.fromEuler([x,y,z]),undo));
        const center=get('center'),origin=get('root'),spine=get('spine'),head=get('head');
        const sides=['left','right'].map((side,i)=>{
            const part=name=>get(side+'.'+name);
            const sign=i?-1:1,arm=part('arm'),elbow=part('forearm'),wrist=part('wrist');
            const hip=part('thigh'),knee=part('shin'),ankle=part('ankle'),goal=part('footIK');
            const swing=arms(arm,elbow,wrist,sign);
            const reach=leg(bones,hip,knee,ankle,goal);
            let inset=.47;
            if(swing&&spine){
                const x=rot(undo,sub(arm.pos,spine.pos))[0];
                const span=length(sub(arm.pos,elbow.pos))+length(sub(elbow.pos,wrist.pos));
                inset=clamp(Math.abs(x)/span,.2,.65);
            }
            return {arm,elbow,wrist,hip,knee,ankle,goal,sign,swing,reach,inset};
        });
        const legs=sides.every(s=>s.reach);
        const stride=legs?Math.min(...sides.map(s=>s.reach.span)):0;
        const pivot=origin&&center?sub(center.pos,origin.pos):zero;
        const articulated=head||spine||legs||sides.some(s=>s.arm||s.wrist);
        return function pose(c,style,crowd,stance=support(c,style)){
            const keys=new Map();
            function key(bone,q,p=zero){
                if(bone)keys.set(bone.name,{pos:p,rot:q});
            }
            const {amplitude:a,t,bounce,sway,bar}=c;
            const variation=Math.sin(t*pi/bar),turn=origin?c.turn:0;
            if(origin&&articulated){
                const yaw=orient(0,turn,0);
                key(origin,yaw,sub(pivot,rot(yaw,pivot)));
            }
            const shift=center&&legs?rot(basis,scale(stance.shift,stride)):zero;
            if(legs)key(center,id,shift);
            key(spine,orient(-.04-.08*a*bounce,.19*a*variation,.085*a*sway));
            key(head,orient(.057*a*Math.cos(2*pi*t),-.22*a*variation,-.08*a*sway));
            for(const s of sides){
                const {sign,reach,swing}=s;
                if(swing){
                    const [upper,lower]=swing(hand(c,style,sign,s.inset,crowd),basis,crowd);
                    key(s.arm,upper);key(s.elbow,lower);
                }else if(s.arm)key(s.arm,orient(-.21*a*bounce,0,sign*.25*a*sway));
                key(s.wrist,orient(.14*a*bounce,sign*.12*variation,
                    sign*a*(style==='wave'?.49:.15)*Math.sin(2*pi*t)));
                if(!legs)continue;
                const amount=Math.max(0,stance.lift*sign);
                const foot=rot(basis,scale([sign*.046,.12,.098],amount*stride));
                const [top,bend,ankle]=reach.solve(shift,foot);
                key(s.hip,top);key(s.knee,bend);key(s.ankle,ankle);
                if(reach.match)key(s.goal,id,foot);
            }
            return keys;
        };
    }
    function bind(model){
        const make=prepare(model),cache=new Map();
        const matchedBones=make(clock(0,{beats:8},'pose',.1),'pose',false).size;
        // Generate only the requested instant during playback. Materialize
        // full editable tracks on inspection or export, never on a beat cut.
        function timing(clip,frame){
            const cycle=clip.danceCycle;
            return clock(wrap(frame/15,cycle.beats),cycle,clip.proceduralStyle,clip.proceduralEnergy);
        }
        function sample(clip,frame,stance){
            return make(timing(clip,frame),clip.proceduralStyle,clip.danceCycle.crowd,stance);
        }
        function tracks(clip){
            const cycle=clip.danceCycle,style=clip.proceduralStyle;
            const energy=clamp(clip.proceduralEnergy??.5,0,1);
            const token=[style,energy,cycle.beats,cycle.swing,cycle.crowd].join(':');
            const previous=cache.get(token);
            if(previous){
                cache.delete(token);cache.set(token,previous);
                return previous;
            }
            const data=new Map(),end=cycle.beats*15;
            for(let frame=0;frame<end;frame++){
                const pose=sample(clip,frame);
                for(const [name,key] of pose){
                    if(!data.has(name))data.set(name,[]);
                    data.get(name).push({frame,...key});
                }
            }
            for(const keys of data.values())keys.push({...keys[0],frame:end});
            if(cache.size>=3)cache.delete(cache.keys().next().value);
            cache.set(token,data);
            return data;
        }
        function bindClip(clip){
            return {
                procedural:true,cycle:clip.danceCycle,_maxFrame:clip.danceCycle.beats*15,
                sampleDance:(frame,stance)=>sample(clip,frame,stance),
                support:frame=>support(timing(clip,frame),clip.proceduralStyle),
                get boneTracks(){return tracks(clip);},
                matchedBones,
                morphTracks:new Map(),cameraTracks:[]
            };
        }
        bindClip.matchedBones=matchedBones;
        return bindClip;
    }
    function exportMotion(model,clip){
        const motion=bind(model)(clip),bones=[];
        if(!motion.matchedBones)throw Error('Aucun os de danse reconnu sur ce modèle.');
        const max=motion._maxFrame;
        // A canon need not start on an integer VMD frame. Bake its phase
        // into the exported keys and close on the identical first pose.
        for(let frame=0;frame<=max;frame++){
            const t=(frame===max?0:frame)+clip.danceCycle.phase*15;
            for(const [name,key] of motion.sampleDance(t))bones.push({frame,name,...key});
        }
        const codec=root.PulseMotionCodec||(typeof require==='function'&&require('./motion-codec.js'));
        let label='Diva Pulse';
        try{if(model.name?.trim()&&codec.sjis(model.name).length<=20)label=model.name;}
        catch{/* A project label can fall back. Bone names must remain exact. */}
        return codec.writeVmd({model:label,bones});
    }
    function facing(profile){
        const basis=profile&&R.describe(profile).basis;
        if(!basis)return 0;
        const [x,,z]=rot(basis,[0,0,1]);
        return Math.hypot(x,z)>.7?Math.atan2(-x,z)*180/pi:0;
    }
    const api={bind,local,exportMotion,blendSupport,facing,vocalist};
    root.PulseDanceRoutine=api;
    if(typeof module!=='undefined')module.exports=api;
})(globalThis);
