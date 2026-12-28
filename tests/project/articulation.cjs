/* MMD-03,04. Known rotations, degenerate configurations and ordered phases. */
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../../src/skeleton.js');
const M=require('../../src/mmd-core.js');
const F=require('../v24-fixtures.cjs');
const I=[0,0,0,1],origin=[0,0,0],turn=Math.PI/2;
const q=a=>S.fromEuler([0,0,a]);
function same(actual,expected,eps=1e-6){
    for(let i=0;i<actual.length;i++)assert.ok(Math.abs(actual[i]-expected[i])<eps,actual+' vs '+expected);
}
const bone=(name,parent=-1,pos=origin,options={})=>({name,parent,pos,layer:0,flags:0,...options});
const nodes=bones=>bones.map(b=>{
    const p=b.pos.map((v,k)=>v-(bones[b.parent]?.pos[k]||0));
    return {p,baseP:p,q:I};
});
const grant=(parent,ratio=1)=>({parent,ratio,rotation:true,translation:true});
const solve=(b,n,options)=>S.solve(b,n,S.compile(b),options);
const limits=(axis,lower,upper)=>{
    const min=[0,0,0],max=[0,0,0];
    min[axis]=lower;max[axis]=upper;
    return {limited:true,min,max};
};

test('PMX axes survive byte parsing, orthogonalization and reflection of the coordinate system',()=>{
    const bytes=F.pmx({local:true});
    const marks=bytes.indexOf('follower')+'follower'.length+4+12+1+4;
    assert.equal(bytes.readUInt16LE(marks),0x380);
    bytes.writeUInt16LE(0x2f80,marks);
    const offset=marks+2+12+5,extra=Buffer.alloc(40);
    [0,1,1, 0,1,0, 0,.01,1].forEach((value,i)=>extra.writeFloatLE(value,i*4));
    extra.writeInt32LE(27,36);
    function parse(){
        const data=Buffer.concat([bytes.subarray(0,offset),extra,bytes.subarray(offset)]);
        return M.parsePmx(Uint8Array.from(data).buffer,{full:true});
    }
    const b=parse().bones,plan=S.compile(b);
    same(b[1].fixedAxis,[0,1,-1]);
    same(S.rotate(plan.frames[1].basis,[1,0,0]),[0,1,0]);
    same(S.rotate(plan.frames[1].basis,[0,1,0]),[-1,0,0]);
    assert.ok(plan.warnings.some(x=>x.includes('externe')));
    extra.writeFloatLE(NaN,8);
    assert.throws(parse,/non finie/);
    assert.throws(()=>M.parsePmx(Uint8Array.from(bytes).buffer,{full:true}));
});

