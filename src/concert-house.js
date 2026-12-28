/* Seeded scenery and audience cues. Time and scoring remain owned by the rhythm engine. */
(function(root){
    'use strict';
    const LOOKS=Object.freeze({
        local:{name:'Palette du décor',key:null,gain:1,tempo:1,aim:0},
        lagune:{name:'Lagune',a:'#47f4da',b:'#71aaff',key:[.80,.96,1],gain:1.04,tempo:.5,aim:.08},
        braise:{name:'Braise',a:'#ffb660',b:'#ff516b',key:[1,.8,.69],gain:1.12,tempo:1,aim:-.06},
        aurore:{name:'Aurore',a:'#b094fc',b:'#79ffb6',key:[.91,.83,1],gain:1.08,tempo:.75,aim:.18}
    });
    function normalize(value){
        const {look,crowd,seed,props}=value||{};
        return {
            look:typeof look==='string'&&Object.hasOwn(LOOKS,look)?look:'local',
            crowd:['off','small','full'].includes(crowd)?crowd:'full',
            seed:Number.isSafeInteger(seed)&&seed>=0&&seed<=999999?seed:37,
            props:props!==false
        };
    }
    function random(seed){
        let s=seed>>>0;
        return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
    }
    const hypot=Math.hypot;
    function clear(point,obstacles,margin=.08){
        return obstacles.every(o=>hypot(point.x-o.x,point.z-o.z)>=point.r+o.r+margin);
    }
    // A sightline is a finite segment. Objects behind the subject cannot hide them.
    function inSightline(o,eye,actor){
        const dx=actor[0]-eye[0],dz=actor[2]-eye[2],d2=dx*dx+dz*dz;
        const t=Math.max(0,Math.min(1,((o.x-eye[0])*dx+(o.z-eye[2])*dz)/Math.max(d2,.00001)));
        if(t===1)return false;
        // A ray to the chest alone lets a foreground lamp mask the feet.
        // Project both ends of the vertical silhouette onto the obstacle.
        // A point target (no half height) still has the old sightline.
        const half=actor[3]||0;
        const radius=o.r+.4*t;
        const distance=hypot(eye[0]+t*dx-o.x,eye[2]+t*dz-o.z);
        if(distance>=radius)return false;
        const depth=half?Math.sqrt((radius*radius-distance*distance)/Math.max(d2,.00001)):0;
        const bottom=actor[1]-half-eye[1],top=actor[1]+half-eye[1];
        const from=Math.max(0,t-depth),to=Math.min(1,t+depth);
        return eye[1]+bottom*(bottom<0?to:from)<o.h+.22&&eye[1]+top*(top<0?from:to)>-.5;
    }
    function visible(o,eye,actors){
        if(hypot(eye[0]-o.x,eye[2]-o.z)<o.r+.75&&eye[1]<o.h+.9)return false;
        return actors.every(a=>hypot(a[0]-o.x,a[2]-o.z)>o.r+.65&&
            !inSightline(o,eye,a));
    }
    // Conservative projection of the bounding cylinder on the six clip planes.
    function inFrame(o,m){
        if(!m)return true;
        const cy=(o.h-.28)*.5,hy=(o.h+.28)*.5;
        for(let i=0;i<3;i++)for(let k=-1;k<=1;k+=2){
            const x=m[3]+k*m[i],y=m[7]+k*m[4+i],z=m[11]+k*m[8+i];
            const delta=x*o.x+y*cy+z*o.z+m[15]+k*m[12+i];
            if(delta+Math.abs(y)*hy+hypot(x,z)*(o.r+.14)<0)return false;
        }
        return true;
    }
    function placement(stage,config,extra=[]){
        const {seed,props,crowd}=normalize(config),positions=[],guests=[];
        const rand=random(seed^0x51ac7e);
        const fixed=[...extra,{x:0,z:0,r:3.18}];
        for(const side of [-1,1]){
            if(stage==='sakura')fixed.push({x:side*3.8,z:-1.5,r:1.65},{x:side*2.65,z:1.3,r:.37});
            if(stage==='arena')fixed.push({x:side*4.25,z:-1,r:.57});
            for(let i=0;i<3;i++)fixed.push({x:side*(3+i*.7),z:-3,r:.32});
        }
        // Keep a central disc, the aisle, the upstage wall and each drop clear.
        if(props)for(const side of [-1,1]){
            let remaining=4;
            for(let attempt=0;attempt<48&&remaining;attempt++){
                const o={x:side*(3.74+rand()*2.36),z:-2.42+rand()*4.88,
                    r:.33,h:1.05+rand()*1.8,side,index:positions.length,phase:rand()*Math.PI*2};
                if(!clear(o,fixed)||!clear(o,positions,.42))continue;
                positions.push(o);remaining--;
            }
        }
        if(crowd!=='off'){
            const seating=random(seed^0xb23b73);
            const seat=(x,z,row,side)=>{
                const o={x,z,row,side,r:.32,h:1.5+.18*row};
                if(!clear(o,fixed)||!clear(o,positions)||!clear(o,guests,.015))return;
                const wave=seating();
                guests.push({...o,phase:seating(),shade:seating(),hand:seating()>.5?1:-1,
                    wave,size:.86+.2*seating(),alternate:seating()>.62});
            };
            for(let row=0;row<(crowd==='small'?1:3);row++){
                for(let i=-7;i<=7;i++){
                    if(!i)continue;
                    seat(i*.73+(row%2)*.24,3.8+row*.76-.012*i*i,row,0);
                }
                for(const side of [-1,1])for(let i=0;i<6;i++)
                    seat(side*(4.88+row*.74),2.86-i*.73,row,side);
            }
        }
        return {stage,fixed,positions,guests};
    }
    function response(log,time,combo=0){
        if(!Array.isArray(log)||!Number.isFinite(time))return 0;
        let level=0;
        for(let i=log.length-1;i>=0&&i>=log.length-32;i--){
            const cue=log[i],age=time-cue.time;
            if(age<0||age>1.3||!Number.isFinite(age))continue;
            if(cue.rating!=='COOL'&&cue.rating!=='FINE')continue;
            const attack=Math.min(1,age/.085);
            level+=attack*(1-age/1.3)**2*(cue.rating==='COOL'?.61:.42);
        }
        return Math.min(1,level*(1+Math.min(50,Math.max(0,combo))*.012));
    }
    function cue(o,beat,energy,cheer,look,calm=false){
        const {tempo}=LOOKS[look]||LOOKS.local;
        const b=calm?0:beat;
        const phase=b*Math.PI+o.phase*.35;
        const pulse=calm?.26:.5+.5*Math.cos(b*Math.PI*2);
        // Travel over four beats from stage left to stage right.
        const wave=.5+.5*Math.cos(Math.PI*.5*(b-o.x*.31-o.row*.45));
        const strength=calm?.25:Math.min(1,.15+.42*energy+.64*cheer);
        const swing=calm?0:Math.sin(phase*tempo+o.wave*.72)*(.11+.29*strength);
        const lift=calm?0:Math.max(0,Math.sin(phase-.65))**2*strength;
        return {
            lean:swing*.32,lift,arm:.56+swing+.38*wave+.33*strength,
            flash:Math.min(2.7,.32+strength*(.45+wave+1.25*pulse)),
            blend:Math.min(1,wave*.68+(o.alternate?.3:0))
        };
    }
    function colour(n,a,b,k){
        for(let i=0;i<3;i++)n.color[i]=a[i]+(b[i]-a[i])*k;
    }
    function create(stage,preset,{node,add,quatEuler,rgb}){
        const config=normalize(stage.venue),look=LOOKS[config.look];
        const floor=placement(stage.stageId,config);
        const a=look.a||preset.a,b=look.b||preset.b,ca=rgb(a),cb=rgb(b);
        const paint=[];
        const original=[rgb(preset.a),rgb(preset.b)];
        function find(n){
            if(n.color)for(let i=0;i<2;i++){
                if(original[i].every((v,k)=>n.color[k]===v)){
                    paint.push({n,old:original[i],next:i?cb:ca});break;
                }
            }
            n.children.forEach(find);
        }
        if(look.key)find(stage.environment);
        const group=(parent,name,p)=>{
            const child=add(parent,node(name,p));
            child.skipWhenHidden=true;
            return child;
        };
        const root=group(stage.concertFX,'auditorium');
        const mesh=stage.mesh.bind(stage);
        // The wings are outside the dance deck, behind the upstage wall.
        const wings=[];
        if(stage.stageId==='arena'&&config.props)for(const side of [-1,1]){
            for(let col=0;col<4;col++){
                const x=side*(5.78+1.26*col),h=5.8-.54*col,z=-5.4+.22*col;
                const wing=group(root,'portique',[x,0,z]);
                mesh(wing,'box','#102036',[0,h*.5,0],[1.14,h,.2]);
                const edge=mesh(wing,'box',a,[-side*.48,h*.5,.135],[.03,h,.045],.38);
                const bars=[];
                for(let i=0;i<8;i++){
                    const bulb=mesh(wing,'box',i%2?a:b,[0,h*(i+1)/9,.131],[.71,.045,.03],.35);
                    bulb.q=quatEuler(0,0,side*.18);
                    bars.push(bulb);
                }
                wings.push({o:{x,z,r:.72,h},wing,bars,edge,col});
            }
        }
        const guests=floor.guests.map(o=>{
            const jacket=['#142033','#22283f','#293045','#17213a','#221d34'][Math.floor(o.shade*5)];
            const hair=['#0f1629','#17263b','#282235'][Math.floor(o.phase*3)];
            const body=group(root,'spectateur',[o.x,-.14+.16*o.row,o.z]);
            body.q=quatEuler(0,Math.atan2(-o.x,-o.z),0);
            body.s=[o.size,o.size,o.size];
            if(look.key){
                // Connect the audience to the stepped deck even from behind the stage.
                const rise=.16*o.row/o.size;
                mesh(body,'box','#101526',[0,-rise*.5,0],[.5,.32+rise,.49]);
                mesh(body,'box',o.alternate?b:a,[0,.111,.24],[.31,.021,.023],.28);
            }
            const spine=group(body,'buste',[0,.12,0]);
            mesh(spine,'pebble',jacket,[0,.24,0],[.44,.72,.3]);
            mesh(spine,'pebble',hair,[0,.63,0],[.277,.335,.28]);
            const arms=[];
            for(const side of [-1,1]){
                const raised=side===o.hand;
                const arm=group(spine,'épaule',[side*.164,.42,0]);
                mesh(arm,'rod',jacket,[0,.127,0],[.119,.28,.119]);
                const elbow=group(arm,'coude',[0,.25,0]);
                mesh(elbow,'rod','#41425b',[0,.118,0],[.08,.245,.08]);
                const cuff=mesh(elbow,'rod',raised?a:b,[0,.212,0],[.109,.064,.109],.72);
                mesh(elbow,'pebble','#70627a',[0,.267,0],[.099,.119,.1]);
                const stick=raised&&o.shade>.31?mesh(elbow,'rod',b,[0,.42,0],[.049,.32,.049],.8):null;
                arms.push({arm,elbow,raised,cuff,stick,side});
            }
            return {body,spine,arms,o};
        });
        const props=floor.positions.map(o=>{
            const base=group(root,'borne de scène',[o.x,0,o.z]);
            mesh(base,'box','#111d32',[0,.105,0],[.44,.25,.44]);
            mesh(base,'rod','#344761',[0,o.h*.43,0],[.115,o.h*.85,.115]);
            const bulbs=[];
            if(config.look==='braise'){
                for(let i=0;i<4;i++)bulbs.push(mesh(base,'pebble',i%2?a:b,[0,o.h-.19*i,0],[.158,.158,.158],.68));
            }else if(config.look==='aurore'){
                const gem=mesh(base,'box',a,[0,o.h,0],[.22,.31,.22],.62);
                gem.q=quatEuler(.78,.32,.78);
                bulbs.push(gem);
                bulbs.push(mesh(base,'box',b,[0,o.h-.38,0],[.09,.34,.09],.65));
            }else{
                for(let i=0;i<3;i++)
                    bulbs.push(mesh(base,'rod',i%2?b:a,[0,o.h-.084*i,0],[.38-i*.058,.031,.38-i*.058],.62));
            }
            return {base,o,bulbs};
        });
        stage.prepareInstances(stage.environment);
        let lit=false;
        function activate(on){
            root.hidden=!on;
            if(lit===on)return;
            lit=on;
            for(const entry of paint){
                const values=on?entry.next:entry.old;
                for(let k=0;k<3;k++)entry.n.color[k]=values[k];
            }
            for(const part of stage.classicAudience)part.hidden=on;
        }
        function animate(beat,energy,cheer,actors,level,compact,vp){
            const calm=stage.reduceMotion;
            if(calm){cheer=0;energy=.4}
            const tier=level?0:compact?1:2;
            const eye=stage.eye;
            const update=o=>inFrame(o,vp)&&visible(o,eye,actors);
            const phase=calm?0:beat*Math.PI*look.tempo*.5;
            for(const {o,wing,bars,edge,col} of wings){
                wing.hidden=level||!update(o);
                if(wing.hidden)continue;
                const h=3+Math.sin(phase+col*.57)*2+energy*2+cheer;
                for(let i=0;i<bars.length;i++){
                    const k=Math.max(0,Math.min(1,h-i));
                    bars[i].glow=.03+k*.52;
                    bars[i].s[0]=.13+.59*k;
                }
                edge.glow=.2+.5*cheer;
            }
            let visibleGuests=0,visibleProps=0,brightness=0;
            for(const {body,spine,arms,o} of guests){
                body.hidden=o.row>tier||!update(o);
                if(body.hidden)continue;
                const c=cue(o,beat,energy,cheer,config.look,calm);
                spine.q=quatEuler(.04,0,c.lean);
                spine.p[1]=.12+.128*c.lift;
                for(const {arm,elbow,raised,cuff,stick,side} of arms){
                    const angle=raised?.9-.63*c.arm:1.55-.48*c.arm;
                    arm.q=quatEuler(.09,0,-side*angle);
                    elbow.q=quatEuler(.21+.21*c.lift,0,side*(raised?.17:.68));
                    const k=raised?c.blend:1-c.blend;
                    colour(cuff,ca,cb,k);cuff.glow=c.flash;
                    if(stick){colour(stick,ca,cb,k);stick.glow=c.flash*.84}
                }
                brightness+=c.flash;
                visibleGuests++;
            }
            for(const {base,o,bulbs} of props){
                base.hidden=!update(o);
                if(base.hidden)continue;
                visibleProps++;
                for(let i=0;i<bulbs.length;i++){
                    const phase=(calm?0:beat)*Math.PI*look.tempo+o.phase+i*.68;
                    const x=.5+.5*Math.sin(phase);
                    colour(bulbs[i],ca,cb,x);
                    bulbs[i].glow=calm?.55:.35+.4*x+cheer*.46;
                }
            }
            return {look:config.look,seed:config.seed,guests:visibleGuests,props:visibleProps,
                glow:brightness/Math.max(1,visibleGuests),cheer:calm?0:cheer};
        }
        return {activate,animate,guests,props,look,tint:ca};
    }
    const api={LOOKS,normalize,clear,inSightline,inFrame,visible,placement,response,cue,create};
    root.PulseHouse=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof globalThis==='undefined'?window:globalThis);
