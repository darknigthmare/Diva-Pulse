/* ANI-10. Run the three written songs at 30 Hz through the live clip and
 * joint solvers. Distances use actual on-stage scale and visible actors. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
require('../src/automap-core.js');
require('../src/creator.js');
const V=require('../src/v10-core.js');
const D=require('../src/director-core.js');
const A=require('../src/autoshow-core.js');
const O=require('../src/original-score.js');
const Charts=require('../src/album-charts.js');
const M=require('../src/mmd-core.js');
const S=require('../src/skeleton.js');
const R=require('../src/rig-map.js');
const Cycle=require('../src/dance-routine.js');
const Segments=require('../src/segment-contact.js');
const {Stage}=require('../src/stage.js');
const root=join(__dirname,'..');
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const norm=v=>Math.hypot(...v);
const height=[0,1,0];
const close=v=>Number(v.toPrecision(6));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const actors=['orbite/Vela.pmx','relais/Aube.pmx','orbite/Kilo.pmd','orbite/Vela.pmx'];
const model=actors.map(path=>{
    const bytes=Uint8Array.from(fs.readFileSync(join(root,'examples',path))).buffer;
    return (path.endsWith('.pmx')?M.parsePmx:M.parsePmd)(bytes,{full:true});
});
const scoreOf=track=>{
    const score=O.compose(track.id);
    return {id:track.id,duration:score.duration,charts:Charts.arrange(score),
        release:{id:'cartes-de-nuit',track:track.id,version:1},
        scene:{mmd:{id:'troupe',ik:true,files:model.map((m,i)=>({id:'m'+i,role:'model',name:m.name,info:{rig:R.profile(m)}}))}}};
};
function prepare(pmx,index,slot){
    const bind=Cycle.bind(pmx);
    const clips=slot.clips.map(c=>({...c,motion:bind(c)}));
    const data=pmx.bones;
    const bones=data.map(b=>({name:b.name,baseP:sub(b.pos,data[b.parent]?.pos||[0,0,0]),baseQ:[0,0,0,1]}));
    const role=new Map(data.map((b,i)=>[R.role(b.name),i]));
    const lo=Array(3).fill(Infinity),hi=Array(3).fill(-Infinity);
    for(const [i,x] of pmx.positions.entries()){
        const k=i%3;
        lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);
    }
    const offset=[(hi[0]+lo[0])*.5,lo[1],(hi[2]+lo[2])*.5],scale=3*slot.scale/(hi[1]-lo[1]);
    const base=R.describe(R.profile(pmx)).basis;
    const radius=scale*norm(sub(data[role.get('left.thigh')].pos,data[role.get('left.ankle')].pos))/6;
    const heading=S.fromEuler([0,slot.rotationY*Math.PI/180,0]);
    return {pmx,directorSlot:index,useIK:true,bones,clips,role,offset,scale,base,radius,heading};
}
function run(track){
    const song=scoreOf(track),plan=A.generate(song,{seed:track.seed});
    const config=plan.director;
    const stage=Object.create(Stage.prototype);stage.autoShowPlan=plan;
    const list=model.map((pmx,i)=>prepare(pmx,i,config.slots[i]));
    let frames=0,transitions=0,guests=0,chains=0,peakError=0,tilt=0,unsupported=0;
    let gap=Infinity,closest,heads=Infinity,torso=Infinity,centres=Infinity;
    let minSurface=Infinity,contact,contacts=0;
    for(let n=0;n<song.duration*30;n++){
        const t=n/30;
        const positions=V.formationAt(config.formations,t,config.count,config.spacing);
        const visible=A.at(config.formations,t).visible;
        frames++;
        const people=[];
        for(const [i,m] of list.entries()){
            if(!visible[i])continue;
            const state=D.clipState(m.clips,t);
            if(!state)throw Error('Missing clip at '+t);
            guests++;
            if(state.previous)transitions++;
            const sample=stage._motionSamples(state,t,config);
            const work={chains:[],limited:false,steps:0,transforms:0};
            const {bones,stats,enabled}=stage._animatedPose(m,t,sample,work);
            S.solve(m.pmx.bones,bones,m.appendPlan,{after:true,enabled,stats});
            assert.ok(!stats.limited&&stats.chains.length===2);
            chains+=stats.chains.length;
            peakError=Math.max(peakError,...stats.chains.map(q=>q.residual));
            const pose=S.poseReader(m.pmx.bones,bones,stats);
            const local=name=>pose.get(m.role.get(name));
            const world=name=>S.rotate(m.heading,sub(local(name).p,m.offset)).map((x,k)=>positions[i][k]+m.scale*x);
            // Conservative limb envelopes, scaled from each rig's leg. The
            // original lead models are not identical in yaw or stature.
            const plus=(name,dir)=>{
                const ext=S.rotate(m.heading,S.rotate(local(name).q,S.rotate(m.base,dir)));
                return world(name).map((v,k)=>v+m.radius*ext[k]);
            };
            const body=[{key:'spine',p:world('spine'),q:world('neck'),radius:m.radius*1.6},
                {key:'head',p:plus('head',[0,1.52,0]),radius:m.radius*2.35}];
            let grounded=0;
            for(const side of ['left','right']){
                const foot=local(side+'.ankle'),rest=m.pmx.bones[m.role.get(side+'.ankle')].pos;
                if(norm(sub(foot.p,rest))<.0002){
                    grounded++;
                    tilt=Math.max(tilt,norm(sub(S.rotate(foot.q,height),height)));
                }
                const shoulder=world(side+'.arm'),elbow=world(side+'.forearm'),wrist=world(side+'.wrist');
                body.push({key:side+'.arm',p:shoulder,q:elbow,radius:m.radius*.69},
                    {key:side+'.forearm',p:elbow,q:wrist,radius:m.radius*.59},
                    {key:side+'.wrist',p:wrist,q:plus(side+'.wrist',[side==='left'?.07:-.07,-.35,.06]),radius:m.radius*.58});
            }
            if(!grounded)unsupported++;
            for(const person of people){
                centres=Math.min(centres,norm(sub(positions[i],person.position)));
                for(const a of body)for(const b of person.body){
                    const d=norm(sub(a.p,b.p));
                    if(d<gap){gap=d;closest=[n,i,a.key,person.index,b.key];}
                    const clearance=Segments.nearest(a.p,a.q||a.p,b.p,b.q||b.p).distance-a.radius-b.radius;
                    if(clearance<minSurface){minSurface=clearance;contact=[n,i,a.key,person.index,b.key];}
                    if(clearance<0)contacts++;
                    if(a.key==='head'&&b.key==='head')heads=Math.min(heads,d);
                    if(a.key==='spine'&&b.key==='spine')torso=Math.min(torso,d);
                }
            }
            people.push({position:positions[i],index:i,body});
        }
    }
    const series=plan.danceTracks.map(track=>track.map(q=>q.style));
    const unique=new Set(series.flat());
    return {id:track.id,seed:track.seed,actors:actors.length,beats:config.slots[0].clips[0].danceCycle.beats,
        swing:config.slots[0].clips[0].danceCycle.swing,frames,guests,chains,transitions,
        styles:[...unique],signature:hash(JSON.stringify(series)),unsupported,
        extreme:{peakError:close(peakError),tilt:close(tilt),centres:close(centres),heads:close(heads),
            torsos:close(torso),landmarks:close(gap),closest,clearance:close(minSurface),contact,contacts}};
}
const results=O.album.map(track=>{
    const r=run(track);
    console.log(JSON.stringify(r));
    return r;
});
const report={game:hash(fs.readFileSync(join(root,'index.html'))),hz:30,actors,results};
if(process.env.PULSE_QA_DIR)fs.writeFileSync(join(process.env.PULSE_QA_DIR,'dance-matrix.json'),JSON.stringify(report,null,2)+'\n');
assert.equal(new Set(results.map(r=>r.signature)).size,3);
for(const r of results){
    assert.ok(r.transitions>0&&r.styles.length>=3&&r.chains===2*r.guests);
    assert.ok(r.extreme.peakError<.0002);
    assert.equal(r.unsupported,0);
    assert.equal(r.extreme.contacts,0);
    assert.ok(r.extreme.tilt<.002);
    assert.ok(r.extreme.centres>1&&r.extreme.torsos>.85&&r.extreme.heads>.85&&r.extreme.landmarks>.2);
}
console.log('PASS three full automatic shows, all visible poses and transitions');