test('Local append uses the parent hierarchy and rest displacement, regular append uses the local pose',()=>{
    const b=[bone('root'),bone('arm',0,[1,0,0]),bone('sleeve',-1,origin,{flags:0x380,grant:grant(1,.5)}),
        bone('twin',-1,origin,{flags:0x300,grant:grant(1,.5)})];
    const n=nodes(b);
    n[0].q=q(turn);n[0].p=[2,0,0];n[1].p=[1.4,0,0];n[1].q=q(-.3);
    solve(b,n);
    same(n[2].p,[.5,.7,0]);same(n[2].q,q((turn-.3)/2));
    same(n[3].p,[.2,0,0]);same(n[3].q,q(-.15));
});
test('Before / after physics and an out-of-index chained grant follow deformation order',()=>{
    const b=[bone('driver'),bone('early',-1,origin,{flags:0x300,grant:grant(0)}),
        bone('child',-1,origin,{flags:0x300,grant:grant(3,.5)}),
        bone('late',-1,origin,{flags:0x1300,grant:grant(0,-.8)})];
    const plan=S.compile(b),n=nodes(b);n[0].q=q(.1);
    const stats=S.solve(b,n,plan);
    same(n[1].q,q(.1));same(n[3].q,I);
    n[0].q=q(1.5);
    S.solve(b,n,plan,{after:true,stats});
    same(n[1].q,q(.1));same(n[3].q,q(-1.2));same(n[2].q,q(-.6));
});
test('A mixed swing and twist leaves only the declared twist, even at a half turn',()=>{
    const b=[bone('screw',-1,origin,{fixedAxis:[0,0,-2]})],n=nodes(b);
    n[0].q=S.multiply(S.fromEuler([.7,0,0]),q(1.4));
    solve(b,n);
    same(n[0].q,q(1.4));
    n[0].q=[0,1,0,0];solve(b,n);same(n[0].q,I);
    assert.equal(S.compile([bone('flat',-1,origin,{fixedAxis:origin,localAxes:{x:[1,0,0],z:[1,0,0]}})]).warnings.length,2);
});
function arm(goal,{late=false,loops=64,pmx=true}={}){
    const chain={target:2,loops,limit:.55,links:[{bone:1,...(pmx?limits(0,.001,2.7):{})},{bone:0}]};
    const b=[bone('thigh'),bone('左ひざ',0,[0,-1,0]),bone('foot',1,[0,-2,0]),
        bone('goal',-1,goal,{flags:late?0x1020:0x20,layer:1,ik:chain,...(pmx?{}:{pmdType:2})}),
        bone('follower',-1,origin,{flags:late?0x1100:0x100,grant:grant(1,.5),layer:2})];
    const n=nodes(b);
    return {b,n};
}
test('An inward target on a straight leg converges on the permitted knee side in both formats',()=>{
    for(const pmx of [true,false]){
        const {b,n}=arm([0,-1.2,0],{pmx});
        const data=solve(b,n);
        assert.ok(data.chains[0].residual<1e-4,JSON.stringify(data));
        same(S.toEuler(n[1].q),[2*Math.acos(.6),0,0],.00025);
        same(n[4].q,S.power(n[1].q,.5));
    }
});
test('A rotated elbow hinge is limited in its own coordinate basis and post-physics IK can be disabled',()=>{
    const b=[bone('elbow',-1,origin,{localAxes:{x:[0,0,1],z:[0,1,0]}}),bone('hand',0,[1,0,0]),
        bone('control',-1,[0,1,0],{flags:0x1020,ik:{target:1,loops:64,limit:.25,links:[{bone:0,...limits(0,0,1.1)}]}})];
    const n=nodes(b);
    solve(b,n);same(n[0].q,I);
    solve(b,n,{after:true,enabled:()=>false});same(n[0].q,I);
    const data=solve(b,n,{after:true});same(n[0].q,q(1.1));
    assert.equal(data.chains[0].after,true);
    assert.equal(data.chains[0].converged,false);
    assert.ok(data.chains[0].passes<16);
});
test('Unreachable, folded and opposing targets stay finite, deterministic and within angular and work limits',()=>{
    for(const target of [[0,2,0],[0,0,0],[2,2,2],[-1e3,0,-2],[0,-1.95,.22],[.1,-.1,.2]]){
        const {b,n}=arm(target,{loops:10000});
        const data=solve(b,n);
        assert.ok(data.steps<=128&&data.chains[0].passes<=64);
        const [angle,y,z]=S.toEuler(n[1].q);
        assert.ok(angle>=.000999&&angle<=2.700001&&Math.hypot(y,z)<1e-7);
        assert.ok(n.every(x=>x.q.every(Number.isFinite)));
        const reset=nodes(b);solve(b,reset);assert.deepEqual(reset,n);
    }
});
test('Malformed skeletons and excessive chains cannot monopolize an animation frame',()=>{
    const {b}=arm([0,-1,0]);
    b[3].ik.links=Array(1025).fill({bone:0});
    assert.throws(()=>S.compile(b),/complexe/);
    assert.throws(()=>S.compile([bone('A',-1,origin,{grant:grant(1)}),bone('B',-1,origin,{grant:grant(0)})]),/Cycle/);
});

test('SDEF and QDEF preserve nonuniform scale, shear and the sign of a mirrored normal with affine fallback',()=>{
    const K=require('../../src/skinning.js');
    const scale=[2,0,0,0, .4,1,0,0, 0,0,-.5,0, 1,2,3,1];
    const rigid=Array.from(require('../../src/stage.js').math.I());
    const args={position:[1,.5,-2],normal:[0,0,1],matrices:[scale,rigid],weights:[1,0]};
    for(const type of [3,4]){
        const v=K.deform({...args,type});
        assert.equal(v.fallback,'affine');
        same(v.normal,[0,0,-1]);
        same(v.position,[3.2,2.5,4]);
        const singular=K.deform({...args,type,matrices:[scale.map(()=>0),rigid]});
        assert.ok([...singular.normal,...singular.position].every(Number.isFinite));
        const unused=K.deform({...args,type,weights:[0,1]});
        assert.equal(unused.fallback,undefined);
        same(unused.position,args.position);
    }
});

test('BDEF1, BDEF2 and BDEF4 normals remain perpendicular to the transformed surface',()=>{
    const K=require('../../src/skinning.js');
    const scale=[2,0,0,0, .4,1,0,0, 0,0,-.5,0, 1,2,3,1];
    const rigid=Array.from(require('../../src/stage.js').math.I());
    const singular=scale.map(x=>0);
    assert.ok(K.singular(singular)&&!K.singular(scale));
    for(const [type,weights] of [[0,[1,0,0,0]],[1,[.4,.6,0,0]],[2,[.24,.23,.53,0]]]){
        const sample=position=>K.deform({type,position,normal:[1,-1,1],
            matrices:[scale,rigid,scale,singular],weights});
        const root=sample([0,0,0]);
        assert.equal(root.fallback,'affine');
        for(const p of [[1,1,0],[0,1,1]]){
            const v=sample(p).position.map((x,i)=>x-root.position[i]);
            assert.ok(Math.abs(v.reduce((n,x,i)=>n+x*root.normal[i],0))<1e-8);
        }
        const collapsed=K.deform({type,position:[1,2,3],normal:origin,weights:[1],matrices:[singular]});
        same(collapsed.normal,[0,1,0]);
    }
});
