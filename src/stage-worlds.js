/* ART-02/05. Original stage architecture, with shared curved meshes and three detail levels. */
(function(root){
    'use strict';
    const PRESETS=Object.freeze([
        {id:'foundry',name:'CHROME FOUNDRY',sub:'Fonderie et passerelles',a:'#ff9854',b:'#67cbd3'},
        {id:'cathedral',name:'PRISM CATHEDRAL',sub:'Voûtes et vitraux',a:'#d5b9ff',b:'#ffc98b'},
        {id:'abyss',name:'LUMINOUS ABYSS',sub:'Récifs bioluminescents',a:'#50eadb',b:'#7898ff'},
        {id:'greenhouse',name:'GLASS CONSERVATORY',sub:'Serre et jardins suspendus',a:'#a0e9a1',b:'#edc58b'}
    ].map(Object.freeze));
    const TAU=Math.PI*2;
    const norm=v=>{const length=Math.hypot(...v)||1;return v.map(x=>x/length);};
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const sub=(a,b)=>a.map((v,i)=>v-b[i]);
    const dot=(a,b)=>a.reduce((sum,v,i)=>sum+v*b[i],0);
    const lerp=(a,b,t)=>a+(b-a)*t;

    function profile(rows,u){
        let i=0;
        while(i<rows.length-2&&u>rows[i+1][0])i++;
        const a=rows[i],b=rows[i+1],t=Math.max(0,Math.min(1,(u-a[0])/(b[0]-a[0])));
        return lerp(a[1],b[1],t*t*(3-2*t));
    }
    // Surface derivatives supply normals; each end cap has its own flat normal and UV seam.
    function surface(point,centre,rows,sides,caps=true){
        const positions=[],normals=[],uv=[],indices=[];
        const vertex=(p,n,u,v)=>{positions.push(...p);normals.push(...n);uv.push(u,v);return positions.length/3-1;};
        function triangle(a,b,c){
            const at=i=>positions.slice(i*3,i*3+3),normal=cross(sub(at(b),at(a)),sub(at(c),at(a)));
            if(Math.hypot(...normal)<1e-10)return;
            const outward=[0,1,2].map(k=>normals[a*3+k]+normals[b*3+k]+normals[c*3+k]);
            indices.push(a,...(dot(normal,outward)>0?[b,c]:[c,b]));
        }
        for(let i=0;i<=rows;i++)for(let j=0;j<=sides;j++){
            const u=i/rows,v=j/sides,p=point(u,v),epsilon=.0001;
            const du=sub(point(Math.min(1,u+epsilon),v),point(Math.max(0,u-epsilon),v));
            const dv=sub(point(u,v+epsilon),point(u,v-epsilon));
            let normal=norm(cross(du,dv));
            if(dot(normal,sub(p,centre(u)))<0)normal=normal.map(x=>-x);
            vertex(p,normal,v,u);
        }
        for(let i=0;i<rows;i++)for(let j=0;j<sides;j++){
            const a=i*(sides+1)+j,b=a+sides+1;
            triangle(a,b,a+1);triangle(b,b+1,a+1);
        }
        if(caps)for(const u of [0,1]){
            const normal=norm(sub(centre(Math.min(1,u+.001)),centre(Math.max(0,u-.001))))
                .map(x=>x*(u===0?-1:1));
            const middle=vertex(centre(u),normal,.5,.5),ring=[];
            for(let j=0;j<=sides;j++)ring.push(vertex(point(u,j/sides),normal,
                .5+.5*Math.cos(j/sides*TAU),.5+.5*Math.sin(j/sides*TAU)));
            for(let j=0;j<sides;j++)triangle(middle,ring[j],ring[j+1]);
        }
        return {positions:new Float32Array(positions),normals:new Float32Array(normals),
            uv:new Float32Array(uv),indices:new Uint32Array(indices)};
    }
    function tube(curve,radius,rows,sides,closed=false){
        const point=(u,v)=>{
            const tangent=norm(sub(curve(u+.0001),curve(u-.0001)));
            const sideways=norm(cross(tangent,[0,0,1])),up=cross(sideways,tangent);
            const r=typeof radius==='function'?radius(u):radius,angle=v*TAU;
            return curve(u).map((x,k)=>x+r*(sideways[k]*Math.cos(angle)+up[k]*Math.sin(angle)));
        };
        return surface(point,curve,rows,sides,!closed);
    }
    const SHAPES=new Set(['pipe','elbow','arch','gothic','ring','branch','vine',
        'leaf','tank','pillar','basin','platform','reef','canopy','vault']);
    function shape(name,tier){
        let rows=[32,20,10][tier],sides=[12,8,5][tier];
        if(name==='pipe')return tube(u=>[0,u,0],.065,Math.max(2,rows/4|0),sides);
        if(name==='elbow')return tube(u=>[Math.sin(u*Math.PI/2),1-Math.cos(u*Math.PI/2),0],.09,rows,sides);
        if(name==='arch')return tube(u=>[-Math.cos(u*Math.PI),Math.sin(u*Math.PI),0],.035,rows,sides);
        if(name==='gothic')return tube(u=>{
            const half=u<=.5?u*2:(1-u)*2,angle=Math.PI-(Math.PI-Math.acos(-.375))*half;
            return [(u<=.5?1:-1)*(.6+1.6*Math.cos(angle)),1.6*Math.sin(angle),0];
        },.045,rows,sides);
        if(name==='ring')return tube(u=>[Math.cos(u*TAU),Math.sin(u*TAU),0],.045,rows,sides,true);
        if(name==='branch')return tube(u=>[.32*u*u,u,.08*Math.sin(u*Math.PI)],u=>.085*(1-.72*u),rows,sides);
        if(name==='vine')return tube(u=>[.12*Math.sin(u*Math.PI*2),u,0],.018,rows,sides);
        if(name==='vault')return surface((u,v)=>[Math.cos(u*Math.PI),Math.sin(u*Math.PI),v*2-1],
            ()=>[0,0,0],rows,Math.max(2,rows/4|0),false);
        if(name==='leaf'){
            rows=[18,12,7][tier];sides=[8,6,4][tier];
            const centre=u=>[.24*u*u,u,.14*Math.sin(u*Math.PI)];
            return surface((u,v)=>{
                const angle=v*TAU,width=.008+.48*Math.sin(u*Math.PI),depth=.005+.065*Math.sin(u*Math.PI);
                const p=centre(u);return [p[0]+width*Math.cos(angle),p[1],p[2]+depth*Math.sin(angle)];
            },centre,rows,sides);
        }
        const profiles={
            tank:[[0,.55],[.07,.92],[.16,1],[.83,1],[.95,.88],[1,.5]],
            pillar:[[0,1],[.08,1],[.14,.72],[.86,.72],[.92,1],[1,1]],
            basin:[[0,.72],[.08,.75],[.87,1],[.95,1.03],[1,1.03]],
            platform:[[0,.93],[.15,1],[.78,1],[1,.94]],
            reef:[[0,.7],[.13,.97],[.48,1],[.8,.8],[1,.32]],
            canopy:[[0,.16],[.15,.62],[.38,1],[.65,.91],[.88,.55],[1,.03]]
        };
        rows=(name==='platform'?[8,6,4]:[20,14,8])[tier];
        sides=(name==='platform'?[64,40,20]:[32,20,10])[tier];
        const centre=u=>[0,u,0];
        return surface((u,v)=>{
            const angle=v*TAU,r=profile(profiles[name],u);
            const wave=name==='pillar'?1+.07*Math.cos(8*angle):name==='reef'?1+.13*Math.cos(3*angle+.8*u):1;
            return [r*wave*Math.cos(angle),u,r*wave*Math.sin(angle)];
        },centre,rows,sides);
    }
    function geometry(stage,name){
        const key='world/'+name;
        if(!stage.geos.has(key+'/0')){
            const sceneryMaterial=['pipe','elbow','ring','tank'].includes(name)?10:9;
            const levels=[0,1,2].map(tier=>{
                const mesh=stage.upload({...shape(name,tier),worldShape:name,sceneryMaterial});
                stage.geos.set(key+'/'+tier,mesh);return mesh;
            });
            levels[0].variants=[null,levels[1],levels[2]];
        }
        return stage.geos.get(key+'/0');
    }
    function transform(n,v){
        const p=v.map((x,k)=>x*n.s[k]),q=n.q.slice(0,3),w=n.q[3],a=2*dot(q,p),b=w*w-dot(q,q),c=cross(q,p);
        return p.map((x,k)=>n.p[k]+a*q[k]+b*x+2*w*c[k]);
    }
    function bounds(group){
        const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
        function visit(n,parent){
            const apply=v=>parent(transform(n,v));
            if(n.geo){
                const g=n.geo;
                if(!g.worldBounds){
                    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
                    for(let i=0;i<g.positions.length;i++){
                        const k=i%3;low[k]=Math.min(low[k],g.positions[i]);high[k]=Math.max(high[k],g.positions[i]);
                    }
                    g.worldBounds=[low,high];
                }
                for(let mask=0;mask<8;mask++){
                    const p=apply([0,1,2].map(k=>g.worldBounds[mask>>k&1][k]));
                    for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}
                }
            }
            n.children.forEach(child=>visit(child,apply));
        }
        visit(group,v=>v);return [...lo,...hi];
    }
    function mount(stage,id,preset,{node,add,quatEuler,rng}){
        if(!PRESETS.some(p=>p.id===id))return false;
        const r=node('environment');
        stage.environment=r;stage.obstacles=[];stage.screenedSets=0;stage.bars=[];stage.particles=[];
        stage.house=null;stage.classicAudience=[];stage.houseReport=null;
        stage.concertFX=add(r,node('concert-fx'));stage.beams=[];stage.lightsticks=[];
        const m=(kind,color,p,s,glow=0,parent=r,alpha=1)=>{
            const mesh=stage.mesh(parent,SHAPES.has(kind)?geometry(stage,kind):kind,color,p,s,glow,alpha);
            mesh.name='world-'+kind;return mesh;
        };
        const group=(name,build)=>{
            const g=add(r,node(name));build(g);
            stage.obstacles.push({name,bounds:bounds(g),parts:[g],hidden:false});return g;
        };
        const pipe=(parent,color,start,length,radius=.08,rotation=[0,0,0],glow=0)=>{
            const n=m('pipe',color,start,[radius/.065,length,radius/.065],glow,parent);
            n.q=quatEuler(...rotation);return n;
        };
        if(id==='foundry'){
            m('platform','#303940',[0,-.32,0],[10,.28,10]);
            m('platform','#52616a',[0,-.05,0],[3.25,.05,2.65]);
            for(const side of [-1,1])group('foundry-service-'+side,g=>{
                m('tank','#53636c',[side*4.9,-.05,-4.3],[1.05,4.8,1.05],0,g);
                for(const y of [.35,1.4,3.7,4.45]){
                    const flange=m('ring','#a3acaa',[side*4.9,y,-4.3],[1.08,1.08,.7],0,g);
                    flange.q=quatEuler(Math.PI/2,0,0);
                }
                m('box','#48535a',[side*4.7,1.25,-1.7],[1.25,.18,4.8],0,g);
                for(const z of [-3.6,-1.9,-.2]){
                    pipe(g,'#7c8987',[side*5.2,1.3,z],.95,.055);
                    m('box',preset.a,[side*4.7,1.36,z],[1.14,.025,.12],.16,g);
                }
                pipe(g,'#9bafa9',[side*5.2,2.25,.4],4.7,.055,[Math.PI/2,0,0]);
                pipe(g,'#83979b',[side*3.9,0,-3.7],3.7,.14);
                const elbow=m('elbow','#83979b',[side*3.9,3.7,-3.7],[side*.75,.75,.75],0,g);
                // A mirrored placement uses a rotation rather than a negative mesh scale.
                elbow.s[0]=.75;elbow.q=quatEuler(0,side<0?Math.PI:0,0);
            });
            group('foundry-gantry',g=>{
                m('box','#57656b',[0,2.45,-4.1],[8.2,.22,1.05],0,g);
                for(let x=-4;x<=4;x++)pipe(g,'#7e9193',[x,2.52,-3.58],.9,.045);
                pipe(g,'#a2b3b0',[4,3.42,-3.58],8,.05,[0,0,Math.PI/2]);
                for(const y of [4.1,4.65])pipe(g,'#657d83',[4.2,y,-5.4],8.4,.16,[0,0,Math.PI/2]);
                for(let x=-3;x<=3;x+=1.5){
                    const valve=m('ring',preset.a,[x,4.65,-5.15],[.24,.24,.8],.12,g);
                    valve.q=quatEuler(0,0,.2);
                }
            });
        }else if(id==='cathedral'){
            m('platform','#615b6c',[0,-.24,0],[10,.2,12]);
            m('platform','#b0a7a5',[0,-.04,0],[3.15,.04,2.65]);
            for(const z of [-2.7,-5.2,-7.7])group('cathedral-vault-'+z,g=>{
                m('gothic','#aaa3b6',[0,2.6,z],[5,3.25,2.5],0,g);
                m('gothic','#d0b998',[0,2.65,z+.12],[4.75,3.12,.8],.04,g);
                for(const side of [-1,1]){
                    m('pillar','#a39cae',[side*5,0,z],[.34,2.65,.34],0,g);
                    for(const dx of [-.22,.22])m('pillar','#d0c3c0',[side*5+dx,0,z+.12],[.13,2.65,.13],0,g);
                }
            });
            group('cathedral-rose',g=>{
                const colours=['#bc8adf','#68b9c9','#e2a35f','#e58691'];
                for(const radius of [2.4,1.1,.35])m('ring','#d8c29a',[0,4.4,-8.6],[radius,radius,1.1],.08,g);
                for(let i=0;i<16;i++){
                    const petal=m('leaf',colours[i%4],[0,4.4,-8.65],[.63,2.3,.24],.28,g);
                    petal.q=quatEuler(0,0,i/16*TAU);
                    pipe(g,'#dbc9ac',[0,4.4,-8.45],2.35,.028,[0,0,i/16*TAU]);
                }
                for(const side of [-1,1])for(let i=0;i<3;i++){
                    const pane=m('leaf',colours[(i+2)%4],[side*(3.25+i*.42),.8,-8.4],[.35,2.75,.26],.16,g);
                    pane.q=quatEuler(0,0,side*.08);
                }
            });
        }else if(id==='abyss'){
            const random=rng(7319);
            m('reef','#243e50',[0,-.48,0],[10,.46,12]);
            m('platform','#416771',[0,-.06,0],[3.25,.06,2.75]);
            for(const side of [-1,1])for(let cluster=0;cluster<3;cluster++)group('abyss-reef-'+side+'-'+cluster,g=>{
                const x=side*(4.15+cluster*.45),z=1-cluster*2.7;
                m('reef','#355568',[x,-.1,z],[1.05,.75,1.1],0,g);
                for(let branch=0;branch<5;branch++){
                    const n=m('branch',branch%2?'#7b78ad':'#4b9d9f',[x+(random()-.5)*.8,.45,z+(random()-.5)*.6],
                        [.9,1.25+random()*1.7,.9],.12,g);
                    n.q=quatEuler((random()-.5)*.5,branch*.9,side*(branch-2)*.24);
                    const pearl=m('canopy',branch%2?preset.a:preset.b,[x+(branch-2)*.3,.65+branch*.22,z+.45],
                        [.32,.24,.32],.55,g);
                    pearl.q=quatEuler(0,branch,side*.1);
                }
                for(let j=0;j<4;j++){
                    const fan=m('leaf',j%2?'#368f9c':'#6376b0',[x,.25,z],[.8,1.5,.7],.08,g);
                    fan.q=quatEuler(.15,j*.7,side*(j-1.5)*.4);
                }
            });
            group('abyss-crown',g=>{
                for(let i=0;i<9;i++){
                    const n=m('branch','#37647a',[(i-4)*1.1,.1,-8.5],[1.7,3.7+(i%3)*.6,1.7],.07,g);
                    n.q=quatEuler(0,i*.8,(i-4)*.06);
                    m('canopy',i%2?preset.a:preset.b,[(i-4)*1.1,3+(i%3)*.5,-8.5],[.65,.3,.65],.35,g);
                }
            });
        }else if(id==='greenhouse'){
            m('platform','#686b5c',[0,-.3,0],[10,.28,12]);
            m('platform','#adb8a0',[0,-.03,0],[3.2,.03,2.65]);
            group('greenhouse-canopy',g=>{
                m('vault','#badfcf',[0,3,-4.5],[6,3.7,3],.03,g,.13);
                for(const z of [-1.5,-3.5,-5.5,-7.5]){
                    m('arch','#c6cebc',[0,3,z],[6,3.7,1.4],0,g);
                    for(const side of [-1,1])pipe(g,'#899f8e',[side*6,0,z],3,.075);
                }
                for(let i=1;i<6;i++){
                    const angle=i/6*Math.PI;
                    pipe(g,'#a8b7a3',[Math.cos(angle)*6,3+Math.sin(angle)*3.7,-7.5],6,.045,[Math.PI/2,0,0]);
                }
            });
            for(const side of [-1,1])for(let terrace=0;terrace<2;terrace++)group('greenhouse-garden-'+side+'-'+terrace,g=>{
                const x=side*(4.05+terrace*.55),z=-.4-terrace*3.8;
                m('basin','#a4a391',[x,-.04,z],[1.3,.55,1.1],0,g);
                m('basin','#6f7054',[x,.5,z],[1.18,.08,.98],0,g);
                for(let i=0;i<9;i++){
                    const angle=i/9*TAU,leaf=m('leaf',i%3?'#52947b':'#9fbd75',[x,.55,z],
                        [.75,1.25+(i%3)*.35,.85],0,g);
                    leaf.q=quatEuler(.4*Math.sin(angle),angle,.46*Math.cos(angle));
                }
            });
            for(const side of [-1,1])group('greenhouse-hanging-'+side,g=>{
                const x=side*3.2;
                m('basin','#bd9d77',[x,4.6,-5.2],[.44,.35,.44],0,g);
                pipe(g,'#a4b6a2',[x,4.95,-5.2],1.2,.025);
                for(let i=0;i<4;i++){
                    const vine=m('vine','#568e6b',[x+(i-1.5)*.14,2.5,-5.2],[1,2.3,1],0,g);
                    vine.q=quatEuler(0,i*.4,0);
                    const leaf=m('leaf','#80af7e',[x+(i-1.5)*.12,3+i*.3,-5.2],[.32,.65,.6],0,g);
                    leaf.q=quatEuler(0,i,Math.PI+side*.4);
                }
            });
        }
        stage.prepareInstances(r);
        return true;
    }
    const api={PRESETS,mount};
    root.PulseStageWorlds=api;
    if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
