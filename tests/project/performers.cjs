/* ART-01. Parametric geometry, winding and shared WebGL ownership. */
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('../../src/performer-geometry.js');
const {cast}=require('../../src/performers.js');

test('Print coordinates, normals and winding survive all three geometry tiers',()=>{
    for(const key of G.keys){
        let size=Infinity;
        for(let tier=0;tier<3;tier++){
            const {positions:p,normals:n,uv:t,indices:f}=G.shape(key,tier);
            assert.ok(f.length>0&&f.length<size,key);
            size=f.length;
            assert.equal(n.length,p.length);
            assert.equal(t.length,p.length/3*2);
            assert.ok(p.every(Number.isFinite));
            assert.ok(t.every(x=>x>=-1e-6&&x<=1.000001));
            assert.ok(f.every(i=>i<p.length/3));
            for(let i=0;i<n.length;i+=3){
                const len=Math.hypot(n[i],n[i+1],n[i+2]);
                assert.ok(Math.abs(len-1)<1e-6,key);
            }
            for(let i=0;i<f.length;i+=3){
                const a=f[i]*3,b=f[i+1]*3,c=f[i+2]*3;
                const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
                const l=p[c]-p[a],m=p[c+1]-p[a+1],o=p[c+2]-p[a+2];
                const outward=(y*o-z*m)*(n[a]+n[b]+n[c])+
                    (z*l-x*o)*(n[a+1]+n[b+1]+n[c+1])+
                    (x*m-y*l)*(n[a+2]+n[b+2]+n[c+2]);
                assert.ok(outward>0,key+' at tier '+tier+', triangle '+i/3);
            }
        }
    }
});

test('All silhouettes, duplicate slots and repeat visits reuse the same local geometry',()=>{
    assert.equal(new Set(cast.map(c=>c.id)).size,3);
    const stage={geos:new Map(),upload:({indices})=>({count:indices.length})};
    for(let i=0;i<80;i++){
        for(const shape of G.keys){
            const g=G.mesh(stage,shape,i%3);
            assert.equal(g.performer,shape);
            assert.equal(g,G.mesh(stage,shape,i%3));
        }
    }
    assert.equal(stage.geos.size,G.keys.length*3);
});
const D=require('../../src/dance-routine.js');
const S=require('../../src/skeleton.js');

test('Across seven motions both palms stay in reach, spaced and continuous for an entire group',()=>{
    const styles=['pose','step','idol','reach','wave','clap','spin'];
    const down=[0,-.45,0];
    const add=(a,b)=>a.map((v,k)=>v+b[k]);
    const dist=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]));
    let checked=0;
    for(const style of styles){
        const previous=[];
        for(let i=0;i<=480;i++){
            const turns=D.vocalist(i/60,style,1,true);
            const palms=turns.map(([q,b],j)=>{
                const side=j?1:-1,start=[side*.36,0,0];
                const joint=add(start,S.rotate(q,down));
                const end=add(joint,S.rotate(S.multiply(q,b),down));
                assert.ok(Math.abs(dist(start,joint)-.45)<1e-8);
                assert.ok(Math.abs(dist(joint,end)-.45)<1e-8);
                assert.ok(side*end[0]>.072&&side*end[0]<.525,style+' extends into the next slot');
                if(i>0)assert.ok(dist(end,previous[j])<.07,style+' wrist jump '+dist(end,previous[j]));
                previous[j]=end;
                checked++;
                return end;
            });
            if(style==='clap'&&i%60===0)assert.ok(Math.abs(dist(...palms)-.152)<1e-8);
        }
    }
    assert.equal(checked,6734);
});
