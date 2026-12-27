/* MMD-03, MMD-04. Pose ordering and the two valid XYZ parameterizations. */
const test=require('node:test');
const assert=require('node:assert/strict');
const S=require('../../src/skeleton.js');
const rest=[0,0,0],id=[0,0,0,1],pi=Math.PI;
const bone=(name,parent=-1,pos=rest,extra={})=>({name,parent,pos,...extra});
const grant=(parent,ratio=1)=>({parent,ratio,rotation:true,translation:true});
const zero=bones=>bones.map(({parent,pos})=>{
    const p=pos.map((x,i)=>x-(bones[parent]?.pos[i]||0));
    return {p,baseP:p,q:id};
});
function near(a,b,tol=1e-8){
    assert.ok(Math.hypot(...a.map((v,i)=>v-b[i]))<tol,a+' vs '+b);
}
function same(q,r,tol){
    near(q.reduce((s,x,i)=>s+x*r[i],0)<0?q.map(x=>-x):q,r,tol);
}
test('World append sees the complete parent pose even when its driver has a higher layer',()=>{
    for(const phase of [0,0x1000]){
        const b=[bone('cuff',-1,rest,{flags:0x380,grant:grant(2)}),
            bone('finger',2,[0,3,0],{flags:0x300,grant:grant(2)}),
            bone('hand',3,[0,2,0]),bone('arm',4,[0,1,0]),
            bone('torso',-1,rest,{flags:0x300|phase,grant:grant(5),layer:5}),
            bone('pose'),bone('trim',-1,rest,{flags:0x300,grant:grant(0,-.5)})];
        const plan=S.compile(b),n=zero(b);
        n[5].q=S.fromEuler([0,0,pi/2]);n[5].p=[2,-1,3];
        n[2].p=[.5,1,0];n[2].q=S.fromEuler([pi/2,0,0]);
        S.solve(b,n,plan);
        // A standard local offset does not depend on the arm's world pose.
        near(n[1].p,[.5,1,0]);same(n[1].q,n[2].q);
        if(phase){
            near(n[0].p,rest);same(n[0].q,id);same(n[6].q,id);
            n[5].p=[2,-1,4];
        }
        S.solve(b,n,plan,{after:true});
        const z=phase?4:3;
        near(n[0].p,[0,-2.5,z]);same(n[0].q,[.5,.5,.5,.5]);
        near(n[6].p,[0,1.25,-z*.5]);same(n[6].q,[-1,-1,-1,3].map(x=>x/Math.sqrt(12)));
    }
});
test('A world append can follow an IK-driven parent before or after physics',()=>{
    for(const phase of [0,0x1000])for(const active of [true,false]){
        const b=[bone('ribbon',-1,rest,{flags:0x380,grant:grant(3)}),
            bone('controller',-1,[0,1,0],{flags:0x20|phase,layer:2,
                ik:{target:3,loops:12,limit:.4,links:[{bone:2}]}}),
            bone('arm',1,[0,0,0]),bone('tip',2,[1,0,0])];
        const n=zero(b),plan=S.compile(b),enabled=()=>active;
        const stats=S.solve(b,n,plan,{enabled});
        if(phase)near(n[0].p,rest);
        S.solve(b,n,plan,{after:true,enabled,stats});
        assert.equal(stats.chains.length,+active);
        if(active)assert.ok(stats.chains[0].converged);
        near(n[0].p,active?[-1,1,0]:rest);
        same(n[0].q,S.fromEuler([0,0,active?pi/2:0]));
    }
});
test('Detect cycles spanning hierarchy and world append, retaining valid local inheritance',()=>{
    const b=[bone('parent',-1,rest,{flags:0x380,grant:grant(2)}),bone('child',0),bone('source',1)];
    assert.throws(()=>S.compile(b),/Cycle/);
    b[0].flags=0x300;
    const n=zero(b);n[2].p=[1,2,3];
    S.apply(b,n);near(n[0].p,[1,2,3]);
    assert.throws(()=>S.compile([bone('loop',1),bone('loop',0)]),/Cycle/);
    for(const p of [-2,1.1,1,NaN])assert.throws(()=>S.compile([bone('lost',p)]),/Parent/);
});
test('A long valid chain with many shared world dependencies compiles once per bone',()=>{
    const b=Array.from({length:1024},(_,i)=>i>=512?
        bone('ancestor',i===1023?-1:i+1):bone('follower',-1,rest,{flags:0x380,grant:grant(512)}));
    let reads=0;
    for(const t of b){
        const parent=t.parent;
        Object.defineProperty(t,'parent',{get(){reads++;return parent;}});
    }
    const p=S.compile(b);
    assert.ok(reads<20*b.length,'unbounded parent walk '+reads);
    assert.equal(p.order.length,1024);assert.equal(new Set(p.order).size,1024);
    assert.equal(p.before.length,512);
});
test('XYZ reconstruction at both poles preserves the physical rotation and its sign inverse',()=>{
    for(const sign of [-1,1])for(const delta of [0,1e-12,1e-9,1e-5,1e-4,-1e-6,-1e-8]){
        for(let i=0;i<96;i++){
            const q=S.fromEuler([Math.sin(i*.72)*pi,sign*pi/2+delta,Math.cos(i)*pi]);
            for(const r of [q,q.map(x=>-x)])same(S.fromEuler(S.toEuler(r)),q,1e-9);
        }
    }
});
test('A legal XYZ pose inside an off-centre angular box remains fixed after projection',()=>{
    for(let i=0;i<4096;i++){
        const a=[Math.sin(i*1.41)*3.2,
            i%5?Math.sin(i*.045)*3.7:(i%2?-1:1)*pi/2,Math.cos(i*.071)*3.2];
        const q=S.fromEuler(a);
        const offset=i%7===0?4*pi:0;
        const min=a.map((v,j)=>v+offset-.08-.02*j),max=a.map((v,j)=>v+offset+.025+.02*j);
        same(S.constrain(q,min,max),q,1e-8);
        same(S.constrain(q.map(x=>-x),min,max),q,1e-8);
    }
});
test('Singular XYZ projection also enforces two locked outer axes',()=>{
    for(const sign of [-1,1]){
        const q=S.fromEuler([.7,sign*pi/2,.2]);
        const r=S.constrain(q,[-.2,sign*pi/2,.1],[.1,sign*pi/2,.1]);
        same(r,S.fromEuler([.1,sign*pi/2,.1]));
    }
});

