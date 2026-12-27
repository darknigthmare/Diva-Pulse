/* ART-01. Three original vocalists. All meshes and prints are generated
 * locally. One unit of scale is the same as in the Auto Show stage rig. */
(function(root){
    'use strict';
    const cast=[
        {id:'solea',name:'SOLÉA',full:'Soleil levant',accent:'#ffd855',light:'#fff5a8',coat:'#ffbd2b',
            ink:'#4e2847',hair:'#321834',streak:'#682b52',brow:'#341531',iris:'#9f5525',
            skin:'#bd7050',blush:'#843242',lip:'#582234'},
        {id:'onde',name:'ONDE',full:'Courant nocturne',accent:'#63d9ff',light:'#b1feeb',coat:'#3262cf',
            ink:'#222245',hair:'#212041',streak:'#5864ba',brow:'#292343',iris:'#069cbd',
            skin:'#ffdec3',blush:'#d77577',lip:'#944254'},
        {id:'corail',name:'CORAIL',full:'Jardin suspendu',accent:'#ff957f',light:'#ffe3a2',coat:'#e45051',
            ink:'#652947',hair:'#b13642',streak:'#ff7751',brow:'#80293a',iris:'#329780',
            skin:'#f6ae86',blush:'#c55b4b',lip:'#933444'}
    ];
    function palette(a,costume){
        const neon=costume==='neon',snow=costume==='snow',noir=costume==='noir';
        const ivory='#fff3d4',gold='#ffd77b',jet='#191931';
        const main=snow?'#e7f6ff':noir?'#302543':neon?'#151d48':a.coat;
        const edge=noir?gold:snow?'#96ceee':neon?a.light:a.accent;
        const dark=snow?'#818ace':noir?jet:a.ink;
        const piping=noir?a.accent:neon?edge:gold;
        const glow=neon?.92:.27;
        return {neon,snow,noir,ivory,gold,jet,main,edge,dark,piping,glow};
    }
    function build(stage,a,costume,slot,{node,add,quatEuler}){
        const art=root.PulsePerformerArt,geometry=root.PulsePerformerGeometry;
        const sun=a.id==='solea',tide=a.id==='onde',bloom=a.id==='corail';
        const {neon,snow,noir,ivory,gold,jet,main,edge,dark,piping,glow}=palette(a,costume);
        const texture=art.fabric(stage,a.id);
        const hinge=(parent,name,p)=>add(parent,node(name,p));
        const shape=(parent,kind,color,p,s=[1,1,1],rot=null,shine=0)=>{
            const m=stage.mesh(parent,kind,color,p,s,shine);
            if(rot)m.q=quatEuler(...rot);
            if(color===a.skin)m.material=1;
            return m;
        };
        const orb=(parent,c,p,size,rot,shine)=>shape(parent,'orb',c,p,size,rot,shine);
        const tube=(parent,c,p,size,rot,shine)=>shape(parent,'tube',c,p,size,rot,shine);
        const section=(parent,name,c,p=[0,0,0],s=[1,1,1],rot,shine)=>
            shape(parent,geometry.mesh(stage,name),c,p,s,rot,shine);
        const piece=(parent,c,p,s,rot,shine)=>shape(parent,'ceramic',c,p,s,rot,shine);
        const rig=node(a.id);
        const body=hinge(rig,'hip',[0,1.33,0]),torso=hinge(body,'torso',[0,.39,0]);
        const head=hinge(torso,'head',[0,.91,.01]);
        const arms=[],legs=[],tails=[],hands=[];
        const face=art.face(stage,a,slot);
        const skull=section(head,'head','#ffffff');
        skull.texture=face.texture;
        skull.material=1;
        // Neck, waist and hand-painted jacket front. The collar is a real
        // rim viewed from below when a hand or shoulder casts a shadow.
        tube(torso,a.skin,[0,.582,.012],[.183,.272,.18]);
        section(torso,'tunic',tide?dark:ivory);
        section(body,'yoke',sun?ivory:dark);
        if(!bloom){
            tube(body,dark,[0,.095,0],[.623,.087,.416]);
            tube(body,edge,[0,.109,0],[.63,.023,.421],null,.18);
            piece(body,piping,[0,.091,.207],[.116,.069,.021],null,.21);
            section(torso,'jacket',main).texture=texture;
            tube(torso,dark,[0,-.167,0],[.594,.082,.449]);
            tube(torso,edge,[0,-.163,0],[.6,.02,.457],null,glow);
            // Contrasting lapels and a polished zipper.
            for(const side of [-1,1]){
                section(torso,'leaf',sun?ivory:dark,[side*.105,.395,.189],
                    [.128,.38,.081],[-.36,side*.26,-side*.61]);
            }
            tube(torso,piping,[0,.105,.27],[.018,.348,.017],[-.122,0,0],glow);
            piece(torso,piping,[0,.22,.286],[.032,.059,.02],null,.16);
            tube(torso,main,[0,.529,0],[.392,.121,.348]);
            tube(torso,edge,[0,.582,0],[.398,.024,.357],null,glow);
        }else{
            section(body,'skirt',main).texture=texture;
            tube(body,dark,[0,.138,0],[.572,.11,.41]);
            tube(body,edge,[0,.149,0],[.579,.032,.417],null,.12);
            for(const side of [-1,1]){
                section(torso,'leaf',main,[side*.15,.374,.179],[.195,.372,.102],
                    [-.47,side*.28,-side*.68]).texture=texture;
                piece(torso,main,[side*.216,.009,.101],[.064,.481,.106],
                    [.02,side*.45,-side*.21]);
            }
            for(let i=0;i<3;i++)orb(torso,piping,[0,.14-i*.089,.203-i*.019],[.037,.04,.034],null,.24);
            tube(torso,dark,[0,.558,.009],[.217,.071,.213]);
        }
        // A jewel and an articulated headset are shared stage equipment.
        const clasp=hinge(torso,'broche',[0,bloom?.453:.35,bloom?.199:.258]);
        piece(clasp,dark,[0,0,0],[.116,.116,.031],[0,0,Math.PI/4]);
        piece(clasp,edge,[0,0,.023],[.074,.074,.027],[0,0,Math.PI/4],glow);
        for(const side of [-1,1]){
            orb(head,a.skin,[side*.276,-.035,-.003],[.094,.157,.082]);
            orb(head,dark,[side*.302,-.026,.018],[.073,.112,.082]);
            orb(head,edge,[side*.332,-.02,.028],[.023,.066,.059],null,.4);
            const jewel=hinge(head,'pendentif',[side*.302,-.091,.028]);
            tails.push(jewel);
            if(sun){
                shape(jewel,'halo-low',gold,[0,-.081,0],[.07,.32,.088],[Math.PI/2,side*.25,-.11],.27);
                orb(jewel,ivory,[0,-.156,0],[.037,.044,.032]);
            }else{
                tube(jewel,gold,[0,-.052,0],[.01,.108,.01]);
                piece(jewel,edge,[0,-.112,0],[.046,.048,.045],[.1,0,.79],.33);
            }
        }
        // All three segments share endpoints in head space. A local +Y
        // cylinder rotates onto the exact chord from the earpiece to the mic.
        const boom=[[-.303,-.034,.041],[-.322,-.11,.151],[-.214,-.155,.257],[-.094,-.141,.288]];
        for(let i=1;i<boom.length;i++){
            const start=boom[i-1],end=boom[i];
            const [dx,dy,dz]=end.map((v,k)=>v-start[k]);
            const len=Math.hypot(dx,dy,dz),norm=Math.hypot(dz,dx,len+dy);
            const stem=tube(head,jet,start.map((v,k)=>(v+end[k])*.5),[.012,len+.005,.012]);
            stem.q=[dz/norm,0,-dx/norm,(len+dy)/norm];
        }
        orb(head,jet,boom.at(-1),[.063,.033,.036]);
        orb(head,edge,[-.087,-.141,.304],[.015,.014,.011],null,.65);

        const hair=a.hair;
        orb(head,hair,[0,.155,-.065],[.657,.514,.603]);
        orb(head,hair,[0,.077,-.192],[.589,.649,.322]);
        if(sun){
            // A sculpted asymmetric crown of coils with a radiant brass comb.
            const bun=hinge(head,'chignon',[.184,.372,-.154]);
            tube(bun,gold,[0,.013,0],[.346,.115,.39],[.11,0,-.29],.27);
            orb(bun,hair,[.039,.122,0],[.524,.413,.531]);
            for(let i=0;i<10;i++){
                const turn=i*Math.PI/5;
                const c=i%4===0?a.streak:hair;
                orb(bun,c,[.042+.192*Math.sin(turn),.133+.054*Math.sin(turn*3),.181*Math.cos(turn)],
                    [.19,.249,.225],[turn*.18,turn,turn*.11]);
            }
            for(let i=0;i<12;i++){
                const t=i*.38-.38;
                orb(head,i%5===1?a.streak:hair,[.3*Math.sin(t),.212+.048*Math.sin(t),.227*Math.cos(t)-.049],
                    [.183,.26,.191],[0,t,-.24]);
            }
            for(let i=0;i<5;i++){
                const q=.55+i*.243;
                piece(head,gold,[-.296*Math.sin(q),.193+.227*Math.cos(q),.168],[.036,.194,.042],
                    [0,0,q],.2);
                orb(head,edge,[-.369*Math.sin(q),.193+.29*Math.cos(q),.168],[.065,.071,.061],null,.27);
            }
            section(head,'curl',hair,[.137,.22,.247],[.39,.356,.249],[.3,.27,-.82]);
            section(head,'curl',hair,[.268,.038,.103],[.21,.405,.218],[-.19,.39,.188]);
        }else if(tide){
            // A graduated side part and a wave-shaped streak, with no mirrored tail.
            for(let i=0;i<6;i++){
                const v=i/5;
                section(head,'curl',i===2?a.streak:hair,[-.219+v*.39,.164+.06*v,.167+Math.sin(v*Math.PI)*.07],
                    [.377,.517-.109*v,.268],[.43-v*.2,.2,-.63-.15*v]);
            }
            for(let i=0;i<4;i++){
                section(head,'curl',hair,[.266,.184-i*.065,-.1],[.273,.451,.49],
                    [-.9,.7,-.15]);
            }
            for(let i=0;i<2;i++)piece(head,i?ivory:edge,[.265,.122+.051*i,.167],
                [.125,.021,.022],[0,.91,.17],glow);
            const scarf=hinge(torso,'écharpe',[-.191,.481,-.131]);
            tails.push(scarf);
            section(scarf,'curl',edge,[-.123,-.297,-.165],[.431,.884,.19],[.367,.05,-.435]);
            section(scarf,'curl',main,[-.078,-.196,-.125],[.414,.616,.204],[.29,.5,-.156]);
            tube(torso,edge,[0,.574,0],[.423,.099,.399],[.044,0,-.144],.128);
        }else{
            // A copper bob and five petals attached at the temple.
            orb(head,hair,[0,-.047,-.174],[.688,.716,.469]);
            for(let i=-1;i<=1;i+=2){
                for(let j=0;j<4;j++){
                    const angle=j*.491;
                    section(head,'curl',j===1?a.streak:hair,
                        [i*(.288-.013*j),-.05,.083-.097*j],
                        [.27,.663-j*.028,.34],[.11,i*angle,i*.06]);
                }
            }
            for(let i=-2;i<=2;i++){
                section(head,'leaf',i===2?a.streak:hair,[.084*i,.226,.221-.022*i*i],
                    [.144,.268+.045*Math.abs(i),.173],[-.34,i*.19,-.22-i*.02]);
            }
            for(let i=0;i<5;i++){
                const t=i*Math.PI*.4;
                section(head,'leaf',i%2?edge:ivory,[.252+.066*Math.sin(t),.229+.066*Math.cos(t),.156],
                    [.076,.144,.103],[0,.34,-t],.12);
            }
            orb(head,gold,[.252,.229,.199],[.071,.068,.07],null,.24);
        }
        for(const side of [-1,1]){
            const arm=hinge(torso,'arm',[side*.36,.43,0]);
            arms.push(arm);
            tube(arm,a.skin,[0,-.253,0],[.151,.411,.152]);
            orb(arm,main,[0,0,0],[.217,.193,.231]);
            section(arm,'sleeve',main,[0,0,0],bloom?[1.06,.53,1.08]:[.83,.99,.87]).texture=texture;
            tube(arm,dark,[0,bloom?-.2:-.375,0],bloom?[.244,.053,.224]:[.255,.065,.247]);
            tube(arm,edge,[0,bloom?-.214:-.377,0],bloom?[.248,.021,.229]:[.26,.025,.253],null,glow);
            const elbow=arm.elbow=hinge(arm,'elbow',[0,-.45,0]);
            const glove=noir||tide;
            orb(elbow,a.skin,[0,0,0],[.162,.166,.155]);
            section(elbow,'forearm',glove?dark:a.skin);
            for(let j=0;j<(sun?3:1);j++){
                tube(elbow,j===1?ivory:j===2?dark:edge,[0,-.315+j*.036,0],
                    [.151+j*.008,.026,.162+j*.008],null,j?.04:glow);
            }
            const hand=hinge(elbow,'main',[0,-.364,0]);
            hands.push(hand);
            const palm=glove?dark:a.skin;
            piece(hand,palm,[0,-.054,0],[.097,.143,.138],[0,0,side*.074]);
            orb(hand,palm,[-side*.038,-.079,.057],[.068,.119,.052],[-.47,0,-.11*side]);
            for(let j=0;j<4;j++){
                const length=[.091,.108,.103,.08][j];
                piece(hand,palm,[-.008*side,-.11-length*.23,.051-j*.034],
                    [.049,length,.032],[.019*(j-2),0,-side*.293]);
            }
            if(glove)piece(hand,edge,[side*.05,-.049,0],[.012,.045,.045],[.78,0,0],.28);
            const hip=hinge(body,'leg',[side*.154,-.1,0]);
            legs.push(hip);
            const pants=sun?ivory:dark;
            section(hip,'thigh',pants);
            if(!bloom){
                const seam=piece(hip,edge,[side*.127,-.289,.022],[.028,.511,.047],[0,0,-side*.062],glow*.52);
                seam.name='galon';
            }
            const knee=hip.knee=hinge(hip,'knee',[0,-.6,0]);
            orb(knee,pants,[0,0,0],[.184,.198,.182]);
            if(!sun)section(knee,'shin',pants);
            section(knee,sun?'trouser':'boot',sun?pants:bloom?ivory:main).texture=texture;
            if(!sun)tube(knee,edge,[0,-.072,-.009],[.24,.037,.27],null,.28);
            else tube(knee,dark,[0,-.5,.015],[.329,.05,.38]);
            tube(knee,dark,[0,-.467,0],[.213,.185,.236]);
            const shoe=knee.shoe=piece(knee,dark,[0,-.57,.08],[.235,.152,.398]);
            // Sole, toe and ankle rotate together about the foot's contact.
            piece(shoe,ivory,[0,-.34,0],[1.04,.32,1.03]);
            piece(shoe,edge,[0,-.16,.003],[1.041,.067,1.034],null,glow);
            piece(shoe,sun?main:ivory,[0,.06,.264],[.975,.698,.46],[.115,0,0]);
            for(let j=0;j<3;j++){
                piece(shoe,edge,[0,.45-j*.023,.119+j*.083],
                    [.697,.101,.038],null,.19);
            }
        }
        if(snow){
            for(let j=0;j<11;j++){
                const v=j*Math.PI*2/11;
                orb(torso,ivory,[.21*Math.sin(v),.51,.151*Math.cos(v)],[.214,.172,.177]);
            }
        }else if(noir){
            piece(torso,gold,[.202,.338,.18],[.117,.021,.055],[0,.43,.12],.27);
            for(let i=0;i<3;i++)orb(torso,gold,[.19-i*.024,.273-i*.067,.228+i*.013],[.032,.04,.034],null,.24);
        }else if(neon){
            for(const arm of arms){
                for(const y of [-.097,-.152])tube(arm,edge,[0,y,0],[.314,.025,.33],null,.81);
            }
        }
        rig.parts={body,torso,head,arms,legs,hands,tails,face,eyes:[]};
        rig.avatar=a;
        return rig;
    }
    function animate(r,pose,time,slot,quaternion){
        const {face,hands}=r.parts;
        root.PulsePerformerArt.expression(face,pose);
        hands.forEach((hand,i)=>{
            const bend=.09+.063*Math.sin(time*2.7+i*Math.PI+slot);
            hand.q=quaternion(-bend,.05*(i?1:-1),bend*(i?1:-1));
        });
    }
    function expression(stage,time,slot,lead,show,reduceMotion){
        const pose=root.PulseFace?.expression(stage.faceTrack,time,{
            slot,lead,show,seed:stage.autoShowPlan?.seed,reduceMotion
        })||{};
        if(!reduceMotion && time>=0 && !stage.faceTrack && !show){
            const phase=(time+slot*.733)%3.73;
            pose.blink=Math.max(0,1-Math.abs(phase-3.23)/.116);
            pose.smile=.34;
        }
        return pose;
    }
    const api={cast,build,animate,palette,expression};
    root.PulsePerformers=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
