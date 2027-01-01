/* Cartes de nuit. Three articulated automata made of ceramic shells,
 * dark glass and printed fabric. No image, model or external font required. */
(function(root){
    'use strict';
    const cast=[
        {id:'ambra',name:'AMBRA',full:'Cheffe de gare',accent:'#ffbd61',hair:'#fe7154',case:'#fdaa43',light:'#ffed94'},
        {id:'prisme',name:'PRISME',full:'Pilote solaire',accent:'#57ffdd',hair:'#62ecff',case:'#1688b5',light:'#9affef'},
        {id:'silex',name:'SILEX',full:'Souffleur de verre',accent:'#dbb6ff',hair:'#b295ff',case:'#8861df',light:'#ffd0ff'}
    ];
    // Superellipsoid with the inverse-transpose normals of the implicit
    // surface. Mesh and UV seam are shared across costumes and performers.
    function shell(kind){
        const half=kind==='ceramic'?10:kind==='ceramic-mid'?6:4, width=half*2;
        const p=[],n=[],tex=[],idx=[],smooth=.51;
        const pow=(x,e)=>Math.abs(x)<1e-8?0:Math.sign(x)*Math.abs(x)**e;
        for(let i=0;i<=half;i++){
            const angle=Math.PI*i/half;
            for(let j=0;j<=width;j++){
                const turn=2*Math.PI*j/width;
                const raw=[Math.sin(angle)*Math.cos(turn),Math.cos(angle),Math.sin(angle)*Math.sin(turn)];
                const normal=raw.map(x=>pow(x,2-smooth)), length=Math.hypot(...normal);
                p.push(...raw.map(x=>.5*pow(x,smooth)));
                n.push(...normal.map(x=>x/length));
                tex.push(j/width,i/half);
                if(i<half&&j<width){
                    const a=i*(width+1)+j,b=a+width+1;
                    idx.push(a,b,a+1,b,b+1,a+1);
                }
            }
        }
        return {positions:new Float32Array(p),normals:new Float32Array(n),
            uv:new Float32Array(tex),indices:new Uint32Array(idx)};
    }
    function weave(id){
        const data=new Uint8Array(128*64*4);
        for(let y=0;y<64;y++)for(let x=0;x<128;x++){
            const u=x%16-8,v=y%16-8;
            const edge=y===13||y===14||y===49||y===50;
            const mark=id==='ambra'?Math.abs(u-v)<=1||Math.abs(u+v)<=1:
                       id==='prisme'?Math.abs(u)+Math.abs(v)===6:
                       Math.hypot(u,v)<1.9||u===0&&Math.abs(v)<4;
            const light=edge?255:mark?241:197+((x^y)%2)*11;
            const i=4*(y*128+x);
            data[i]=light;data[i+1]=Math.min(255,light+5);data[i+2]=Math.min(255,light+9);data[i+3]=255;
        }
        return data;
    }
    const swatches=new WeakMap();
    function texture(gl,id){
        if(!swatches.has(gl))swatches.set(gl,new Map());
        const cache=swatches.get(gl);
        const old=cache.get(id);
        if(old&&gl.isTexture(old))return old;
        const binding=gl.getParameter(gl.TEXTURE_BINDING_2D);
        const t=gl.createTexture();
        if(!t)return null;
        try{
            gl.bindTexture(gl.TEXTURE_2D,t);
            const data=weave(id);
            gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,128,64,0,gl.RGBA,gl.UNSIGNED_BYTE,data);
            gl.pulseTextureSources?.set(t,{data,width:128,height:64});
            gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
            cache.set(id,t);
            return t;
        }catch(error){
            gl.deleteTexture(t);
            throw error;
        }finally{gl.bindTexture(gl.TEXTURE_2D,binding);}
    }

    function palette(a,costume){
        const charcoal='#142039',rubber='#17233d',glass='#08112a',chalk='#f5ecd9';
        const enamel=costume==='snow'?'#f0fcff':costume==='noir'?'#292441':a.case;
        const trim=costume==='neon'?a.light:costume==='noir'?'#f0ba68':a.accent;
        const coat=costume==='neon'?'#213454':costume==='snow'?'#b7d3fa':enamel;
        const glow=costume==='neon'?.77:.29;
        const ceramic=costume==='noir'?a.case:chalk;
        return {charcoal,rubber,glass,chalk,enamel,trim,coat,glow,ceramic,
            main:coat,dark:charcoal,edge:trim};
    }
    function build(stage,a,costume,{node,add,quatEuler}){
        const rig=node(a.id),hinge=(p,name,pos)=>add(p,node(name,pos));
        const shape=(p,kind,color,pos,scale,light=0,turn)=>{
            const m=stage.mesh(p,kind,color,pos,scale,light);
            if(turn)m.q=quatEuler(...turn);
            return m;
        };
        const shell=(p,c,pos,scale,light,rot)=>shape(p,'ceramic',c,pos,scale,light,rot);
        const orb=(p,c,pos,scale,light,rot)=>shape(p,'orb',c,pos,scale,light,rot);
        const stripe=(p,c,pos,scale,light,rot)=>shape(p,'tube',c,pos,scale,light,rot);
        const {charcoal,rubber,glass,chalk,enamel,trim,coat,glow,ceramic}=palette(a,costume);
        const printed=texture(stage.gl,a.id);
        const body=hinge(rig,'hip',[0,1.33,0]),torso=hinge(body,'torso',[0,.39,0]);
        const head=hinge(torso,'head',[0,.91,.01]);
        const tails=[],arms=[],legs=[],eyes=[],meters=[];
        shell(body,charcoal,[0,.02,0],[.55,.29,.39]);
        stripe(body,trim,[0,.125,0],[.51,.05,.41],glow);
        stripe(body,rubber,[0,.28,0],[.38,.29,.32]);
        shell(torso,coat,[0,.12,0],[.61,.71,.42]).texture=printed;
        shell(torso,ceramic,[0,.25,.13],[.52,.38,.23]);
        stripe(torso,charcoal,[0,.53,0],[.23,.29,.21]);
        stripe(torso,trim,[0,.51,0],[.32,.062,.28],glow);
        shell(torso,glass,[0,.244,.25],[.265,.237,.036],0,[0,0,.785]);
        shell(torso,trim,[0,.244,.27],[.157,.157,.028],glow,[0,0,.785]);
        stripe(torso,trim,[0,-.145,0],[.606,.066,.451],glow);
        // A single curved lens sits inside the ceramic bezel.
        shell(head,enamel,[0,.008,-.017],[.89,.719,.681]);
        shell(head,ceramic,[0,-.014,.120],[.811,.588,.505]);
        shell(head,glass,[0,-.021,.18],[.77,.524,.452]);
        for(let i=-1;i<=1;i++)
            meters.push(shell(head,a.light,[.035*i,-.126,.41],[.021,.025,.013],.55));
        for(const side of [-1,1]){
            const iris=shell(head,a.light,[side*.146,.017,.408],[.072,.141,.029],.82);
            const glint=orb(head,'#ffffff',[side*.138,.057,.424],[.034,.036,.012],.61);
            const cheek=shell(head,trim,[side*.244,-.073,.383],[.058,.023,.025],.33,[0,side*.19,0]);
            eyes.push({side,iris,glint,cheek});
            const sideways=[0,0,Math.PI/2];
            stripe(head,charcoal,[side*.427,.035,-.028],[.377,.108,.358],0,sideways);
            stripe(head,trim,[side*.485,.035,-.028],[.258,.032,.257],glow,sideways);
            stripe(head,glass,[side*.505,.035,-.028],[.177,.024,.174],0,sideways);
            // The encoders and gloves share the link lengths of the stage IK.
            const arm=hinge(torso,'arm',[side*.36,.43,0]);
            arms.push(arm);
            orb(arm,charcoal,[0,-.038,0],[.244,.237,.251]);
            shell(arm,ceramic,[0,-.143,0],[.246,.239,.271]);
            stripe(arm,rubber,[0,-.32,0],[.125,.242,.125]);
            stripe(arm,trim,[0,-.292,0],[.173,.05,.173],glow);
            const elbow=arm.elbow=hinge(arm,'elbow',[0,-.45,0]);
            orb(elbow,charcoal,[0,0,0],[.18,.18,.18]);
            shell(elbow,enamel,[0,-.205,0],[.201,.3,.223]);
            stripe(elbow,trim,[0,-.309,0],[.223,.048,.246],glow);
            shell(elbow,ceramic,[0,-.457,.006],[.159,.176,.158]);
            orb(elbow,ceramic,[-side*.078,-.426,.061],[.094,.109,.089]);
            const hip=hinge(body,'leg',[side*.176,-.10,0]);
            legs.push(hip);
            stripe(hip,charcoal,[0,-.285,0],[.19,.535,.191]);
            shell(hip,coat,[0,-.151,0],[.278,.278,.303]);
            stripe(hip,ceramic,[0,-.433,0],[.21,.11,.21]);
            const knee=hip.knee=hinge(hip,'knee',[0,-.60,0]);
            orb(knee,charcoal,[0,0,0],[.232,.21,.23]);
            shell(knee,ceramic,[0,-.262,0],[.242,.39,.273]);
            shell(knee,enamel,[0,-.185,.071],[.221,.28,.18]);
            stripe(knee,charcoal,[0,-.458,0],[.204,.165,.21]);
            stripe(knee,trim,[0,-.447,0],[.24,.037,.24],glow);
            const shoe=knee.shoe=shell(knee,rubber,[0,-.57,.08],[.282,.155,.421]);
            shell(shoe,trim,[0,-.23,.009],[1.01,.175,1.007],.26);
            shell(shoe,enamel,[0,.24,.135],[.958,.64,.76]);
        }
        if(a.id==='ambra'){
            stripe(head,charcoal,[0,.33,.035],[.86,.125,.675]);
            stripe(head,enamel,[0,.409,0],[.948,.129,.748]);
            shell(head,glass,[0,.287,.283],[.743,.054,.507],0,[-.12,0,0]);
            stripe(head,trim,[0,.331,.033],[.879,.047,.699],glow);
            shell(head,chalk,[0,.404,.379],[.123,.123,.052],.19,[0,0,.785]);
            const ribbon=hinge(torso,'sash',[-.27,.464,-.196]);
            tails.push(ribbon);
            for(const i of [0,1]){
                const fabric=shell(ribbon,'#dd3047',[-.14-i*.127,-.398+i*.08,-.13],
                    [.132,.966-i*.17,.045],0,[.18,0,-.236-i*.39]);
                fabric.texture=printed;
            }
            stripe(torso,'#d33a4b',[0,.498,0],[.546,.113,.476]);
        }else if(a.id==='prisme'){
            for(const side of [-1,1]){
                const blade=hinge(head,'receiver',[side*.339,.244,-.106]);
                shell(blade,ceramic,[side*.052,.145,0],[.134,.413,.18],0,[0,0,-.34*side]);
                shell(blade,trim,[side*.075,.21,.081],[.056,.241,.046],.62,[0,0,-.34*side]);
                const panel=hinge(body,'stabilizer',[side*.287,.096,-.188]);
                tails.push(panel);
                shell(panel,enamel,[side*.073,-.16,-.05],[.155,.504,.209],0,[.1,0,side*.29]);
                shell(panel,trim,[side*.116,-.298,.058],[.107,.046,.023],glow,[.1,0,side*.29]);
            }
            shell(head,trim,[0,.299,.248],[.19,.065,.047],.65);
        }else{
            shape(head,'ring',trim,[0,.477,-.016],[.372,.41,.327],.65,[.14,0,.20]);
            for(const side of [-1,1]){
                const pendant=hinge(head,'crystal',[side*.489,-.063,-.012]);
                tails.push(pendant);
                stripe(pendant,trim,[0,-.116,0],[.022,.19,.022],glow);
                shape(pendant,'box',a.light,[0,-.236,0],[.096,.096,.096],.35,[.4,0,.785]);
            }
            for(let i=0;i<10;i++){
                const turn=i*Math.PI/5;
                const vane=shell(body,i%2?coat:ceramic,[.335*Math.sin(turn),-.12,.256*Math.cos(turn)],
                    [.215,.432,.072],0,[-.32,turn,0]);
                vane.texture=printed;
            }
        }
        rig.parts={body,torso,head,arms,legs,eyes,tails,meters};
        rig.avatar=a;
        rig.baseX=0;
        return rig;
    }
    function expression(r,{open,blink,smile,gaze,vertical,soften,lift}){
        const {eyes,meters}=r.parts;
        const lid=Math.max(.08,(1-.95*blink)*(1-soften));
        for(const {iris,glint,cheek,side} of eyes){
            iris.s[1]=.141*lid;
            glint.s[1]=.036*lid;
            iris.p[0]=side*.146+.021*gaze;
            iris.p[1]=.017+vertical*.016;
            glint.p[0]=iris.p[0]-.008;
            glint.p[1]=iris.p[1]+.04*lid;
            cheek.p[1]=-.073+.024*smile;
            cheek.s[0]=.058+.016*lift;
        }
        meters.forEach((v,i)=>{
            v.s[1]=.022+open*(i===1?.064:.043);
            v.p[1]=-.126+(i===1?-.012*smile:.008*smile);
        });
    }
    root.PulseEnsemble={cast,build,expression,shell,weave,palette};
    if(typeof module!=='undefined')module.exports=root.PulseEnsemble;
})(typeof globalThis!=='undefined'?globalThis:this);