function fixedJoint(fixedAxis,min,max,localAxes){
    const chain={target:1,loops:64,limit:.25,links:[{bone:0,limited:true,min,max}]};
    const b=[bone('hinge',-1,rest,{fixedAxis,localAxes}),bone('tip',0,[1,0,0]),
        bone('control',-1,[0,1,0],{ik:chain})];
    const plan=S.compile(b),n=zero(b);
    const stats=S.solve(b,n,plan);
    return {q:n[0].q,plan,stats};
}
test('An oblique fixed axis stays within every angular limit under load',()=>{
    const k=1/Math.sqrt(2);
    // Axis yz. The X rotation in XYZ is -atan((1-cos(t))/(1+cos(t))).
    const result=fixedJoint([0,k,k],[-.04,-.2,0],[.1,1,1]);
    const q=result.q;
    const theta=Math.acos((1-Math.tan(.04))/(1+Math.tan(.04)));
    same(q,[0,k*Math.sin(theta/2),k*Math.sin(theta/2),Math.cos(theta/2)]);
    assert.equal(result.stats.chains.length,1);
    near(S.toEuler(q).slice(0,1),[-.04]);
});
test('A crossed hinge locks at zero or reports an empty constraint set instead of drifting',()=>{
    const k=1/Math.sqrt(2),axis=[0,k,k];
    same(fixedJoint(axis,[0,0,0],[0,0,1]).q,id);
    const bad=fixedJoint(axis,[0,0,.1],[0,0,1]);
    assert.match(bad.plan.warnings.join(' '),/incompatibles.*control/);
    assert.equal(bad.stats.chains.length,0);
    const local={x:[0,0,-1],z:[1,0,0]};
    same(fixedJoint([0,0,1],[-.47,0,0],[0,0,0],local).q,S.fromEuler([0,0,.47]));
});

test('512 oblique joints stay within their bounds in two different bases',()=>{
    for(let i=0;i<512;i++){
        const axis=[Math.cos(i*.9),Math.sin(i*.65),Math.sin(i*.19)];
        const rotated=!!(i%2),frame=rotated?{x:[0,1,0],z:[1,0,0]}:null;
        const min=axis.map((_,k)=>-.24-.2*Math.sin(i+k)),max=axis.map((_,k)=>.45-.33*Math.cos(i-k));
        const {q,plan}=fixedJoint(axis,min,max,frame);
        assert.equal(plan.warnings.length,0);
        const length=Math.hypot(...axis),a=axis.map(x=>x/length);
        const t=q[0]*a[0]+q[1]*a[1]+q[2]*a[2];
        near(q.slice(0,3),a.map(x=>x*t));
        // Recreate XYZ from the 3 columns of Rodrigues' matrix, never calling S.toEuler.
        const [x,y,z]=rotated?[a[1],a[2],a[0]]:a;
        const sin=2*q[3]*t,c=2*t*t;
        const v=[Math.atan2(x*sin-y*z*c,1-(x*x+y*y)*c),Math.asin(x*z*c+y*sin),
            Math.atan2(z*sin-x*y*c,1-(y*y+z*z)*c)];
        assert.ok(v.every((x,j)=>x>min[j]-1e-8&&x<max[j]+1e-8),i+' / '+v);
    }
});
