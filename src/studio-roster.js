/* The full V37 studio retains the original silhouettes from the supplied
 * project. The separate Créations package omits this entire module. */
(function(root){
    'use strict';
    const AVATARS = [{ id: 'miku', name: 'MIKU', full: 'Hatsune Miku', hair: '#42dbcd', accent: '#29e5d1', style: 'twintails', outfit: 'skirt', skin: '#ffe5d4' }, { id: 'rin', name: 'RIN', full: 'Kagamine Rin', hair: '#ffd76b', accent: '#ffbc40', style: 'bow', outfit: 'shorts', skin: '#ffe7d7' }, { id: 'len', name: 'LEN', full: 'Kagamine Len', hair: '#ffe079', accent: '#ffce50', style: 'spikes', outfit: 'shorts', skin: '#ffe4ce' }, { id: 'luka', name: 'LUKA', full: 'Megurine Luka', hair: '#f2a6cf', accent: '#ed92ca', style: 'long', outfit: 'dress', skin: '#ffe5db' }, { id: 'kaito', name: 'KAITO', full: 'KAITO', hair: '#508ee5', accent: '#51a5ff', style: 'short', outfit: 'coat', skin: '#ffe6d2' }, { id: 'meiko', name: 'MEIKO', full: 'MEIKO', hair: '#874d46', accent: '#f36f80', style: 'bob', outfit: 'skirt', skin: '#ffe1c9' }];
    function rigLegacy(stage,id,costume,{node,add,quatEuler}){
        let a = AVATARS.find(a => a.id === id) || AVATARS[0], r = node(id), skin = a.skin, hair = a.hair, accent = a.accent, dark = costume === 'snow' ? '#f4f4ff' : costume === 'noir' ? '#17151f' : '#252839', cloth = costume === 'neon' ? '#253247' : costume === 'snow' ? '#f0f3ff' : costume === 'noir' ? '#30263c' : a.id === 'meiko' ? '#bb4259' : a.id === 'kaito' ? '#eff2ff' : '#c8d2e2';
        let body = add(r, node('hip', [0, 1.33, 0])), torso = add(body, node('torso', [0, .39, 0]));
        const m = (par, k, c, p, s, g = 0) => {
            const part = stage.mesh(par, k, c, p, s, g);
            if (c === skin) part.material = 1;
            return part;
        };
        m(torso, 'sphere', cloth, [0, .14, 0], [.65, .94, .38]);
        m(body, 'sphere', dark, [0, -.015, 0], [.64, .35, .37]);
        m(torso, 'cylinder', skin, [0, .67, 0], [.16, .25, .16]);
        let head = add(torso, node('head', [0, .91, .01]));
        m(head, 'sphere', skin, [0, 0, .02], [.56, .66, .52]);
        m(head, 'sphere', hair, [0, .105, -.055], [.61, .58, .53]);
        const eyes = [];
        for (const side of [-1, 1]) {
            m(head, 'sphere', skin, [side * .279, -.01, 0], [.08, .14, .07]);
            const white=m(head, 'sphere', '#fffaff', [side * .113, .005, .246], [.155, .135, .045]);
            const iris=m(head, 'sphere', a.accent, [side * .108, .004, .271], [.071, .107, .023]);
            const pupil=m(head, 'sphere', '#142438', [side * .109, .01, .284], [.032, .079, .012]);
            const glint=m(head, 'sphere', '#ffffff', [side * .094, .038, .293], [.023, .028, .008]);
            let lash = m(head, 'sphere', '#403142', [side * .115, .067, .261], [.175, .028, .025]);
            lash.q = quatEuler(0, 0, -side * .08);
            const cheek=m(head, 'sphere', '#f9a2ad', [side * .18, -.097, .236], [.091, .025, .015]);
            eyes.push({white,iris,pupil,glint,lash,cheek,side});
        }
        m(head, 'sphere', '#ffeede', [0, -.06, .286], [.038, .045, .037]);
        const mouth=m(head, 'sphere', '#965965', [0, -.14, .259], [.081, .014, .012]);
        for (let i = 0; i < 7; i++) {
            let fringe = m(head, 'cone', hair, [(i - 3) * .068, .139, .22], [.16, .34 + (i % 3) * .04, .115]);
            fringe.q = quatEuler(0, 0, Math.PI + (i - 3) * .06);
        }
        for (const side of [-1, 1]) {
            m(head, 'box', dark, [side * .309, .05, -.005], [.085, .18, .19]);
            m(head, 'box', accent, [side * .354, .051, .015], [.018, .12, .105], .5);
        }
        m(head, 'cylinder', dark, [-.237, -.083, .196], [.026, .22, .026]).q = quatEuler(.6, 0, -.95);
        m(head, 'sphere', dark, [-.13, -.137, .294], [.065, .04, .04]);
        const tails = [];
        if (a.style === 'twintails' || a.style === 'long') {
            for (const side of [-1, 1]) {
                let t = add(head, node('hair-tail', [side * (a.style === 'long' ? .20 : .30), .16, -.10]));
                tails.push(t);
                m(t, 'box', accent, [0, 0, 0], [.13, .13, .16], .2);
                for (let i = 0; i < 3; i++) {
                    let seg = add(t, node('hair-segment', [side * .065, -.31, -.04]));
                    m(seg, 'sphere', hair, [0, -.21, 0], [.24 - i * .03, .79 - i * .07, .21]);
                    t = seg;
                }
            }
        }
        if (['bob', 'short', 'spikes', 'bow'].includes(a.style)) {
            for (const side of [-1, 1]) {
                m(head, 'sphere', hair, [side * .22, -.04, -.1], [.21, a.style === 'bob' ? .53 : .32, .39]);
            }
            if (a.style === 'spikes')
                for (let i = 0; i < 6; i++) {
                    let n = m(head, 'cone', hair, [(i - 2.5) * .09, .37, -.04], [.17, .4, .16]);
                    n.q = quatEuler(0, 0, (2.5 - i) * .2);
                }
            if (a.style === 'bow') {
                for (const side of [-1, 1]) {
                    let n = m(head, 'sphere', '#faf7ef', [side * .14, .42, .04], [.34, .17, .15]);
                    n.q = quatEuler(0, 0, side * .50);
                }
                m(head, 'sphere', '#ffffff', [0, .4, .055], [.11, .14, .12]);
            }
        }
        if (a.outfit === 'skirt' || a.outfit === 'dress' || costume === 'snow') {
            let skirt = m(body, 'cone', dark, [0, -.16, 0], [.97, a.outfit === 'dress' ? .65 : .43, .70]);
            skirt.q = quatEuler(0, 0, 0);
            m(body, 'cylinder', accent, [0, -.36, 0], [.97, .035, .70], .25);
        }
        if (a.outfit === 'coat') {
            for (const side of [-1, 1])
                m(body, 'box', cloth, [side * .23, -.34, -.1], [.27, .9, .22]);
            m(torso, 'box', accent, [0, .58, .215], [.6, .14, .08]);
            m(torso, 'box', accent, [-.25, .16, .237], [.15, .76, .04]);
        }
        if (a.outfit !== 'coat') {
            m(torso, 'cone', accent, [0, .26, .222], [.13, .52, .03], costume === 'neon' ? .5 : 0).q = quatEuler(Math.PI, 0, 0);
            m(torso, 'box', accent, [0, -.27, .02], [.65, .065, .40], .25);
        }
        const arms = [], legs = [];
        for (const side of [-1, 1]) {
            let shoulder = add(torso, node('arm', [side * .36, .43, 0]));
            arms.push(shoulder);
            m(shoulder, 'sphere', cloth, [0, -.06, 0], [.25, .29, .29]);
            m(shoulder, 'cylinder', skin, [0, -.25, 0], [.15, .45, .15]);
            let elbow = add(shoulder, node('elbow', [0, -.45, 0]));
            shoulder.elbow = elbow;
            m(elbow, 'sphere', skin, [0, 0, 0], [.16, .16, .16]);
            m(elbow, 'cylinder', a.id === 'miku' || costume === 'noir' ? dark : skin, [0, -.2, 0], [.17, .40, .17]);
            m(elbow, 'box', accent, [0, -.35, .025], [.19, .075, .20], .3);
            m(elbow, 'sphere', skin, [0, -.45, .01], [.15, .20, .10]);
            let hip = add(body, node('leg', [side * .185, -.10, 0]));
            legs.push(hip);
            if (a.outfit === 'shorts')
                m(hip, 'cylinder', dark, [0, -.15, 0], [.29, .39, .30]);
            m(hip, 'cylinder', skin, [0, -.32, 0], [.215, .65, .215]);
            let knee = add(hip, node('knee', [0, -.60, 0]));
            hip.knee = knee;
            m(knee, 'sphere', skin, [0, 0, 0], [.21, .20, .21]);
            m(knee, 'cylinder', a.id === 'luka' ? skin : dark, [0, -.29, 0], [.20, .58, .22]);
            knee.shoe=m(knee, 'sphere', dark, [0, -.57, .08], [.245, .15, .40]);
            m(knee, 'box', accent, [0, -.49, .184], [.16, .04, .045], .25);
        }
        if (costume === 'neon')
            for (const side of [-1, 1])
                m(torso, 'box', accent, [side * .28, .27, .20], [.047, .47, .027], .8);
        if (costume === 'snow')
            m(torso, 'sphere', '#ffffff', [0, .61, .02], [.73, .20, .47]);
        if (costume === 'noir') {
            m(head, 'cylinder', dark, [0, .35, 0], [.85, .075, .65]);
            m(head, 'cylinder', dark, [0, .46, 0], [.48, .23, .40]);
            m(head, 'cylinder', accent, [0, .385, 0], [.49, .04, .41], .2);
        }
        r.parts = { body, torso, head, arms, legs, tails, eyes, mouth };r.baseX=r.p[0];
        r.avatar = a;
        return r;
    }
    function rig(stage,id,costume,{node,add,quatEuler},slot=0){
        const a=AVATARS.find(actor=>actor.id===id)||AVATARS[0];
        const art=root.PulsePerformerArt,G=root.PulseStudioGeometry;
        const snow=costume==='snow',noir=costume==='noir',neon=costume==='neon';
        const gold='#d3b46e',white='#f6f5ee';
        const classic=a.id==='luka'?'#27232e':a.id==='meiko'?'#bb4259':a.id==='kaito'?'#e7ebfa':'#d7e0e8';
        const dark=snow?'#bac8db':noir?'#17151f':'#252839';
        const cloth=snow?'#f0f3ff':noir?'#30263c':neon?'#1f293d':classic;
        const edge=a.id==='luka'&&!neon&&!snow?gold:a.accent;
        const shine=neon?.45:.06;
        const r=node(a.id),hinge=(parent,name,p)=>add(parent,node(name,p));
        const shape=(parent,kind,c,p=[0,0,0],s=[1,1,1],rot=null,glow=0,material='fabric')=>{
            const n=stage.mesh(parent,kind,c,p,s,glow);
            n.studioSurface=material;
            if(material==='skin')n.material=1;
            if(rot)n.q=quatEuler(...rot);
            return n;
        };
        const section=(parent,name,c,p=[0,0,0],s=[1,1,1],rot=null,glow=0,material='fabric')=>{
            const geo=G.keys.includes(name)?G.mesh(stage,name):root.PulsePerformerGeometry.mesh(stage,name);
            return shape(parent,geo,c,p,s,rot,glow,material);
        };
        const orb=(parent,c,p,s,rot=null,glow=0,material='fabric')=>shape(parent,'orb',c,p,s,rot,glow,material);
        const tube=(parent,c,p,s,rot=null,glow=0,material='fabric')=>shape(parent,'tube',c,p,s,rot,glow,material);
        const trim=(parent,c,p,s,rot=null,glow=0)=>shape(parent,'ceramic',c,p,s,rot,glow,'metal');
        const lock=(parent,c,p,s,rot=null)=>section(parent,'hair-lock',c,p,s,rot,0,'hair');
        const body=hinge(r,'hip',[0,1.33,0]),torso=hinge(body,'torso',[0,.39,0]);
        const head=hinge(torso,'head',[0,.91,.01]);
        head.s=[.9,.9,.9];
        const arms=[],legs=[],hands=[],tails=[],fingers=[];
        const face=art.face(stage,art.studioActor(a),slot);
        const skull=section(head,'head','#ffffff',[0,0,0],[1,1,1],null,0,'skin');
        skull.texture=face.texture;
        const fabric=art.fabric(stage,a.id);
        const shirt=section(torso,'tunic',cloth);
        shirt.texture=fabric;
        section(body,'yoke',a.id==='meiko'?cloth:dark);
        tube(torso,a.skin,[0,.615,.005],[.176,.252,.175],null,0,'skin');
        // The tailored waist follows the body profile rather than a rectangular block.
        tube(body,dark,[0,.075,0],[.592,.075,.405]);
        tube(body,edge,[0,.081,0],[.596,.014,.411],null,shine,'metal');
        for(const side of [-1,1]){
            const panel=section(torso,'leaf',a.id==='kaito'?edge:dark,[side*.264,.037,.006],[.101,.62,.34],[0,side*.19,-side*.04]);
            panel.texture=fabric;
            if(!['meiko','luka'].includes(a.id)){
                section(torso,'leaf',white,[side*.105,.406,.163],[.152,.26,.055],[-.18,side*.26,-side*.65]);
                trim(torso,edge,[side*.091,.401,.203],[.019,.211,.015],[-.1,0,-side*.6],shine);
            }
        }
        if(a.id==='luka'){
            section(body,'skirt',dark,[0,0,0],[1.02,1.48,1.02]).texture=fabric;
            tube(body,gold,[0,-.415,0],[.857,.027,.69],null,.04,'metal');
            for(const side of [-1,1]){
                section(torso,'leaf',gold,[side*.196,.288,.154],[.065,.6,.05],[-.08,side*.48,-side*.16],.03,'metal');
                section(torso,'leaf',dark,[side*.156,.473,.123],[.181,.19,.076],[0,side*.3,-side*.5]);
            }
            for(let j=0;j<4;j++)orb(torso,gold,[0,.307-j*.087,.225-j*.009],[.025,.025,.02],null,.03,'metal');
        }else if(a.outfit==='coat'){
            const jacket=section(torso,'jacket',cloth,[0,0,-.01],[1.01,1.03,1.01]);
            jacket.texture=fabric;
            for(const side of [-1,1]){
                section(body,'coat-panel',cloth,[side*.195,-.27,.13],[1.15,1.08,1.4],[.02,side*.08,-side*.10]).texture=fabric;
                trim(torso,edge,[side*.282,.015,.19],[.018,.54,.017],[0,side*.4,-side*.10],shine);
            }
            section(body,'coat-panel',cloth,[0,-.25,-.20],[2.05,1.0,1.2],[.02,0,0]).texture=fabric;
            tube(torso,edge,[0,.557,.006],[.403,.101,.347]);
            const scarf=hinge(torso,'scarf',[-.191,.517,-.14]);tails.push(scarf);
            section(scarf,'leaf',edge,[-.09,-.29,-.075],[.144,.78,.063],[.19,.25,-.2]);
            section(scarf,'leaf',edge,[.02,-.18,-.116],[.12,.61,.054],[.28,-.3,.22]);
            for(let j=0;j<3;j++)trim(scarf,white,[-.11+j*.03,-.594,-.055],[.015,.052,.014],[.12,0,-.2]);
        }else{
            const tie=a.id==='meiko'?gold:edge;
            section(torso,'leaf',tie,[0,.253,.22],a.id==='meiko'?[.055,.141,.032]:[.093,.393,.029],[.03,0,0],shine,'fabric');
            orb(torso,tie,[0,.458,.165],[.068,.068,.045],[0,0,.785],shine,'fabric');
            if(a.outfit==='skirt'||snow){
                section(body,'skirt',a.id==='meiko'?cloth:dark,[0,-.017,0],[1.05,.89,1]);
                tube(body,edge,[0,-.389,0],[.892,.023,.70],null,shine,'metal');
                // The fine piping shares the pleated hem without floating blocks.
                for(let j=0;j<16;j++){
                    const angle=j*Math.PI/8;
                    trim(body,edge,[Math.sin(angle)*.411,-.354,Math.cos(angle)*.332],
                        [.014,.047,.015],[0,angle,0],shine);
                }
            }
        }
        // Hair has a single fitted scalp and individually swept, tapered locks.
        section(head,'hair-cap',a.hair,[0,0,0],[1,1,1],null,0,'hair');
        const bangs=a.style==='short'?[[-.17,.23,-.16],[-.085,.25,-.04],[.006,.26,.13],[.10,.23,.21],[.18,.21,.20]]:
            [[-.17,.25,-.25],[-.085,.26,-.12],[.006,.30,.05],[.10,.25,.18],[.18,.23,.25]];
        bangs.forEach(([x,length,turn],j)=>{
            const y=.295-.14*Math.abs(x);
            lock(head,a.hair,[x,y,.216-.14*Math.abs(x)],
                [j===2?.90:.77,length,.80],[-.15,turn*.35,turn*.47]);
        });
        if(a.style==='twintails'){
            for(const side of [-1,1]){
                const t=hinge(head,'hair-tail',[side*.283,.195,-.11]);tails.push(t);
                trim(t,dark,[0,-.005,0],[.145,.144,.139],[0,.1,side*.23]);
                trim(t,edge,[side*.067,-.005,.014],[.017,.122,.113],[0,.1,side*.23],shine);
                for(let j=0;j<3;j++){
                    lock(t,a.hair,[side*(.015+.025*j),-.035,-.028+j*.029],
                        [1.50-j*.30,1.52-j*.12,2.1-j*.35],[.055+j*.014,side*.33,-side*(.13+j*.044)]);
                }
            }
        }else if(a.style==='long'){
            for(let j=0;j<9;j++){
                const angle=(j-4)*.249;
                const t=hinge(head,'hair-tail',[Math.sin(angle)*.261,.191,-.20-Math.cos(angle)*.044]);
                tails.push(t);
                lock(t,a.hair,[0,0,0],[.87,1.22+.16*Math.cos(angle),.93],[.03,angle*.24,-angle*.047]);
            }
        }else{
            const count=a.style==='bob'?9:7;
            for(let j=0;j<count;j++){
                const angle=Math.PI*(.28+1.44*j/(count-1));
                const x=Math.sin(angle)*.26,z=Math.cos(angle)*.246;
                lock(head,a.hair,[x,.236,z],[.62,a.style==='bob'?.65:.44,.76],[.04,angle,.08*Math.sign(x)]);
            }
            if(a.style==='spikes'){
                for(let j=0;j<6;j++){
                    const t=(j-2.5)/2.5;
                    lock(head,a.hair,[t*.146,.264,-.105],[.52,.40-.06*Math.abs(t),.73],[.14,t*.21,Math.PI-t*.43]);
                }
            }
            if(a.style==='bow'){
                for(const side of [-1,1]){
                    section(head,'leaf',white,[side*.143,.394,.006],[.30,.204,.092],[0,0,side*.64]);
                    section(head,'leaf',white,[side*.098,.34,-.065],[.105,.255,.041],[.06,side*.3,-side*.39]);
                }
                trim(head,white,[0,.389,.036],[.082,.103,.071],[0,0,.07]);
            }
        }
        // Receivers are chamfered; the microphone boom follows three short chords.
        for(const side of [-1,1]){
            orb(head,a.skin,[side*.274,-.018,.001],[.073,.143,.078],null,0,'skin');
            trim(head,dark,[side*.305,.036,-.018],[.071,.153,.127],[0,side*.13,0]);
            trim(head,edge,[side*.34,.038,-.007],[.014,.111,.087],[0,side*.13,0],shine);
        }
        const boom=[[-.316,.012,.038],[-.313,-.092,.147],[-.199,-.148,.254],[-.083,-.131,.291]];
        for(let j=1;j<boom.length;j++){
            const from=boom[j-1],to=boom[j],d=to.map((v,k)=>v-from[k]);
            const length=Math.hypot(...d),q=Math.hypot(d[2],d[0],length+d[1]);
            const n=tube(head,dark,from.map((v,k)=>(v+to[k])*.5),[.009,length+.003,.009],null,0,'metal');
            n.q=[d[2]/q,0,-d[0]/q,(length+d[1])/q];
        }
        orb(head,dark,boom.at(-1),[.047,.028,.029],null,0,'fabric');
        for(const side of [-1,1]){
            const shoulder=hinge(torso,'arm',[side*.36,.43,0]);arms.push(shoulder);
            section(shoulder,'sleeve',a.skin,[0,-.049,0],[.56,.98,.56],null,0,'skin');
            if(a.id!=='miku'&&a.id!=='luka'){
                const sleeve=section(shoulder,'sleeve',cloth,[0,0,0],a.id==='kaito'?[.78,1.13,.77]:[.75,.55,.75]);
                sleeve.texture=fabric;
                tube(shoulder,edge,[0,a.id==='kaito'?-.399:-.207,0],[.215,.024,.208],null,shine,'metal');
            }
            const elbow=shoulder.elbow=hinge(shoulder,'elbow',[0,-.45,0]);
            const gloves=a.id==='miku'||a.id==='luka'||noir;
            section(elbow,'forearm',gloves?dark:a.skin,[0,0,0],[1,1,1],null,0,gloves?'fabric':'skin');
            if(gloves){
                section(elbow,'sleeve',dark,[0,-.035,0],[.62,.94,.62]).texture=fabric;
                tube(elbow,edge,[0,-.339,0],[.169,.024,.175],null,shine,'metal');
                trim(elbow,edge,[side*.073,-.193,.018],[.014,.13,.032],[0,0,-side*.07],shine);
            }
            const hand=hinge(elbow,'hand',[0,-.37,.005]);hands.push(hand);
            section(hand,'palm',a.skin,[0,0,0],[1,1,1],null,0,'skin');
            for(let j=0;j<4;j++){
                const x=(j-1.5)*.026,length=[.075,.096,.09,.069][j];
                const finger=hinge(hand,'finger-'+j,[x,-.115,.001]);
                finger.q=quatEuler(.08+j*.025,0,side*(j-1.5)*.047);
                fingers.push(finger);
                section(finger,'finger',a.skin,[0,0,0],[.15,length,.145],null,0,'skin');
                shape(finger,'ceramic','#efc9bd',[0,-length*.77,.013],[.012,.024,.005],[.1,0,0],0,'skin');
            }
            const thumb=hinge(hand,'thumb',[-side*.047,-.034,.018]);
            thumb.q=quatEuler(.34,0,-side*.59);fingers.push(thumb);
            section(thumb,'finger',a.skin,[0,0,0],[.21,.077,.20],null,0,'skin');
            const hip=hinge(body,'leg',[side*.185,-.10,0]);legs.push(hip);
            section(hip,'thigh',a.skin,[0,0,0],[.86,1,.86],null,0,'skin');
            if(a.outfit==='shorts'){
                section(hip,'thigh',dark,[0,.022,0],[1.12,.49,1.12]).texture=fabric;
                tube(hip,edge,[0,-.268,0],[.261,.023,.276],null,shine,'metal');
                trim(hip,edge,[side*.145,-.097,.015],[.014,.25,.03],[0,0,-side*.09],shine);
            }
            const knee=hip.knee=hinge(hip,'knee',[0,-.60,0]);
            const boots=a.id!=='luka';
            section(knee,'shin',boots?dark:a.skin,[0,0,0],[.9,1,.9],null,0,boots?'fabric':'skin');
            if(boots){
                section(knee,'boot',dark,[0,.08,0],[1.04,1.15,1.03]).texture=fabric;
                tube(knee,edge,[0,.04,-.012],[.237,.022,.253],null,shine,'metal');
                trim(knee,edge,[side*.108,-.284,-.014],[.011,.38,.014],[0,0,0],shine);
            }
            const shoe=knee.shoe=section(knee,'shoe',a.id==='luka'?gold:dark,[0,-.57,.08],[1,1,1]);
            shoe.contactHalfHeight=.075;
            section(shoe,'shoe',dark,[0,-.038,0],[1.035,.33,1.035]);
            trim(shoe,edge,[0,-.026,.111],[.175,.012,.019],[.05,0,0],shine);
            for(let j=0;j<3;j++)trim(shoe,a.id==='luka'?dark:edge,[0,.035-j*.008,.072+j*.024],[.11,.009,.009],[.1,0,0],shine);
        }
        if(neon){
            for(const side of [-1,1])trim(torso,edge,[side*.262,.153,.188],[.015,.326,.015],[0,side*.37,-side*.055],.48);
        }else if(snow){
            tube(torso,white,[0,.537,.005],[.429,.089,.37]);
            for(let j=0;j<5;j++)orb(torso,'#ffffff',[(j-2)*.068,.522,.171],[.095,.071,.074]);
        }else if(noir){
            tube(head,dark,[0,.346,0],[.782,.043,.63]);
            tube(head,dark,[0,.441,-.017],[.462,.185,.40]);
            tube(head,edge,[0,.381,-.017],[.469,.025,.409],null,.06,'metal');
        }
        r.parts={body,torso,head,arms,legs,hands,fingers,tails,face,portrait:face,eyes:[]};
        r.avatar=a;r.baseX=r.p[0];
        r.studioSculpt=true;r.sculpted=true;
        return r;
    }
    function flat(g,scene,i,cast,phase,swing,accent){
        // Stylized stage mannequin with separate limbs and hair, not official art.
        g.strokeStyle='#192b42';g.lineWidth=20;for(const side of [-1,1]){g.beginPath();g.moveTo(side*15,-100);g.lineTo(side*(18+swing*10),-52);g.lineTo(side*27,0);g.stroke();g.strokeStyle=accent;g.lineWidth=3;g.beginPath();g.moveTo(side*27,-4);g.lineTo(side*40,-4);g.stroke();g.strokeStyle='#192b42';g.lineWidth=20;}
        g.fillStyle=scene.costumes?.[i]==='snow'?'#d5e2ec':'#1b3048';g.beginPath();g.moveTo(-23,-175);g.lineTo(23,-175);g.lineTo(22,-125);g.lineTo(39,-94);g.lineTo(-39,-94);g.lineTo(-22,-125);g.closePath();g.fill();g.strokeStyle=accent;g.lineWidth=3;g.beginPath();g.moveTo(-38,-96);g.lineTo(38,-96);g.stroke();
        g.strokeStyle='#cfbaca';g.lineWidth=12;for(const side of [-1,1]){g.beginPath();g.moveTo(side*24,-167);g.lineTo(side*(43+Math.sin(phase+i)*8),-137-side*swing*30);g.lineTo(side*55,-153-side*swing*65);g.stroke();}
        g.fillStyle='#e0c9d1';g.beginPath();g.ellipse(0,-201,23,29,0,0,Math.PI*2);g.fill();g.fillStyle=accent;g.beginPath();g.ellipse(0,-213,25,21,0,Math.PI,Math.PI*2);g.lineTo(24,-202);g.lineTo(12,-217);g.lineTo(4,-199);g.lineTo(-8,-216);g.lineTo(-21,-201);g.closePath();g.fill();
        if(['miku','luka'].includes(cast[i]))for(const side of [-1,1]){g.fillStyle=accent;g.beginPath();g.moveTo(side*21,-210);g.bezierCurveTo(side*54,-189,side*(43+swing*20),-139,side*36,-99);g.lineTo(side*27,-112);g.bezierCurveTo(side*29,-155,side*25,-181,side*18,-195);g.closePath();g.fill();}
        g.fillStyle='#10263c';for(const side of [-1,1]){g.beginPath();g.ellipse(side*8,-201,3,5,0,0,Math.PI*2);g.fill();}g.strokeStyle='#97687d';g.lineWidth=1.5;g.beginPath();g.arc(0,-191,4,0,Math.PI);g.stroke();
    }
    const api={cast:AVATARS,rig,rigLegacy,flat};
    root.PulseStudioRoster=api;
    if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
